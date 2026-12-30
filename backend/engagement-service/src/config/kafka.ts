import { Kafka } from "kafkajs";
import dotenv from "dotenv";
dotenv.config();

const kafka = new Kafka({
    clientId: "engagement-service",
    brokers: [process.env.KAFKA_BROKER || "localhost:9092"],
});

export const producer = kafka.producer();
export const consumer = kafka.consumer({ groupId: "engagement-batch-group" });

export const ensureEngagementTopics = async (topics: string[]): Promise<void> => {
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
