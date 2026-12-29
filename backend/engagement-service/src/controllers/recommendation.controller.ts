import { Request, Response } from "express";
import { redis } from "../config/redis.js";

const VIDEO_SERVICE_URL = process.env.VIDEO_SERVICE_URL || "http://localhost:4002";
const AFFINITY_TTL_SECONDS = 2592000; // 30 days
const SEEN_TTL_SECONDS = 604800; // 7 days
const VIDEO_META_CACHE_TTL = 300; // 5 minutes
const RECENCY_LAMBDA = 0.015;

// Lightweight circuit breaker for internal engagement -> video-service RPCs
let vsConsecutiveFailures = 0;
let vsCircuitOpenUntil = 0;

const fetchFromVideoService = async (pathAndQuery: string): Promise<any | null> => {
  if (Date.now() < vsCircuitOpenUntil) {
    return null;
  }

  try {
    const res = await fetch(`${VIDEO_SERVICE_URL}${pathAndQuery}`, {
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) {
      vsConsecutiveFailures++;
      if (vsConsecutiveFailures >= 3) {
        vsCircuitOpenUntil = Date.now() + 15000;
      }
      return null;
    }
    vsConsecutiveFailures = 0;
    vsCircuitOpenUntil = 0;
    return await res.json();
  } catch {
    vsConsecutiveFailures++;
    if (vsConsecutiveFailures >= 3) {
      vsCircuitOpenUntil = Date.now() + 15000;
    }
    return null;
  }
};

interface CatalogVideo {
  id: string;
  title: string;
  description?: string;
  thumbnailUrl?: string | null;
  backdropUrl?: string | null;
  hlsUrl?: string | null;
  url?: string;
  contentType?: "MOVIE" | "SERIES" | "TRAILER";
  categoryId?: string | null;
  tags?: string[] | string;
  maturityRating?: string;
  releaseYear?: number | null;
  durationLabel?: string | null;
  durationSeconds?: number | null;
  maxResolution?: string | null;
  seriesId?: string | null;
  seasonNumber?: number | null;
  episodeNumber?: number | null;
  status?: string;
  views?: number;
  isFeatured?: boolean;
  createdAt?: string;
}

const getAffinityKey = (profileId: string) => `user:${profileId}:affinities`;
const getSeenKey = (profileId: string) => `user:${profileId}:seen_videos`;
const getMetaCacheKey = (videoId: string) => `video:meta:${videoId}`;

const normalizeTagsList = (tags: unknown): string[] => {
  if (Array.isArray(tags)) {
    return tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean);
  }
  if (typeof tags === "string") {
    return tags
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
  }
  return [];
};

const fetchVideoMetadata = async (
  videoId: string
): Promise<{ tags: string[]; categoryId: string | null } | null> => {
  if (!videoId) return null;

  try {
    const cached = await redis.get(getMetaCacheKey(videoId));
    if (cached) {
      return JSON.parse(cached);
    }
  } catch {}

  try {
    const data: any = await fetchFromVideoService(`/detail/${encodeURIComponent(videoId)}`);
    const vid = data?.video;
    if (!vid) return null;

    const meta = {
      tags: normalizeTagsList(vid.tags),
      categoryId: vid.categoryId ? String(vid.categoryId) : null,
    };
    redis.set(getMetaCacheKey(videoId), JSON.stringify(meta), "EX", VIDEO_META_CACHE_TTL).catch(() => {});
    return meta;
  } catch {
    return null;
  }
};

/**
 * Records weighted tag + category affinity signals into Redis Sorted Set (ZINCRBY)
 * and marks seen videos for deduplication.
 */
