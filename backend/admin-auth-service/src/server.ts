import "./config/tracing.js";
import "./config/env.js";
import "dotenv/config";
import dns from "node:dns";

// Ensure DNS resolves MongoDB Atlas SRV records correctly on Windows
try {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch (e) {}

import app from "./app.js";
import connectDB from "./config/db.js";
import { initTopics } from "./config/kafka.js";
import { connectProducer } from "./events/producer.js";
import { startAuditConsumer } from "./events/audit.consumer.js";

const PORT: number = parseInt(process.env.PORT || "4001", 10);

const startServer = async (): Promise<void> => {
  try {
    await connectDB();
    await initTopics();
    await connectProducer();
    await startAuditConsumer();

    app.listen(PORT, () => {
      console.log(`🚀 Admin Auth Service listening on port ${PORT}`);
    });
  } catch (error) {
    console.error("❌ Failed to start Admin Auth Service:", error);
    process.exit(1);
  }
};

startServer();
