import prisma from "../config/prisma.js";
import { env } from "../config/env.js";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { invalidateVideoCache, recordViewInRedis, videoRedis, withVideoReadCache } from "../config/redis.js";
import {
  buildLiveVisibilityWhere,
  isRecordLive,
  normalizePublishStatus,
  parseOptionalDate,
} from "../utils/publishFilter.js";
import { sanitizeVideoForCaller } from "../utils/sanitizeVideo.js";
import { AppError } from "../utils/appError.js";

const extractS3Key = (url: string | null): string | null => {
  if (!url) return null;
  const cloudfrontUrl = process.env.CLOUDFRONT_URL || "";
  return url.replace(`${cloudfrontUrl}/`, "");
};

export type ValidContentType = "MOVIE" | "SERIES" | "TRAILER";

export const normalizeContentType = (value: unknown): ValidContentType => {
  const upper = String(value || "").trim().toUpperCase();
  if (upper === "SERIES" || upper === "TV") return "SERIES";
  if (upper === "TRAILER" || upper === "CLIP") return "TRAILER";
  return "MOVIE";
};

export const normalizeTags = (tags: unknown): string[] => {
  if (Array.isArray(tags)) {
    return tags.map((t) => String(t).trim()).filter(Boolean);
  }
  if (typeof tags === "string") {
    return tags
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
  }
  return [];
};

const parseOptionalInt = (value: unknown): number | null => {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};

const parseNonNegativeInt = (value: unknown): number | null => {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
};

const VALID_MATURITY_RATINGS = new Set(["U", "U/A 7+", "U/A 13+", "U/A 16+", "A 18+"]);

const normalizeMaturityRating = (value: unknown): string => {
  const str = String(value || "").trim().toUpperCase();
  if (VALID_MATURITY_RATINGS.has(str)) return str;
  if (str === "A" || str === "18+") return "A 18+";
  if (str === "16+") return "U/A 16+";
  if (str === "7+") return "U/A 7+";
  return "U/A 13+";
};

export interface UploadVideoInput {
  body: Record<string, any>;
  callerId?: string;
  userEmail?: string;
  idempotencyKey?: string;
}

const canonicalize = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    return Object.keys(value as Record<string, unknown>)
      .sort()
      .reduce<Record<string, unknown>>((acc, key) => {
        acc[key] = canonicalize((value as Record<string, unknown>)[key]);
        return acc;
      }, {});
  }
  return value;
};

const hashRequestBody = (body: Record<string, unknown>): string =>
  crypto.createHash("sha256").update(JSON.stringify(canonicalize(body))).digest("hex");

export interface UploadVideoDeps {
  prismaClient?: typeof prisma;
  redisClient?: Pick<typeof videoRedis, "status" | "get" | "set" | "del">;
  invalidateCacheFn?: () => Promise<void>;
}

