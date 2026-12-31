import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret";
process.env.USER_JWT_SECRET = process.env.USER_JWT_SECRET || "test_user_jwt_secret";
process.env.HLS_DRM_SECRET = process.env.HLS_DRM_SECRET || "test_hls_secret";

const { default: prisma } = await import("../config/prisma.js");
const { pollOutboxBatch } = await import("../services/outbox.service.js");

let dbAvailable = false;
const runId = randomUUID();

beforeAll(async () => {
    try {
        await prisma.$queryRaw`SELECT 1`;
        dbAvailable = true;
    } catch (err) {
        if (process.env.RUN_DB_INTEGRATION === "1") {
            throw err;
        }
        dbAvailable = false;
    }
});

afterAll(async () => {
    if (dbAvailable) {
        await prisma.outboxEvent.deleteMany({
            where: { aggregateId: { startsWith: `int-${runId}-` } },
        }).catch(() => {});
    }
    await prisma.$disconnect().catch(() => {});
});

describe("Outbox real MySQL integration", () => {
    it("concurrent pollOutboxBatch calls emit all 50 PENDING rows exactly once", async ({ skip }) => {
        if (!dbAvailable) {
            skip();
            return;
        }

        const totalRows = 50;
        const rowsToInsert = Array.from({ length: totalRows }, (_, i) => ({
            id: randomUUID(),
            aggregateId: `int-${runId}-${i}`,
            eventType: "VIDEO_UPLOADED",
            payload: { videoId: `int-${runId}-${i}`, index: i },
            status: "PENDING" as const,
            attempts: 0,
            nextAttemptAt: new Date(Date.now() - 1000),
        }));

        await prisma.outboxEvent.createMany({ data: rowsToInsert });

        const emittedIds: string[] = [];
        const fakeEmit = async (
            _event: string,
            data: Record<string, unknown>,
            opts?: { eventId?: string; key?: string }
        ) => {
            await new Promise((r) => setTimeout(r, 5));
            emittedIds.push(String(opts?.eventId || data.eventId));
        };
        const fakeDlq = async () => {};

        // 50 rows / 20 per batch = 3 rounds of two concurrent pollers
        for (let round = 0; round < 5; round++) {
            const [a, b] = await Promise.all([
                pollOutboxBatch({ prismaClient: prisma, emitFn: fakeEmit, dlqFn: fakeDlq }),
                pollOutboxBatch({ prismaClient: prisma, emitFn: fakeEmit, dlqFn: fakeDlq }),
            ]);
            if (a + b === 0) break;
        }

        expect(emittedIds).toHaveLength(totalRows);
        expect(new Set(emittedIds).size).toBe(totalRows);

        const publishedCount = await prisma.outboxEvent.count({
            where: {
                aggregateId: { startsWith: `int-${runId}-` },
                status: "PUBLISHED",
            },
        });
        expect(publishedCount).toBe(totalRows);
    });
});
