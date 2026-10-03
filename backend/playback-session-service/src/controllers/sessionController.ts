import { Request, Response } from "express";
import { Redis } from "ioredis";
import jwt from "jsonwebtoken";

const redis = new Redis({
  host: process.env.REDIS_HOST || "localhost",
  port: parseInt(process.env.REDIS_PORT || "6379", 10),
});

redis.on("connect", () => console.log("✅ Playback Session Service connected to Redis"));

const MAX_CONCURRENT_SCREENS = parseInt(process.env.MAX_CONCURRENT_SCREENS || "2", 10);
const TTL_SECONDS = 15; // Heartbeat key expires in 15 seconds if client stops pinging

export const heartbeat = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    const { userId, videoId, sessionId } = req.body;
    if (!userId || !videoId || !sessionId) {
      return res.status(400).json({ error: "userId, videoId, and sessionId are required" });
    }

    const sessionKey = `active_screen:${userId}:${sessionId}`;
    const pattern = `active_screen:${userId}:*`;

    // 1. Get all active sessions for this user
    const activeKeys = await redis.keys(pattern);

    // If current session is already active or user has available screen slots
    if (!activeKeys.includes(sessionKey) && activeKeys.length >= MAX_CONCURRENT_SCREENS) {
      return res.status(429).json({
        error: "Screen limit reached",
        message: `Maximum allowed active screens (${MAX_CONCURRENT_SCREENS}) reached for your account. Please pause playback on another device.`,
        activeScreens: activeKeys.length,
        maxScreens: MAX_CONCURRENT_SCREENS,
      });
    }

    // 2. Set/refresh session key with 15-second TTL
    await redis.set(sessionKey, JSON.stringify({ videoId, timestamp: Date.now() }), "EX", TTL_SECONDS);

    return res.status(200).json({
      success: true,
      sessionId,
      activeScreens: activeKeys.includes(sessionKey) ? activeKeys.length : activeKeys.length + 1,
      maxScreens: MAX_CONCURRENT_SCREENS,
    });
  } catch (err: any) {
    console.error("Session Heartbeat Error:", err);
    return res.status(500).json({ error: "Failed to process session heartbeat" });
  }
};

export const endSession = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    const { userId, sessionId } = req.body;
    if (!userId || !sessionId) {
      return res.status(400).json({ error: "userId and sessionId are required" });
    }

    const sessionKey = `active_screen:${userId}:${sessionId}`;
    await redis.del(sessionKey);

    return res.status(200).json({ success: true, message: "Playback session ended" });
  } catch (err: any) {
    return res.status(500).json({ error: "Failed to end session" });
  }
};

export const generateStreamToken = async (req: Request, res: Response): Promise<Response | void> => {
  try {
    const { videoId, userId } = req.body;
    if (!videoId || !userId) {
      return res.status(400).json({ error: "videoId and userId are required" });
    }

    const streamToken = jwt.sign(
      { videoId, userId, timestamp: Date.now() },
      process.env.USER_JWT_SECRET || "user_jwt_secret_key_84920482_consumer_isolated",
      { expiresIn: "4h" }
    );

    return res.status(200).json({ success: true, streamToken });
  } catch (err: any) {
    return res.status(500).json({ error: "Failed to generate stream token" });
  }
};
