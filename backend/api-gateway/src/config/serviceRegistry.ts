import http from "http";
import { Redis } from "ioredis";
import { Request, Response } from "express";
import CircuitBreaker from "opossum";

const registryRedis = new Redis({
  host: process.env.REDIS_HOST || "localhost",
  port: Number(process.env.REDIS_PORT) || 6379,
  lazyConnect: true,
  commandTimeout: 800,
});

registryRedis.on("error", () => {});

export interface ServiceEndpoint {
  name: string;
  defaultUrl: string;
  healthPath: string;
}

export const MANAGED_SERVICES: ServiceEndpoint[] = [
  { name: "admin-auth-service", defaultUrl: process.env.ADMIN_AUTH_SERVICE || "http://localhost:4001", healthPath: "/health" },
  { name: "video-service", defaultUrl: process.env.VIDEO_SERVICE || "http://localhost:4002", healthPath: "/metrics" },
  { name: "category-service", defaultUrl: process.env.CATEGORY_SERVICE || "http://localhost:4003", healthPath: "/metrics" },
  { name: "file-service", defaultUrl: process.env.FILE_SERVICE || "http://localhost:4004", healthPath: "/metrics" },
  { name: "search-service", defaultUrl: process.env.SEARCH_SERVICE || "http://localhost:4005", healthPath: "/metrics" },
  { name: "engagement-service", defaultUrl: process.env.ENGAGEMENT_SERVICE || "http://localhost:4006", healthPath: "/metrics" },
  { name: "user-auth-service", defaultUrl: process.env.USER_AUTH_SERVICE || "http://localhost:4007", healthPath: "/metrics" },
  { name: "playback-session-service", defaultUrl: process.env.PLAYBACK_SESSION_SERVICE || "http://localhost:4008", healthPath: "/metrics" },
];

const memoryTargets = new Map<string, string[]>();
const rrCounters = new Map<string, number>();

const probeUrl = (url: string, timeoutMs = 1200): Promise<{ ok: boolean; statusCode: number; latencyMs: number }> => {
  const start = Date.now();
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      res.resume();
      const statusCode = res.statusCode || 0;
      resolve({ ok: statusCode > 0 && statusCode < 500, statusCode, latencyMs: Date.now() - start });
    });
    req.on("error", () => resolve({ ok: false, statusCode: 0, latencyMs: Date.now() - start }));
    req.on("timeout", () => {
      req.destroy();
      resolve({ ok: false, statusCode: 0, latencyMs: Date.now() - start });
    });
  });
};

export const refreshServiceRegistry = async (): Promise<void> => {
  try {
    if (registryRedis.status !== "ready") {
      await registryRedis.connect().catch(() => {});
    }

    for (const svc of MANAGED_SERVICES) {
      const check = await probeUrl(`${svc.defaultUrl}${svc.healthPath}`);
      const regKey = `registry:services:${svc.name}`;
      const payload = {
        name: svc.name,
        url: svc.defaultUrl,
        healthy: check.ok,
        latencyMs: check.latencyMs,
        checkedAt: new Date().toISOString(),
      };

      if (check.ok) {
        memoryTargets.set(svc.name, [svc.defaultUrl]);
      }

      if (registryRedis.status === "ready") {
        await registryRedis.hset(regKey, svc.defaultUrl, JSON.stringify(payload)).catch(() => {});
        await registryRedis.expire(regKey, 30).catch(() => {});
      }
    }
  } catch {
    // Non-fatal background sync
  }
};

export const startServiceRegistrySync = (intervalMs = 10000): void => {
  refreshServiceRegistry().catch(() => {});
  const timer = setInterval(() => {
    refreshServiceRegistry().catch(() => {});
  }, intervalMs);
  timer.unref();
};

export const resolveServiceTarget = (serviceName: string, fallbackUrl: string): string => {
  const candidates = memoryTargets.get(serviceName);
  if (!candidates || candidates.length === 0) return fallbackUrl;
  const idx = rrCounters.get(serviceName) || 0;
  rrCounters.set(serviceName, (idx + 1) % candidates.length);
  return candidates[idx] || fallbackUrl;
};

