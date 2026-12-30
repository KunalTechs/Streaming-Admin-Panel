import "dotenv/config";

export function required(name: string): string {
  const val = process.env[name];
  if (!val || !val.trim()) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return val.trim();
}

export const env = {
  PORT: parseInt(process.env.PORT || "4000", 10),
  NODE_ENV: process.env.NODE_ENV || "development",
  REDIS_HOST: process.env.REDIS_HOST || "localhost",
  REDIS_PORT: parseInt(process.env.REDIS_PORT || "6379", 10),
  ELASTICSEARCH_HOST: process.env.ELASTICSEARCH_HOST || "localhost",
  ELASTICSEARCH_PORT: process.env.ELASTICSEARCH_PORT || "9200",
  MINIO_HEALTH_URL: process.env.MINIO_HEALTH_URL || "http://localhost:9000/minio/health/live",
  ADMIN_AUTH_SERVICE: process.env.ADMIN_AUTH_SERVICE || "http://localhost:4001",
  VIDEO_SERVICE: process.env.VIDEO_SERVICE || "http://localhost:4002",
  CATEGORY_SERVICE: process.env.CATEGORY_SERVICE || "http://localhost:4003",
  FILE_SERVICE: process.env.FILE_SERVICE || "http://localhost:4004",
  SEARCH_SERVICE: process.env.SEARCH_SERVICE || "http://localhost:4005",
  ENGAGEMENT_SERVICE: process.env.ENGAGEMENT_SERVICE || "http://localhost:4006",
  USER_AUTH_SERVICE: process.env.USER_AUTH_SERVICE || "http://localhost:4007",
  PLAYBACK_SESSION_SERVICE: process.env.PLAYBACK_SESSION_SERVICE || "http://localhost:4008",
};
