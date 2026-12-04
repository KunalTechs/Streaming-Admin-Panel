import { Request, Response } from "express";
import { redis } from "../config/redis.js";
import { producer } from "../config/kafka.js";
import { dbPool } from "../config/db.js";
import { RowDataPacket } from "mysql2";

export interface ProgressTrackRequestBody {
    userId: string;
    videoId: string;
    seconds: number;
    durationSeconds?: number;
}

interface ContinueWatchingRow extends RowDataPacket {
    video_id: string;
    progress_seconds: number;
    duration_seconds: number;
    updated_at: Date;
}

interface CountStatRow extends RowDataPacket {
    total: number;
    uniqueCount: number;
}

interface EmojiCountRow extends RowDataPacket {
    emoji_key: string;
    count: number;
}

interface TopWatchlistRow extends RowDataPacket {
    video_id: string;
    title: string | null;
    saves: number;
}

const POSITIVE_REACTIONS = new Set(["fire", "heart", "mindblown", "laugh", "clap"]);
const NEGATIVE_REACTIONS = new Set(["sad", "meh", "thumbsdown"]);

export const trackProgress = async (req: Request<{}, {}, ProgressTrackRequestBody>, res: Response): Promise<Response | void> => {
    try {
        const { userId, videoId, seconds, durationSeconds } = req.body;
        if (!userId || !videoId || seconds === undefined) {
            return res.status(400).json({ error: "userId, videoId, and seconds are required" });
        }

        const safeSeconds = Math.max(0, Math.round(Number(seconds) || 0));
        const safeDuration = Math.max(0, Math.round(Number(durationSeconds) || 0));
        const redisKey = `user:${userId}:resume:${videoId}`;
        const ttlSeconds = 2592000; // 30 days TTL

        // 1. Fast sub-1ms write to Redis
        await redis.set(redisKey, safeSeconds.toString(), "EX", ttlSeconds);

        // 2. Persist immediately to MySQL video_progress so Continue Watching stays in sync
        dbPool
            .query(
                `INSERT INTO video_progress (user_id, video_id, progress_seconds, duration_seconds)
                 VALUES (?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE
                    progress_seconds = VALUES(progress_seconds),
                    duration_seconds = GREATEST(duration_seconds, VALUES(duration_seconds)),
                    updated_at = NOW()`,
                [userId, videoId, safeSeconds, safeDuration]
            )
            .catch((err: Error) => console.warn("MySQL progress upsert error:", err.message));

        // 3. Fire lightweight async Kafka heartbeat event
        producer.send({
            topic: "playback-heartbeats",
            messages: [{
                key: `${userId}:${videoId}`,
                value: JSON.stringify({
                    userId,
                    videoId,
                    seconds: safeSeconds,
                    durationSeconds: safeDuration,
                    timestamp: Date.now(),
                })
            }]
        }).catch((err: Error) => console.error("Kafka Heartbeat Producer Error:", err.message));

        return res.status(200).json({ success: true, message: "Progress saved" });
    } catch (error) {
        console.error("Track Progress Error:", error);
        return res.status(500).json({ error: "Failed to track progress" });
    }
};

export const getResumeProgress = async (req: Request, res: Response): Promise<Response | void> => {
    try {
        const { userId, videoId } = req.params;
        if (!userId || !videoId) {
            return res.status(400).json({ error: "userId and videoId are required" });
        }

        const redisKey = `user:${userId}:resume:${videoId}`;

        // 1. Try Redis first
        const cachedSeconds = await redis.get(redisKey);
        if (cachedSeconds !== null) {
            return res.status(200).json({ source: "redis", seconds: parseInt(cachedSeconds, 10) });
        }

        // 2. Fallback to MySQL DB
        const [rows] = await dbPool.query<RowDataPacket[]>(
            "SELECT progress_seconds FROM video_progress WHERE user_id = ? AND video_id = ?",
            [userId, videoId]
        );

        if (rows.length > 0) {
            const dbSeconds = rows[0].progress_seconds;
            await redis.set(redisKey, dbSeconds.toString(), "EX", 2592000);
            return res.status(200).json({ source: "mysql", seconds: dbSeconds });
        }

        return res.status(200).json({ source: "none", seconds: 0 });
    } catch (error) {
        console.error("Get Resume Progress Error:", error);
        return res.status(500).json({ error: "Failed to fetch progress" });
    }
};

