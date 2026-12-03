import kafka from "../config/kafka.js";
import AuditLog from "../models/AuditLog.js";

const consumer = kafka.consumer({ groupId: "admin-audit-group" });

export const startAuditConsumer = async (): Promise<void> => {
  try {
    await consumer.connect();
    await consumer.subscribe({ topic: "audit-logs", fromBeginning: false });

    console.log("📥 Audit Log Kafka Consumer Running...");

    await consumer.run({
      eachMessage: async ({ message }) => {
        if (!message.value) return;
        try {
          const payload = JSON.parse(message.value.toString());
          await AuditLog.create({
            type: payload.type || payload.event || "UNKNOWN",
            details: payload.details || payload.data || payload,
            timestamp: payload.timestamp ? new Date(payload.timestamp) : new Date(),
          });
          console.log(`📝 Audit Log Recorded: ${payload.type || payload.event}`);
        } catch (err: any) {
          console.error("❌ Failed to save audit log:", err.message);
        }
      },
    });
  } catch (error: any) {
    console.warn("⚠️ Audit Log Consumer Warning:", error.message);
  }
};
