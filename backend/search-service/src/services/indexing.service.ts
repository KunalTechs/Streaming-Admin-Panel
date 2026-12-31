import { esClient } from "../config/elasticsearch.js";
import { VIDEO_INDEX, CATEGORY_INDEX } from "../constants/indexNames.js";

export interface VideoIndexData {
    videoId: string;
    title: string;
    description?: string;
    tags?: string[];
    thumbnailUrl?: string;
    category?: string;
    categoryName?: string;
    views?: number;
    status?: string;
    publishStatus?: string;
    publishAt?: Date | string | null;
    expireAt?: Date | string | null;
    createdAt?: Date | string;
    updatedAt?: Date | string;
}

const toTimestamp = (value?: Date | string | null): number => {
    if (!value) return 0;
    const ts = new Date(value).getTime();
    return Number.isFinite(ts) ? ts : 0;
};

const isStaleEvent = async (videoId: string, incomingUpdatedAt?: Date | string): Promise<boolean> => {
    const incomingTs = toTimestamp(incomingUpdatedAt);
    if (!incomingTs) return false;
    try {
        const existing = await esClient.get({ index: VIDEO_INDEX, id: videoId });
        const existingTs = toTimestamp((existing?._source as any)?.updatedAt);
        return existingTs > 0 && incomingTs < existingTs;
    } catch {
        return false;
    }
};

export interface CategoryIndexData {
    id: string;
    name: string;
    slug?: string;
    thumbnailUrl?: string;
}

export const indexVideo = async (videoData: VideoIndexData): Promise<void> => {
    try {
        if (!videoData.videoId || !videoData.title) {
            console.warn(`⚠️ Skipping indexVideo for ${videoData?.videoId}: missing title`);
            return;
        }

        if (await isStaleEvent(videoData.videoId, videoData.updatedAt)) {
            console.log(`⏭️ Ignoring stale indexVideo event for ${videoData.videoId}`);
            return;
        }

        let categoryName = videoData.categoryName;
        if (!categoryName && videoData.category) {
            try {
                const catDoc = await esClient.get({
                    index: CATEGORY_INDEX,
                    id: videoData.category,
                });
                if (catDoc?._source) {
                    categoryName = (catDoc._source as any).name;
                }
            } catch (e) {}
        }

        await esClient.index({
            index: VIDEO_INDEX,
            id: videoData.videoId,
            document: {
                title: videoData.title,
                description: videoData.description || "",
                tags: Array.isArray(videoData.tags) ? videoData.tags : [],
                thumbnailUrl: videoData.thumbnailUrl || null,
                category: videoData.category || null,
                categoryName: categoryName || null,
                views: videoData.views || 0,
                status: videoData.status || "READY",
                publishStatus: videoData.publishStatus || "PUBLISHED",
                publishAt: videoData.publishAt || null,
                expireAt: videoData.expireAt || null,
                createdAt: videoData.createdAt || new Date(),
                updatedAt: videoData.updatedAt || new Date(),
            }
        });
        console.log(`✅ Video ${videoData.videoId} indexed in Elasticsearch (${videoData.title}${categoryName ? ` [${categoryName}]` : ""})`);
    } catch (error) {
        console.error("❌ Failed to index video:", error);
    }
};

export const updateVideoInIndex = async (videoId: string, partialDoc: Record<string, any>): Promise<void> => {
    try {
        if (!videoId) return;
        if (await isStaleEvent(videoId, partialDoc.updatedAt)) {
            console.log(`⏭️ Ignoring stale updateVideoInIndex event for ${videoId}`);
            return;
        }
        const exists = await esClient.exists({ index: VIDEO_INDEX, id: videoId });
        if (exists) {
            await esClient.update({
                index: VIDEO_INDEX,
                id: videoId,
                doc: partialDoc,
            });
            console.log(`🔄 Video ${videoId} updated in Elasticsearch:`, partialDoc);
        } else {
            console.log(`⚠️ Cannot update video ${videoId}: not found in Elasticsearch`);
        }
    } catch (error) {
        const err = error as Error;
        console.error("❌ Failed to update video in index:", err.message);
    }
};

