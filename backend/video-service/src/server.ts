import "./config/tracing.js";
import "./config/env.js";
import "dotenv/config";
import app from "./app.js";
import prisma from "./config/prisma.js";
import { initVideoServiceConsumers } from "./events/videoservice.consumers.js";
import { startOutboxPublisher } from "./services/outbox.service.js";
import { connectVideoProducer } from "./events/videoservice.producer.js";
import { startViewBufferFlusher } from "./config/redis.js";

const PORT = process.env.PORT || 4002;

const startConsumerWithRetry = async (attempt = 1): Promise<void> => {
  try {
    await initVideoServiceConsumers();
    console.log("kafka consumer is running");
  } catch (kafkaErr: any) {
    const delayMs = Math.min(30000, attempt * 5000);
    console.warn(`⚠️ Video Service Kafka consumer warning (attempt ${attempt}, retrying in ${delayMs / 1000}s):`, kafkaErr.message);
    setTimeout(() => {
      startConsumerWithRetry(attempt + 1);
    }, delayMs);
  }
};

const startServer = async () => {
  try {
    // Test Database Connection
    await prisma.$connect();
    console.log("prisma is running");

    // Initialize Kafka Producer once
    await connectVideoProducer();

    // Start Transactional Outbox Publisher
    startOutboxPublisher(3000);
    // Start Redis write-behind view counter flusher
    startViewBufferFlusher(15000);

    // Start Kafka Consumer with automatic retry on transient topic/broker startup errors
    startConsumerWithRetry();

    app.listen(PORT, () => {
      console.log(`Server running on address http://localhost:${PORT}`);
    });

  } catch (error) {
    console.error(" Failed to start server:", error);
    process.exit(1);
  }
};

app.get("/", (req, res) => { res.send("Server is live..."); });

startServer();