export const recordAffinitySignal = async (
  profileId: string,
  videoId: string,
  weight: number,
  videoHint?: { tags?: unknown; categoryId?: string | null },
  debounceHeartbeat = false
): Promise<void> => {
  if (!profileId || !videoId || !weight) return;

  try {
    if (debounceHeartbeat) {
      const lock = await redis.set(`user:${profileId}:aff_lock:${videoId}`, "1", "EX", 60, "NX");
      if (!lock) return;
    }

    if (weight > 0) {
      await redis.sadd(getSeenKey(profileId), videoId);
      await redis.expire(getSeenKey(profileId), SEEN_TTL_SECONDS);
    }

    let tags = normalizeTagsList(videoHint?.tags);
    let categoryId = videoHint?.categoryId ? String(videoHint.categoryId) : null;

    if (tags.length === 0 && !categoryId) {
      const fetched = await fetchVideoMetadata(videoId);
      if (fetched) {
        tags = fetched.tags;
        categoryId = fetched.categoryId;
      }
    }

    const affKey = getAffinityKey(profileId);
    const pipeline = redis.pipeline();
    let hasOps = false;

    for (const t of tags) {
      pipeline.zincrby(affKey, weight, `tag:${t}`);
      hasOps = true;
    }
    if (categoryId) {
      pipeline.zincrby(affKey, weight * 1.5, `cat:${categoryId}`);
      hasOps = true;
    }

    if (hasOps) {
      pipeline.expire(affKey, AFFINITY_TTL_SECONDS);
      await pipeline.exec();
    }
  } catch (err: any) {
    console.warn("Affinity signal update skipped:", err?.message || err);
  }
};

export const recordCompletionBoost = async (
  profileId: string,
  videoId: string
): Promise<void> => {
  if (!profileId || !videoId) return;
  try {
    const lock = await redis.set(
      `user:${profileId}:completed:${videoId}`,
      "1",
      "EX",
      AFFINITY_TTL_SECONDS,
      "NX"
    );
    if (!lock) return;
    await recordAffinitySignal(profileId, videoId, 3, undefined, false);
  } catch (err: any) {
    console.warn("Completion boost skipped:", err?.message || err);
  }
};

interface CachedCatalogContext {
  playableCatalog: CatalogVideo[];
  tagIdfMap: Map<string, number>;
  expiresAt: number;
}

const REC_CATALOG_CACHE_KEY = "rec:catalog:playable:v1";
const REC_CATALOG_REDIS_TTL = 60;
const REC_CATALOG_MEM_TTL_MS = 15000;
let memoryCatalogCache: CachedCatalogContext | null = null;

const getCachedCatalogContext = async (): Promise<{
  playableCatalog: CatalogVideo[];
  tagIdfMap: Map<string, number>;
}> => {
  const now = Date.now();
  if (memoryCatalogCache && memoryCatalogCache.expiresAt > now) {
    return {
      playableCatalog: memoryCatalogCache.playableCatalog,
      tagIdfMap: memoryCatalogCache.tagIdfMap,
    };
  }

  let rawCatalog: CatalogVideo[] | null = null;
  try {
    const cachedJson = await redis.get(REC_CATALOG_CACHE_KEY);
    if (cachedJson) {
      rawCatalog = JSON.parse(cachedJson);
    }
  } catch {}

  if (!rawCatalog) {
    try {
      const data: any = await fetchFromVideoService("/?limit=150&publishedOnly=true");
      if (data) {
        const videos: CatalogVideo[] = Array.isArray(data?.videos) ? data.videos : [];
        rawCatalog = videos.filter((v) => v.status === "READY" && v.contentType !== "TRAILER");
        if (rawCatalog.length > 0) {
          redis
            .set(REC_CATALOG_CACHE_KEY, JSON.stringify(rawCatalog), "EX", REC_CATALOG_REDIS_TTL)
            .catch(() => {});
        }
      }
    } catch {}
  }

  const playableCatalog = rawCatalog || [];
  const tagIdfMap = buildCappedTagIdfMap(playableCatalog);
  memoryCatalogCache = {
    playableCatalog,
    tagIdfMap,
    expiresAt: now + REC_CATALOG_MEM_TTL_MS,
  };
  return { playableCatalog, tagIdfMap };
};

const computeRecencyDecay = (createdAt?: string): number => {
  if (!createdAt) return 0.5;
  const ageMs = Math.max(0, Date.now() - new Date(createdAt).getTime());
  const ageDays = ageMs / (1000 * 60 * 60 * 24);
  return Math.exp(-RECENCY_LAMBDA * ageDays);
};

/**
 * Capped smoothed IDF map so rare descriptive tags carry more signal than generic tags
 * without single-video typos dominating small catalogs.
 */
