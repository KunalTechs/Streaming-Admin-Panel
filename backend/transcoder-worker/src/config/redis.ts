import { Redis } from "ioredis";
import dotenv from "dotenv";
dotenv.config();

export const redisConfig = {
    host: process.env.REDIS_HOST || "localhost",
    port: parseInt(process.env.REDIS_PORT || "6379", 10),
    maxRetriesPerRequest: null,
};

export const redisClient = new Redis(redisConfig);
