import { producer } from "../config/kafka.js";
import { injectKafkaTraceHeaders } from "../config/tracing.js";

let isProducerConnected = false;

export const connectVideoProducer = async (): Promise<void> => {
    if (!isProducerConnected) {
        try {
            await producer.connect();
            isProducerConnected = true;
            console.log("✅ Video Kafka Producer Connected");
        } catch (error) {
            console.error("❌ Kafka Producer Connection Error in Video Service:", error);
        }
    }
};

export const emitVideoEvent = async (event: string, data: Record<string, unknown>): Promise<void> => {
    try {
        if (!isProducerConnected) {
            await connectVideoProducer();
        }
        const key = String(data.videoId || data.id || "default");
        await producer.send({
            topic: "video-events",
            messages: [
                { key, value: JSON.stringify({ event, data }), headers: injectKafkaTraceHeaders() }
            ]
        });
        console.log(`📡 Video Event Published to Kafka [key: ${key}]: ${event}`);
    } catch (error) {
        console.error("❌ Kafka Producer Error in Video Service:", error);
    }
};

export const emitVideoDLQEvent = async (errorPayload: Record<string, unknown>): Promise<void> => {
    try {
        if (!isProducerConnected) {
            await connectVideoProducer();
        }
        const key = String(errorPayload.videoId || errorPayload.id || "dlq-error");
        await producer.send({
            topic: "video-events-dlq",
            messages: [
                {
                    key,
                    value: JSON.stringify({
                        source: "video-service",
                        failedAt: new Date().toISOString(),
                        ...errorPayload,
                    }),
                },
            ],
        });
        console.log(`⚠️ DLQ Event Published to video-events-dlq [key: ${key}]`);
    } catch (error) {
        console.error("❌ Failed to emit Video DLQ event:", error);
    }
};
