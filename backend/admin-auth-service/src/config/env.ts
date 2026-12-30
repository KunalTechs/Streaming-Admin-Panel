import "dotenv/config";

export function required(name: string): string {
  const val = process.env[name];
  if (!val || !val.trim()) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return val.trim();
}

export const env = {
  PORT: parseInt(process.env.PORT || "4001", 10),
  NODE_ENV: process.env.NODE_ENV || "development",
  MONGODB_URI: required("MONGODB_URI"),
  JWT_SECRET: required("JWT_SECRET"),
  KAFKA_BROKER: process.env.KAFKA_BROKER || "localhost:9092",
  REDIS_URL: process.env.REDIS_URL || "redis://127.0.0.1:6379",
  SEED_ADMIN_EMAIL: process.env.SEED_ADMIN_EMAIL?.trim(),
  SEED_ADMIN_PASSWORD: process.env.SEED_ADMIN_PASSWORD,
};
