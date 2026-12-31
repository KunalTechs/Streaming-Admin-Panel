import { describe, it, expect, vi } from "vitest";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret";
process.env.USER_JWT_SECRET = process.env.USER_JWT_SECRET || "test_user_jwt_secret";
process.env.HLS_DRM_SECRET = process.env.HLS_DRM_SECRET || "test_hls_secret";

const { uploadVideoService } = await import("../services/video.service.js");

function createMockRedis() {
    const store = new Map<string, string>();
    return {
        status: "ready" as const,
        get: vi.fn(async (key: string) => store.get(key) ?? null),
        set: vi.fn(async (key: string, val: string, ...args: any[]) => {
            if (args.includes("NX") && store.has(key)) return null;
            store.set(key, val);
            return "OK";
        }),
        del: vi.fn(async (key: string) => {
            store.delete(key);
            return 1;
        }),
    };
}

function createMockPrisma() {
    const createdVideos: any[] = [];
    const createdOutbox: any[] = [];

    const mockPrisma = {
        series: { findUnique: vi.fn() },
        $transaction: vi.fn(async (fn: any) => {
            const tx = {
                video: {
                    create: vi.fn(async ({ data }: any) => {
                        const v = {
                            id: `vid-${createdVideos.length + 1}`,
                            ...data,
                            status: "PENDING",
                            views: 0,
                            createdAt: new Date("2026-01-01T00:00:00Z"),
                        };
                        createdVideos.push(v);
                        return v;
                    }),
                },
                outboxEvent: {
                    create: vi.fn(async ({ data }: any) => {
                        createdOutbox.push(data);
                        return data;
                    }),
                },
            };
            return fn(tx);
        }),
    };

    return { mockPrisma, createdVideos, createdOutbox };
}

describe("Upload HTTP idempotency", () => {
    it("creates only one video and one outbox event for repeated Idempotency-Key", async () => {
        const { mockPrisma, createdVideos, createdOutbox } = createMockPrisma();
        const mockRedis = createMockRedis();
        const invalidateCacheFn = vi.fn(async () => {});

        const input = {
            callerId: "admin-1",
            idempotencyKey: "req-idem-123",
            userEmail: "admin@velorix.io",
            body: {
                title: "Idempotent Movie",
                adminId: "admin-1",
                fileKey: "raw-videos/movie.mp4",
            },
        };

        const first = await uploadVideoService(input, {
            prismaClient: mockPrisma as any,
            redisClient: mockRedis as any,
            invalidateCacheFn,
        });

        const second = await uploadVideoService(input, {
            prismaClient: mockPrisma as any,
            redisClient: mockRedis as any,
            invalidateCacheFn,
        });

        expect(first.status).toBe(200);
        expect(second.status).toBe(200);
        expect(second.body.video.id).toBe(first.body.video.id);
        expect(createdVideos).toHaveLength(1);
        expect(createdOutbox).toHaveLength(1);
    });

    it("does not collide when two different callers use the same Idempotency-Key", async () => {
        const { mockPrisma, createdVideos, createdOutbox } = createMockPrisma();
        const mockRedis = createMockRedis();
        const invalidateCacheFn = vi.fn(async () => {});

        const resA = await uploadVideoService(
            {
                callerId: "admin-A",
                idempotencyKey: "shared-key-1",
                body: {
                    title: "Movie A",
                    adminId: "admin-A",
                    fileKey: "raw-videos/movie-a.mp4",
                },
            },
            { prismaClient: mockPrisma as any, redisClient: mockRedis as any, invalidateCacheFn }
        );

        const resB = await uploadVideoService(
            {
                callerId: "admin-B",
                idempotencyKey: "shared-key-1",
                body: {
                    title: "Movie B",
                    adminId: "admin-B",
                    fileKey: "raw-videos/movie-b.mp4",
                },
            },
            { prismaClient: mockPrisma as any, redisClient: mockRedis as any, invalidateCacheFn }
        );

        expect(resA.body.video.id).not.toBe(resB.body.video.id);
        expect(createdVideos).toHaveLength(2);
        expect(createdOutbox).toHaveLength(2);
    });

    it("returns 422 when the same caller reuses an Idempotency-Key with a different body", async () => {
        const { mockPrisma, createdVideos } = createMockPrisma();
        const mockRedis = createMockRedis();
        const invalidateCacheFn = vi.fn(async () => {});

        await uploadVideoService(
            {
                callerId: "admin-1",
                idempotencyKey: "req-mismatch-1",
                body: {
                    title: "Original Title",
                    adminId: "admin-1",
                    fileKey: "raw-videos/orig.mp4",
                },
            },
            { prismaClient: mockPrisma as any, redisClient: mockRedis as any, invalidateCacheFn }
        );

        await expect(
            uploadVideoService(
                {
                    callerId: "admin-1",
                    idempotencyKey: "req-mismatch-1",
                    body: {
                        title: "Different Title",
                        adminId: "admin-1",
                        fileKey: "raw-videos/other.mp4",
                    },
                },
                { prismaClient: mockPrisma as any, redisClient: mockRedis as any, invalidateCacheFn }
            )
        ).rejects.toMatchObject({ statusCode: 422 });

        expect(createdVideos).toHaveLength(1);
    });
});