export const indexCategory = async (categoryData: CategoryIndexData): Promise<void> => {
    try {
        await esClient.index({
            index: CATEGORY_INDEX,
            id: categoryData.id,
            document: {
                name: categoryData.name,
                slug: categoryData.slug || "",
                thumbnailUrl: categoryData.thumbnailUrl || null,
                active: true
            }
        });
        console.log(`✅ Category ${categoryData.id} indexed in Elasticsearch`);
    } catch (error) {
        console.error("❌ Failed to index category:", error);
    }
};

export const deleteVideoFromIndex = async (videoId: string): Promise<void> => {
    try {
        await esClient.delete({
            index: VIDEO_INDEX,
            id: videoId,
        });
        console.log(`🗑️ Video ${videoId} removed from search index.`);
    } catch (error: any) {
        if (error?.meta?.statusCode === 404 || error?.statusCode === 404) {
            return;
        }
        const err = error as Error;
        console.error("❌ Failed to delete video index:", err.message);
    }
};

export const deleteCategoryFromIndex = async (categoryId: string): Promise<void> => {
    try {
        await esClient.delete({
            index: CATEGORY_INDEX,
            id: categoryId,
        });
        console.log(`🗑️ Category ${categoryId} removed from search index.`);
    } catch (error: any) {
        console.warn("Category deletion notice:", error.message);
    }
};

export const syncDatabaseToElasticsearch = async (): Promise<{ videosSynced: number; categoriesSynced: number }> => {
    let videosSynced = 0;
    let categoriesSynced = 0;

    try {
        const videoServiceUrl = process.env.VIDEO_SERVICE_URL || "http://localhost:4002";
        const categoryServiceUrl = process.env.CATEGORY_SERVICE_URL || "http://localhost:4003";

        const categoryMap = new Map<string, string>();

        // Sync categories
        try {
            const catRes = await fetch(`${categoryServiceUrl}/`);
            if (catRes.ok) {
                const catData: any = await catRes.json();
                const categories = catData.categories || [];
                for (const cat of categories) {
                    await indexCategory({
                        id: cat.id,
                        name: cat.name,
                        slug: cat.slug,
                    });
                    categoryMap.set(cat.id, cat.name);
                    categoriesSynced++;
                }
            }
        } catch (catErr: any) {
            console.warn("⚠️ Category auto-sync warning:", catErr.message);
        }

        // Sync videos
        try {
            const vidRes = await fetch(`${videoServiceUrl}/?limit=500&publishedOnly=true`);
            if (vidRes.ok) {
                const vidData: any = await vidRes.json();
                const videos = vidData.videos || [];
                for (const vid of videos) {
                    const categoryName = vid.categoryId ? categoryMap.get(vid.categoryId) : undefined;
                    await indexVideo({
                        videoId: vid.id,
                        title: vid.title,
                        description: vid.description,
                        tags: vid.tags,
                        thumbnailUrl: vid.thumbnailUrl,
                        category: vid.categoryId,
                        categoryName: categoryName,
                        views: vid.views,
                        status: vid.status || "READY",
                        publishStatus: vid.publishStatus || "PUBLISHED",
                        publishAt: vid.publishAt || null,
                        expireAt: vid.expireAt || null,
                        createdAt: vid.createdAt,
                    });
                    videosSynced++;
                }
            }
        } catch (vidErr: any) {
            console.warn("⚠️ Video auto-sync warning:", vidErr.message);
        }

        console.log(`🎉 Search backfill complete: ${videosSynced} videos, ${categoriesSynced} categories synced.`);
    } catch (err: any) {
        console.error("❌ Search backfill error:", err.message);
    }

    return { videosSynced, categoriesSynced };
};
