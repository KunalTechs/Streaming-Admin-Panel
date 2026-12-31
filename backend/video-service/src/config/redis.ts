import { Redis } from "ioredis";
import prisma from "./prisma.js";

const REDIS_HOST = process.env.REDIS_HOST || "localhost";
const REDIS_PORT = parseInt(process.env.REDIS_PORT || "6379", 10);

export const videoRedis = new Redis({
  host: REDIS_HOST,
  port: REDIS_PORT,
  maxRetriesPerRequest: 2,
  enableReadyCheck: true,
});

videoRedis.on("error", (err: Error) => {
  console.warn("⚠️ Video Service Redis warning:", err.message);
});

const VERSION_KEY = "video:cache:version";
const VIEW_BUFFER_HASH = "video:views:buffer";
const L1_TTL_MS = 3000;
const VERSION_MEM_TTL_MS = 2000;

interface L1Entry {
  value: unknown;
  expiresAt: number;
}

const l1Cache = new Map<string, L1Entry>();
const inflightReads = new Map<string, Promise<unknown>>();
let cachedVersion: { val: string; expiresAt: number } | null = null;
let flushTimer: NodeJS.Timeout | null = null;

const getCacheVersion = async (): Promise<string> => {
  const now = Date.now();
  if (cachedVersion && cachedVersion.expiresAt > now) {
    return cachedVersion.val;
  }

  try {
    if (videoRedis.status === "ready") {
      let ver = await videoRedis.get(VERSION_KEY);
      if (!ver) {
        await videoRedis.set(VERSION_KEY, "1", "NX");
        ver = "1";
      }
      cachedVersion = { val: ver, expiresAt: now + VERSION_MEM_TTL_MS };
      return ver;
    }
  } catch {}

  return cachedVersion?.val || "1";
};

/**
 * O(1) cache invalidation via monotonic version counter + local L1 clear.
 * Avoids blocking O(N) Redis KEYS scans.
 */
export const invalidateVideoCache = async (): Promise<void> => {
  l1Cache.clear();
  cachedVersion = null;
  try {
    if (videoRedis.status === "ready") {
      const next = await videoRedis.incr(VERSION_KEY);
      cachedVersion = { val: String(next), expiresAt: Date.now() + VERSION_MEM_TTL_MS };
    }
  } catch {}
};

/**
 * Two-tier Read Cache (3s L1 Memory + Redis L2) with Singleflight Stampede Protection
 * so concurrent bursts share a single MySQL Prisma query.
 */
export const withVideoReadCache = async <T>(
  keySuffix: string,
  ttlSeconds: number,
  loader: () => Promise<T>
): Promise<T> => {
  const version = await getCacheVersion();
  const fullKey = `video:v${version}:${keySuffix}`;
  const now = Date.now();

  const l1 = l1Cache.get(fullKey);
  if (l1 && l1.expiresAt > now) {
    return l1.value as T;
  }

  const inflight = inflightReads.get(fullKey);
  if (inflight) {
    return inflight as Promise<T>;
  }

  const work = (async (): Promise<T> => {
    try {
      if (videoRedis.status === "ready") {
        const raw = await videoRedis.get(fullKey);
        if (raw) {
          const parsed = JSON.parse(raw) as T;
          l1Cache.set(fullKey, { value: parsed, expiresAt: Date.now() + L1_TTL_MS });
          if (l1Cache.size > 200) l1Cache.clear();
          return parsed;
        }
      }
    } catch {}

    const fresh = await loader();
    l1Cache.set(fullKey, { value: fresh, expiresAt: Date.now() + L1_TTL_MS });
    if (l1Cache.size > 200) l1Cache.clear();

    try {
      if (videoRedis.status === "ready") {
        await videoRedis.set(fullKey, JSON.stringify(fresh), "EX", ttlSeconds);
      }
    } catch {}

    return fresh;
  })();

  inflightReads.set(fullKey, work);
  try {
    return await work;
  } finally {
    inflightReads.delete(fullKey);
  }
};

/**
 * Write-behind view increment in Redis (HINCRBY), deduplicated per profile+video for 30s,
 * and periodically flushed to MySQL.
 */
export const recordViewInRedis = async (
  videoId: string,
  profileId?: string
): Promise<{ views: number; deduplicated: boolean } | null> => {
  try {
    if (videoRedis.status !== "ready") return null;

    const liveKey = `video:views:live:${videoId}`;

    if (profileId) {
      const dedupKey = `view:dedup:${profileId}:${videoId}`;
      const acquired = await videoRedis.set(dedupKey, "1", "EX", 30, "NX");
      if (!acquired) {
        const existingLive = await videoRedis.get(liveKey);
        if (existingLive !== null) {
          return { views: parseInt(existingLive, 10) || 0, deduplicated: true };
        }
        const row = await prisma.video.findUnique({
          where: { id: videoId },
          select: { views: true },
        });
        if (!row) return null;
        return { views: row.views || 0, deduplicated: true };
      }
    }

    const delta = await videoRedis.hincrby(VIEW_BUFFER_HASH, videoId, 1);
    const existingLive = await videoRedis.get(liveKey);
    if (existingLive !== null) {
      const next = await videoRedis.incr(liveKey);
      return { views: next, deduplicated: false };
    }

    const row = await prisma.video.findUnique({
      where: { id: videoId },
      select: { views: true },
    });
    if (!row) return null;

    const computed = (row.views || 0) + delta;
    await videoRedis.set(liveKey, String(computed), "EX", 60);
    return { views: computed, deduplicated: false };
  } catch {
    return null;
  }
};

export const flushBufferedViews = async (): Promise<void> => {
  try {
    if (videoRedis.status !== "ready") return;
    const all = await videoRedis.hgetall(VIEW_BUFFER_HASH);
    const entries = Object.entries(all || {});
    if (entries.length === 0) return;

    for (const [videoId, countStr] of entries) {
      const delta = parseInt(countStr, 10);
      await videoRedis.hincrby(VIEW_BUFFER_HASH, videoId, -delta);
      if (delta <= 0) continue;

      try {
        await prisma.video.update({
          where: { id: videoId },
          data: { views: { increment: delta } },
        });
      } catch (err: any) {
        if (err?.code === "P2025") {
          await videoRedis.hdel(VIEW_BUFFER_HASH, videoId);
        }
      }
    }

    await invalidateVideoCache();
  } catch (err: any) {
    console.warn("⚠️ Flush buffered views warning:", err?.message || err);
  }
};

export const startViewBufferFlusher = (intervalMs = 15000): void => {
  if (flushTimer) return;
  flushTimer = setInterval(() => {
    flushBufferedViews().catch(() => {});
  }, intervalMs);
};
