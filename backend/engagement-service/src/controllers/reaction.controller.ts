import { Request, Response } from "express";
import { RowDataPacket, ResultSetHeader } from "mysql2";
import { dbPool } from "../config/db.js";
import { redis } from "../config/redis.js";

export const ALLOWED_REACTION_EMOJIS = [
    "fire",
    "heart",
    "mindblown",
    "laugh",
    "clap",
    "sad",
    "meh",
    "thumbsdown",
] as const;

export type ReactionEmojiKey = (typeof ALLOWED_REACTION_EMOJIS)[number];

interface ReactionCountRow extends RowDataPacket {
    emoji_key: string;
    count: number;
}

interface UserReactionRow extends RowDataPacket {
    emoji_key: string;
}

const REACTION_CACHE_TTL = 1800;
const getReactionCountsCacheKey = (videoId: string): string => `video:${videoId}:reactions`;

const buildEmptyCounts = (): Record<string, number> => {
    const counts: Record<string, number> = {};
    for (const key of ALLOWED_REACTION_EMOJIS) {
        counts[key] = 0;
    }
    return counts;
};

const fetchReactionCounts = async (videoId: string): Promise<Record<string, number>> => {
    const cacheKey = getReactionCountsCacheKey(videoId);
    try {
        const cached = await redis.get(cacheKey);
        if (cached) {
            return JSON.parse(cached);
        }
    } catch {
        // Fallback to MySQL if Redis fails
    }

    const [rows] = await dbPool.query<ReactionCountRow[]>(
        `SELECT emoji_key, COUNT(*) AS count
         FROM video_reactions
         WHERE video_id = ?
         GROUP BY emoji_key`,
        [videoId]
    );

    const counts = buildEmptyCounts();
    for (const row of rows) {
        if (row.emoji_key in counts) {
            counts[row.emoji_key] = Number(row.count);
        }
    }

    redis.set(cacheKey, JSON.stringify(counts), "EX", REACTION_CACHE_TTL).catch(() => {});
    return counts;
};

const fetchUserReaction = async (videoId: string, profileId?: string): Promise<string | null> => {
    if (!profileId) return null;
    const [rows] = await dbPool.query<UserReactionRow[]>(
        "SELECT emoji_key FROM video_reactions WHERE video_id = ? AND profile_id = ?",
        [videoId, profileId]
    );
    return rows.length > 0 ? rows[0].emoji_key : null;
};

const sumCounts = (counts: Record<string, number>): number =>
    Object.values(counts).reduce((acc, val) => acc + val, 0);

const getParamString = (value: string | string[] | undefined): string =>
    Array.isArray(value) ? value[0] || "" : value || "";

export const getVideoReactions = async (req: Request, res: Response): Promise<Response | void> => {
    try {
        const videoId = getParamString(req.params.videoId);
        const profileId = typeof req.query.profileId === "string" ? req.query.profileId : undefined;

        if (!videoId) {
            return res.status(400).json({ success: false, error: "videoId is required" });
        }

        const [counts, userReaction] = await Promise.all([
            fetchReactionCounts(videoId),
            fetchUserReaction(videoId, profileId),
        ]);

        return res.status(200).json({
            success: true,
            videoId,
            counts,
            userReaction,
            total: sumCounts(counts),
        });
    } catch (error) {
        console.error("Get Video Reactions Error:", error);
        return res.status(500).json({ success: false, error: "Failed to fetch reactions" });
    }
};

export const toggleVideoReaction = async (
    req: Request<{}, {}, { videoId?: string; profileId?: string; emojiKey?: string }>,
    res: Response
): Promise<Response | void> => {
    try {
        const { videoId, profileId, emojiKey } = req.body;

        if (!videoId || !profileId || !emojiKey) {
            return res.status(400).json({
                success: false,
                error: "videoId, profileId, and emojiKey are required",
            });
        }

        if (!ALLOWED_REACTION_EMOJIS.includes(emojiKey as ReactionEmojiKey)) {
            return res.status(400).json({
                success: false,
                error: `Invalid emojiKey. Allowed values: ${ALLOWED_REACTION_EMOJIS.join(", ")}`,
            });
        }

        const currentReaction = await fetchUserReaction(videoId, profileId);
        let nextReaction: string | null = emojiKey;

        if (currentReaction === emojiKey) {
            await dbPool.query<ResultSetHeader>(
                "DELETE FROM video_reactions WHERE video_id = ? AND profile_id = ?",
                [videoId, profileId]
            );
            nextReaction = null;
        } else {
            await dbPool.query<ResultSetHeader>(
                `INSERT INTO video_reactions (video_id, profile_id, emoji_key)
                 VALUES (?, ?, ?)
                 ON DUPLICATE KEY UPDATE
                    emoji_key = VALUES(emoji_key),
                    updated_at = NOW()`,
                [videoId, profileId, emojiKey]
            );
        }

        await redis.del(getReactionCountsCacheKey(videoId)).catch(() => {});
        const counts = await fetchReactionCounts(videoId);

        return res.status(200).json({
            success: true,
            videoId,
            counts,
            userReaction: nextReaction,
            total: sumCounts(counts),
        });
    } catch (error) {
        console.error("Toggle Video Reaction Error:", error);
        return res.status(500).json({ success: false, error: "Failed to save reaction" });
    }
};
