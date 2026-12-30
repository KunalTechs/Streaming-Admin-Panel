import "dotenv/config";

export function required(name: string): string {
  const val = process.env[name];
  if (!val || !val.trim()) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return val.trim();
}

export const env = {
  PORT: parseInt(process.env.PORT || "4003", 10),
  NODE_ENV: process.env.NODE_ENV || "development",
  DATABASE_URL: required("DATABASE_URL"),
  JWT_SECRET: required("JWT_SECRET"),
  KAFKA_BROKER: process.env.KAFKA_BROKER || "localhost:9092",
  REDIS_SENTINEL_HOST: process.env.REDIS_SENTINEL_HOST || "localhost",
  REDIS_SENTINEL_PORT: parseInt(process.env.REDIS_SENTINEL_PORT || "26379", 10),
};