export const uploadVideoService = async (
  input: UploadVideoInput,
  deps: UploadVideoDeps = {}
): Promise<{ status: number; body: Record<string, any> }> => {
  const db = deps.prismaClient ?? prisma;
  const redis = deps.redisClient ?? videoRedis;
  const invalidate = deps.invalidateCacheFn ?? invalidateVideoCache;

  const {
    title,
    adminId,
    categoryId,
    description,
    fileKey,
    thumbnailKey,
    backdropKey,
    backdropUrl,
    releaseYear,
    maturityRating,
    tags,
    subtitles,
    contentType,
    isFeatured,
    heroOrder,
    heroExpireAt,
    publishStatus,
    publishAt,
    expireAt,
    durationLabel,
    seriesId,
    seasonNumber,
    episodeNumber,
    introStartSec,
    introEndSec,
    creditsStartSec,
    adminUsername,
    adminEmail,
  } = input.body;

  if (!fileKey) {
    throw new AppError("No S3 file key provided", 400);
  }

  const cleanedAdminId = adminId ? String(adminId).replace(/"/g, "") : null;
  if (!cleanedAdminId) {
    throw new AppError("Valid Admin ID is required", 400);
  }

  const cleanedSeriesId = seriesId ? String(seriesId).trim() : null;
  if (cleanedSeriesId) {
    const seriesExists = await db.series.findUnique({ where: { id: cleanedSeriesId } });
    if (!seriesExists) {
      throw new AppError("Selected Web Series was not found", 404);
    }
  }

  const callerId = String(input.callerId || cleanedAdminId).replace(/"/g, "");
  const rawIdempotencyKey = input.idempotencyKey?.trim();
  const idemRedisKey = rawIdempotencyKey
    ? `idempotency:upload:${callerId}:${rawIdempotencyKey}`
    : null;
  const bodyHash = rawIdempotencyKey ? hashRequestBody(input.body) : null;
  let acquiredIdemLock = false;

  if (idemRedisKey && redis.status === "ready") {
    const cached = await redis.get(idemRedisKey).catch(() => null);
    if (cached && cached !== "__IN_PROGRESS__") {
      const parsed = JSON.parse(cached);
      if (parsed.bodyHash && bodyHash && parsed.bodyHash !== bodyHash) {
        throw new AppError("Idempotency-Key reused with a different request body", 422);
      }
      return { status: parsed.status || 200, body: parsed.body };
    }
    const locked = await redis.set(idemRedisKey, "__IN_PROGRESS__", "EX", 60, "NX").catch(() => null);
    if (!locked) {
      const retryCached = await redis.get(idemRedisKey).catch(() => null);
      if (retryCached && retryCached !== "__IN_PROGRESS__") {
        const parsed = JSON.parse(retryCached);
        if (parsed.bodyHash && bodyHash && parsed.bodyHash !== bodyHash) {
          throw new AppError("Idempotency-Key reused with a different request body", 422);
        }
        return { status: parsed.status || 200, body: parsed.body };
      }
      throw new AppError("Request with this Idempotency-Key is already in progress", 409);
    }
    acquiredIdemLock = true;
  }

  const resolvedType: ValidContentType = cleanedSeriesId
    ? "SERIES"
    : normalizeContentType(contentType);
  const cleanedTags = normalizeTags(tags);

  let newVideo;
  try {
    newVideo = await db.$transaction(async (tx) => {
      const video = await tx.video.create({
        data: {
          title,
          description: description || "",
          filename: fileKey,
          url: `${process.env.CLOUDFRONT_URL}/${fileKey}`,
          thumbnailUrl: thumbnailKey ? `${process.env.CLOUDFRONT_URL}/${thumbnailKey}` : null,
          backdropUrl: backdropKey
            ? `${process.env.CLOUDFRONT_URL}/${backdropKey}`
            : backdropUrl || null,
          releaseYear: parseOptionalInt(releaseYear) || new Date().getFullYear(),
          maturityRating: normalizeMaturityRating(maturityRating),
          categoryId: categoryId || null,
          tags: cleanedTags,
          contentType: resolvedType,
          isFeatured: Boolean(isFeatured),
          heroOrder: parseOptionalInt(heroOrder),
          heroExpireAt: parseOptionalDate(heroExpireAt),
          publishStatus: normalizePublishStatus(publishStatus),
          publishAt: parseOptionalDate(publishAt),
          expireAt: parseOptionalDate(expireAt),
          durationLabel: durationLabel ? String(durationLabel).trim() : null,
          introStartSec: parseNonNegativeInt(introStartSec),
          introEndSec: parseNonNegativeInt(introEndSec),
          creditsStartSec: parseNonNegativeInt(creditsStartSec),
          ...(cleanedSeriesId ? { series: { connect: { id: cleanedSeriesId } } } : {}),
          seasonNumber: cleanedSeriesId || resolvedType === "SERIES" ? parseOptionalInt(seasonNumber) : null,
          episodeNumber: cleanedSeriesId || resolvedType === "SERIES" ? parseOptionalInt(episodeNumber) : null,
          author: {
            connectOrCreate: {
              where: { id: cleanedAdminId },
              create: {
                id: cleanedAdminId,
                username: adminUsername || "Staff",
                email: adminEmail || input.userEmail || "admin@velorix.io",
              },
            },
          },
        },
        include: {
          series: {
            select: { id: true, title: true, thumbnailUrl: true },
          },
        },
      });

      await tx.outboxEvent.create({
        data: {
          aggregateId: video.id,
          eventType: "VIDEO_UPLOADED",
          payload: {
            videoId: video.id,
            title: video.title,
            description: video.description,
            thumbnailUrl: video.thumbnailUrl,
            category: video.categoryId,
            tags: video.tags,
            contentType: video.contentType,
            isFeatured: video.isFeatured,
            publishStatus: video.publishStatus,
            publishAt: video.publishAt,
            expireAt: video.expireAt,
            status: video.status,
            views: video.views,
            createdAt: video.createdAt,
            seriesId: video.seriesId,
            seasonNumber: video.seasonNumber,
            episodeNumber: video.episodeNumber,
            fileKey: video.filename,
            subtitles: Array.isArray(subtitles) ? subtitles : [],
            adminId: cleanedAdminId,
          },
        },
      });

      return video;
    });
  } catch (txErr) {
    if (acquiredIdemLock && idemRedisKey) {
      await redis.del(idemRedisKey).catch(() => {});
    }
    throw txErr;
  }

  const responseBody = { message: "video Upload successfully", video: newVideo };
  if (idemRedisKey && redis.status === "ready") {
    await redis
      .set(
        idemRedisKey,
        JSON.stringify({ status: 200, body: responseBody, bodyHash }),
        "EX",
        86400
      )
      .catch(() => {});
  }

  await invalidate();
  return { status: 200, body: responseBody };
};

export const deleteVideoService = async (
  id: string,
  userId?: string,
  role?: string
): Promise<void> => {
  const video = await prisma.video.findUnique({ where: { id } });
  if (!video) throw new AppError("Video not found", 404);

  if (role !== "superadmin" && video.authorId !== userId) {
    throw new AppError("Permission Denied. You can only delete videos you uploaded.", 403);
  }

  const filePath = path.join(process.cwd(), "uploads/videos", video.filename);
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }

  await prisma.$transaction(async (tx) => {
    await tx.video.delete({ where: { id } });

    await tx.outboxEvent.create({
      data: {
        aggregateId: video.id,
        eventType: "VIDEO_DELETED",
        payload: {
          fileKey: video.filename,
          videoId: video.id,
          thumbnailKey: video.thumbnailUrl ? extractS3Key(video.thumbnailUrl) : null,
        },
      },
    });
  });

  await invalidateVideoCache();
};

export const updateVideoService = async (id: string, body: Record<string, any>) => {
  const {
    title,
    description,
    categoryId,
    tags,
    contentType,
    isFeatured,
    heroOrder,
    heroExpireAt,
    publishStatus,
    publishAt,
    expireAt,
    durationLabel,
    releaseYear,
    maturityRating,
    thumbnailKey,
    thumbnailUrl,
    backdropKey,
    backdropUrl,
    seriesId,
    seasonNumber,
    episodeNumber,
    introStartSec,
    introEndSec,
    creditsStartSec,
  } = body;

  const existing = await prisma.video.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError("Video not found", 404);
  }

  const cleanedSeriesId = seriesId !== undefined ? (seriesId ? String(seriesId).trim() : null) : existing.seriesId;
  if (cleanedSeriesId) {
    const seriesExists = await prisma.series.findUnique({ where: { id: cleanedSeriesId } });
    if (!seriesExists) {
      throw new AppError("Selected Web Series was not found", 404);
    }
  }

  const resolvedType: ValidContentType = cleanedSeriesId
    ? "SERIES"
    : contentType !== undefined
    ? normalizeContentType(contentType)
    : existing.contentType;
  const cleanedTags = tags !== undefined ? normalizeTags(tags) : (existing.tags as any);

  const updatedVideo = await prisma.$transaction(async (tx) => {
    const video = await tx.video.update({
      where: { id },
      data: {
        title: title !== undefined ? title : existing.title,
        description: description !== undefined ? description : existing.description,
        categoryId: categoryId !== undefined ? categoryId || null : existing.categoryId,
        tags: cleanedTags,
        contentType: resolvedType,
        isFeatured: isFeatured !== undefined ? Boolean(isFeatured) : existing.isFeatured,
        heroOrder: heroOrder !== undefined ? parseOptionalInt(heroOrder) : existing.heroOrder,
        heroExpireAt:
          heroExpireAt !== undefined ? parseOptionalDate(heroExpireAt) : existing.heroExpireAt,
        publishStatus:
          publishStatus !== undefined
            ? normalizePublishStatus(publishStatus)
            : existing.publishStatus,
        publishAt: publishAt !== undefined ? parseOptionalDate(publishAt) : existing.publishAt,
        expireAt: expireAt !== undefined ? parseOptionalDate(expireAt) : existing.expireAt,
        durationLabel:
          durationLabel !== undefined
            ? durationLabel
              ? String(durationLabel).trim()
              : null
            : existing.durationLabel,
        releaseYear:
          releaseYear !== undefined ? parseOptionalInt(releaseYear) : existing.releaseYear,
        maturityRating:
          maturityRating !== undefined
            ? normalizeMaturityRating(maturityRating)
            : existing.maturityRating,
        introStartSec:
          introStartSec !== undefined
            ? parseNonNegativeInt(introStartSec)
            : existing.introStartSec,
        introEndSec:
          introEndSec !== undefined ? parseNonNegativeInt(introEndSec) : existing.introEndSec,
        creditsStartSec:
          creditsStartSec !== undefined
            ? parseNonNegativeInt(creditsStartSec)
            : existing.creditsStartSec,
        ...(thumbnailKey || thumbnailUrl !== undefined
          ? {
              thumbnailUrl: thumbnailKey
                ? `${process.env.CLOUDFRONT_URL}/${thumbnailKey}`
                : thumbnailUrl || null,
            }
          : {}),
        ...(backdropKey || backdropUrl !== undefined
          ? {
              backdropUrl: backdropKey
                ? `${process.env.CLOUDFRONT_URL}/${backdropKey}`
                : backdropUrl || null,
            }
          : {}),
        seriesId: cleanedSeriesId,
        seasonNumber:
          resolvedType === "SERIES"
            ? seasonNumber !== undefined
              ? parseOptionalInt(seasonNumber)
              : existing.seasonNumber
            : null,
        episodeNumber:
          resolvedType === "SERIES"
            ? episodeNumber !== undefined
              ? parseOptionalInt(episodeNumber)
              : existing.episodeNumber
            : null,
      },
      include: {
        series: { select: { id: true, title: true, thumbnailUrl: true } },
      },
    });

    await tx.outboxEvent.create({
      data: {
        aggregateId: video.id,
        eventType: "VIDEO_UPDATED",
        payload: {
          videoId: video.id,
          title: video.title,
          description: video.description,
          thumbnailUrl: video.thumbnailUrl,
          category: video.categoryId,
          tags: cleanedTags,
          contentType: video.contentType,
          isFeatured: video.isFeatured,
          publishStatus: video.publishStatus,
          publishAt: video.publishAt,
          expireAt: video.expireAt,
          status: video.status,
          views: video.views,
          createdAt: video.createdAt,
          seriesId: video.seriesId,
          seasonNumber: video.seasonNumber,
          episodeNumber: video.episodeNumber,
          updatedAt: video.updatedAt,
        },
      },
    });

    return video;
  });

  await invalidateVideoCache();
  return updatedVideo;
};

