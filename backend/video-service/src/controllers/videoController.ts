import { Request, Response } from "express";
import prisma from "../config/prisma.js";
import { env } from "../config/env.js";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { Redis } from "ioredis";
import { invalidateVideoCache, recordViewInRedis, videoRedis, withVideoReadCache } from "../config/redis.js";
import {
  buildLiveVisibilityWhere,
  isRecordLive,
  normalizePublishStatus,
  parseOptionalDate,
} from "../utils/publishFilter.js";
import { isStaffCaller, sanitizeVideoForCaller } from "../utils/sanitizeVideo.js";

const extractS3Key = (url: string | null): string | null => {
  if (!url) return null;
  const cloudfrontUrl = process.env.CLOUDFRONT_URL || "";
  return url.replace(`${cloudfrontUrl}/`, "");
};

type ValidContentType = "MOVIE" | "SERIES" | "TRAILER";

const normalizeContentType = (value: unknown): ValidContentType => {
  const upper = String(value || "").trim().toUpperCase();
  if (upper === "SERIES" || upper === "TV") return "SERIES";
  if (upper === "TRAILER" || upper === "CLIP") return "TRAILER";
  return "MOVIE";
};

const normalizeTags = (tags: unknown): string[] => {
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

// Upload Video
export const uploadVideo = async (req: Request, res: Response): Promise<any> => {
  try {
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
    } = req.body;
    
    if (!fileKey) {
      return res.status(400).json({ error: "No S3 file key provided" });
    }

    // Clean the adminId
    const cleanedAdminId = adminId ? adminId.replace(/"/g, "") : null;

    if (!cleanedAdminId) {
      return res.status(400).json({ error: "Valid Admin ID is required" });
    }

    const cleanedSeriesId = seriesId ? String(seriesId).trim() : null;
    if (cleanedSeriesId) {
      const seriesExists = await prisma.series.findUnique({ where: { id: cleanedSeriesId } });
      if (!seriesExists) {
        return res.status(404).json({ error: "Selected Web Series was not found" });
      }
    }

    const rawIdempotencyKey = req.header("Idempotency-Key")?.trim();
    const idemRedisKey = rawIdempotencyKey ? `idempotency:upload:${rawIdempotencyKey}` : null;
    let acquiredIdemLock = false;

    if (idemRedisKey && videoRedis.status === "ready") {
      const cached = await videoRedis.get(idemRedisKey).catch(() => null);
      if (cached && cached !== "__IN_PROGRESS__") {
        const parsed = JSON.parse(cached);
        return res.status(parsed.status || 200).json(parsed.body);
      }
      const locked = await videoRedis.set(idemRedisKey, "__IN_PROGRESS__", "EX", 60, "NX").catch(() => null);
      if (!locked) {
        const retryCached = await videoRedis.get(idemRedisKey).catch(() => null);
        if (retryCached && retryCached !== "__IN_PROGRESS__") {
          const parsed = JSON.parse(retryCached);
          return res.status(parsed.status || 200).json(parsed.body);
        }
        return res.status(409).json({ error: "Request with this Idempotency-Key is already in progress" });
      }
      acquiredIdemLock = true;
    }

    // Attaching a video to a Series always classifies it under SERIES
    const resolvedType: ValidContentType = cleanedSeriesId
      ? "SERIES"
      : normalizeContentType(contentType);
    const cleanedTags = normalizeTags(tags);

    let newVideo;
    try {
      // Save metadata and Outbox Event atomically using Prisma Transaction
      newVideo = await prisma.$transaction(async (tx) => {
        const video = await tx.video.create({
          data: {
            title: title,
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
                  username: req.body.adminUsername || "Staff",
                  email: req.body.adminEmail || req.user?.email || "admin@velorix.io"
                }
              }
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
            }
          }
        });

        return video;
      });
    } catch (txErr) {
      if (acquiredIdemLock && idemRedisKey) {
        await videoRedis.del(idemRedisKey).catch(() => {});
      }
      throw txErr;
    }

    const responseBody = { message: "video Upload successfully", video: newVideo };
    if (idemRedisKey && videoRedis.status === "ready") {
      await videoRedis
        .set(idemRedisKey, JSON.stringify({ status: 200, body: responseBody }), "EX", 86400)
        .catch(() => {});
    }

    await invalidateVideoCache();
    res.status(200).json(responseBody);
  } catch (error: any) {
    console.error("Upload Error:", error);

    if (error.code === 'P2002') {
        return res.status(409).json({ error: "This file has already been uploaded." });
    }
    res.status(500).json({ error: "Internal Server Error" });
  }
};

