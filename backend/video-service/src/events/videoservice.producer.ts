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

export interface EmitVideoEventOptions {
    eventId?: string;
    key?: string;
}

export const emitVideoEvent = async (
    event: string,
    data: Record<string, unknown>,
    options: EmitVideoEventOptions = {}
): Promise<void> => {
    try {
        if (!isProducerConnected) {
            await connectVideoProducer();
        }
        const key = options.key ?? String(data.videoId || data.id || "default");
        const eventId = options.eventId ?? (typeof data.eventId === "string" ? data.eventId : undefined);
        const payloadData = eventId && !data.eventId ? { ...data, eventId } : data;
        const headers = injectKafkaTraceHeaders(eventId ? { eventId } : undefined);

        await producer.send({
            topic: "video-events",
            messages: [
                {
                    key,
                    value: JSON.stringify({ event, ...(eventId ? { eventId } : {}), data: payloadData }),
                    headers,
                },
            ],
        });
        console.log(`📡 Video Event Published to Kafka [key: ${key}]: ${event}`);
    } catch (error) {
        console.error("❌ Kafka Producer Error in Video Service:", error);
        throw error;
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