export interface GetVideosParams {
  adminId?: string;
  role?: string;
  isStaff: boolean;
  query: Record<string, any>;
}

export const getVideosService = async ({ adminId, role, isStaff, query }: GetVideosParams) => {
  const {
    page = 1,
    limit = 10,
    search = "",
    categoryId,
    contentType,
    seriesId,
    featured,
    sort,
    publishedOnly,
  } = query;

  const p = parseInt(page as string) || 1;
  const l = parseInt(limit as string) || 10;
  const enforcePublished = !isStaff || publishedOnly === "true";

  const runQuery = async () => {
    const queryFilter: any = {
      ...(search ? { title: { contains: search as string } } : {}),
      ...(role === "admin" && adminId ? { authorId: adminId } : {}),
      ...(categoryId ? { categoryId: categoryId as string } : {}),
      ...(contentType ? { contentType: normalizeContentType(contentType) } : {}),
      ...(seriesId ? { seriesId: seriesId as string } : {}),
      ...(featured === "true" ? { isFeatured: true } : {}),
      ...(enforcePublished ? buildLiveVisibilityWhere() : {}),
    };

    const orderBy = seriesId
      ? [
          { seasonNumber: "asc" as const },
          { episodeNumber: "asc" as const },
          { createdAt: "asc" as const },
        ]
      : sort === "trending"
      ? [{ views: "desc" as const }, { createdAt: "desc" as const }]
      : { createdAt: "desc" as const };

    const [rawVideos, total] = await Promise.all([
      prisma.video.findMany({
        where: queryFilter,
        take: l,
        skip: (p - 1) * l,
        include: {
          author: {
            select: { username: true },
          },
          series: {
            select: { id: true, title: true, thumbnailUrl: true, categoryId: true },
          },
        },
        orderBy,
      }),
      prisma.video.count({ where: queryFilter }),
    ]);

    return {
      videos: rawVideos.map((v) => sanitizeVideoForCaller(v, isStaff)),
      pagination: {
        total,
        page: p,
        pages: Math.ceil(total / l),
      },
    };
  };

  return enforcePublished && !isStaff
    ? await withVideoReadCache(
        `list:p${p}:l${l}:s${String(search)}:c${String(categoryId || "")}:t${String(contentType || "")}:sr${String(seriesId || "")}:f${String(featured || "")}:o${String(sort || "")}`,
        20,
        runQuery
      )
    : await runQuery();
};

