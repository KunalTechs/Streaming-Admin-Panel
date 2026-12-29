import { Request, Response } from "express";
import { RowDataPacket, ResultSetHeader } from "mysql2";
import { dbPool } from "../config/db.js";
import { redis } from "../config/redis.js";
import { recordAffinitySignal } from "./recommendation.controller.js";

export interface WatchlistVideoPayload {
    id?: string;
    title?: string;
    description?: string;
    thumbnailUrl?: string | null;
    hlsUrl?: string | null;
    url?: string;
    tags?: string[];
}

export interface WatchlistRow extends RowDataPacket {
    profile_id: string;
    video_id: string;
    title: string | null;
    description: string | null;
    thumbnail_url: string | null;
    hls_url: string | null;
    url: string | null;
    tags: string | string[] | null;
    created_at: Date;
}

const WATCHLIST_TTL_SECONDS = 3600;
const getWatchlistCacheKey = (profileId: string): string => `user:${profileId}:watchlist`;

const parseTags = (rawTags: string | string[] | null): string[] => {
    if (!rawTags) return [];
    if (Array.isArray(rawTags)) return rawTags;
    try {
        const parsed = JSON.parse(rawTags);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

const mapRowToItem = (row: WatchlistRow) => ({
    id: row.video_id,
    videoId: row.video_id,
    profileId: row.profile_id,
    title: row.title || "Untitled Stream",
    description: row.description || "",
    thumbnailUrl: row.thumbnail_url || null,
    hlsUrl: row.hls_url || null,
    url: row.url || "",
    tags: parseTags(row.tags),
    status: "READY" as const,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : new Date().toISOString(),
});

const fetchWatchlistFromDB = async (profileId: string) => {
    const [rows] = await dbPool.query<WatchlistRow[]>(
        `SELECT profile_id, video_id, title, description, thumbnail_url, hls_url, url, tags, created_at
         FROM user_watchlist
         WHERE profile_id = ?
         ORDER BY created_at DESC`,
        [profileId]
    );
    return rows.map(mapRowToItem);
};

const getParamString = (value: string | string[] | undefined): string =>
    Array.isArray(value) ? value[0] || "" : value || "";

export const getWatchlist = async (req: Request, res: Response): Promise<Response | void> => {
    try {
        const profileId = getParamString(req.params.profileId);
        if (!profileId) {
            return res.status(400).json({ success: false, error: "profileId is required" });
        }

        const cacheKey = getWatchlistCacheKey(profileId);
        try {
            const cached = await redis.get(cacheKey);
            if (cached) {
                const items = JSON.parse(cached);
                return res.status(200).json({
                    success: true,
                    source: "redis",
                    items,
                    videoIds: items.map((item: { id: string }) => item.id),
                });
            }
        } catch {
            // Fall back to MySQL if Redis read fails
        }

        const items = await fetchWatchlistFromDB(profileId);

        redis.set(cacheKey, JSON.stringify(items), "EX", WATCHLIST_TTL_SECONDS).catch(() => {});

        return res.status(200).json({
            success: true,
            source: "mysql",
            items,
            videoIds: items.map((item) => item.id),
        });
    } catch (error) {
        console.error("Get Watchlist Error:", error);
        return res.status(500).json({ success: false, error: "Failed to fetch watchlist" });
    }
};

export const toggleWatchlist = async (
    req: Request<{}, {}, { profileId?: string; videoId?: string; video?: WatchlistVideoPayload }>,
    res: Response
): Promise<Response | void> => {
    try {
        const { profileId, videoId, video } = req.body;
        if (!profileId || !videoId) {
            return res.status(400).json({ success: false, error: "profileId and videoId are required" });
        }

        const [existing] = await dbPool.query<RowDataPacket[]>(
            "SELECT video_id FROM user_watchlist WHERE profile_id = ? AND video_id = ?",
            [profileId, videoId]
        );

        let inWatchlist = false;

        if (existing.length > 0) {
            await dbPool.query<ResultSetHeader>(
                "DELETE FROM user_watchlist WHERE profile_id = ? AND video_id = ?",
                [profileId, videoId]
            );
            inWatchlist = false;
        } else {
            const serializedTags = JSON.stringify(Array.isArray(video?.tags) ? video.tags : []);
            await dbPool.query<ResultSetHeader>(
                `INSERT INTO user_watchlist (profile_id, video_id, title, description, thumbnail_url, hls_url, url, tags)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE
                    title = VALUES(title),
                    description = VALUES(description),
                    thumbnail_url = VALUES(thumbnail_url),
                    hls_url = VALUES(hls_url),
                    url = VALUES(url),
                    tags = VALUES(tags)`,
                [
                    profileId,
                    videoId,
                    video?.title || "Untitled Stream",
                    video?.description || "",
                    video?.thumbnailUrl || null,
                    video?.hlsUrl || null,
                    video?.url || "",
                    serializedTags,
                ]
            );
            inWatchlist = true;
            recordAffinitySignal(profileId, videoId, 2, { tags: video?.tags }).catch(() => {});
        }

        const items = await fetchWatchlistFromDB(profileId);
        redis.set(getWatchlistCacheKey(profileId), JSON.stringify(items), "EX", WATCHLIST_TTL_SECONDS).catch(() => {});

        return res.status(200).json({
            success: true,
            inWatchlist,
            items,
            videoIds: items.map((item) => item.id),
        });
    } catch (error) {
        console.error("Toggle Watchlist Error:", error);
        return res.status(500).json({ success: false, error: "Failed to update watchlist" });
    }
};

export const removeFromWatchlist = async (req: Request, res: Response): Promise<Response | void> => {
    try {
        const profileId = getParamString(req.params.profileId);
        const videoId = getParamString(req.params.videoId);
        if (!profileId || !videoId) {
            return res.status(400).json({ success: false, error: "profileId and videoId are required" });
        }

        await dbPool.query<ResultSetHeader>(
            "DELETE FROM user_watchlist WHERE profile_id = ? AND video_id = ?",
            [profileId, videoId]
        );

        const items = await fetchWatchlistFromDB(profileId);
        redis.set(getWatchlistCacheKey(profileId), JSON.stringify(items), "EX", WATCHLIST_TTL_SECONDS).catch(() => {});

        return res.status(200).json({
            success: true,
            inWatchlist: false,
            items,
            videoIds: items.map((item) => item.id),
        });
    } catch (error) {
        console.error("Remove Watchlist Error:", error);
        return res.status(500).json({ success: false, error: "Failed to remove from watchlist" });
    }
};
