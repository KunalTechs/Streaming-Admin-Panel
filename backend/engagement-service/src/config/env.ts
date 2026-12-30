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

const hasDatabaseUrl = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim());

export const env = {
  PORT: parseInt(process.env.PORT || "4006", 10),
  NODE_ENV: process.env.NODE_ENV || "development",
  DATABASE_URL: hasDatabaseUrl ? process.env.DATABASE_URL!.trim() : "",
  MYSQL_HOST: process.env.MYSQL_HOST || "localhost",
  MYSQL_PORT: parseInt(process.env.MYSQL_PORT || "3307", 10),
  MYSQL_USER: hasDatabaseUrl ? "" : requiredOneOf(["MYSQL_USER", "DB_USER"]),
  MYSQL_PASSWORD: hasDatabaseUrl ? "" : requiredOneOf(["MYSQL_PASSWORD", "DB_PASSWORD"]),
  MYSQL_DATABASE: process.env.MYSQL_DATABASE || "video_service_db",
  REDIS_HOST: process.env.REDIS_HOST || "localhost",
  REDIS_PORT: parseInt(process.env.REDIS_PORT || "6379", 10),
  KAFKA_BROKER: process.env.KAFKA_BROKER || "localhost:9092",
  VIDEO_SERVICE_URL: process.env.VIDEO_SERVICE_URL || "http://localhost:4002",
};
