import "dotenv/config";

export function required(name: string): string {
  const val = process.env[name];
  if (!val || !val.trim()) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return val.trim();
}

export const env = {
  PORT: parseInt(process.env.PORT || "4005", 10),
  NODE_ENV: process.env.NODE_ENV || "development",
  ELASTICSEARCH_URL: process.env.ELASTICSEARCH_URL || "http://localhost:9200",
  REDIS_URL: process.env.REDIS_URL || "redis://localhost:6379",
  KAFKA_BROKER: process.env.KAFKA_BROKER || "localhost:9092",
  VIDEO_SERVICE_URL: process.env.VIDEO_SERVICE_URL || "http://localhost:4002",
  CATEGORY_SERVICE_URL: process.env.CATEGORY_SERVICE_URL || "http://localhost:4003",
};
