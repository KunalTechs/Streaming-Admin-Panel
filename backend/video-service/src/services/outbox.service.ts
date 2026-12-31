import prisma from "../config/prisma.js";
import { emitVideoEvent, emitVideoDLQEvent } from "../events/videoservice.producer.js";
import { logger } from "../utils/logger.js";

const MAX_OUTBOX_ATTEMPTS = 5;
const CLAIM_LEASE_MS = 60_000;

export interface ClaimedOutboxRow {
    id: string;
    aggregateId: string;
    eventType: string;
    payload: unknown;
    attempts: number;
}

export interface OutboxDeps {
    prismaClient?: typeof prisma;
    emitFn?: typeof emitVideoEvent;
    dlqFn?: typeof emitVideoDLQEvent;
    nowFn?: () => number;
}

export const computeOutboxBackoffMs = (attempts: number): number => {
    return Math.min(Math.pow(2, Math.max(1, attempts)) * 1000, 3_600_000);
};

export const pollOutboxBatch = async (deps: OutboxDeps = {}): Promise<number> => {
    const db = deps.prismaClient ?? prisma;
    const emitFn = deps.emitFn ?? emitVideoEvent;
    const dlqFn = deps.dlqFn ?? emitVideoDLQEvent;
    const nowMs = (deps.nowFn ?? Date.now)();
    const now = new Date(nowMs);
    const leaseUntil = new Date(nowMs + CLAIM_LEASE_MS);

    const claimedEvents = await db.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<ClaimedOutboxRow[]>`
            SELECT id, aggregateId, eventType, payload, attempts
            FROM OutboxEvent
            WHERE status = 'PENDING' AND nextAttemptAt <= ${now}
            ORDER BY createdAt ASC
            LIMIT 20
            FOR UPDATE SKIP LOCKED
        `;

        if (rows.length > 0) {
            const ids = rows.map((r) => r.id);
            await tx.outboxEvent.updateMany({
                where: { id: { in: ids }, status: "PENDING" },
                data: { nextAttemptAt: leaseUntil },
            });
        }

        return rows;
    });

    for (const event of claimedEvents) {
        const rawPayload = (event.payload && typeof event.payload === "object"
            ? event.payload
            : {}) as Record<string, unknown>;
        const videoId = String(rawPayload.videoId || event.aggregateId);
        const enrichedPayload = { ...rawPayload, eventId: event.id };

        try {
            logger.info({ eventType: event.eventType, eventId: event.id }, "Outbox flushing event");
            await emitFn(event.eventType, enrichedPayload, {
                eventId: event.id,
                key: videoId,
            });

            await db.outboxEvent.update({
                where: { id: event.id },
                data: {
                    status: "PUBLISHED",
                    processedAt: new Date((deps.nowFn ?? Date.now)()),
                    lastError: null,
                },
            });
        } catch (err) {
            const error = err as Error;
            const nextAttempts = (event.attempts ?? 0) + 1;
            const isTerminal = nextAttempts >= MAX_OUTBOX_ATTEMPTS;
            const failureNow = (deps.nowFn ?? Date.now)();

            logger.error(
                { eventId: event.id, attempt: nextAttempts, maxAttempts: MAX_OUTBOX_ATTEMPTS, err: error.message },
                "Failed to publish outbox event"
            );

            await db.outboxEvent.update({
                where: { id: event.id },
                data: isTerminal
                    ? {
                        status: "FAILED",
                        attempts: nextAttempts,
                        lastError: error.message,
                        processedAt: new Date(failureNow),
                    }
                    : {
                        status: "PENDING",
                        attempts: nextAttempts,
                        nextAttemptAt: new Date(failureNow + computeOutboxBackoffMs(nextAttempts)),
                        lastError: error.message,
                    },
            }).catch(() => {});

            if (isTerminal) {
                await dlqFn({
                    outboxEventId: event.id,
                    eventId: event.id,
                    aggregateId: event.aggregateId,
                    videoId,
                    eventType: event.eventType,
                    payload: enrichedPayload,
                    attempts: nextAttempts,
                    error: error.message,
                }).catch(() => {});
            }
        }
    }

    return claimedEvents.length;
};

let isPolling = false;

export const startOutboxPublisher = (intervalMs: number = 3000): void => {
    logger.info({ intervalMs }, "Transactional Outbox Publisher started");

    setInterval(async () => {
        if (isPolling) return;
        isPolling = true;

        try {
            await pollOutboxBatch();
        } catch (error) {
            const err = error as Error;
            logger.error({ err: err.message }, "Outbox Poller Error");
        } finally {
            isPolling = false;
        }
    }, intervalMs);
};
