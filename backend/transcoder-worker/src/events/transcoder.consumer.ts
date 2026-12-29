import { consumer } from "../config/kafka.js";
import { activeJobs } from "../services/ffmpeg.service.js";
import { transcodeQueue } from "../services/transcode.queue.js";
import { redisClient } from "../config/redis.js";
import { extractKafkaTraceContext, propagation } from "../config/tracing.js";

export const startTranscoderConsumer = async (): Promise<void> => {
    await consumer.connect();
    await consumer.subscribe({ topic: "video-events", fromBeginning: false });

    await consumer.run({
        eachMessage: async ({ message }) => {
            if (!message.value) return;
            const payload = JSON.parse(message.value.toString());

            const videoId: string = payload.data?.videoId;
            const s3Key: string = payload.data?.fileKey;
            const subtitles = Array.isArray(payload.data?.subtitles) ? payload.data.subtitles : [];
            const eventId = payload.id || message.key?.toString() || `${payload.event}:${videoId}`;

            const lockKey = `event:lock:${eventId}`;
            const acquired = await redisClient.set(lockKey, "1", "EX", 300, "NX");
            if (!acquired && payload.event === "VIDEO_UPLOADED") {
                console.log(`🔒 Duplicate event detected for ${eventId}. Skipping processing.`);
                return;
            }

            if (payload.event === "VIDEO_UPLOADED") {
                console.log(`📥 New Video Event Received: ${videoId}. Offloading to BullMQ...`);

                try {
                    const carrier: Record<string, string> = {};
                    const kafkaCtx = extractKafkaTraceContext(message.headers);
                    propagation.inject(kafkaCtx, carrier);
                    await transcodeQueue.add(
                        "transcode-job",
                        { videoId, s3Key, subtitles, traceparent: carrier.traceparent },
                        { jobId: videoId }
                    );
                    console.log(`✅ Job enqueued in BullMQ for video ${videoId}`);
                } catch (error) {
                    const err = error as Error;
                    console.error("❌ Failed to enqueue transcoding job:", err.message);
                }
            }
            else if (payload.event === "VIDEO_DELETED") {
                console.log(`⚠️ VIDEO_DELETED event received for ${videoId}.`);
                
                try {
                    const job = await transcodeQueue.getJob(videoId);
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
            }
        }
    });
};
