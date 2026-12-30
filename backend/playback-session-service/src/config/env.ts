import "dotenv/config";

export function required(name: string): string {
  const val = process.env[name];
  if (!val || !val.trim()) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return val.trim();
}

export const env = {
  PORT: parseInt(process.env.PORT || "4008", 10),
  NODE_ENV: process.env.NODE_ENV || "development",
  USER_JWT_SECRET: required("USER_JWT_SECRET"),
  JWT_SECRET: required("JWT_SECRET"),
  REDIS_HOST: process.env.REDIS_HOST || "localhost",
  REDIS_PORT: parseInt(process.env.REDIS_PORT || "6379", 10),
  MAX_CONCURRENT_SCREENS: parseInt(process.env.MAX_CONCURRENT_SCREENS || "2", 10),
};
