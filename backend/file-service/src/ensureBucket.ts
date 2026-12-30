import {
  S3Client,
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketPolicyCommand,
} from "@aws-sdk/client-s3";
import path from "path";
import { fileURLToPath } from "url";
import { env } from "./config/env.js";

const s3Client = new S3Client({
  region: env.AWS_REGION,
  credentials: {
    accessKeyId: env.AWS_ACCESS_KEY,
    secretAccessKey: env.AWS_SECRET_KEY,
  },
  endpoint: env.AWS_ENDPOINT,
  forcePathStyle: env.AWS_FORCE_PATH_STYLE,
});

let bucketReady = false;
let bucketPromise: Promise<void> | null = null;

async function applyPublicReadPolicy(bucketName: string): Promise<void> {
  const policy = {
    Version: "2012-10-17",
    Statement: [
      {
        Sid: "PublicReadMediaAssets",
        Effect: "Allow",
        Principal: { AWS: ["*"] },
        Action: ["s3:GetObject"],
        Resource: [
          `arn:aws:s3:::${bucketName}/thumbnails/*`,
          `arn:aws:s3:::${bucketName}/processed/*`,
          `arn:aws:s3:::${bucketName}/transcoded/*`,
          `arn:aws:s3:::${bucketName}/subtitles/*`,
        ],
      },
    ],
  };

  try {
    await s3Client.send(
      new PutBucketPolicyCommand({
        Bucket: bucketName,
        Policy: JSON.stringify(policy),
      })
    );
  } catch (policyErr) {
    console.warn(
      `⚠️ Could not apply public-read policy to bucket "${bucketName}":`,
      policyErr
    );
  }
}

export async function ensureBucket(force = false): Promise<void> {
  if (bucketReady && !force) return;
  if (bucketPromise && !force) return bucketPromise;

  const bucketName = env.AWS_S3_BUCKET;
  bucketPromise = (async () => {
    try {
      await s3Client.send(new HeadBucketCommand({ Bucket: bucketName }));
      console.log(`✅ MinIO Bucket "${bucketName}" exists.`);
    } catch {
      await s3Client.send(new CreateBucketCommand({ Bucket: bucketName }));
      console.log(`✅ MinIO Bucket "${bucketName}" created successfully!`);
    }

    await applyPublicReadPolicy(bucketName);
    bucketReady = true;
  })()
    .catch((err) => {
      bucketReady = false;
      console.error(`❌ Failed to ensure MinIO bucket "${bucketName}":`, err);
    })
    .finally(() => {
      bucketPromise = null;
    });

  return bucketPromise;
}

export function resetBucketReady(): void {
  bucketReady = false;
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  ensureBucket(true);
}
