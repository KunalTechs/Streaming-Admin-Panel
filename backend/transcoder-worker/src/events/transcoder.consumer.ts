import { consumer } from "../config/kafka.js";
import { activeJobs } from "../services/ffmpeg.service.js";
import { transcodeQueue } from "../services/transcode.queue.js";
import { redisClient } from "../config/redis.js";
import { extractKafkaTraceContext, propagation } from "../config/tracing.js";
import { emitTranscoderDLQEvent } from "./transcoder.producer.js";
import { claimEvent, RedisClaimClient } from "../utils/claimEvent.js";
import { logger } from "../utils/logger.js";

export interface TranscoderConsumerDeps {
    redis?: RedisClaimClient;
    queue?: Pick<typeof transcodeQueue, "add" | "getJob">;
    dlqFn?: typeof emitTranscoderDLQEvent;
}

export const handleTranscoderMessage = async (
    rawValue: Buffer | string,
    headers?: Record<string, unknown>,
    deps: TranscoderConsumerDeps = {}
): Promise<void> => {
    const redis = deps.redis ?? redisClient;
    const queue = deps.queue ?? transcodeQueue;
    const dlqFn = deps.dlqFn ?? emitTranscoderDLQEvent;

    let payload: any;
    try {
        payload = JSON.parse(rawValue.toString());
    } catch (parseErr) {
        const err = parseErr as Error;
        logger.error({ err: err.message }, "Invalid JSON in transcoder-worker Kafka message");
        await dlqFn({
            reason: "INVALID_JSON",
            error: err.message,
            rawMessage: rawValue.toString().slice(0, 1000),
        }).catch(() => {});
        return;
    }

    const videoId: string = payload.data?.videoId;
    const s3Key: string = payload.data?.fileKey;
    const subtitles = Array.isArray(payload.data?.subtitles) ? payload.data.subtitles : [];
    const headerEventId =
        headers?.eventId && Buffer.isBuffer(headers.eventId)
            ? headers.eventId.toString()
            : typeof headers?.eventId === "string"
            ? headers.eventId
            : undefined;
    const eventId: string =
        payload.eventId ||
        payload.data?.eventId ||
        headerEventId ||
        payload.id ||
        `${payload.event}:${videoId}`;

    if (payload.event === "VIDEO_UPLOADED") {
        const { claimed } = await claimEvent(redis, "transcoder-worker", eventId, 300, async () => {
            logger.info({ videoId, eventId }, "New Video Event Received, offloading to BullMQ");

            const carrier: Record<string, string> = {};
            const kafkaCtx = extractKafkaTraceContext(headers as any);
            propagation.inject(kafkaCtx, carrier);

            await queue.add(
                "transcode-job",
                { videoId, s3Key, subtitles, traceparent: carrier.traceparent },
                { jobId: videoId }
            );
            logger.info({ videoId, eventId }, "Job enqueued in BullMQ");
        });

        if (!claimed) {
            logger.info({ eventId }, "Duplicate event detected, skipping processing");
        }
        return;
    }

    if (payload.event === "VIDEO_DELETED") {
        await claimEvent(redis, "transcoder-worker", eventId, 300, async () => {
            console.log(`⚠️ VIDEO_DELETED event received for ${videoId}.`);

            try {
                const job = await queue.getJob(videoId);
                if (job) {
                    await job.remove();
                    console.log(`🗑️ Removed pending BullMQ job for ${videoId}`);
                }
            } catch (err) {
                const error = err as Error;
                console.error("Error removing BullMQ job:", error.message);
            }

            if (activeJobs.has(videoId)) {
                console.log(`⚠️ Deletion requested for active job ${videoId}. Killing FFmpeg with SIGKILL...`);
                const command = activeJobs.get(videoId);
                try {
                    command?.kill("SIGKILL");
                } catch (e) {
                    const error = e as Error;
                    console.error("Error killing FFmpeg process:", error.message);
                }
                activeJobs.delete(videoId);
            } else {
                console.log(`🗑️ Video ${videoId} was deleted. Skipping transcode.`);
            }
        });
    }
};

export const startTranscoderConsumer = async (): Promise<void> => {
    await consumer.connect();
    await consumer.subscribe({ topic: "video-events", fromBeginning: false });

    await consumer.run({
        eachMessage: async ({ message }) => {
            if (!message.value) return;
            await handleTranscoderMessage(message.value, message.headers as Record<string, unknown>);
        }
    });
};