export const getContinueWatching = async (req: Request, res: Response): Promise<Response | void> => {
    try {
        const rawUserId = req.params.userId;
        const userId = Array.isArray(rawUserId) ? rawUserId[0] : rawUserId;
        if (!userId) {
            return res.status(400).json({ success: false, error: "userId is required" });
        }

        const [rows] = await dbPool.query<ContinueWatchingRow[]>(
            `SELECT video_id, progress_seconds, duration_seconds, updated_at
             FROM video_progress
             WHERE user_id = ? AND progress_seconds >= 5
             ORDER BY updated_at DESC
             LIMIT 20`,
            [userId]
        );

        const items = rows
            .filter((row) => {
                const dur = Number(row.duration_seconds) || 0;
                const prog = Number(row.progress_seconds) || 0;
                // Exclude completed titles (>=95% watched)
                return dur <= 0 || prog / dur < 0.95;
            })
            .map((row) => {
                const progressSeconds = Number(row.progress_seconds) || 0;
                const durationSeconds = Number(row.duration_seconds) || 0;
                const progressPercent =
                    durationSeconds > 0
                        ? Math.min(99, Math.max(2, Math.round((progressSeconds / durationSeconds) * 100)))
                        : 0;
                return {
                    videoId: row.video_id,
                    progressSeconds,
                    durationSeconds,
                    progressPercent,
                    updatedAt: row.updated_at,
                };
            });

        return res.status(200).json({ success: true, items });
    } catch (error) {
        console.error("Continue Watching Error:", error);
        return res.status(500).json({ success: false, error: "Failed to fetch continue watching list" });
    }
};

export const getEngagementAnalytics = async (_req: Request, res: Response): Promise<Response | void> => {
    try {
        const [
            [watchlistStatsRows],
            [progressStatsRows],
            [emojiRows],
            [topWatchlistedRows],
        ] = await Promise.all([
            dbPool.query<CountStatRow[]>(
                "SELECT COUNT(*) AS total, COUNT(DISTINCT profile_id) AS uniqueCount FROM user_watchlist"
            ),
            dbPool.query<CountStatRow[]>(
                "SELECT COUNT(*) AS total, COUNT(DISTINCT user_id) AS uniqueCount FROM video_progress WHERE progress_seconds >= 5"
            ),
            dbPool.query<EmojiCountRow[]>(
                "SELECT emoji_key, COUNT(*) AS count FROM video_reactions GROUP BY emoji_key"
            ),
            dbPool.query<TopWatchlistRow[]>(
                `SELECT video_id, MAX(title) AS title, COUNT(*) AS saves
                 FROM user_watchlist
                 GROUP BY video_id
                 ORDER BY saves DESC
                 LIMIT 10`
            ),
        ]);

        const watchlistStats = watchlistStatsRows[0] || { total: 0, uniqueCount: 0 };
        const progressStats = progressStatsRows[0] || { total: 0, uniqueCount: 0 };

        const emojiBreakdown: Record<string, number> = {};
        let totalReactions = 0;
        let positiveReactions = 0;
        let negativeReactions = 0;

        for (const row of emojiRows) {
            const cnt = Number(row.count) || 0;
            emojiBreakdown[row.emoji_key] = cnt;
            totalReactions += cnt;
            if (POSITIVE_REACTIONS.has(row.emoji_key)) positiveReactions += cnt;
            if (NEGATIVE_REACTIONS.has(row.emoji_key)) negativeReactions += cnt;
        }

        const overallMatchPercent =
            totalReactions > 0 ? Math.round((positiveReactions / totalReactions) * 100) : null;

        return res.status(200).json({
            success: true,
            watchlist: {
                totalSaves: Number(watchlistStats.total) || 0,
                uniqueProfiles: Number(watchlistStats.uniqueCount) || 0,
                topWatchlisted: topWatchlistedRows.map((r) => ({
                    videoId: r.video_id,
                    title: r.title || "Untitled",
                    saves: Number(r.saves) || 0,
                })),
            },
            progress: {
                activeProgressRecords: Number(progressStats.total) || 0,
                uniqueWatchers: Number(progressStats.uniqueCount) || 0,
            },
            reactions: {
                totalReactions,
                positiveReactions,
                negativeReactions,
                overallMatchPercent,
                emojiBreakdown,
            },
        });
    } catch (error) {
        console.error("Engagement Analytics Error:", error);
        return res.status(500).json({ success: false, error: "Failed to load engagement analytics" });
    }
};
