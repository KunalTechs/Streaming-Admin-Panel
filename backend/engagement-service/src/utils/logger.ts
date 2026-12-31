import pino from "pino";
import { trace } from "@opentelemetry/api";

export const logger = pino({
    level: process.env.LOG_LEVEL || "info",
    base: { service: "engagement-service" },
    mixin() {
        const spanCtx = trace.getActiveSpan()?.spanContext();
        return {
            ...(spanCtx?.traceId ? { traceId: spanCtx.traceId } : {}),
        };
    },
});
