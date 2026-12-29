import { NodeSDK } from "@opentelemetry/sdk-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { HttpInstrumentation } from "@opentelemetry/instrumentation-http";
import { ExpressInstrumentation } from "@opentelemetry/instrumentation-express";
import { context, propagation, trace } from "@opentelemetry/api";

const SERVICE_NAME = process.env.OTEL_SERVICE_NAME || "video-service";
const OTLP_ENDPOINT =
  process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT || "http://localhost:4318/v1/traces";

const sdk = new NodeSDK({
  serviceName: SERVICE_NAME,
  traceExporter: new OTLPTraceExporter({ url: OTLP_ENDPOINT, timeoutMillis: 2000 }),
  instrumentations: [
    new HttpInstrumentation({
      ignoreIncomingRequestHook: (req) => req.url === "/metrics" || req.url === "/health",
    }),
    new ExpressInstrumentation(),
  ],
});

try {
  sdk.start();
} catch {}

export const injectKafkaTraceHeaders = (
  headers: Record<string, string> = {}
): Record<string, string> => {
  propagation.inject(context.active(), headers);
  return headers;
};

export const extractKafkaTraceContext = (
  headers?: Record<string, Buffer | string | (Buffer | string)[] | undefined>
) => {
  const carrier: Record<string, string> = {};
  if (headers) {
    for (const [k, v] of Object.entries(headers)) {
      if (v === undefined) continue;
      const val = Array.isArray(v) ? v[0] : v;
      carrier[k] = Buffer.isBuffer(val) ? val.toString("utf8") : String(val);
    }
  }
  return propagation.extract(context.active(), carrier);
};

export const getTracer = (name = SERVICE_NAME) => trace.getTracer(name);
export { context, propagation, trace };
