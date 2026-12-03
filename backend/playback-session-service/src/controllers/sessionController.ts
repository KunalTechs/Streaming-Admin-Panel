import { Request, Response } from "express";
import { Redis } from "ioredis";
import jwt from "jsonwebtoken";
import { v4 as uuidv4 } from "uuid";

const redis = new Redis({
  host: process.env.REDIS_HOST || "localhost",
  port: parseInt(process.env.REDIS_PORT || "6379", 10),
});

redis.on("connect", () => console.log("✅ Playback Session Service connected to Redis"));

const MAX_CONCURRENT_SCREENS = parseInt(process.env.MAX_CONCURRENT_SCREENS || "2", 10);
const TTL_SECONDS = 15; // Heartbeat key expires in 15 seconds if client stops pinging

const getUserId = (req: Request): string => {
  if (req.body?.userId) return req.body.userId;
  const token = req.cookies?.user_jwt || req.headers.authorization?.split(" ")[1];
  if (token) {
    try {
      const decoded = jwt.decode(token) as any;
      if (decoded && (decoded.id || decoded._id)) {
        return decoded.id || decoded._id;
      }
    } catch (e) {}
  }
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

    // 2. Refresh session key with 15-second TTL
    await redis.set(sessionKey, JSON.stringify({ videoId: videoId || 'unknown', timestamp: Date.now() }), "EX", TTL_SECONDS);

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
      process.env.USER_JWT_SECRET || "user_jwt_secret_key_84920482_consumer_isolated",
      { expiresIn: "4h" }
    );

    return res.status(200).json({ success: true, streamToken });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: "Failed to generate stream token" });
  }
};
