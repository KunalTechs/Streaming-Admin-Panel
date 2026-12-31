import { consumer } from "../config/kafka.js";
import { bumpSearchCacheVersion, redisClient } from "../config/redis.js";
import { context, extractKafkaTraceContext, getTracer } from "../config/tracing.js";
import { deleteVideoFromIndex, deleteCategoryFromIndex, indexCategory, indexVideo, updateVideoInIndex, VideoIndexData, CategoryIndexData } from "../services/indexing.service.js";
import { claimEvent } from "../utils/claimEvent.js";
import { logger } from "../utils/logger.js";

export const startSearchConsumer = async (): Promise<void> => {
    await consumer.connect();
    await consumer.subscribe({ topics: ["video-events", "category-events"], fromBeginning: false });

    logger.info("Search Kafka Consumer Running");

    await consumer.run({
        eachMessage: async ({ topic, message }) => {
            if (!message.value) return;

            let event: any;
            try {
                event = JSON.parse(message.value.toString());
            } catch (parseErr) {
                const err = parseErr as Error;
                logger.error({ topic, err: err.message }, "Invalid JSON in search-service");
                return;
            }

            const eventType: string = event.type || event.event;
            const eventData = event.data || event;
            const headerEventId =
                message.headers?.eventId && Buffer.isBuffer(message.headers.eventId)
                    ? message.headers.eventId.toString()
                    : typeof message.headers?.eventId === "string"
                    ? message.headers.eventId
                    : undefined;
            const eventId: string =
                event.eventId ||
                eventData?.eventId ||
                headerEventId ||
                `${topic}:${eventType}:${eventData?.videoId || eventData?.id || message.offset}`;

            const kafkaCtx = extractKafkaTraceContext(message.headers);
            const tracer = getTracer("search-service");

            logger.info({ eventType, topic, eventId }, "Received Kafka event");

            const processEvent = async () =>
                context.with(kafkaCtx, () =>
                    tracer.startActiveSpan(`kafka.consume.${eventType}`, async (span) => {
                        try {
                            switch (eventType) {
                                case "VIDEO_UPLOADED":
                                case "VIDEO_UPDATED":
                                    await indexVideo(eventData as VideoIndexData);
                                    await clearSearchCache();
                                    break;

                                case "TRANSCODING_FINISHED":
                                    if (eventData.videoId) {
                                        await updateVideoInIndex(eventData.videoId, {
                                            status: "READY",
                                            updatedAt: eventData.updatedAt || new Date().toISOString(),
                                        });
                                    }
                                    await clearSearchCache();
                                    break;

                                case "VIDEO_DELETED":
                                    await deleteVideoFromIndex(eventData.videoId);
                                    await clearSearchCache();
                                    break;

                                case "CATEGORY_CREATED":
                                case "CATEGORY_UPDATED":
                                    await indexCategory(eventData as CategoryIndexData);
                                    break;

                                case "CATEGORY_DELETED":
                                    if (eventData.id) {
                                        await deleteCategoryFromIndex(eventData.id);
                                    }
                                    break;

                                default:
                                    console.log(`Unhandled event type: ${eventType}`);
                            }
                        } catch (error: any) {
                            span.recordException(error);
                            console.error("❌ Error processing Kafka event:", error);
                        } finally {
                            span.end();
                        }
                    })
                );

            if (redisClient.isOpen) {
                const { claimed } = await claimEvent(redisClient, "search-service", eventId, 300, processEvent);
                if (!claimed) {
                    console.log(`🔒 Duplicate event ${eventId} skipped in search-service.`);
                }
            } else {
                await processEvent();
            }
        }
    });
};

const clearSearchCache = async (): Promise<void> => {
    try {
        await bumpSearchCacheVersion();
        console.log("✅ Search cache version bumped for new data sync.");
    } catch (error) {
        console.error("Redis Cache Clear Error:", error);
    }
};
