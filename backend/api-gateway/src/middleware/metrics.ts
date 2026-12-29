import { Request, Response, NextFunction } from "express";

const SERVICE_NAME = "api-gateway";
const BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];

const reqCounters = new Map<string, number>();
const bucketCounts = new Array(BUCKETS.length).fill(0);
let durationSum = 0;
let durationTotal = 0;

const sanitizeRoute = (req: Request): string => {
  const raw = req.baseUrl ? `${req.baseUrl}${req.route?.path || ""}` : req.path || "/";
  return raw
    .replace(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g, ":uuid")
    .replace(/[0-9a-fA-F]{24}/g, ":id");
};

export const metricsMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  if (req.path === "/metrics") {
    next();
    return;
  }

  const start = process.hrtime.bigint();
  res.on("finish", () => {
    const elapsedSec = Number(process.hrtime.bigint() - start) / 1e9;
    durationSum += elapsedSec;
    durationTotal += 1;
    for (let i = 0; i < BUCKETS.length; i++) {
      if (elapsedSec <= BUCKETS[i]) {
        bucketCounts[i] += 1;
      }
    }

    const key = `${req.method}|${sanitizeRoute(req)}|${res.statusCode}`;
    reqCounters.set(key, (reqCounters.get(key) || 0) + 1);
  });

  next();
};

export const metricsHandler = (_req: Request, res: Response): void => {
  const mem = process.memoryUsage();
  const lines: string[] = [
    "# HELP http_requests_total Total HTTP requests handled",
    "# TYPE http_requests_total counter",
  ];

  for (const [key, count] of reqCounters.entries()) {
    const [method, route, status] = key.split("|");
    lines.push(
      `http_requests_total{service="${SERVICE_NAME}",method="${method}",route="${route}",status="${status}"} ${count}`
    );
  }

  lines.push(
    "# HELP http_request_duration_seconds HTTP request duration histogram in seconds",
    "# TYPE http_request_duration_seconds histogram"
  );
  for (let i = 0; i < BUCKETS.length; i++) {
    lines.push(
      `http_request_duration_seconds_bucket{service="${SERVICE_NAME}",le="${BUCKETS[i]}"} ${bucketCounts[i]}`
    );
  }
  lines.push(
    `http_request_duration_seconds_bucket{service="${SERVICE_NAME}",le="+Inf"} ${durationTotal}`,
    `http_request_duration_seconds_sum{service="${SERVICE_NAME}"} ${durationSum.toFixed(6)}`,
    `http_request_duration_seconds_count{service="${SERVICE_NAME}"} ${durationTotal}`,
    "# HELP process_resident_memory_bytes Resident memory size in bytes",
    "# TYPE process_resident_memory_bytes gauge",
    `process_resident_memory_bytes{service="${SERVICE_NAME}"} ${mem.rss}`,
    "# HELP process_uptime_seconds Process uptime in seconds",
    "# TYPE process_uptime_seconds gauge",
    `process_uptime_seconds{service="${SERVICE_NAME}"} ${process.uptime().toFixed(2)}`
  );

  res.setHeader("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
  res.status(200).send(lines.join("\n") + "\n");
};
