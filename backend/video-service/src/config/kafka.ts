import { Kafka } from "kafkajs";

export const kafka = new Kafka({
    clientId: "video-service",
    brokers: [process.env.KAFKA_BROKER || "localhost:9092"],
});

export const consumer = kafka.consumer({ groupId: "video-service-group" });
export const producer = kafka.producer();

export const ensureVideoTopics = async (topics: string[]): Promise<void> => {
    const admin = kafka.admin();
    try {
        await admin.connect();
        await admin.createTopics({
            topics: topics.map((topic) => ({ topic, numPartitions: 3, replicationFactor: 1 })),
            waitForLeaders: true,
        });
    } finally {
        await admin.disconnect().catch(() => {});
    }
};