export const getVideoByIdService = async (
  id: string,
  isStaff: boolean,
  preview?: boolean
) => {
  const enforcePublished = !isStaff || !preview;

  const video = await prisma.video.findUnique({
    where: { id },
    include: {
      author: { select: { username: true } },
      series: {
        select: {
          id: true,
          title: true,
          description: true,
          thumbnailUrl: true,
          backdropUrl: true,
          categoryId: true,
          publishStatus: true,
          publishAt: true,
          expireAt: true,
        },
      },
    },
  });

  if (!video) {
    throw new AppError("Video not found", 404);
  }

  if (enforcePublished && (!isRecordLive(video) || (video.series && !isRecordLive(video.series)))) {
    throw new AppError("Title is currently unavailable or outside its release window", 404);
  }

  return sanitizeVideoForCaller(video, isStaff);
};

export const incrementViewCountService = async (id: string, viewerKey: string) => {
  const redisResult = await recordViewInRedis(id, viewerKey);
  if (redisResult !== null) {
    return {
      success: true,
      id,
      views: redisResult.views,
      buffered: true,
      deduplicated: redisResult.deduplicated,
    };
  }

  const updated = await prisma.video.update({
    where: { id },
    data: { views: { increment: 1 } },
    select: { id: true, views: true },
  });
  return { success: true, id: updated.id, views: updated.views };
};

