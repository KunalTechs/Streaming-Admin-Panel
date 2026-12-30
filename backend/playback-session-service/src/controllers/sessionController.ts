import { Request, Response } from "express";
import { Redis } from "ioredis";
import jwt from "jsonwebtoken";
import { v4 as uuidv4 } from "uuid";
import { env } from "../config/env.js";

const redis = new Redis({
  host: process.env.REDIS_HOST || "localhost",
  port: parseInt(process.env.REDIS_PORT || "6379", 10),
});

redis.on("connect", () => console.log("✅ Playback Session Service connected to Redis"));

const MAX_CONCURRENT_SCREENS = parseInt(process.env.MAX_CONCURRENT_SCREENS || "2", 10);
const TTL_SECONDS = 15; // Heartbeat key expires in 15 seconds if client stops pinging

const getUserId = (req: Request): string => {
  const bearer = req.headers.authorization?.startsWith("Bearer ")
    ? req.headers.authorization.split(" ")[1]
    : undefined;
  const token = bearer || req.cookies?.user_jwt;
  if (token) {
    try {
      const decoded = jwt.verify(token, env.USER_JWT_SECRET) as any;
      if (decoded && (decoded.id || decoded._id)) {
        return String(decoded.id || decoded._id);
      }
    } catch (e) {}
  }
  if (req.body?.userId) return String(req.body.userId);
  return "guest_user";
};

export const startSession = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    const { videoId } = req.body;
    if (!videoId) {
      return res.status(400).json({ success: false, error: "videoId is required" });
    }

    const userId = getUserId(req);
    const pattern = `active_screen:${userId}:*`;
    const activeKeys = await redis.keys(pattern);

    if (activeKeys.length >= MAX_CONCURRENT_SCREENS) {
      return res.status(429).json({
        success: false,
        error: `Active Screen Limit Exceeded (${activeKeys.length}/${MAX_CONCURRENT_SCREENS}). Please pause playback on another screen to watch here.`,
        activeCount: activeKeys.length,
        maxAllowed: MAX_CONCURRENT_SCREENS,
      });
    }

    const sessionId = uuidv4();
    const sessionKey = `active_screen:${userId}:${sessionId}`;
    await redis.set(sessionKey, JSON.stringify({ videoId, timestamp: Date.now() }), "EX", TTL_SECONDS);

    return res.status(200).json({
      success: true,
      sessionId,
      activeCount: activeKeys.length + 1,
      maxAllowed: MAX_CONCURRENT_SCREENS,
    });
  } catch (err: any) {
    console.error("Start Session Error:", err);
    return res.status(500).json({ success: false, error: "Failed to start playback session" });
  }
};

export const heartbeat = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    const { videoId, sessionId } = req.body;
    const userId = getUserId(req);

    if (!sessionId) {
      return res.status(400).json({ success: false, error: "sessionId is required" });
    }

    const sessionKey = `active_screen:${userId}:${sessionId}`;
    const pattern = `active_screen:${userId}:*`;

    // 1. Get all active sessions for this user
    const activeKeys = await redis.keys(pattern);

    // If current session is already active or user has available screen slots
    if (!activeKeys.includes(sessionKey) && activeKeys.length >= MAX_CONCURRENT_SCREENS) {
      return res.status(429).json({
        success: false,
        error: "Screen limit reached",
        message: `Maximum allowed active screens (${MAX_CONCURRENT_SCREENS}) reached for your account. Please pause playback on another device.`,
        activeCount: activeKeys.length,
        maxAllowed: MAX_CONCURRENT_SCREENS,
      });
    }

    let resolvedVideoId = videoId ? String(videoId) : "";
    if (!resolvedVideoId) {
      const existingRaw = await redis.get(sessionKey);
      if (existingRaw) {
        try {
          resolvedVideoId = JSON.parse(existingRaw)?.videoId || "";
        } catch {}
      }
    }

    // 2. Refresh session key with 15-second TTL while preserving videoId
    await redis.set(
      sessionKey,
      JSON.stringify({ videoId: resolvedVideoId || "unknown", timestamp: Date.now() }),
      "EX",
      TTL_SECONDS
    );

    return res.status(200).json({
      success: true,
      sessionId,
      activeCount: activeKeys.includes(sessionKey) ? activeKeys.length : activeKeys.length + 1,
      maxAllowed: MAX_CONCURRENT_SCREENS,
    });
  } catch (err: any) {
    console.error("Session Heartbeat Error:", err);
    return res.status(500).json({ success: false, error: "Failed to process session heartbeat" });
  }
};

