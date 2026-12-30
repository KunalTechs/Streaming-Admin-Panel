import "dotenv/config";

export function required(name: string): string {
  const val = process.env[name];
  if (!val || !val.trim()) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return val.trim();
}

export const env = {
  PORT: parseInt(process.env.PORT || "4007", 10),
  NODE_ENV: process.env.NODE_ENV || "development",
  MONGO_URI: process.env.MONGO_URI || process.env.MONGODB_URI || "mongodb://localhost:27017/user_auth_db",
  USER_JWT_SECRET: required("USER_JWT_SECRET"),
  JWT_SECRET: required("JWT_SECRET"),
  KAFKA_BROKER: process.env.KAFKA_BROKER || "localhost:9092",
  REDIS_URL: process.env.REDIS_URL || "redis://127.0.0.1:6379",
};
