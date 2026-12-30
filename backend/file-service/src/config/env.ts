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
  PORT: parseInt(process.env.PORT || "4004", 10),
  NODE_ENV: process.env.NODE_ENV || "development",
  JWT_SECRET: required("JWT_SECRET"),
  SECURE_LINK_SECRET: required("SECURE_LINK_SECRET"),
  AWS_ACCESS_KEY: requiredOneOf(["AWS_ACCESS_KEY", "MINIO_ROOT_USER"]),
  AWS_SECRET_KEY: requiredOneOf(["AWS_SECRET_KEY", "MINIO_ROOT_PASSWORD"]),
  AWS_REGION: process.env.AWS_REGION || "us-east-1",
  AWS_ENDPOINT: process.env.AWS_ENDPOINT || "http://localhost:9000",
  AWS_FORCE_PATH_STYLE: process.env.AWS_FORCE_PATH_STYLE === "true",
  AWS_S3_BUCKET: process.env.AWS_S3_BUCKET || "videos",
  CLOUDFRONT_URL: process.env.CLOUDFRONT_URL || "http://localhost:9000",
  CDN_URL: process.env.CDN_URL || "http://localhost:8080",
  KAFKA_BROKER: process.env.KAFKA_BROKER || "localhost:9092",
};