export const endSession = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    const { sessionId } = req.body;
    const userId = getUserId(req);

    if (!sessionId) {
      return res.status(400).json({ success: false, error: "sessionId is required" });
    }

    const sessionKey = `active_screen:${userId}:${sessionId}`;
    await redis.del(sessionKey);

    return res.status(200).json({ success: true, message: "Playback session ended" });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: "Failed to end session" });
  }
};

export const generateStreamToken = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    const { videoId } = req.body;
    const userId = getUserId(req);

    if (!videoId) {
      return res.status(400).json({ success: false, error: "videoId is required" });
    }

    const streamToken = jwt.sign(
      { videoId, userId, timestamp: Date.now() },
      env.USER_JWT_SECRET,
      { expiresIn: "4h" }
    );

    return res.status(200).json({ success: true, streamToken });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: "Failed to generate stream token" });
  }
};

const verifyAdminRole = (req: Request, res: Response): boolean => {
  const token = req.cookies?.jwt || req.cookies?.token || req.headers.authorization?.split(" ")[1];
  if (!token) {
    res.status(401).json({ success: false, error: "Admin authorization token required" });
    return false;
  }
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as any;
    if (!decoded || (decoded.role !== "admin" && decoded.role !== "superadmin")) {
      res.status(403).json({ success: false, error: "Admin or Superadmin role required" });
      return false;
    }
    return true;
  } catch {
    res.status(403).json({ success: false, error: "Invalid or expired admin token" });
    return false;
  }
};

export const listActiveSessionsAdmin = async (req: Request, res: Response): Promise<Response | void> => {
  if (!verifyAdminRole(req, res)) return;
  try {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    const keys = await redis.keys("active_screen:*:*");
    const sessions: {
      userId: string;
      sessionId: string;
      videoId: string;
      lastHeartbeatAt: number;
      ttlSeconds: number;
    }[] = [];

    for (const key of keys) {
      const parts = key.split(":");
      const userId = parts[1] || "unknown";
      const sessionId = parts.slice(2).join(":");
      const [rawVal, ttl] = await Promise.all([redis.get(key), redis.ttl(key)]);
      let videoId = "unknown";
      let lastHeartbeatAt = Date.now();
      if (rawVal) {
        try {
          const parsed = JSON.parse(rawVal);
          videoId = parsed.videoId || "unknown";
          lastHeartbeatAt = Number(parsed.timestamp) || Date.now();
        } catch {}
      }
      sessions.push({
        userId,
        sessionId,
        videoId,
        lastHeartbeatAt,
        ttlSeconds: ttl > 0 ? ttl : 0,
      });
    }

    sessions.sort((a, b) => b.lastHeartbeatAt - a.lastHeartbeatAt);

    return res.status(200).json({
      success: true,
      totalActiveStreams: sessions.length,
      maxConcurrentPerAccount: MAX_CONCURRENT_SCREENS,
      sessions,
    });
  } catch (err: any) {
    console.error("Admin List Active Sessions Error:", err);
    return res.status(500).json({ success: false, error: "Failed to fetch active playback sessions" });
  }
};

export const forceTerminateSessionAdmin = async (req: Request, res: Response): Promise<Response | void> => {
  if (!verifyAdminRole(req, res)) return;
  try {
    const userId = Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId;
    const sessionId = Array.isArray(req.params.sessionId) ? req.params.sessionId[0] : req.params.sessionId;
    if (!userId || !sessionId) {
      return res.status(400).json({ success: false, error: "userId and sessionId are required" });
    }
    await redis.del(`active_screen:${userId}:${sessionId}`);
    return res.status(200).json({ success: true, message: "Playback session terminated" });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: "Failed to terminate session" });
  }
};