// Delete Video
export const deleteVideo = async (req: Request, res: Response): Promise<any> => {
  try {
    const id = req.params.id as string;
    const userId = req.user?.id;
    const role = req.user?.role;

    // Find video to get the filename and author
    const video = await prisma.video.findUnique({ where: { id } });
    if (!video) return res.status(404).json({ error: "Video not found" });

    // Enforce ownership: Superadmin can delete any video, Admin can delete their own uploaded video
    if (role !== "superadmin" && video.authorId !== userId) {
      return res.status(403).json({ error: "Permission Denied. You can only delete videos you uploaded." });
    }

    // Delete file from local storage if existing
    const filePath = path.join(process.cwd(), "uploads/videos", video.filename);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }

    // Delete from Database and create Outbox Event atomically
    await prisma.$transaction(async (tx) => {
      await tx.video.delete({ where: { id } });

      await tx.outboxEvent.create({
        data: {
          aggregateId: video.id,
          eventType: "VIDEO_DELETED",
          payload: {
            fileKey: video.filename,
            videoId: video.id,
            thumbnailKey: video.thumbnailUrl ? extractS3Key(video.thumbnailUrl) : null
          }
        }
      });
    });

    await invalidateVideoCache();
    res.status(200).json({ message: "Video Deleted Successfully" });
  } catch (error) {
    console.error("Delete Error:", error);
    res.status(500).json({ error: "Delete Failed" });
  }
};

// Update Video
export const updateVideo = async (req: Request, res: Response): Promise<any> => {
  try {
    const id = req.params.id as string;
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
    } = req.body;

    const existing = await prisma.video.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ error: "Video not found" });
    }

    const cleanedSeriesId = seriesId !== undefined ? (seriesId ? String(seriesId).trim() : null) : existing.seriesId;
    if (cleanedSeriesId) {
      const seriesExists = await prisma.series.findUnique({ where: { id: cleanedSeriesId } });
      if (!seriesExists) {
        return res.status(404).json({ error: "Selected Web Series was not found" });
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
            updatedAt: video.updatedAt
          }
        }
      });

      return video;
    });

    await invalidateVideoCache();
    res.status(200).json({ 
      message: "Video updated successfully", 
      updatedVideo 
    });
  } catch (error) {
    console.error("Update Error:", error);
    res.status(500).json({ error: "Update failed" });
  }
};

export const getVideos = async (req: Request, res: Response): Promise<any> => {
  try {
    const adminId = req.user?.id;
    const role = req.user?.role;
    const isStaff = isStaffCaller(req);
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
    } = req.query;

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

    const payload =
      enforcePublished && !isStaff
        ? await withVideoReadCache(
            `list:p${p}:l${l}:s${String(search)}:c${String(categoryId || "")}:t${String(contentType || "")}:sr${String(seriesId || "")}:f${String(featured || "")}:o${String(sort || "")}`,
            20,
            runQuery
          )
        : await runQuery();

    res.json(payload);
  } catch (error) {
    res.status(500).json({ error: "failed to fetch videos" });
  }
};

export const getVideoById = async (req: Request, res: Response): Promise<any> => {
  try {
    const id = req.params.id as string;
    const isStaff = isStaffCaller(req);
    const enforcePublished = !isStaff || req.query.publishedOnly === "true";

    const fetchDetail = async () => {
      const liveWhere = buildLiveVisibilityWhere();
      const found = await prisma.video.findUnique({
        where: { id },
        include: {
          author: { select: { username: true } },
          series: {
            include: {
              episodes: {
                ...(enforcePublished ? { where: liveWhere } : {}),
                orderBy: [
                  { seasonNumber: "asc" },
                  { episodeNumber: "asc" },
                  { createdAt: "asc" },
                ],
              },
            },
          },
        },
      });
      return found ? sanitizeVideoForCaller(found, isStaff) : null;
    };

    const video =
      enforcePublished && !isStaff
        ? await withVideoReadCache(`detail:${id}`, 20, fetchDetail)
        : await fetchDetail();

    if (!video) {
      return res.status(404).json({ error: "Video not found" });
    }

    if (enforcePublished && (!isRecordLive(video) || (video.series && !isRecordLive(video.series)))) {
      return res.status(404).json({ error: "Title is currently unavailable or outside its release window" });
    }

    res.json({ video });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch video" });
  }
};

