import "./config/tracing.js";
import "./config/env.js";
import dotenv from "dotenv";
import http from "http";
import client from "prom-client";
import { startTranscoderConsumer } from "./events/transcoder.consumer.js";
import { connectTranscoderProducer } from "./events/transcoder.producer.js";
import { consumer, producer } from "./config/kafka.js";
import { transcodeWorker } from "./services/transcode.queue.js";

dotenv.config();

client.collectDefaultMetrics({ register: client.register });
const metricsPort: number = parseInt(process.env.METRICS_PORT || "9100", 10);

http.createServer(async (req, res) => {
    if (req.url === "/metrics") {
        res.setHeader("Content-Type", client.register.contentType);
        res.end(await client.register.metrics());
    } else {
        res.statusCode = 404;
        res.end();
    }
}).listen(metricsPort, () => {
    console.log(`📊 Transcoder Worker Prometheus metrics listening on port ${metricsPort}`);
});

const shutdown = async (signal: string): Promise<void> => {
    console.log(`\n🛑 ${signal} received. Draining worker & cleaning up...`);
    try {
        if (transcodeWorker) {
            console.log("⏳ Waiting for active BullMQ FFmpeg jobs to complete...");
            await transcodeWorker.close();
            console.log("✅ BullMQ worker cleanly drained and closed.");
        }
        await consumer.disconnect();
        console.log("📡 Disconnected from Kafka.");
    } catch (err) {
        console.error("Error during graceful shutdown:", err);
    }
    process.exit(0);
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

const startWorker = async (): Promise<void> => {
    console.log("-----------------------------------------");
    console.log("🎬 TRANSCODER WORKER STARTING...");
    console.log("-----------------------------------------");

    try {
        await connectTranscoderProducer();
        await startTranscoderConsumer();
        console.log("✅ Worker is online and connected to Kafka.");
    } catch (error) {
        console.error("❌ Failed to start Transcoder Worker:", error);
        process.exit(1);
    }
};

startWorker();
