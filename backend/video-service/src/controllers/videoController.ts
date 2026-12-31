import { NextFunction, Request, Response } from "express";
import { Redis } from "ioredis";
import prisma from "../config/prisma.js";
import { videoRedis } from "../config/redis.js";
import { isStaffCaller } from "../utils/sanitizeVideo.js";
import { logger } from "../utils/logger.js";
import {
  addVideoSubtitleService,
  deleteVideoService,
  deleteVideoSubtitleService,
  getHlsDecryptionKeyService,
  getVideoByIdService,
  getVideosService,
  incrementViewCountService,
  retryTranscodeService,
  updateVideoService,
  uploadVideoService,
} from "../services/video.service.js";

export const uploadVideo = async (req: Request, res: Response, next: NextFunction): Promise<any> => {
  try {
    const result = await uploadVideoService({
      body: req.body,
      callerId: req.user?.id || req.body?.adminId,
      userEmail: req.user?.email,
      idempotencyKey: req.header("Idempotency-Key") ?? undefined,
    });
    return res.status(result.status).json(result.body);
  } catch (error) {
    next(error);
  }
};

export const deleteVideo = async (req: Request, res: Response, next: NextFunction): Promise<any> => {
  try {
    await deleteVideoService(req.params.id as string, req.user?.id, req.user?.role);
    return res.status(200).json({ message: "Video Deleted Successfully" });
  } catch (error) {
    next(error);
  }
};

export const updateVideo = async (req: Request, res: Response, next: NextFunction): Promise<any> => {
  try {
    const updatedVideo = await updateVideoService(req.params.id as string, req.body);
    return res.status(200).json({
      message: "Video updated successfully",
      updatedVideo,
    });
  } catch (error) {
    next(error);
  }
};

export const getVideos = async (req: Request, res: Response, next: NextFunction): Promise<any> => {
  try {
    const payload = await getVideosService({
      adminId: req.user?.id,
      role: req.user?.role,
      isStaff: isStaffCaller(req),
      query: req.query as Record<string, any>,
    });
    return res.json(payload);
  } catch (error) {
    next(error);
  }
};

export const getVideoById = async (req: Request, res: Response, next: NextFunction): Promise<any> => {
  try {
    const video = await getVideoByIdService(
      req.params.id as string,
      isStaffCaller(req),
      req.query.preview === "true"
    );
    return res.json({ video });
  } catch (error) {
    next(error);
  }
};

export const incrementViewCount = async (req: Request, res: Response, next: NextFunction): Promise<any> => {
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
    const result = await incrementViewCountService(id, viewerKey);
    return res.json(result);
  } catch (error) {
    next(error);
  }
};

export const retryTranscode = async (req: Request, res: Response, next: NextFunction): Promise<any> => {
  try {
    const updated = await retryTranscodeService(req.params.id as string);
    return res.json({ success: true, message: "Transcode job re-queued via Outbox", video: updated });
  } catch (error) {
    next(error);
  }
};

export const addVideoSubtitle = async (req: Request, res: Response, next: NextFunction): Promise<any> => {
  try {
    const result = await addVideoSubtitleService(req.params.id as string, req.body);
    return res.json(result);
  } catch (error) {
    next(error);
  }
};

export const deleteVideoSubtitle = async (req: Request, res: Response, next: NextFunction): Promise<any> => {
  try {
    const result = await deleteVideoSubtitleService(
      req.params.id as string,
      req.params.language as string
    );
    return res.json(result);
  } catch (error) {
    next(error);
  }
};

const redisSub = new Redis({
  host: process.env.REDIS_HOST || "localhost",
  port: parseInt(process.env.REDIS_PORT || "6379", 10),
});
redisSub.on("error", (err: Error) => {
  logger.warn({ err: err.message }, "Video Service SSE Redis sub warning");
});
let redisSubInitialized = false;

export const streamTranscodeProgress = async (req: Request, res: Response): Promise<void> => {
  const videoId = String(req.params.videoId || "");

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  res.write(`data: ${JSON.stringify({ videoId, status: "CONNECTED", percent: 0 })}\n\n`);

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
      } catch {}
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

export const getHlsDecryptionKey = async (req: Request, res: Response, next: NextFunction): Promise<any> => {
  try {
    const keyBuffer = await getHlsDecryptionKeyService({
      videoId: req.params.videoId as string,
      user: req.user,
      profileIdHeader: String(req.headers["x-profile-id"] || req.query.profileId || ""),
      authorization: req.headers.authorization,
      cookie: req.headers.cookie,
    });
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Cache-Control", "no-store, private");
    return res.send(keyBuffer);
  } catch (error) {
    next(error);
  }
};
