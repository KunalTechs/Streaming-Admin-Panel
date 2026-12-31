import { consumer, ensureEngagementTopics } from "../config/kafka.js";
import { dbPool } from "../config/db.js";
import { logger } from "../utils/logger.js";

export interface HeartbeatPayload {
    userId: string;
    videoId: string;
    seconds: number;
    timestamp?: number;
}

const heartbeatBuffer = new Map<string, HeartbeatPayload>();
let isFlushing = false;
let flushTimer: NodeJS.Timeout | null = null;

export const startBatchWriterWorker = async (): Promise<void> => {
    await ensureEngagementTopics(["playback-heartbeats"]);
    await consumer.connect();
    await consumer.subscribe({ topic: "playback-heartbeats", fromBeginning: false });

    logger.info("Engagement Batch Writer Worker subscribed to playback-heartbeats");

    if (!flushTimer) {
        flushTimer = setInterval(flushBufferToDB, 15000);
    }

    await consumer.run({
        eachMessage: async ({ message }) => {
            try {
                if (!message.value) return;
                const data: HeartbeatPayload = JSON.parse(message.value.toString());
                const key = `${data.userId}:${data.videoId}`;
                const incomingTs = data.timestamp ?? Date.now();
                const existing = heartbeatBuffer.get(key);

                if (!existing || incomingTs >= (existing.timestamp ?? 0)) {
                    heartbeatBuffer.set(key, { ...data, timestamp: incomingTs });
                }

                if (heartbeatBuffer.size >= 100) {
                    await flushBufferToDB();
                }
            } catch (err) {
                const error = err as Error;
                console.error("Batch Worker Error reading message:", error.message);
            }
        },
    });
};

const flushBufferToDB = async (): Promise<void> => {
    if (isFlushing || heartbeatBuffer.size === 0) return;
    isFlushing = true;

    const records = Array.from(heartbeatBuffer.values());
    heartbeatBuffer.clear();

    logger.info({ count: records.length }, "Flushing heartbeat records to MySQL");

    try {
        const valueTuples: string[] = [];
        const queryParams: (string | number)[] = [];

        for (const r of records) {
            valueTuples.push("(?, ?, ?, ?)");
            queryParams.push(r.userId, r.videoId, r.seconds, r.timestamp ?? 0);
        }

        const sql = `
            INSERT INTO video_progress (user_id, video_id, progress_seconds, last_event_ts)
            VALUES ${valueTuples.join(", ")}
            ON DUPLICATE KEY UPDATE 
                progress_seconds = IF(VALUES(last_event_ts) >= last_event_ts, VALUES(progress_seconds), progress_seconds),
                last_event_ts = GREATEST(last_event_ts, VALUES(last_event_ts)),
                updated_at = IF(VALUES(last_event_ts) >= last_event_ts, NOW(), updated_at);
        `;

        await dbPool.query(sql, queryParams);
        logger.info({ count: records.length }, "Bulk upsert completed for video progress records");
    } catch (error) {
        const err = error as Error;
        logger.error({ err: err.message }, "Bulk DB Upsert Error");
        for (const r of records) {
            const key = `${r.userId}:${r.videoId}`;
            if (!heartbeatBuffer.has(key)) {
                heartbeatBuffer.set(key, r);
            }
        }
    } finally {
        isFlushing = false;
    }
};
