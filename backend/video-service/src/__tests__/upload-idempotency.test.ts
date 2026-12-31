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

describe("Upload HTTP idempotency", () => {
    it("creates only one video and one outbox event for repeated Idempotency-Key", async () => {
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

        const mockRedis = createMockRedis();
        const invalidateCacheFn = vi.fn(async () => {});

        const input = {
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
});
