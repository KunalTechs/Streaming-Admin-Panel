import { Request, Response } from "express";
import { redis } from "../config/redis.js";
import { producer } from "../config/kafka.js";
import { dbPool } from "../config/db.js";
import { RowDataPacket } from "mysql2";
import { recordAffinitySignal, recordCompletionBoost } from "./recommendation.controller.js";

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

interface CompletionVideoRow extends RowDataPacket {
    video_id: string;
    startedCount: number;
    reached25Count: number;
    reached50Count: number;
    reached75Count: number;
    completedCount: number;
    avgProgressSeconds: number;
    avgWatchPercent: number | null;
}

interface DailyCountRow extends RowDataPacket {
    day: string;
    count: number;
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

        // 3. Fire lightweight async Kafka heartbeat event + completion/debounced affinity signal
        if (safeDuration > 0 && safeSeconds / safeDuration >= 0.9) {
            recordCompletionBoost(userId, videoId).catch(() => {});
        } else if (safeSeconds >= 5) {
            recordAffinitySignal(userId, videoId, 1, undefined, true).catch(() => {});
        }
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

export const getEngagementAnalytics = async (req: Request, res: Response): Promise<Response | void> => {
    try {
        const days = String(req.query.days) === "30" ? 30 : 7;
        const lookbackDays = days - 1;

        const [
            [watchlistStatsRows],
            [progressStatsRows],
            [emojiRows],
            [topWatchlistedRows],
            [completionRows],
            [progressTrendRows],
            [watchlistTrendRows],
            [reactionTrendRows],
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
            dbPool.query<CompletionVideoRow[]>(
                `SELECT video_id,
                        COUNT(*) AS startedCount,
                        SUM(CASE WHEN duration_seconds > 0 AND (progress_seconds / duration_seconds) >= 0.25 THEN 1 ELSE 0 END) AS reached25Count,
                        SUM(CASE WHEN duration_seconds > 0 AND (progress_seconds / duration_seconds) >= 0.50 THEN 1 ELSE 0 END) AS reached50Count,
                        SUM(CASE WHEN duration_seconds > 0 AND (progress_seconds / duration_seconds) >= 0.75 THEN 1 ELSE 0 END) AS reached75Count,
                        SUM(CASE WHEN duration_seconds > 0 AND (progress_seconds / duration_seconds) >= 0.9 THEN 1 ELSE 0 END) AS completedCount,
                        ROUND(AVG(progress_seconds)) AS avgProgressSeconds,
                        ROUND(AVG(CASE WHEN duration_seconds > 0 THEN LEAST(100, (progress_seconds / duration_seconds) * 100) ELSE NULL END)) AS avgWatchPercent
                 FROM video_progress
                 WHERE progress_seconds >= 5
                 GROUP BY video_id
                 ORDER BY startedCount DESC
                 LIMIT 25`
            ),
            dbPool.query<DailyCountRow[]>(
                `SELECT DATE_FORMAT(updated_at, '%Y-%m-%d') AS day, COUNT(*) AS count
                 FROM video_progress
                 WHERE progress_seconds >= 5 AND updated_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
                 GROUP BY DATE_FORMAT(updated_at, '%Y-%m-%d')`,
                [lookbackDays]
            ),
            dbPool.query<DailyCountRow[]>(
                `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day, COUNT(*) AS count
                 FROM user_watchlist
                 WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
                 GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d')`,
                [lookbackDays]
            ),
            dbPool.query<DailyCountRow[]>(
                `SELECT DATE_FORMAT(updated_at, '%Y-%m-%d') AS day, COUNT(*) AS count
                 FROM video_reactions
                 WHERE updated_at >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
                 GROUP BY DATE_FORMAT(updated_at, '%Y-%m-%d')`,
                [lookbackDays]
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

        let totalStarted = 0;
        let totalReached25 = 0;
        let totalReached50 = 0;
        let totalReached75 = 0;
        let totalCompleted = 0;
        const completionByVideo = completionRows.map((row) => {
            const startedCount = Number(row.startedCount) || 0;
            const reached25Count = Number(row.reached25Count) || 0;
            const reached50Count = Number(row.reached50Count) || 0;
            const reached75Count = Number(row.reached75Count) || 0;
            const completedCount = Number(row.completedCount) || 0;
            totalStarted += startedCount;
            totalReached25 += reached25Count;
            totalReached50 += reached50Count;
            totalReached75 += reached75Count;
            totalCompleted += completedCount;
            return {
                videoId: row.video_id,
                startedCount,
                completedCount,
                completionRatePercent: startedCount > 0 ? Math.round((completedCount / startedCount) * 100) : 0,
                reached25Percent: startedCount > 0 ? Math.round((reached25Count / startedCount) * 100) : 0,
                reached50Percent: startedCount > 0 ? Math.round((reached50Count / startedCount) * 100) : 0,
                reached75Percent: startedCount > 0 ? Math.round((reached75Count / startedCount) * 100) : 0,
                avgProgressSeconds: Number(row.avgProgressSeconds) || 0,
                avgWatchPercent: row.avgWatchPercent !== null ? Number(row.avgWatchPercent) : null,
            };
        });

        const overallCompletionPercent =
            totalStarted > 0 ? Math.round((totalCompleted / totalStarted) * 100) : null;

        const retentionFunnel = {
            started: totalStarted,
            reached25: totalReached25,
            reached50: totalReached50,
            reached75: totalReached75,
            completed90: totalCompleted,
            percentages: {
                start: totalStarted > 0 ? 100 : 0,
                p25: totalStarted > 0 ? Math.round((totalReached25 / totalStarted) * 100) : 0,
                p50: totalStarted > 0 ? Math.round((totalReached50 / totalStarted) * 100) : 0,
                p75: totalStarted > 0 ? Math.round((totalReached75 / totalStarted) * 100) : 0,
                p90: totalStarted > 0 ? Math.round((totalCompleted / totalStarted) * 100) : 0,
            },
        };

        const progTrendMap = new Map(progressTrendRows.map((r) => [r.day, Number(r.count) || 0]));
        const wlTrendMap = new Map(watchlistTrendRows.map((r) => [r.day, Number(r.count) || 0]));
        const reactTrendMap = new Map(reactionTrendRows.map((r) => [r.day, Number(r.count) || 0]));

        const dailyTrends: { date: string; plays: number; watchlistSaves: number; reactions: number }[] = [];
        for (let i = lookbackDays; i >= 0; i--) {
            const d = new Date();
            d.setHours(0, 0, 0, 0);
            d.setDate(d.getDate() - i);
            const y = d.getFullYear();
            const m = String(d.getMonth() + 1).padStart(2, "0");
            const dayNum = String(d.getDate()).padStart(2, "0");
            const dateKey = `${y}-${m}-${dayNum}`;
            dailyTrends.push({
                date: dateKey,
                plays: progTrendMap.get(dateKey) || 0,
                watchlistSaves: wlTrendMap.get(dateKey) || 0,
                reactions: reactTrendMap.get(dateKey) || 0,
            });
        }

        return res.status(200).json({
            success: true,
            days,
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
                overallCompletionPercent,
                completionByVideo,
                retentionFunnel,
            },
            reactions: {
                totalReactions,
                positiveReactions,
                negativeReactions,
                overallMatchPercent,
                emojiBreakdown,
            },
            dailyTrends,
        });
    } catch (error) {
        console.error("Engagement Analytics Error:", error);
        return res.status(500).json({ success: false, error: "Failed to load engagement analytics" });
    }
};
