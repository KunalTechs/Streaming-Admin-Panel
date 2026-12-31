import { GetObjectCommand, DeleteObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";
import { BUCKET_NAME, s3Client } from "../config/s3.config.js";
import { env } from "../config/env.js";
import fs from "fs-extra";
import path from "path";
import { createWriteStream } from "fs";
import { Readable } from "stream";

export const fileExistsInS3 = async (s3Key: string): Promise<boolean> => {
    try {
        await s3Client.send(
            new HeadObjectCommand({
                Bucket: BUCKET_NAME,
                Key: s3Key,
            })
        );
        return true;
    } catch {
        return false;
    }
};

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

const uploadSingleFile = async (
    localFolderPath: string,
    s3FolderPath: string,
    fileName: string
): Promise<void> => {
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
};

const runWithConcurrency = async <T>(
    items: T[],
    concurrency: number,
    worker: (item: T) => Promise<void>
): Promise<void> => {
    if (items.length === 0) return;
    let index = 0;
    const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
        while (index < items.length) {
            const current = items[index++];
            await worker(current);
        }
    });
    await Promise.all(runners);
};

export class SegmentUploadPipeline {
    private timer: NodeJS.Timeout | null = null;
    private readonly uploaded = new Set<string>();
    private readonly pending = new Set<string>();
    private readonly activeUploads = new Set<Promise<void>>();
    private stopped = false;

    constructor(
        private readonly localFolderPath: string,
        private readonly s3FolderPath: string,
        private readonly concurrency: number = env.S3_UPLOAD_CONCURRENCY
    ) {}

    start(): void {
        if (this.timer) return;
        this.timer = setInterval(() => {
            this.scanReadySegments().catch(() => {});
        }, 1000);
    }

    private async scanReadySegments(): Promise<void> {
        if (this.stopped) return;
        if (!(await fs.pathExists(this.localFolderPath))) return;

        const files = await fs.readdir(this.localFolderPath).catch(() => []);
        const maxSeqByPrefix = new Map<string, number>();
        const tsMatches: { fileName: string; prefix: string; seq: number }[] = [];

        for (const fileName of files) {
            const m = fileName.match(/^(.+)_(\d+)\.ts$/i);
            if (m) {
                const prefix = m[1];
                const seq = parseInt(m[2], 10);
                tsMatches.push({ fileName, prefix, seq });
                const prev = maxSeqByPrefix.get(prefix) ?? -1;
                if (seq > prev) maxSeqByPrefix.set(prefix, seq);
            } else if (fileName === "poster.jpg") {
                this.enqueue(fileName);
            }
        }

        for (const item of tsMatches) {
            const maxSeq = maxSeqByPrefix.get(item.prefix) ?? -1;
            if (item.seq < maxSeq) {
                this.enqueue(item.fileName);
            }
        }
    }

    private enqueue(fileName: string): void {
        if (this.uploaded.has(fileName) || this.pending.has(fileName)) return;
        this.pending.add(fileName);
        this.pumpQueue();
    }

    private pumpQueue(): void {
        while (this.activeUploads.size < this.concurrency && this.pending.size > 0) {
            const nextFile = this.pending.values().next().value as string;
            this.pending.delete(nextFile);

            const task = uploadSingleFile(this.localFolderPath, this.s3FolderPath, nextFile)
                .then(() => {
                    this.uploaded.add(nextFile);
                })
                .catch((err) => {
                    console.warn(`⚠️ Background segment upload retry queued (${nextFile}):`, err?.message || err);
                })
                .finally(() => {
                    this.activeUploads.delete(task);
                    if (!this.stopped) this.pumpQueue();
                });

            this.activeUploads.add(task);
        }
    }

    async stop(): Promise<void> {
        this.stopped = true;
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
        this.pending.clear();
        if (this.activeUploads.size > 0) {
            await Promise.allSettled(Array.from(this.activeUploads));
        }
    }

    async stopAndFlushRemaining(): Promise<number> {
        await this.stop();

        const allFiles = (await fs.readdir(this.localFolderPath)).filter(
            (f) => f !== "enc.key" && f !== "enc.keyinfo" && !this.uploaded.has(f)
        );

        const mediaAndMeta = allFiles.filter((f) => !f.endsWith(".m3u8"));
        const playlists = allFiles.filter((f) => f.endsWith(".m3u8") && f !== "master.m3u8");
        const hasMaster = allFiles.includes("master.m3u8");

        await runWithConcurrency(mediaAndMeta, this.concurrency, (fileName) =>
            uploadSingleFile(this.localFolderPath, this.s3FolderPath, fileName).then(() => {
                this.uploaded.add(fileName);
            })
        );

        await runWithConcurrency(playlists, this.concurrency, (fileName) =>
            uploadSingleFile(this.localFolderPath, this.s3FolderPath, fileName).then(() => {
                this.uploaded.add(fileName);
            })
        );

        if (hasMaster) {
            await uploadSingleFile(this.localFolderPath, this.s3FolderPath, "master.m3u8");
            this.uploaded.add("master.m3u8");
        }

        return this.uploaded.size;
    }
}

export const uploadFolderToS3 = async (localFolderPath: string, s3FolderPath: string): Promise<void> => {
    const pipeline = new SegmentUploadPipeline(localFolderPath, s3FolderPath, env.S3_UPLOAD_CONCURRENCY);
    await pipeline.stopAndFlushRemaining();
};


export const deleteFileFromS3 = async (s3Key: string) => {
    const command = new DeleteObjectCommand({
        Bucket: BUCKET_NAME,
        Key: s3Key,
    });
    return s3Client.send(command);
};
