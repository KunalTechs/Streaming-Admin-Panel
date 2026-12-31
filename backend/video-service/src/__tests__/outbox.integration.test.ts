import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret";
process.env.USER_JWT_SECRET = process.env.USER_JWT_SECRET || "test_user_jwt_secret";
process.env.HLS_DRM_SECRET = process.env.HLS_DRM_SECRET || "test_hls_secret";

const dbUrl = process.env.DATABASE_URL || "";
const dbName = (() => {
    try {
        return new URL(dbUrl).pathname.replace(/^\//, "");
    } catch {
        return "";
    }
})();

if (!/(^|[_-])(test|ci)([_-]|$)/i.test(dbName)) {
    throw new Error(
        `Refusing to run outbox.integration.test.ts against non-test database "${dbName || "(unset)"}". ` +
            `Set DATABASE_URL to a database whose name contains "test" or "ci" (e.g., video_test_db).`
    );
}

const { default: prisma } = await import("../config/prisma.js");
const { pollOutboxBatch } = await import("../services/outbox.service.js");

const runId = randomUUID();

beforeAll(async () => {
    await prisma.$queryRaw`SELECT 1`;
});

afterAll(async () => {
    await prisma.outboxEvent
        .deleteMany({
            where: { aggregateId: { startsWith: `int-${runId}-` } },
        })
        .catch(() => {});
    await prisma.$disconnect().catch(() => {});
});

describe("Outbox real MySQL integration", () => {
    it("concurrent pollOutboxBatch calls emit all 50 PENDING rows exactly once", async () => {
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