export const incrementViewCount = async (req: Request, res: Response): Promise<any> => {
  try {
    const id = req.params.id as string;
    const viewerKey = String(
      req.body?.profileId ||
        (req.user as any)?.activeProfileId ||
        req.user?.id ||
        req.header("x-profile-id") ||
        req.ip ||
        "anonymous"
    );
    const redisResult = await recordViewInRedis(id, viewerKey);
    if (redisResult !== null) {
      return res.json({
        success: true,
        id,
        views: redisResult.views,
        buffered: true,
        deduplicated: redisResult.deduplicated,
      });
    }

    const updated = await prisma.video.update({
      where: { id },
      data: { views: { increment: 1 } },
      select: { id: true, views: true },
    });
    res.json({ success: true, id: updated.id, views: updated.views });
  } catch (error: any) {
    if (error?.code === "P2025") {
      return res.status(404).json({ error: "Video not found" });
    }
    res.status(500).json({ error: "Failed to increment view count" });
  }
};

export const retryTranscode = async (req: Request, res: Response): Promise<any> => {
  try {
    const id = req.params.id as string;
    const video = await prisma.video.findUnique({ where: { id } });
    if (!video) {
      return res.status(404).json({ error: "Video not found" });
    }

    const updated = await prisma.$transaction(async (tx) => {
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

    res.json({ success: true, message: "Transcode job re-queued via Outbox", video: updated });
  } catch (error) {
    console.error("Retry Transcode Error:", error);
    res.status(500).json({ error: "Failed to retry transcoding job" });
  }
};

export const addVideoSubtitle = async (req: Request, res: Response): Promise<any> => {
  try {
    const id = req.params.id as string;
    const { fileKey, language, label } = req.body;
    if (!fileKey || !language) {
      return res.status(400).json({ error: "fileKey and language are required" });
    }

    const video = await prisma.video.findUnique({ where: { id } });
    if (!video) {
      return res.status(404).json({ error: "Video not found" });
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
    res.json({ success: true, video: updated, externalSubtitles: nextSubs });
  } catch (error) {
    console.error("Add Subtitle Error:", error);
    res.status(500).json({ error: "Failed to add subtitle track" });
  }
};

export const deleteVideoSubtitle = async (req: Request, res: Response): Promise<any> => {
  try {
    const id = req.params.id as string;
    const language = decodeURIComponent(req.params.language as string).trim();
    const video = await prisma.video.findUnique({ where: { id } });
    if (!video) {
      return res.status(404).json({ error: "Video not found" });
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
    res.json({ success: true, video: updated, externalSubtitles: nextSubs });
  } catch (error) {
    console.error("Delete Subtitle Error:", error);
    res.status(500).json({ error: "Failed to delete subtitle track" });
  }
};


const redisSub = new Redis({
  host: process.env.REDIS_HOST || "localhost",
  port: parseInt(process.env.REDIS_PORT || "6379", 10),
});
redisSub.on("error", (err: Error) => {
  console.warn("⚠️ Video Service SSE Redis sub warning:", err.message);
});
let redisSubInitialized = false;

/**
 * Real-Time Transcoding Progress Stream (Server-Sent Events)
 */
export const streamTranscodeProgress = async (req: Request, res: Response): Promise<void> => {
  const videoId = String(req.params.videoId || "");

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  res.write(`data: ${JSON.stringify({ videoId, status: "CONNECTED", percent: 0 })}\n\n`);

  // Check current DB state immediately in case transcoding already finished or failed before SSE opened
  try {
    const existing = await prisma.video.findUnique({
      where: { id: videoId },
      select: { status: true, maxResolution: true },
    });
    if (existing?.status === "READY") {
      res.write(`data: ${JSON.stringify({ videoId, status: "COMPLETED", percent: 100, resolution: existing.maxResolution || "1080p" })}\n\n`);
      res.end();
      return;
    }
    if (existing?.status === "FAILED") {
      res.write(`data: ${JSON.stringify({ videoId, status: "FAILED", percent: 0 })}\n\n`);
      res.end();
      return;
    }

    if (videoRedis.status === "ready") {
      const cached = await videoRedis.get(`transcode:progress:${videoId}`);
      if (cached) {
        res.write(`data: ${cached}\n\n`);
      }
    }
  } catch {}

  const keepAlive = setInterval(() => {
    res.write(": keepalive\n\n");
  }, 15000);

  const onMessage = (channel: string, message: string) => {
    if (channel === "transcode-progress") {
      try {
        const data = JSON.parse(message);
        if (data.videoId === videoId) {
          res.write(`data: ${message}\n\n`);
          if (data.status === "COMPLETED" || data.status === "FAILED") {
            clearInterval(keepAlive);
            redisSub.removeListener("message", onMessage);
            res.end();
          }
        }
      } catch (err) {}
    }
  };

  if (!redisSubInitialized) {
    redisSubInitialized = true;
    redisSub.subscribe("transcode-progress").catch(() => {
      redisSubInitialized = false;
    });
  }
  redisSub.on("message", onMessage);

  req.on("close", () => {
    clearInterval(keepAlive);
    redisSub.removeListener("message", onMessage);
  });
};

const KIDS_ALLOWED_RATINGS = new Set(["U", "U/A 7+", "U/A 13+"]);

const isCallerKidsRestricted = async (req: Request): Promise<boolean> => {
  const userId = req.user?.id;
  if (!userId) return true;

  const requestedProfileId = String(
    req.headers["x-profile-id"] || req.query.profileId || ""
  ).trim();

  let profiles: Array<{ _id?: string; id?: string; isKids?: boolean }> = [];

  try {
    if (videoRedis.status === "ready") {
      const cached = await videoRedis.get(`user:me:${userId}`);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed?.profiles)) {
          profiles = parsed.profiles;
        }
      }
    }
  } catch {}

  if (profiles.length === 0) {
    try {
      const authHeader = req.headers.authorization;
      const cookieHeader = req.headers.cookie;
      const meRes = await fetch(`${env.USER_AUTH_SERVICE_URL}/me`, {
        headers: {
          ...(authHeader ? { Authorization: authHeader } : {}),
          ...(cookieHeader ? { Cookie: cookieHeader } : {}),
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

  if (profiles.length === 0) return false;

  if (requestedProfileId) {
    const matched = profiles.find(
      (p) => String(p._id || p.id || "") === requestedProfileId
    );
    if (matched) return Boolean(matched.isKids);
  }

  return profiles.every((p) => Boolean(p.isKids));
};

/**
 * AES-128 HLS Encryption Key Retrieval for Authenticated HLS Playback
 */
export const getHlsDecryptionKey = async (req: Request, res: Response): Promise<any> => {
  try {
    if (!req.user) {
      return res.status(401).send("Authentication required");
    }

    const keySecret = env.HLS_DRM_SECRET;
    const videoId = req.params.videoId as string;
    const video = await prisma.video.findUnique({ where: { id: videoId } });
    if (!video) return res.status(404).send("Video not found");

    const isStaff = req.user.role === "admin" || req.user.role === "superadmin";
    if (!isStaff) {
      if (video.adminDeletedAt || video.status !== "READY" || !isRecordLive(video)) {
        return res.status(403).send("Video is not currently published for streaming");
      }

      const kidsRestricted = await isCallerKidsRestricted(req);
      if (kidsRestricted && !KIDS_ALLOWED_RATINGS.has(video.maturityRating || "U/A 13+")) {
        return res.status(403).send("Content restricted under Kids Safe Mode");
      }
    }

    const keyBuffer = crypto.createHmac("sha256", keySecret).update(videoId).digest().subarray(0, 16);

    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Cache-Control", "no-store, private");
    res.send(keyBuffer);
  } catch (err: any) {
    console.error("AES-128 HLS Key Retrieval Error:", err.message);
    res.status(500).send("Error fetching decryption key");
  }
};
