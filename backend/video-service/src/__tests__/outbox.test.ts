import { describe, it, expect, vi, beforeEach } from "vitest";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret";
process.env.USER_JWT_SECRET = process.env.USER_JWT_SECRET || "test_user_jwt_secret";
process.env.HLS_DRM_SECRET = process.env.HLS_DRM_SECRET || "test_hls_secret";

const { pollOutboxBatch } = await import("../services/outbox.service.js");

interface Row {
    id: string;
    aggregateId: string;
    eventType: string;
    payload: Record<string, unknown>;
    status: "PENDING" | "PUBLISHED" | "FAILED";
    attempts: number;
    nextAttemptAt: Date;
    lastError: string | null;
    createdAt: Date;
    processedAt: Date | null;
}

function createInMemoryOutboxPrisma(initialRows: Row[]) {
    const rows = initialRows.map((r) => ({ ...r }));
    let txLock = Promise.resolve();

    const makeClient = () => ({
        $transaction: async <T>(fn: (tx: any) => Promise<T>): Promise<T> => {
            // Serialize transactions to model DB row-level locking (FOR UPDATE SKIP LOCKED)
            const prev = txLock;
            let release!: () => void;
            txLock = new Promise<void>((res) => {
                release = res;
            });
            await prev;
            try {
                const tx = {
                    $queryRaw: async (_strings: TemplateStringsArray, now: Date) => {
                        return rows
                            .filter((r) => r.status === "PENDING" && r.nextAttemptAt <= now)
                            .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
                            .slice(0, 20)
                            .map((r) => ({
                                id: r.id,
                                aggregateId: r.aggregateId,
                                eventType: r.eventType,
                                payload: r.payload,
                                attempts: r.attempts,
                            }));
                    },
                    outboxEvent: {
                        updateMany: async ({ where, data }: any) => {
                            let count = 0;
                            for (const r of rows) {
                                if (where.id.in.includes(r.id) && r.status === where.status) {
                                    if (data.nextAttemptAt) r.nextAttemptAt = data.nextAttemptAt;
                                    count++;
                                }
                            }
                            return { count };
                        },
                    },
                };
                return await fn(tx);
            } finally {
                release();
            }
        },
        outboxEvent: {
            update: async ({ where, data }: any) => {
                const row = rows.find((r) => r.id === where.id);
                if (!row) throw new Error("Not found");
                Object.assign(row, data);
                return row;
            },
        },
    });

    return { prisma: makeClient(), rows };
}

describe("Outbox publisher", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("two concurrent pollers publish each event exactly once", async () => {
        const now = 1_700_000_000_000;
        const { prisma, rows } = createInMemoryOutboxPrisma([
            {
                id: "evt-1",
                aggregateId: "vid-1",
                eventType: "VIDEO_UPLOADED",
                payload: { videoId: "vid-1" },
                status: "PENDING",
                attempts: 0,
                nextAttemptAt: new Date(now - 1000),
                lastError: null,
                createdAt: new Date(now - 2000),
                processedAt: null,
            },
            {
                id: "evt-2",
                aggregateId: "vid-2",
                eventType: "VIDEO_UPLOADED",
                payload: { videoId: "vid-2" },
                status: "PENDING",
                attempts: 0,
                nextAttemptAt: new Date(now - 1000),
                lastError: null,
                createdAt: new Date(now - 1000),
                processedAt: null,
            },
        ]);

        const emitFn = vi.fn(async (_event: string, _data: Record<string, unknown>, _opts?: { eventId?: string; key?: string }) => {
            await new Promise((r) => setTimeout(r, 15));
        });
        const dlqFn = vi.fn(async (_payload: Record<string, unknown>) => {});

        const [countA, countB] = await Promise.all([
            pollOutboxBatch({ prismaClient: prisma as any, emitFn, dlqFn, nowFn: () => now }),
            pollOutboxBatch({ prismaClient: prisma as any, emitFn, dlqFn, nowFn: () => now }),
        ]);

        expect(countA + countB).toBe(2);
        expect(emitFn).toHaveBeenCalledTimes(2);
        expect(emitFn.mock.calls.map((c: any[]) => c[2]?.eventId).sort()).toEqual(["evt-1", "evt-2"]);
        expect(emitFn.mock.calls[0][2]?.key).toBe("vid-1");
        expect(rows.every((r) => r.status === "PUBLISHED")).toBe(true);
        expect(dlqFn).not.toHaveBeenCalled();
    });

    it("retries with exponential backoff and marks FAILED + sends to DLQ after 5 attempts", async () => {
        let now = 1_700_000_000_000;
        const { prisma, rows } = createInMemoryOutboxPrisma([
            {
                id: "evt-fail",
                aggregateId: "vid-fail",
                eventType: "VIDEO_UPLOADED",
                payload: { videoId: "vid-fail" },
                status: "PENDING",
                attempts: 0,
                nextAttemptAt: new Date(now - 1000),
                lastError: null,
                createdAt: new Date(now - 2000),
                processedAt: null,
            },
        ]);

        const emitFn = vi.fn(async (_event: string, _data: Record<string, unknown>, _opts?: { eventId?: string; key?: string }) => {
            throw new Error("Kafka broker unavailable");
        });
        const dlqFn = vi.fn(async (_payload: Record<string, unknown>) => {});

        for (let attempt = 1; attempt <= 4; attempt++) {
            await pollOutboxBatch({ prismaClient: prisma as any, emitFn, dlqFn, nowFn: () => now });
            expect(rows[0].status).toBe("PENDING");
            expect(rows[0].attempts).toBe(attempt);
            expect(rows[0].lastError).toBe("Kafka broker unavailable");
            expect(dlqFn).not.toHaveBeenCalled();
            // Advance past backoff
            now = rows[0].nextAttemptAt.getTime() + 1;
        }

        // 5th attempt -> FAILED + DLQ
        await pollOutboxBatch({ prismaClient: prisma as any, emitFn, dlqFn, nowFn: () => now });
        expect(rows[0].status).toBe("FAILED");
        expect(rows[0].attempts).toBe(5);
        expect(dlqFn).toHaveBeenCalledTimes(1);
        expect(dlqFn.mock.calls[0][0]).toMatchObject({
            outboxEventId: "evt-fail",
            eventId: "evt-fail",
            videoId: "vid-fail",
            attempts: 5,
        });
    });
});
