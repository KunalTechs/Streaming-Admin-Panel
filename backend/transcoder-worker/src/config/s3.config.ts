import { S3Client } from "@aws-sdk/client-s3";
import "dotenv/config";

export const s3Client = new S3Client({
    region: process.env.AWS_REGION || "us-east-1",
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY || "minioadmin",
        secretAccessKey: process.env.AWS_SECRET_KEY || "minioadmin",
    },
    endpoint: process.env.AWS_ENDPOINT || "http://localhost:9000",
    forcePathStyle: true,
});

export const BUCKET_NAME: string = process.env.AWS_S3_BUCKET || process.env.BUCKET_NAME || "videos";

