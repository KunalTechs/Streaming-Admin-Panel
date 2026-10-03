import { S3Client, CreateBucketCommand, HeadBucketCommand } from "@aws-sdk/client-s3";

const s3Client = new S3Client({
  region: "us-east-1",
  credentials: {
    accessKeyId: "minioadmin",
    secretAccessKey: "minioadmin",
  },
  endpoint: "http://localhost:9000",
  forcePathStyle: true,
});

async function ensureBucket() {
  const bucketName = "videos";
  try {
    await s3Client.send(new HeadBucketCommand({ Bucket: bucketName }));
    console.log(`✅ MinIO Bucket "${bucketName}" already exists.`);
  } catch (err) {
    try {
      await s3Client.send(new CreateBucketCommand({ Bucket: bucketName }));
      console.log(`✅ MinIO Bucket "${bucketName}" created successfully!`);
    } catch (createErr) {
      console.error(`❌ Failed to create MinIO bucket "${bucketName}":`, createErr);
    }
  }
}

ensureBucket();
