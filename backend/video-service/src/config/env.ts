import "dotenv/config";

export function required(name: string): string {
  const val = process.env[name];
  if (!val || !val.trim()) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return val.trim();
}

export const env = {
  PORT: parseInt(process.env.PORT || "4002", 10),
  NODE_ENV: process.env.NODE_ENV || "development",
  DATABASE_URL: required("DATABASE_URL"),
  JWT_SECRET: required("JWT_SECRET"),
  USER_JWT_SECRET: required("USER_JWT_SECRET"),
  HLS_DRM_SECRET: required("HLS_DRM_SECRET"),
  KAFKA_BROKER: process.env.KAFKA_BROKER || "localhost:9092",
  REDIS_HOST: process.env.REDIS_HOST || "localhost",
  REDIS_PORT: parseInt(process.env.REDIS_PORT || "6379", 10),
  CLOUDFRONT_URL: process.env.CLOUDFRONT_URL || "http://localhost:9000/videos",
  USER_AUTH_SERVICE_URL: process.env.USER_AUTH_SERVICE_URL || "http://localhost:4007",
};
