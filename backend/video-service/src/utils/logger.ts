import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { NextFunction, Request, Response } from "express";
import pino from "pino";
import { trace } from "@opentelemetry/api";

interface RequestContextStore {
    correlationId?: string;
}

export const requestContextStorage = new AsyncLocalStorage<RequestContextStore>();

export const requestContextMiddleware = (req: Request, res: Response, next: NextFunction): void => {
    const headerId = req.headers["x-correlation-id"];
    const correlationId =
        (Array.isArray(headerId) ? headerId[0] : headerId) || randomUUID();

    req.headers["x-correlation-id"] = correlationId;
    res.setHeader("X-Correlation-ID", correlationId);

    requestContextStorage.run({ correlationId }, () => {
        next();
    });
};

export const logger = pino({
    level: process.env.LOG_LEVEL || "info",
    base: { service: "video-service" },
    mixin() {
        const store = requestContextStorage.getStore();
        const spanCtx = trace.getActiveSpan()?.spanContext();
        return {
            ...(store?.correlationId ? { correlationId: store.correlationId } : {}),
            ...(spanCtx?.traceId ? { traceId: spanCtx.traceId } : {}),
        };
    },
});
