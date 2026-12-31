import { describe, it, expect, vi } from "vitest";

process.env.HLS_DRM_SECRET = process.env.HLS_DRM_SECRET || "test_hls_secret";
process.env.AWS_ACCESS_KEY = process.env.AWS_ACCESS_KEY || "test_access";
process.env.AWS_SECRET_KEY = process.env.AWS_SECRET_KEY || "test_secret";

vi.mock("../config/redis.js", () => ({ redisClient: {} }));
vi.mock("../services/transcode.queue.js", () => ({ transcodeQueue: {} }));

const { handleTranscoderMessage } = await import("../events/transcoder.consumer.js");

function createMockRedis() {
    const store = new Map<string, string>();
    return {
        set: vi.fn(async (key: string, val: string, _ex: "EX", _ttl: number, nx: "NX") => {
            if (nx === "NX" && store.has(key)) return null;
            store.set(key, val);
            return "OK";
        }),
        del: vi.fn(async (key: string) => {
            store.delete(key);
            return 1;
        }),
    };
}

describe("Transcoder Kafka consumer idempotency", () => {
    it("same VIDEO_UPLOADED delivered twice creates only one BullMQ job", async () => {
        const redis = createMockRedis();
        const queue = {
            add: vi.fn(async () => ({ id: "vid-100" } as any)),
            getJob: vi.fn(async () => undefined),
        };
        const dlqFn = vi.fn(async () => {});

        const msg = JSON.stringify({
            event: "VIDEO_UPLOADED",
            eventId: "outbox-100",
            data: { videoId: "vid-100", fileKey: "raw-videos/100.mp4", subtitles: [] },
        });

        await handleTranscoderMessage(msg, { eventId: "outbox-100" }, { redis, queue: queue as any, dlqFn });
        await handleTranscoderMessage(msg, { eventId: "outbox-100" }, { redis, queue: queue as any, dlqFn });

        expect(queue.add).toHaveBeenCalledTimes(1);
        expect(queue.add).toHaveBeenCalledWith(
            "transcode-job",
            expect.objectContaining({ videoId: "vid-100", s3Key: "raw-videos/100.mp4" }),
            { jobId: "vid-100" }
        );
    });

    it("releases the Redis lock when enqueue fails and succeeds on retry", async () => {
        const redis = createMockRedis();
        const queue = {
            add: vi
                .fn()
                .mockRejectedValueOnce(new Error("Redis BullMQ down"))
                .mockResolvedValueOnce({ id: "vid-200" } as any),
            getJob: vi.fn(async () => undefined),
        };
        const dlqFn = vi.fn(async () => {});

        const msg = JSON.stringify({
            event: "VIDEO_UPLOADED",
            eventId: "outbox-200",
            data: { videoId: "vid-200", fileKey: "raw-videos/200.mp4", subtitles: [] },
        });

        await expect(
            handleTranscoderMessage(msg, { eventId: "outbox-200" }, { redis, queue: queue as any, dlqFn })
        ).rejects.toThrow("Redis BullMQ down");

        expect(redis.del).toHaveBeenCalledWith("event:claim:transcoder-worker:outbox-200");

        // Retry should now acquire lock and enqueue successfully
        await handleTranscoderMessage(msg, { eventId: "outbox-200" }, { redis, queue: queue as any, dlqFn });
        expect(queue.add).toHaveBeenCalledTimes(2);
    });
});
