import "./config/tracing.js";
import "./config/env.js";
import dotenv from "dotenv";
import app from "./app.js";
import { producer } from "./config/kafka.js";
import { initDB } from "./config/db.js";
import { startBatchWriterWorker } from "./events/engagement.batch.worker.js";

dotenv.config();

// Service Port
const PORT: number = parseInt(process.env.PORT || "4006", 10);

const startBatchWorkerWithRetry = async (attempt = 1): Promise<void> => {
    try {
        await startBatchWriterWorker();
    } catch (err: any) {
        const delayMs = Math.min(30000, attempt * 5000);
        console.warn(`⚠️ Engagement Batch Writer Worker Warning (attempt ${attempt}, retrying in ${delayMs / 1000}s):`, err.message);
        setTimeout(() => {
            startBatchWorkerWithRetry(attempt + 1);
        }, delayMs);
    }
};

const startServer = async (): Promise<void> => {
    try {
        await initDB();

        try {
            await producer.connect();
            console.log("✅ Engagement Kafka Producer connected");
        } catch (err) {
            const error = err as Error;
            console.warn("⚠️ Engagement Kafka Producer Warning:", error.message);
        }

        startBatchWorkerWithRetry();

        app.listen(PORT, () => {
            console.log(`🚀 Engagement Service listening on port ${PORT}`);
        });
    } catch (error) {
        console.error("❌ Failed to start Engagement Service:", error);
        process.exit(1);
    }
};

startServer();
