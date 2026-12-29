import { GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { BUCKET_NAME, s3Client } from "../config/s3.config.js";
import fs from "fs-extra";
import path from "path";
import { createWriteStream } from "fs";
import { Readable } from "stream";

export const downloadVideoFromS3 = async (localPath: string, s3Key: string): Promise<void> => {
    const command = new GetObjectCommand({
        Bucket: BUCKET_NAME,
        Key: s3Key,
    });

    const response = await s3Client.send(command);
    const writer = createWriteStream(localPath);
    const stream = response.Body as Readable;

    return new Promise((resolve, reject) => {
        stream.pipe(writer);
        writer.on("finish", resolve);
        writer.on("error", reject);
    });
};

const getContentType = (fileName: string): string => {
    const lower = fileName.toLowerCase();
    if (lower.endsWith(".m3u8")) return "application/x-mpegURL";
    if (lower.endsWith(".vtt")) return "text/vtt; charset=utf-8";
    if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
    return "video/MP2T";
};

export const uploadFolderToS3 = async (localFolderPath: string, s3FolderPath: string): Promise<void> => {
    const files = await fs.readdir(localFolderPath);

    const uploadPromises = files.map(async (fileName) => {
        const filePath = path.join(localFolderPath, fileName);
        const fileStream = fs.createReadStream(filePath);
        const s3Key = `${s3FolderPath}/${fileName}`;

        const parallelUpload = new Upload({
            client: s3Client,
            params: {
                Bucket: BUCKET_NAME,
                Key: s3Key,
                Body: fileStream,
                ContentType: getContentType(fileName),
            },
        });
        await parallelUpload.done();
    });
    await Promise.all(uploadPromises);
};


export const deleteFileFromS3 = async (s3Key: string) => {
    const command = new DeleteObjectCommand({
        Bucket: BUCKET_NAME,
        Key: s3Key,
    });
    return s3Client.send(command);
};
