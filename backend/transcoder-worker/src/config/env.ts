import "dotenv/config";

export function required(name: string): string {
  const val = process.env[name];
  if (!val || !val.trim()) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return val.trim();
}

export function requiredOneOf(names: string[]): string {
  for (const name of names) {
    const val = process.env[name];
    if (val && val.trim()) return val.trim();
  }
  throw new Error(`Missing required env var: ${names[0]}`);
}

export const env = {
  METRICS_PORT: parseInt(process.env.METRICS_PORT || "9100", 10),
  NODE_ENV: process.env.NODE_ENV || "development",
  HLS_DRM_SECRET: required("HLS_DRM_SECRET"),
  AWS_ACCESS_KEY: requiredOneOf(["AWS_ACCESS_KEY", "MINIO_ROOT_USER"]),
  AWS_SECRET_KEY: requiredOneOf(["AWS_SECRET_KEY", "MINIO_ROOT_PASSWORD"]),
  AWS_REGION: process.env.AWS_REGION || "us-east-1",
  AWS_ENDPOINT: process.env.AWS_ENDPOINT || "http://localhost:9000",
  AWS_FORCE_PATH_STYLE: process.env.AWS_FORCE_PATH_STYLE !== "false",
  AWS_S3_BUCKET: process.env.AWS_S3_BUCKET || process.env.BUCKET_NAME || "videos",
  KAFKA_BROKER: process.env.KAFKA_BROKER || "localhost:9092",
  REDIS_HOST: process.env.REDIS_HOST || "localhost",
  REDIS_PORT: parseInt(process.env.REDIS_PORT || "6379", 10),
  API_GATEWAY_URL: process.env.API_GATEWAY_URL || "http://localhost:4000",
  TRANSCODER_CONCURRENCY: parseInt(process.env.TRANSCODER_CONCURRENCY || "1", 10),
  ENABLE_HLS_ENCRYPTION: process.env.ENABLE_HLS_ENCRYPTION !== "false",
  TRANSCODE_HW_ACCEL: (process.env.TRANSCODE_HW_ACCEL || "auto").trim().toLowerCase(),
  S3_UPLOAD_CONCURRENCY: Math.max(1, parseInt(process.env.S3_UPLOAD_CONCURRENCY || "8", 10) || 8),
};
