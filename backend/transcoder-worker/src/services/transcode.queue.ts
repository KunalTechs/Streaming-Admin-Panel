import { Queue, Worker, Job } from "bullmq";
import { redisConfig } from "../config/redis.js";
import { processVideoJob } from "../workers/video.worker.js";
import { ExternalSubtitleInput } from "./ffmpeg.service.js";
import { producer } from "../config/kafka.js";

const QUEUE_NAME = "transcode-video-queue";

export interface TranscodeJobData {
    videoId: string;
    s3Key: string;
    subtitles?: ExternalSubtitleInput[];
    traceparent?: string;
}

export const transcodeQueue = new Queue<TranscodeJobData>(QUEUE_NAME, {
    connection: redisConfig,
    defaultJobOptions: {
        attempts: 3,
        backoff: {
            type: "exponential",
            delay: 5000,
        },
        removeOnComplete: true,
        removeOnFail: false,
    },
});

export const transcodeWorker = new Worker<TranscodeJobData>(
    QUEUE_NAME,
    async (job: Job<TranscodeJobData>) => {
        const { videoId, s3Key, subtitles, traceparent } = job.data;
        console.log(`[BullMQ Worker] Picked up job for videoId: ${videoId}`);
        await processVideoJob(videoId, s3Key, subtitles || [], traceparent);
    },
    {
        connection: redisConfig,
        concurrency: parseInt(process.env.TRANSCODER_CONCURRENCY || "1", 10),
    }
);

transcodeWorker.on("completed", (job: Job<TranscodeJobData>) => {
    console.log(`✅ [BullMQ Worker] Job ${job.id} completed for video ${job.data.videoId}`);
});

transcodeWorker.on("failed", async (job: Job<TranscodeJobData> | undefined, err: Error) => {
    console.error(`❌ [BullMQ Worker] Job ${job?.id} failed for video ${job?.data?.videoId}:`, err.message);
    if (job && job.attemptsMade >= (job.opts.attempts || 3)) {
        console.warn(`🚨 Job ${job.id} exhausted max retries. Routing to video-events.DLQ...`);
        try {
            await producer.send({
                topic: "video-events.DLQ",
                messages: [{
                    key: job.data.videoId,
                    value: JSON.stringify({
                        videoId: job.data.videoId,
                        s3Key: job.data.s3Key,
                        failedAt: new Date().toISOString(),
                        reason: err.message,
                        attempts: job.attemptsMade,
                    })
                }]
            });
            console.log(`🚨 Successfully published failed job ${job.data.videoId} to video-events.DLQ`);
        } catch (dlqErr) {
            const error = dlqErr as Error;
            console.error("Failed to emit to DLQ:", error.message);
        }
    }
});