const buildCappedTagIdfMap = (videos: CatalogVideo[]): Map<string, number> => {
  const docFreq = new Map<string, number>();
  for (const vid of videos) {
    const uniqueTags = new Set(normalizeTagsList(vid.tags));
    for (const tag of uniqueTags) {
      docFreq.set(tag, (docFreq.get(tag) || 0) + 1);
    }
  }

  const totalDocs = Math.max(1, videos.length);
  const idfMap = new Map<string, number>();
  for (const [tag, df] of docFreq.entries()) {
    const rawIdf = Math.log((totalDocs + 1) / (1 + df)) + 0.5;
    idfMap.set(tag, Math.min(2.2, Math.max(0.75, rawIdf)));
  }
  return idfMap;
};

const computePairwiseSimilarity = (a: CatalogVideo, b: CatalogVideo): number => {
  if (a.seriesId && b.seriesId && a.seriesId === b.seriesId) {
    return 0.95;
  }

  const tagsA = new Set(normalizeTagsList(a.tags));
  const tagsB = new Set(normalizeTagsList(b.tags));
  let intersection = 0;
  for (const t of tagsA) {
    if (tagsB.has(t)) intersection++;
  }
  const union = tagsA.size + tagsB.size - intersection;
  const jaccard = union > 0 ? intersection / union : 0;
  const sameCategory = a.categoryId && b.categoryId && a.categoryId === b.categoryId ? 1 : 0;

  return Math.min(1, jaccard * 0.65 + sameCategory * 0.35);
};

/**
 * Maximal Marginal Relevance (MMR) Diversity Re-Ranking:
 * Balances relevance score (lambda=0.75) against similarity to items already placed in the row.
 */
const applyMmrDiversity = <T extends CatalogVideo & { recommendationScore: number }>(
  rankedCandidates: T[],
  limit: number,
  lambda = 0.75
): T[] => {
  if (rankedCandidates.length <= 2) return rankedCandidates.slice(0, limit);

  const pool = rankedCandidates.slice(0, Math.min(rankedCandidates.length, Math.max(limit * 3, 30)));
  const maxScore = Math.max(1e-6, pool[0]?.recommendationScore || 1);
  const selected: T[] = [];
  const remaining = [...pool];

  selected.push(remaining.shift()!);

  while (selected.length < limit && remaining.length > 0) {
    let bestIdx = 0;
    let bestMmr = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const candidate = remaining[i];
      const normRel = candidate.recommendationScore / maxScore;
      let maxSim = 0;
      for (const chosen of selected) {
        const sim = computePairwiseSimilarity(candidate, chosen);
        if (sim > maxSim) maxSim = sim;
      }
      const mmrScore = lambda * normRel - (1 - lambda) * maxSim;
      if (mmrScore > bestMmr) {
        bestMmr = mmrScore;
        bestIdx = i;
      }
    }

    selected.push(remaining.splice(bestIdx, 1)[0]);
  }

  return selected;
};

/**
 * 2-Stage Personalized Feed + Diversity Re-Ranking:
 * Stage 1: Fetch published catalog + load profile affinities & seen_videos from Redis.
 * Stage 2: Score unseen candidates using Cosine-normalized Capped-IDF Tag Affinity (0.45),
 *          Log-Views Popularity (0.25), and Exponential Recency Decay (0.30).
 * Stage 3: Apply MMR (lambda=0.75) to diversify genres & series in the returned row.
 */
