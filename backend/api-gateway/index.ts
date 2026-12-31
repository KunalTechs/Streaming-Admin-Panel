import "./src/config/tracing.js";
import "./src/config/env.js";
import express, { Request, Response, NextFunction } from "express";
import 'dotenv/config';
import http from "http";
import { createProxyMiddleware } from "http-proxy-middleware";
import { trace } from "@opentelemetry/api";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { v4 as uuidv4 } from "uuid";
import { 
    createRateLimitMiddleware, 
    authLimiter, 
    uploadLimiter, 
    searchLimiter, 
    heartbeatLimiter 
} from "./src/middleware/rateLimiter.js";
import { getDeepHealth } from "./src/controllers/health.controller.js";
import { metricsHandler, metricsMiddleware } from "./src/middleware/metrics.js";
import {
    startServiceRegistrySync,
    resolveServiceTarget,
    registerServiceInstance,
    getServiceRegistrySnapshot,
    probeServiceWithBreaker,
} from "./src/config/serviceRegistry.js";

const app = express();
app.disable("x-powered-by");
const PORT = process.env.PORT || 4000;

startServiceRegistrySync(10000);

// Shared HTTP Keep-Alive connection pool eliminates per-request TCP handshake latency
const proxyHttpAgent = new http.Agent({
    keepAlive: true,
    keepAliveMsecs: 30000,
    maxSockets: 256,
    maxFreeSockets: 64,
    timeout: 30000,
});

// Security and Logging Middleware
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors({ origin: true, credentials: true }));
app.use(morgan('dev'));
app.use(metricsMiddleware);

// --- DISTRIBUTED REQUEST TRACING (Correlation IDs + W3C OTel Trace ID) ---
app.use((req: Request, res: Response, next: NextFunction) => {
    const correlationId = (req.headers["x-correlation-id"] as string) || uuidv4();
    req.headers["x-correlation-id"] = correlationId;
    res.setHeader("X-Correlation-ID", correlationId);
    const spanCtx = trace.getActiveSpan()?.spanContext();
    if (spanCtx?.traceId) {
        res.setHeader("X-Trace-Id", spanCtx.traceId);
    }
    next();
});

// --- RATE LIMITERS (Centralized Redis Backed) ---
// Tier 1: Auth (Brute force protection: 5 reqs / 15 min per IP)
app.use('/api/auth/login', createRateLimitMiddleware(authLimiter, (req) => req.ip || "127.0.0.1"));

// Tier 2: Ingestion / Upload (Prevent worker queue saturation: 3 uploads / hr per Admin)
app.use('/api/videos/upload', createRateLimitMiddleware(uploadLimiter, (req) => req.user?.id || req.ip || "127.0.0.1"));

// Tier 3: Search (Elasticsearch memory protection: 30 reqs / min per IP/User)
app.use('/api/search', createRateLimitMiddleware(searchLimiter, (req) => req.user?.id || req.ip || "127.0.0.1"));

// Tier 4: Playback Heartbeats (1 pulse / 4s per userId+videoId)
app.post('/api/engagement/progress', createRateLimitMiddleware(heartbeatLimiter, (req) => `${req.user?.id || req.ip || "127.0.0.1"}:${req.body?.videoId || 'global'}`));

// --- PROXY ROUTES ---

// 1. Admin Auth Service
app.use('/api/auth', createProxyMiddleware({
    target: process.env.ADMIN_AUTH_SERVICE || "http://localhost:4001",
    router: () => resolveServiceTarget("admin-auth-service", process.env.ADMIN_AUTH_SERVICE || "http://localhost:4001"),
    changeOrigin: true,
    agent: proxyHttpAgent,
}));

// 2. Video Service
app.use('/api/videos', createProxyMiddleware({
    target: process.env.VIDEO_SERVICE || "http://localhost:4002",
    router: () => resolveServiceTarget("video-service", process.env.VIDEO_SERVICE || "http://localhost:4002"),
    changeOrigin: true,
    agent: proxyHttpAgent,
}));

// 3. Category Service
app.use('/api/categories', createProxyMiddleware({
    target: process.env.CATEGORY_SERVICE || "http://localhost:4003",
    router: () => resolveServiceTarget("category-service", process.env.CATEGORY_SERVICE || "http://localhost:4003"),
    changeOrigin: true,
    agent: proxyHttpAgent,
}));

// 4. File Service
app.use('/api/files', createProxyMiddleware({
    target: process.env.FILE_SERVICE || "http://localhost:4004",
    router: () => resolveServiceTarget("file-service", process.env.FILE_SERVICE || "http://localhost:4004"),
    changeOrigin: true,
    agent: proxyHttpAgent,
}));

// 5. Search Service
app.use('/api/search', createProxyMiddleware({
    target: process.env.SEARCH_SERVICE || "http://localhost:4005",
    router: () => resolveServiceTarget("search-service", process.env.SEARCH_SERVICE || "http://localhost:4005"),
    changeOrigin: true,
    agent: proxyHttpAgent,
}));

// 6. Engagement Service
app.use('/api/engagement', createProxyMiddleware({
    target: process.env.ENGAGEMENT_SERVICE || "http://localhost:4006",
    router: () => resolveServiceTarget("engagement-service", process.env.ENGAGEMENT_SERVICE || "http://localhost:4006"),
    changeOrigin: true,
    agent: proxyHttpAgent,
}));

// 7. Consumer User Auth Service
app.use('/api/user-auth', createProxyMiddleware({
    target: process.env.USER_AUTH_SERVICE || "http://localhost:4007",
    router: () => resolveServiceTarget("user-auth-service", process.env.USER_AUTH_SERVICE || "http://localhost:4007"),
    changeOrigin: true,
    agent: proxyHttpAgent,
}));

// 8. Playback Session & Concurrency Service
app.use('/api/sessions', createProxyMiddleware({
    target: process.env.PLAYBACK_SESSION_SERVICE || "http://localhost:4008",
    router: () => resolveServiceTarget("playback-session-service", process.env.PLAYBACK_SESSION_SERVICE || "http://localhost:4008"),
    changeOrigin: true,
    agent: proxyHttpAgent,
}));

app.get('/api/resilience/registry', getServiceRegistrySnapshot);
app.post('/api/resilience/register', express.json(), registerServiceInstance);
app.get('/api/resilience/probe', probeServiceWithBreaker);


app.get('/', (req: Request, res: Response) => res.send('API Gateway is live'));
app.get('/health', (req: Request, res: Response) => res.status(200).json({ status: 'HEALTHY' }));
app.get('/metrics', metricsHandler);
app.get('/api/health', (req: Request, res: Response) => res.status(200).json({ status: 'HEALTHY' }));
app.get('/health/deep', getDeepHealth);
app.get('/api/health/deep', getDeepHealth);

app.listen(PORT, () => {
    console.log(`API gateway is running on http://localhost:${PORT}`);
});