export const registerServiceInstance = async (req: Request, res: Response): Promise<void> => {
  const { name, url } = req.body || {};
  if (!name || !url || !/^https?:\/\//i.test(String(url))) {
    res.status(400).json({ success: false, error: "Valid service name and http/https url required" });
    return;
  }

  const cleanName = String(name).trim();
  const cleanUrl = String(url).trim().replace(/\/+$/, "");

  const existing = memoryTargets.get(cleanName) || [];
  if (!existing.includes(cleanUrl)) {
    memoryTargets.set(cleanName, [...existing, cleanUrl]);
  }

  try {
    if (registryRedis.status === "ready") {
      await registryRedis.hset(
        `registry:services:${cleanName}`,
        cleanUrl,
        JSON.stringify({ name: cleanName, url: cleanUrl, healthy: true, checkedAt: new Date().toISOString() })
      );
      await registryRedis.expire(`registry:services:${cleanName}`, 30);
    }
  } catch {}

  res.status(200).json({ success: true, name: cleanName, instances: memoryTargets.get(cleanName) });
};

export const getServiceRegistrySnapshot = async (_req: Request, res: Response): Promise<void> => {
  const services: Record<string, unknown[]> = {};
  for (const svc of MANAGED_SERVICES) {
    let entries: unknown[] = [];
    try {
      if (registryRedis.status === "ready") {
        const rawMap = await registryRedis.hgetall(`registry:services:${svc.name}`);
        entries = Object.values(rawMap || {}).map((v) => JSON.parse(v));
      }
    } catch {}
    if (entries.length === 0) {
      entries = [{ name: svc.name, url: svc.defaultUrl, healthy: true, source: "fallback" }];
    }
    services[svc.name] = entries;
  }

  res.status(200).json({ success: true, timestamp: new Date().toISOString(), services });
};

const probeBreakers = new Map<string, CircuitBreaker<[string], string>>();

const getOrCreateProbeBreaker = (targetBase: string): CircuitBreaker<[string], string> => {
  const existing = probeBreakers.get(targetBase);
  if (existing) return existing;

  const action = async (url: string): Promise<string> => {
    return new Promise((resolve, reject) => {
      const req = http.get(url, { timeout: 1500 }, (resp) => {
        if (resp.statusCode && resp.statusCode >= 500) {
          resp.resume();
          return reject(new Error(`Upstream status ${resp.statusCode}`));
        }
        let body = "";
        resp.on("data", (chunk) => (body += chunk));
        resp.on("end", () => resolve(body));
      });
      req.on("error", reject);
      req.on("timeout", () => {
        req.destroy();
        reject(new Error("Upstream timeout"));
      });
    });
  };

  const breaker = new CircuitBreaker(action, {
    timeout: 1500,
    errorThresholdPercentage: 50,
    volumeThreshold: 2,
    resetTimeout: 4000,
  });

  breaker.fallback(() => JSON.stringify({ degraded: true, message: "Fallback active via Opossum circuit breaker" }));
  probeBreakers.set(targetBase, breaker);
  return breaker;
};

export const probeServiceWithBreaker = async (req: Request, res: Response): Promise<void> => {
  const target = String(req.query.target || "").trim();
  if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(target)) {
    res.status(400).json({ success: false, error: "target must be a local http://localhost or http://127.0.0.1 URL" });
    return;
  }

  const parsed = new URL(target);
  const key = parsed.origin;
  const breaker = getOrCreateProbeBreaker(key);

  const raw = await breaker.fire(target);
  let data: unknown = raw;
  try {
    data = JSON.parse(raw);
  } catch {}

  const state = breaker.opened ? "OPEN" : breaker.halfOpen ? "HALF_OPEN" : "CLOSED";
  res.status(200).json({
    success: true,
    target,
    breakerState: state,
    stats: {
      failures: breaker.stats.failures,
      fallbacks: breaker.stats.fallbacks,
      successes: breaker.stats.successes,
    },
    data,
  });
};