export const getPersonalizedRecommendations = async (
  req: Request,
  res: Response
): Promise<Response | void> => {
  try {
    const rawProfileId = req.params.profileId;
    const profileId = Array.isArray(rawProfileId) ? rawProfileId[0] : rawProfileId || "guest";
    const limit = Math.min(30, Math.max(1, parseInt(String(req.query.limit || "15"), 10) || 15));

    const [{ playableCatalog, tagIdfMap }, rawAffinities, seenIds] = await Promise.all([
      getCachedCatalogContext(),
      profileId !== "guest"
        ? redis.zrevrange(getAffinityKey(profileId), 0, 19, "WITHSCORES").catch(() => [])
        : Promise.resolve([]),
      profileId !== "guest" ? redis.smembers(getSeenKey(profileId)).catch(() => []) : Promise.resolve([]),
    ]);

    const affinityMap = new Map<string, number>();
    const topInterests: string[] = [];
    for (let i = 0; i < rawAffinities.length; i += 2) {
      const feature = rawAffinities[i];
      const score = parseFloat(rawAffinities[i + 1]);
      if (feature && !Number.isNaN(score) && score > 0) {
        affinityMap.set(feature, score);
        if (feature.startsWith("tag:") && topInterests.length < 5) {
          topInterests.push(feature.slice(4));
        }
      }
    }

    const hasAffinities = affinityMap.size > 0;
    const seenSet = new Set(seenIds);
    const unseenCandidates = playableCatalog.filter((v) => !seenSet.has(v.id));
    const candidatePool = unseenCandidates.length >= 3 ? unseenCandidates : playableCatalog;

    const scored = candidatePool
      .map((video) => {
        const uniqueTags = Array.from(new Set(normalizeTagsList(video.tags)));
        let weightedTagAffinity = 0;
        for (const t of uniqueTags) {
          const userTagScore = affinityMap.get(`tag:${t}`) || 0;
          if (userTagScore > 0) {
            weightedTagAffinity += userTagScore * (tagIdfMap.get(t) ?? 1.0);
          }
        }
        const cosineNormalizedTags = weightedTagAffinity / Math.sqrt(Math.max(1, uniqueTags.length));
        const categoryAffinity = video.categoryId ? affinityMap.get(`cat:${video.categoryId}`) || 0 : 0;
        const rawAffinity = cosineNormalizedTags + categoryAffinity;

        const affinityComponent = hasAffinities ? Math.log1p(Math.max(0, rawAffinity)) : 0;
        const popularityComponent = Math.log1p(Math.max(0, video.views || 0));
        const recencyComponent = computeRecencyDecay(video.createdAt);

        const finalScore =
          affinityComponent * 0.45 + popularityComponent * 0.25 + recencyComponent * 0.30;

        return {
          ...video,
          recommendationScore: Number(finalScore.toFixed(4)),
        };
      })
      .sort((a, b) => b.recommendationScore - a.recommendationScore);

    const diversified = applyMmrDiversity(scored, limit, 0.75);

    return res.status(200).json({
      success: true,
      mode: hasAffinities ? "personalized" : "cold_start",
      topInterests,
      items: diversified,
    });
  } catch (error) {
    console.error("Personalized Recommendation Error:", error);
    return res.status(500).json({ success: false, error: "Failed to build recommendations", items: [] });
  }
};

export const getRelatedRecommendations = async (
  req: Request,
  res: Response
): Promise<Response | void> => {
  try {
    const rawVideoId = req.params.videoId;
    const videoId = Array.isArray(rawVideoId) ? rawVideoId[0] : rawVideoId;
    const limit = Math.min(20, Math.max(1, parseInt(String(req.query.limit || "12"), 10) || 12));

    const [anchorMeta, { playableCatalog, tagIdfMap }] = await Promise.all([
      fetchVideoMetadata(videoId),
      getCachedCatalogContext(),
    ]);

    const anchorTags = new Set(anchorMeta?.tags || []);
    const anchorCat = anchorMeta?.categoryId || null;

    const candidates = playableCatalog.filter((v) => v.id !== videoId);

    const scored = candidates
      .map((v) => {
        const vTags = Array.from(new Set(normalizeTagsList(v.tags)));
        let tagOverlap = 0;
        for (const t of vTags) {
          if (anchorTags.has(t)) {
            tagOverlap += 2 * (tagIdfMap.get(t) ?? 1.0);
          }
        }
        const cosineOverlap =
          tagOverlap / Math.sqrt(Math.max(1, vTags.length) * Math.max(1, anchorTags.size));
        const categoryBoost = anchorCat && v.categoryId === anchorCat ? 1.5 : 0;

        const score =
          (cosineOverlap + categoryBoost) * 0.55 +
          Math.log1p(Math.max(0, v.views || 0)) * 0.25 +
          computeRecencyDecay(v.createdAt) * 0.20;

        return { ...v, recommendationScore: Number(score.toFixed(4)) };
      })
      .sort((a, b) => b.recommendationScore - a.recommendationScore);

    const diversified = applyMmrDiversity(scored, limit, 0.8);

    return res.status(200).json({ success: true, items: diversified });
  } catch (error) {
    console.error("Related Recommendation Error:", error);
    return res.status(500).json({ success: false, error: "Failed to load related items", items: [] });
  }
};