export const retryTranscodeService = async (id: string) => {
  const video = await prisma.video.findUnique({ where: { id } });
  if (!video) {
    throw new AppError("Video not found", 404);
  }

  return prisma.$transaction(async (tx) => {
    const resetVideo = await tx.video.update({
      where: { id },
      data: { status: "PENDING", isProcessed: false },
    });

    await tx.outboxEvent.create({
      data: {
        aggregateId: video.id,
        eventType: "VIDEO_UPLOADED",
        payload: {
          videoId: video.id,
          title: video.title,
          description: video.description,
          thumbnailUrl: video.thumbnailUrl,
          category: video.categoryId,
          tags: video.tags,
          contentType: video.contentType,
          isFeatured: video.isFeatured,
          publishStatus: video.publishStatus,
          publishAt: video.publishAt,
          expireAt: video.expireAt,
          status: video.status,
          views: video.views,
          createdAt: video.createdAt,
          seriesId: video.seriesId,
          seasonNumber: video.seasonNumber,
          episodeNumber: video.episodeNumber,
          fileKey: video.filename,
          subtitles: [],
          adminId: video.authorId,
        },
      },
    });

    return resetVideo;
  });
};

export const addVideoSubtitleService = async (
  id: string,
  body: { fileKey?: string; language?: string; label?: string }
) => {
  const { fileKey, language, label } = body;
  if (!fileKey || !language) {
    throw new AppError("fileKey and language are required", 400);
  }

  const video = await prisma.video.findUnique({ where: { id } });
  if (!video) {
    throw new AppError("Video not found", 404);
  }

  const cleanLang = String(language).trim();
  const cleanLabel = label ? String(label).trim() : cleanLang;
  const cleanKey = String(fileKey).trim().replace(/^\/+/, "");
  const existingSubs = Array.isArray((video as any).externalSubtitles)
    ? ((video as any).externalSubtitles as any[])
    : [];

  const nextSubs = [
    ...existingSubs.filter((s) => String(s.language || "").toLowerCase() !== cleanLang.toLowerCase()),
    {
      language: cleanLang,
      label: cleanLabel,
      fileKey: cleanKey,
      url: `/api/files/subtitle?key=${encodeURIComponent(cleanKey)}`,
    },
  ];

  const existingLangs = Array.isArray(video.subtitleLanguages)
    ? (video.subtitleLanguages as string[])
    : [];
  const nextLangs = Array.from(new Set([...existingLangs, cleanLang]));

  const updated = await prisma.video.update({
    where: { id },
    data: {
      externalSubtitles: nextSubs,
      subtitleLanguages: nextLangs,
    },
  });

  await invalidateVideoCache();
  return { success: true, video: updated, externalSubtitles: nextSubs };
};

