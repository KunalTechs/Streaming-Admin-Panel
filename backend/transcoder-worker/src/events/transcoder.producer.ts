import { producer } from "../config/kafka.js";
import { injectKafkaTraceHeaders } from "../config/tracing.js";

let isProducerConnected = false;

export const connectTranscoderProducer = async (): Promise<void> => {
    if (!isProducerConnected) {
        try {
            await producer.connect();
            isProducerConnected = true;
            console.log("✅ Transcoder Kafka Producer Connected");
        } catch (error) {
            console.error("❌ Transcoder Kafka Producer Connection Error:", error);
        }
    }
};

export const emitTranscoderEvent = async (event: string, data: Record<string, unknown>): Promise<void> => {
    try {
        if (!isProducerConnected) {
            await connectTranscoderProducer();
        }
        const key = String(data.videoId || "default");
        await producer.send({
            topic: "video-events",
            messages: [
                { key, value: JSON.stringify({ event, data }), headers: injectKafkaTraceHeaders() }
            ],
        });

        console.log(`📡 Kafka Event Sent [key: ${key}]: ${event}`);
    } catch (error) {
        console.error("❌ Kafka Producer Error:", error);
    }
};

export const emitTranscoderDLQEvent = async (errorPayload: Record<string, unknown>): Promise<void> => {
    try {
        if (!isProducerConnected) {
            await connectTranscoderProducer();
        }
        const key = String(errorPayload.videoId || "dlq-error");
        await producer.send({
            topic: "video-events-dlq",
            messages: [
                {
                    key,
                    value: JSON.stringify({
                        source: "transcoder-worker",
                        failedAt: new Date().toISOString(),
                        ...errorPayload,
                    }),
                },
            ],
        });
        console.log(`⚠️ DLQ Event Published to video-events-dlq [key: ${key}]`);
    } catch (error) {
        console.error("❌ Failed to emit DLQ event:", error);
    }
};
