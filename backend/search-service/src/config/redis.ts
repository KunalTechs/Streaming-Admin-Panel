import { createClient } from "redis";
import "dotenv/config";

export const redisClient = createClient({
    url: process.env.REDIS_URL || "redis://localhost:6379",
});

redisClient.on("error", (err: Error) => console.log("❌ Redis Search Service Error:", err.message));
redisClient.on("connect", () => console.log("Connected to Redis for Search Service..."));

export const connectRedis = async (): Promise<void> => {
    try {
        if (!redisClient.isOpen) {
            await redisClient.connect();
            console.log("✅ Redis connected for Search Service");
        }
    } catch (error) {
        console.error("Redis Connection Failed:", error);
    }
};

const SEARCH_VERSION_KEY = "search:cache:version";
let localVersionCache: { value: string; expiresAt: number } | null = null;

export const getSearchCacheVersion = async (): Promise<string> => {
    const now = Date.now();
    if (localVersionCache && localVersionCache.expiresAt > now) {
        return localVersionCache.value;
    }

    try {
        if (redisClient && redisClient.isOpen) {
            const ver = (await redisClient.get(SEARCH_VERSION_KEY)) || "1";
            localVersionCache = { value: ver, expiresAt: now + 2000 };
            return ver;
        }
    } catch {
        // Fallback to version 1 if Redis read fails
    }

    return localVersionCache?.value || "1";
};

export const bumpSearchCacheVersion = async (): Promise<void> => {
    localVersionCache = null;
    try {
        if (redisClient && redisClient.isOpen) {
            const nextVer = await redisClient.incr(SEARCH_VERSION_KEY);
            localVersionCache = { value: String(nextVer), expiresAt: Date.now() + 2000 };
        }
    } catch (error) {
        console.error("Redis Search Version Bump Error:", error);
    }
};