export const deleteVideoSubtitleService = async (id: string, rawLanguage: string) => {
  const language = decodeURIComponent(rawLanguage).trim();
  const video = await prisma.video.findUnique({ where: { id } });
  if (!video) {
    throw new AppError("Video not found", 404);
  }

  const existingSubs = Array.isArray((video as any).externalSubtitles)
    ? ((video as any).externalSubtitles as any[])
    : [];
  const nextSubs = existingSubs.filter(
    (s) => String(s.language || "").toLowerCase() !== language.toLowerCase()
  );

  const existingLangs = Array.isArray(video.subtitleLanguages)
    ? (video.subtitleLanguages as string[])
    : [];
  const nextLangs = existingLangs.filter((l) => l.toLowerCase() !== language.toLowerCase());

  const updated = await prisma.video.update({
    where: { id },
    data: {
      externalSubtitles: nextSubs,
      subtitleLanguages: nextLangs,
    },
  });

  await invalidateVideoCache();
  return { success: true, video: updated, externalSubtitles: nextSubs };
};

const KIDS_ALLOWED_RATINGS = new Set(["U", "U/A 7+", "U/A 13+"]);

export interface HlsKeyDeps {
  prismaClient?: typeof prisma;
  redisClient?: Pick<typeof videoRedis, "status" | "get">;
  fetchProfilesFn?: (userId: string, headers: { authorization?: string; cookie?: string }) => Promise<Array<{ _id?: string; id?: string; isKids?: boolean }>>;
  hlsSecret?: string;
}

export const getHlsDecryptionKeyService = async (
  params: {
    videoId: string;
    user?: { id?: string; role?: string };
    profileIdHeader?: string;
    authorization?: string;
    cookie?: string;
  },
  deps: HlsKeyDeps = {}
): Promise<Buffer> => {
  if (!params.user) {
    throw new AppError("Authentication required", 401);
  }

  const db = deps.prismaClient ?? prisma;
  const redis = deps.redisClient ?? videoRedis;
  const keySecret = deps.hlsSecret ?? env.HLS_DRM_SECRET;

  const video = await db.video.findUnique({ where: { id: params.videoId } });
  if (!video) {
    throw new AppError("Video not found", 404);
  }

  const isStaff = params.user.role === "admin" || params.user.role === "superadmin";
  if (!isStaff) {
    if (video.adminDeletedAt || video.status !== "READY" || !isRecordLive(video)) {
      throw new AppError("Video is not currently published for streaming", 403);
    }

    let profiles: Array<{ _id?: string; id?: string; isKids?: boolean }> = [];
    const userId = params.user.id;
    if (userId) {
      try {
        if (redis.status === "ready") {
          const cached = await redis.get(`user:me:${userId}`);
          if (cached) {
            const parsed = JSON.parse(cached);
            if (Array.isArray(parsed?.profiles)) {
              profiles = parsed.profiles;
            }
          }
        }
      } catch {}

      if (profiles.length === 0) {
        if (deps.fetchProfilesFn) {
          profiles = await deps.fetchProfilesFn(userId, {
            authorization: params.authorization,
            cookie: params.cookie,
          });
        } else {
          try {
            const meRes = await fetch(`${env.USER_AUTH_SERVICE_URL}/me`, {
              headers: {
                ...(params.authorization ? { Authorization: params.authorization } : {}),
                ...(params.cookie ? { Cookie: params.cookie } : {}),
              },
              signal: AbortSignal.timeout(2000),
            });
            if (meRes.ok) {
              const data: any = await meRes.json();
              if (Array.isArray(data?.profiles)) {
                profiles = data.profiles;
              }
            }
          } catch {}
        }
      }
    }

    const requestedProfileId = (params.profileIdHeader || "").trim();
    let kidsRestricted = !userId;
    if (profiles.length > 0) {
      if (requestedProfileId) {
        const matched = profiles.find(
          (p) => String(p._id || p.id || "") === requestedProfileId
        );
        kidsRestricted = matched ? Boolean(matched.isKids) : profiles.every((p) => Boolean(p.isKids));
      } else {
        kidsRestricted = profiles.every((p) => Boolean(p.isKids));
      }
    }

    if (kidsRestricted && !KIDS_ALLOWED_RATINGS.has(video.maturityRating || "U/A 13+")) {
      throw new AppError("Content restricted under Kids Safe Mode", 403);
    }
  }

  return crypto.createHmac("sha256", keySecret).update(params.videoId).digest().subarray(0, 16);
};
