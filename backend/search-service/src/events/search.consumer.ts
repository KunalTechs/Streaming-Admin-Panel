import { consumer } from "../config/kafka.js";
import { bumpSearchCacheVersion } from "../config/redis.js";
import { context, extractKafkaTraceContext, getTracer } from "../config/tracing.js";
import { deleteVideoFromIndex, deleteCategoryFromIndex, indexCategory, indexVideo, updateVideoInIndex, VideoIndexData, CategoryIndexData } from "../services/indexing.service.js";

export const startSearchConsumer = async (): Promise<void> => {
    await consumer.connect();
    await consumer.subscribe({ topics: ["video-events", "category-events"], fromBeginning: false });

    console.log("📥 Search Kafka Consumer Running...");

    await consumer.run({
        eachMessage: async ({ topic, message }) => {
            if (!message.value) return;
            const event = JSON.parse(message.value.toString());
            const eventType: string = event.type || event.event;
            const eventData = event.data || event;
            const kafkaCtx = extractKafkaTraceContext(message.headers);
            const tracer = getTracer("search-service");

            console.log(`Received event: ${eventType} from topic: ${topic}`);

            await context.with(kafkaCtx, () =>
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
                                    await updateVideoInIndex(eventData.videoId, { status: "READY" });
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
