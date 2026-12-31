# ⚡ Velorix — Distributed OTT Streaming Platform & Isolated Operations Studio

![CI](https://github.com/KunalTechs/Streaming-Admin-Panel/actions/workflows/ci.yml/badge.svg)

Velorix is an enterprise-styled, event-driven video streaming platform engineered with a **Database-per-Service Microservices Architecture** and **strict portal isolation** between the **Consumer Streaming Portal (`:3001`)** and the **Internal Admin Operations Studio (`:3002`)** — matching how real OTT platforms (Netflix, JioHotstar, Prime Video) separate public playback from internal studio operations.

It combines **direct-to-S3 presigned multi-GB ingestion**, a **Transactional Outbox -> Apache Kafka (KRaft)** event backbone, **4-tier Adaptive Bitrate (ABR) FFmpeg transcoding** (`360p/480p/720p/1080p` + multi-audio + WebVTT subtitles + trick-play scrubbing sprite sheets + **authenticated AES-128 HLS key delivery**), **L1+L2 Redis singleflight caching & instant JWT revocation**, an **Nginx Edge CDN cache (`:8080`)**, **2-stage personalized recommendations**, **Elasticsearch fuzzy search & autocomplete**, **k6 + FFmpeg + Opossum chaos benchmarks**, and a complete **LGTM observability stack** (**Loki, Grafana, Tempo, Prometheus**).

---

## 📑 Table of Contents
- [🏛️ Architectural Invariants & Capabilities](#️-architectural-invariants--capabilities)
- [🧩 Microservices & Portal Port Registry](#-microservices--portal-port-registry)
- [🏗️ System Architecture & Workflows](#️-system-architecture--workflows)
  - [1. Direct-to-S3 Ingestion & Transactional Outbox](#1-direct-to-s3-ingestion--transactional-outbox)
  - [2. Isolated ABR Transcoder, Scrubbing Sprites & Authenticated AES-128 HLS Key Delivery](#2-isolated-abr-transcoder-scrubbing-sprites--authenticated-aes-128-hls-key-delivery)
  - [3. High-Throughput Playback, Screen Limits & Retention Funnels](#3-high-throughput-playback--screen-limits--retention-funnels)
  - [4. Real-Time 2-Stage ML Recommendation Engine](#4-real-time-2-stage-ml-recommendation-engine)
  - [5. Gateway Keep-Alive, Redis Service Registry & Opossum Circuit Breakers](#5-gateway-keep-alive-redis-service-registry--opossum-circuit-breakers)
- [🔭 Observability & LGTM Telemetry Stack](#-observability--lgtm-telemetry-stack)
- [🎨 Frontend Portals & Custom HLS Player](#-frontend-portals--custom-hls-player)
- [📂 Repository Structure](#-repository-structure)
- [⚙️ Prerequisites & Backing Infrastructure](#️-prerequisites--backing-infrastructure)
- [🔐 Environment Variables Reference](#-environment-variables-reference)
- [🚀 Quick Start & Launch Guide](#-quick-start--launch-guide)
- [📡 Complete REST API Reference (via API Gateway `:4000`)](#-complete-rest-api-reference-via-api-gateway-4000)
- [📬 Kafka Event Topics & Payload Schemas](#-kafka-event-topics--payload-schemas)
- [🧪 Load Testing, Transcoder Benchmarks & Chaos Engineering](#-load-testing-transcoder-benchmarks--chaos-engineering)
- [🛡️ Security, Identity & RBAC Matrix](#️-security-identity--rbac-matrix)

---

## 🏛️ Architectural Invariants & Capabilities

```text
┌───────────────────────────────────────────────────────────────────────────────────────────────┐
│                                 CORE ARCHITECTURAL INVARIANTS                                 │
├───────────────────────────────────────────────────────────────────────────────────────────────┤
│ 1. Dual-Portal Isolation     : Separate Vite apps (:3001 Consumer vs :3002 Admin Studio) &    │
│                                isolated JWT secrets (user-auth-service vs admin-auth-service).│
│ 2. Zero Media Tunneling      : Multi-GB uploads & HLS streams bypass Node.js API memory via   │
│                                presigned S3 URLs and Nginx Edge CDN (:8080) -> MinIO (:9000). │
│ 3. Transactional Outbox      : Video metadata & OutboxEvent commit atomically in Prisma/MySQL │
│                                before asynchronous dispatch to Apache Kafka (KRaft).          │
│ 4. Two-Tier Stampede Guard   : L1 in-memory (3s) + L2 Redis versioned cache with singleflight │
│                                deduplication & O(1) INCR invalidation (zero KEYS * scans).    │
│ 5. Instant Redis Revocation  : Suspended accounts & force-logouts block active JWTs immediately│
│                                in verifyUserToken / protect middleware via Redis MGET checks. │
│ 6. Full LGTM Distributed Obs : Prometheus /metrics + Loki logs + OpenTelemetry -> Tempo traces│
│                                propagated across HTTP -> Kafka -> BullMQ -> FFmpeg workers.   │
└───────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 🧩 Microservices & Portal Port Registry

| Service / App | Port | Primary Datastore(s) | Core Responsibilities | Health / Metrics |
|---|---:|---|---|---|
| **api-gateway** | `4000` | Redis (Sentinel/Master) | Reverse proxy with shared HTTP Keep-Alive socket pool (`256` max sockets), `X-Correlation-ID` & `X-Trace-Id`, tiered Redis rate limiters, dynamic Redis Service Registry, and Opossum circuit breakers | `/api/health`, `/api/health/deep`, `/metrics` |
| **admin-auth-service** | `4001` | MongoDB + Redis | Staff RBAC (`admin` / `superadmin`), JWT + refresh rotation, Kafka audit log consumer, cached `protect` middleware, instant Redis revocation | `/health`, `/metrics` |
| **video-service** | `4002` | MySQL (`3307`) + Redis | Movies, Web Series/Seasons/Episodes, Editorial Collections, Hero Spotlight ordering, scheduled publishing (`DRAFT`/`SCHEDULED`/`PUBLISHED`), Transactional Outbox publisher, L1+L2 Redis cache, `HINCRBY` view buffer, SSE transcode stream, AES-128 `/hls-key` | `/metrics` |
| **category-service** | `4003` | MySQL (`3308`) + Redis | Hierarchical content genres/categories, Redis HA caching, Kafka `category-events` producer | `/metrics` |
| **file-service** | `4004` | MinIO S3 + Redis | Direct presigned single & multipart S3 upload URLs, Edge signed HLS URLs (`/signed-url`), storage audit (`/list`, `/objects`), subtitle streaming, Kafka deletion cleanup | `/metrics` |
| **search-service** | `4005` | Elasticsearch + Redis | Multi-field fuzzy search, Edge autocomplete (`/suggest`), O(1) versioned Redis search cache, Kafka sync consumer | `/metrics` |
| **engagement-service** | `4006` | MySQL (`3307`) + Redis + Kafka | 5s playback heartbeats, resume continuity (`30d` TTL), Continue Watching, Watchlist, Emoji Reactions (`matchPercent`), 2-Stage Personalized Recommendations, First-Party Retention Funnels (`25%/50%/75%/90%`) | `/metrics` |
| **user-auth-service** | `4007` | MongoDB + Redis | Consumer signup/login, silent refresh token rotation, multi-profile households (`Adult` + `Kids Safe Mode` + PIN verification), cached `/me`, admin subscriber moderation, instant Redis suspension/logout guard | `/metrics` |
| **playback-session-service** | `4008` | Redis | Concurrent screen enforcement per account, Redis TTL screen locks (`/start`, `/heartbeat`, `/end`), live stream termination in Admin Studio | `/metrics` |
| **transcoder-worker** | `9100` | Redis (BullMQ) + MinIO + Scratch FS | Consumes `VIDEO_UPLOADED`, FFprobe checks, parallel 4-tier ABR FFmpeg HLS + multi-audio/subtitles + `10×10` scrubbing sprite sheets + AES-128 HLS packaging (authenticated key delivery), Redis Pub/Sub `%` stream, DLQ routing | `http://localhost:9100/metrics` |
| **nginx-edge-cdn** | `8080` | Local SSD Cache -> MinIO | Edge cache (`5s` `.m3u8`, `365d` immutable `.ts`/`.vtt`/sprites), `proxy_cache_lock`, burst rate limits, optional `secure_link` enforcement, CORS headers | `http://localhost:8080/health` |
| **Consumer Portal** | `3001` | Browser Storage | Isolated viewer web app (`vite --port 3001`) | `http://localhost:3001` |
| **Admin Operations Studio** | `3002` | Browser Storage | Isolated internal studio (`vite --mode admin --port 3002`) | `http://localhost:3002` |

---

## 🏗️ System Architecture & Workflows

```mermaid
graph TD
    Viewer["📺 Consumer Portal (:3001)"] -->|REST APIs| Gateway["🌐 API Gateway (:4000)\nKeep-Alive + Rate Limit + Registry + Opossum"]
    Admin["🛠️ Admin Operations Studio (:3002)"] -->|Admin APIs + SSE| Gateway
    Viewer -->|HLS .m3u8 / .ts / sprites| EdgeCDN["🚀 Nginx Edge CDN (:8080)"]
    EdgeCDN -->|Cache Miss| MinIO["🪣 MinIO Object Storage (:9000)"]

    subgraph "Microservices Mesh"
        Gateway --> AdminAuth["🔐 Admin Auth (:4001)"]
        Gateway --> VideoSvc["🎬 Video Service (:4002)"]
        Gateway --> CategorySvc["🗂️ Category Service (:4003)"]
        Gateway --> FileSvc["📁 File Service (:4004)"]
        Gateway --> SearchSvc["🔍 Search Service (:4005)"]
        Gateway --> EngagementSvc["📊 Engagement & Recs (:4006)"]
        Gateway --> UserAuth["👤 User Auth & Profiles (:4007)"]
        Gateway --> SessionSvc["📱 Playback Sessions (:4008)"]
        Transcoder["⚙️ Transcoder Worker (:9100)"]
    end

    subgraph "Data & Event Backbone"
        Kafka[["📡 Apache Kafka KRaft (:9092)"]]
        Redis[("⚡ Redis Master/Replica/Sentinel (:6379/:26379)")]
        MySQL[("🐬 MySQL Video (:3307) & Category (:3308)")]
        Mongo[("🍃 MongoDB Auth Stores")]
        ES[("🔎 Elasticsearch (:9200)")]
    end

    VideoSvc --> MySQL
    VideoSvc --> Redis
    VideoSvc --> Kafka
    EngagementSvc --> MySQL
    EngagementSvc --> Redis
    EngagementSvc --> Kafka
    CategorySvc --> MySQL
    CategorySvc --> Redis
    SearchSvc --> ES
    SearchSvc --> Redis
    Kafka <--> Transcoder
    Kafka --> SearchSvc
    Kafka --> FileSvc
    Transcoder --> MinIO
    FileSvc --> MinIO
    UserAuth --> Mongo
    UserAuth --> Redis
    AdminAuth --> Mongo
    AdminAuth --> Redis
    SessionSvc --> Redis
```

### 1. Direct-to-S3 Ingestion & Transactional Outbox
```mermaid
sequenceDiagram
    autonumber
    actor Studio as Admin Studio (:3002)
    participant FileSvc as File Service (:4004)
    participant S3 as MinIO / S3 (:9000)
    participant VideoSvc as Video Service (:4002)
    participant DB as MySQL + OutboxEvent
    participant Kafka as Kafka (video-events)

    Studio->>FileSvc: POST /api/files/generate-presigned-url (or multipart)
    FileSvc-->>Studio: Returns S3 Presigned PUT URL + fileKey
    Studio->>S3: Direct Binary Chunked PUT (Zero API Memory Tunneling)
    Studio->>VideoSvc: POST /api/videos/upload (metadata, introStartSec, creditsStartSec)
    VideoSvc->>DB: Atomic Transaction: INSERT Video (PENDING) + OutboxEvent (VIDEO_UPLOADED)
    VideoSvc-->>Studio: HTTP 201 + Live SSE TranscodeProgress stream
    VideoSvc->>Kafka: Outbox Poller (3s) publishes VIDEO_UPLOADED + W3C traceparent
```

### 2. Isolated ABR Transcoder, Scrubbing Sprites & Authenticated AES-128 HLS Key Delivery
1. `transcoder-worker` consumes `VIDEO_UPLOADED` from Kafka (`SET NX` Redis idempotency lock prevents duplicate runs) and queues a BullMQ job on `transcode-video-queue`.
2. `video.worker.ts` downloads raw media to isolated local scratch storage (`/tmp` / OS temp, guaranteed cleanup in `finally`), probes tracks via `FFprobe`, and runs `transcodeHLS`:
   - **4-Tier ABR Video Matrix:** `360p (800k)`, `480p (1400k)`, `720p (2800k)`, `1080p (5000k)` (`libx264`, `-preset veryfast`, `10s` HLS chunks).
   - **Multi-Audio & Subtitles:** Packages each embedded audio stream (`audio_0.m3u8`, etc.) and embedded/external `.srt`/`.vtt` files into WebVTT playlists.
   - **Authenticated AES-128 HLS Key Delivery:** Derives deterministic 16-byte keys via `HMAC-SHA256(HLS_DRM_SECRET, videoId)` (`-hls_key_info_file` pointing to JWT-protected `/api/videos/hls-key/:videoId`, enforced with consumer/staff JWT verification, Redis suspension/revocation checks, and Kids rating limits), removing local `enc.key`/`enc.keyinfo` files before uploading to MinIO so raw keys are never stored in S3.
   - **Trick-Play Scrubbing Sprites:** Generates `10×10` JPEG sprite sheets (`160×90` tiles) and `thumbnails.vtt` (`#xywh=x,y,w,h` cues) for Netflix-style seekbar frame previews.
   - **Live Telemetry:** Publishes `%` progress over Redis Pub/Sub `transcode-progress` -> SSE stream in Admin Studio.
3. Emits `TRANSCODING_FINISHED` -> `video-service` updates status to `READY`, bumps `video:cache:version`, and `search-service` updates Elasticsearch (`status: READY`).

### 3. High-Throughput Playback, Screen Limits & Retention Funnels
```mermaid
sequenceDiagram
    autonumber
    actor Viewer as Consumer Portal (:3001)
    participant Session as Playback Session (:4008)
    participant Engage as Engagement Service (:4006)
    participant Redis as Redis HA (:6379)
    participant MySQL as MySQL (:3307)
    participant Kafka as Kafka (playback-heartbeats)

    Viewer->>Session: POST /api/sessions/start (Enforce max concurrent screens)
    Viewer->>Engage: GET /api/engagement/resume/:profileId/:videoId (Redis -> MySQL fallback)
    loop Every 4-5s During Playback
        Viewer->>Engage: POST /api/engagement/progress (seconds, durationSeconds)
        Engage->>Redis: SET user:{profileId}:resume:{videoId} (EX 30 days)
        Engage->>MySQL: Async UPSERT video_progress
        Engage->>Kafka: Emit playback-heartbeats
    end
    Note over Engage,MySQL: Admin /api/engagement/analytics computes Start -> 25% -> 50% -> 75% -> 90%+ Retention Funnels
```

### 4. Real-Time 2-Stage ML Recommendation Engine
- **Affinity Signals (`Redis ZSET` `user:{profileId}:affinities` + `video:{id}:cowatch`):**
  - Watchlist save: `+2` | Positive Emoji (`🔥❤️🤯😂👏`): `+3` | Negative Emoji (`😢😐👎` / `-2`) | Debounced Playback Heartbeat (`60s` lock): `+1` | Completion (`>=90%`): `+3` + `cowatch` link | Early Bounce (`10s–30s`): `-1.5` penalty.
- **2-Stage Retrieval & Ranking (`GET /api/engagement/recommendations/:profileId`):**
  - **Stage 1 (Candidates):** Fetches live published `READY` titles excluding `user:{profileId}:seen_videos` (falls back to trending cold-start when new).
  - **Stage 2 (Scoring & Diversity):** Computes `IDF-normalized cosine tag affinity * 0.45 + ln(1 + views) * 0.25 + exp(-0.015 * daysSincePublish) * 0.30`, then applies an **MMR Diversity Re-Ranking Pass** so genre/series rails stay varied.

### 5. Gateway Keep-Alive, Redis Service Registry & Opossum Circuit Breakers
- `api-gateway` shares one `http.Agent({ keepAlive: true, maxSockets: 256, maxFreeSockets: 64 })` across all 8 downstream proxy targets.
- `serviceRegistry.ts` health-probes services every `10s`, persists active endpoints in Redis (`registry:services:<name>`, 30s TTL), and resolves proxy destinations dynamically via `resolveServiceTarget`.
- `circuitBreaker.ts` + `/api/resilience/probe` wrap upstream requests in **Opossum** (`CLOSED -> OPEN` fallback `HTTP 200` -> `HALF_OPEN -> CLOSED`), while `engagement-service` wraps internal `video-service` calls in fast-fail circuit protection.

---

## 🔭 Observability & LGTM Telemetry Stack

Every service exports `/metrics` (`Prometheus`) and OpenTelemetry traces (`Tempo`), alongside centralized logs (`Loki`/`Promtail`) visualized in **Grafana (`http://localhost:3000`, `admin`/`admin`)**:

```text
[ Incoming HTTP Request ]
          │  (X-Correlation-ID + W3C traceparent injected)
          ▼
[ API Gateway (:4000) ] ──► [ Microservices (:4001–:4008) ] ──► [ Kafka ] ──► [ Transcoder (:9100) ]
          │                              │                                             │
          ├── /metrics ──────────────────┴──► [ Prometheus (:9090, 10s scrape) ] ──────┤
          ├── OTLP HTTP (:4318) ────────────► [ Grafana Tempo (:3200) ] ───────────────┼──► [ Grafana (:3000) ]
          └── ./logs/*.log ──► [ Promtail ] ► [ Loki (:3100, traceId <-> logs link) ] ─┘
```

---

## 🎨 Frontend Portals & Custom HLS Player

- **Consumer Streaming Portal (`http://localhost:3001`):**
  - Hero Spotlight banner carousel, Top 10 rail, Continue Watching rail, Personalized Recommendations, Dynamic Editorial Collections, Movies, Series (Seasons & Episodes), Instant Search, MyList Watchlist, Profile Switcher (`Kids Safe Mode` rating cap `U`/`U/A 7+`/`U/A 13+` + **Parental PIN Lock** when switching from Kids -> PIN-protected Adult profiles), and Emoji Reactions (`Match %`).
  - **`HlsPlayer.tsx` Engine:** Dynamic quality switcher, multi-audio & subtitle tracks, **Sprite Sheet hover frame preview**, **Skip Intro ->** (`introStartSec`–`introEndSec`), **Up Next** episode auto-countdown (`creditsStartSec`), **ABR bandwidth memory** (`velorix_abr_bw_bps` in `localStorage`), encrypted HLS key credentials (`withCredentials`), Theater Stage, Picture-in-Picture, and full keyboard shortcuts (`Space`/`K`, `F`, `M`, `C`, `J`/`L`/Arrows).
- **Admin Operations Studio (`http://localhost:3002`):**
  - Operations Dashboard + Deep Infrastructure Health & Latency widget, Video & Series Catalog manager (live SSE **TranscodeProgress** bars, post-upload subtitle & asset swapping, Skip Intro/Credits inputs, S3 storage inspection & bulk cleanup), Home Merchandising & Hero Slide Ordering + Scheduled Collections, Engagement & **First-Party Retention Funnels** + CSV export + Live Screen Termination, Subscriber Moderation (suspend/activate/force-logout all devices), Categories, and Admin RBAC + Kafka Audit Logs.

---

## 📂 Repository Structure

```text
Streaming Admin Panel/
├── backend/
│   ├── api-gateway/
│   │   ├── index.ts                         # Keep-Alive proxy routes, correlation & OTel X-Trace-Id, resilience endpoints
│   │   └── src/
│   │       ├── config/serviceRegistry.ts    # Redis service discovery & Opossum breaker probe
│   │       ├── config/tracing.ts            # OpenTelemetry OTLP exporter
│   │       ├── controllers/health.controller.ts # Redis-cached /api/health/deep aggregator
│   │       └── middleware/                  # rateLimiter.ts, circuitBreaker.ts, metrics.ts
│   ├── admin-auth-service/src/              # config/(db,kafka,redis,tracing), controllers, middlewares, models, routes, events
│   ├── user-auth-service/src/               # config/(kafka,redis,tracing), controllers/userAuthController.ts, middleware, models, routes
│   ├── video-service/
│   │   ├── prisma/schema.prisma             # Video, Series, Collection, CollectionItem, OutboxEvent, Admin
│   │   └── src/                             # config/(redis,tracing), controllers/(video,series,merchandising), events, services/outbox, routes
│   ├── category-service/src/                # prisma, config/(kafka,redis,tracing), controllers, events, routes
│   ├── file-service/src/                    # config/(s3,kafka,tracing), controllers/s3.controller.ts, routes/s3.routes.ts, events
│   ├── search-service/src/                  # config/(elasticsearch,redis,tracing), services/(indexing,search), events/search.consumer.ts
│   ├── engagement-service/src/              # controllers/(engagement,watchlist,reaction,recommendation), config/(db,redis,kafka,tracing), events
│   ├── playback-session-service/src/        # controllers/sessionController.ts, routes/sessionRoutes.ts, middleware/metrics.ts
│   └── transcoder-worker/
│       ├── scripts/transcoder-benchmark.ts  # Isolated 1080p ABR Concurrency=1 vs Concurrency=2 CPU benchmark
│       └── src/                             # config/(s3,redis,kafka,tracing), events, services/(ffmpeg,s3,transcode.queue), workers/video.worker.ts
├── frontend/src/
│   ├── components/                          # auth/(UserAuthModal,ProfileSelectorModal), home/, layout/, player/HlsPlayer.tsx, upload/, health/, common/
│   ├── pages/
│   │   ├── user/                            # HomePage.tsx, SearchPage.tsx, WatchPage.tsx
│   │   └── admin/                           # AdminDashboardPage, VideoManagementPage, AdminMerchandisingPage, AdminEngagementPage, CategoryManagementPage, AdminUsersPage, SystemHealthPage, AdminLoginPage
│   ├── services/                            # api.client.ts, video, engagement, search, upload, category, session, userAuth, adminAuth, health
│   ├── store/                               # Zustand stores (useAuthStore, useUserAuthStore, useCategoryStore, useWatchlistStore)
│   └── types/                               # Strict TypeScript domain interfaces
├── nginx/nginx.conf.template                # Edge CDN HLS proxy cache + burst limiter + secure_link checks
├── observability/
│   ├── prometheus/prometheus.yml            # 10s scrape config for all 10 microservices
│   ├── grafana/provisioning/                # Prometheus, Loki & Tempo datasources (tracesToLogsV2) + velorix-overview dashboard
│   ├── tempo/tempo-config.yml               # OTLP HTTP (:4318) & Query (:3200)
│   ├── loki/loki-config.yml                 # Local TSDB log storage
│   └── promtail/promtail-config.yml         # Scrapes ./logs/*.log
├── load-tests/
│   ├── catalog-search-load.js               # 250 VU k6 Home/Catalog/Search benchmark
│   ├── playback-heartbeat-load.js           # 500 VU k6 Heartbeat + Recommendation benchmark
│   ├── hls-media-load.js                    # 150 VU k6 live .m3u8 + 1080p .ts media delivery benchmark
│   ├── chaos-resilience-test.ps1            # Registry + /metrics + live Opossum fault-injection drill
│   └── README.md                            # Load & chaos operational guide
├── docker-compose.yml                       # Kafka, MySQL (3307/3308), Redis Sentinel HA, Elasticsearch, MinIO, Nginx Edge (:8080)
├── docker-compose.observability.yml         # Prometheus, Loki, Promtail, Tempo, Grafana
├── start-services.js                        # Unified multi-service runner & structured log writer
└── package.json                             # Root scripts (dev, dev:backend, start:user, start:admin, docker:up)
```

---

## ⚙️ Prerequisites & Backing Infrastructure

- **Node.js** `v20+` / **npm** `v10+`
- **Docker & Docker Compose**
- **FFmpeg & FFprobe** installed locally on `PATH`
- **k6** *(optional, for load testing)*

| Component | Host Port(s) | Credentials / Config |
|---|---|---|
| MySQL (Video + Engagement) | `3307` | DB: `video_service_db` (configured via `.env`) |
| MySQL (Category) | `3308` | DB: `category_db` (configured via `.env`) |
| MongoDB | `27017` | Used by `admin-auth-service` (`:4001`) and `user-auth-service` (`:4007`) |
| Redis Master / Insight / Sentinel | `6379` / `8001` / `26379` | HA Master + Replica + Sentinel |
| Apache Kafka (KRaft) | `9092` | `video-events`, `category-events`, `playback-heartbeats`, `admin-events`, DLQs |
| Elasticsearch | `9200` | Single-node cluster |
| MinIO S3 & Console | `9000` / `9001` | Configured via `.env` (`AWS_ACCESS_KEY` / `AWS_SECRET_KEY`) |
| Nginx Edge CDN Proxy | `8080` | Caches `.m3u8`, `.ts`, `.vtt`, and sprites over MinIO (`:9000`) |
| Grafana / Prometheus / Tempo / Loki | `3000` / `9090` / `3200, 4318` / `3100` | Observability stack (Grafana container defaults) |

---

## 🔐 Environment Variables Reference

Every microservice and Docker stack fails fast at startup when required secrets or credentials are unset (no hardcoded fallbacks). See `.env.example`, `frontend/.env.example`, and each `backend/<service>/.env.example`.

| Variable | Default / Example | Service(s) | Purpose |
|---|---|---|---|
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_URL` | `localhost` / `6379` / `redis://127.0.0.1:6379` | All Services | Caching, Sentinel, BullMQ, service registry, rate limiting, JWT revocation |
| `DATABASE_URL` | `mysql://<USER>:<PASSWORD>@localhost:3307/video_service_db` | `video-service`, `category-service` | Prisma MySQL datasource (required) |
| `DB_USER` / `DB_PASSWORD` | Set in `.env` | `engagement-service` | MySQL pool credentials (required) |
| `MONGO_URI` | `mongodb://localhost:27017/...` | `admin-auth-service`, `user-auth-service` | Admin & Consumer MongoDB stores |
| `JWT_SECRET` / `USER_JWT_SECRET` | Dedicated separate 256-bit secrets | `admin-auth`, `user-auth`, `video`, `category`, `file`, `playback-session` | Isolated Admin Staff vs Consumer Subscriber JWT verification (required) |
| `AWS_ACCESS_KEY` / `AWS_SECRET_KEY` | Set in `.env` | Root Docker (MinIO), `file-service`, `transcoder-worker` | MinIO S3 object storage credentials (required) |
| `AWS_ENDPOINT` / `CLOUDFRONT_URL` | `http://localhost:9000` / `http://localhost:9000/videos` | `file-service`, `video-service`, `transcoder-worker` | MinIO S3 & CDN base URL (`http://localhost:8080/videos` for Nginx Edge) |
| `SECURE_LINK_SECRET` | Set in `.env` | `nginx-edge-cdn`, `file-service` | Shared `ngx_http_secure_link_module` signing secret (required) |
| `ENABLE_HLS_ENCRYPTION` | `true` (`!= "false"`) | `transcoder-worker` | Enables AES-128 HLS packaging during FFmpeg ABR runs |
| `HLS_DRM_SECRET` | Required 256-bit hex secret | `transcoder-worker`, `video-service` | Shared HMAC-SHA256 secret for authenticated AES-128 HLS key delivery |
| `VITE_API_BASE_URL` / `VITE_API_PROXY_TARGET` | `/api` / `http://localhost:4000` | `frontend` | Browser API base URL & Vite dev proxy target |
| `TRANSCODER_CONCURRENCY` | `1` | `transcoder-worker` | Parallel FFmpeg BullMQ jobs per worker instance |
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` | `http://localhost:4318/v1/traces` | All Instrumented Services | Grafana Tempo OTLP/HTTP trace ingestion endpoint |

---

## 🚀 Quick Start & Launch Guide

### 1. Copy `.env.example` to `.env` and Set Secrets
```powershell
# Root Docker & Nginx environment
Copy-Item .env.example .env

# Frontend & all backend microservices
Copy-Item frontend/.env.example frontend/.env
$services = @("api-gateway","admin-auth-service","video-service","category-service","file-service","search-service","engagement-service","user-auth-service","playback-session-service","transcoder-worker")
foreach ($s in $services) { Copy-Item "backend/$s/.env.example" "backend/$s/.env" }
```
Replace all `CHANGE_ME` values in `.env` and each service's `.env` before starting (ensuring shared secrets like `JWT_SECRET`, `USER_JWT_SECRET`, `HLS_DRM_SECRET`, `SECURE_LINK_SECRET`, and MinIO/MySQL credentials match across services that share them).

### 2. Start Backing Infrastructure & Observability Stack
```bash
docker compose up -d
docker compose -f docker-compose.observability.yml up -d
```

### 3. Install Dependencies (Backend Services & Frontend)
```powershell
npm install --prefix frontend
$services = @("api-gateway","admin-auth-service","video-service","category-service","file-service","search-service","engagement-service","user-auth-service","playback-session-service","transcoder-worker")
foreach ($s in $services) { npm install --prefix "backend/$s" }
```

### 4. Generate & Sync Prisma Client (Video & Category Services)
```bash
cd backend/video-service && npx prisma generate && npx prisma db push
```

### 5. Launch All Microservices + Both Frontend Portals
```bash
npm run dev
```
- **Consumer Streaming Portal:** `http://localhost:3001`
- **Admin Operations Studio:** `http://localhost:3002` *(bootstrap the first Superadmin via `POST /api/auth/register`, or set `SEED_ADMIN_EMAIL` & `SEED_ADMIN_PASSWORD` (min 12 chars) in `backend/admin-auth-service/.env`)*
- **API Gateway:** `http://localhost:4000`
- **Grafana (LGTM Dashboards):** `http://localhost:3000`

*(Backend only: `npm run dev:backend`. Frontend separately: `npm run dev:user --prefix frontend` & `npm run dev:admin --prefix frontend`.)*

---

## 📡 Complete REST API Reference (via API Gateway `:4000`)

### 1. Admin Staff Auth & RBAC (`/api/auth`)
| Method | Endpoint | Auth Required | Description |
|---|---|---|---|
| `POST` | `/api/auth/register` | Open on 1st admin, else `superadmin` | Bootstrap root Superadmin or register Admin Staff |
| `POST` | `/api/auth/login` | No | Authenticate staff & issue JWT + `HttpOnly` refresh cookie |
| `POST` | `/api/auth/refresh-token` | Cookie | Silent Admin Studio access token refresh |
| `POST` | `/api/auth/logout` | Staff JWT | Clear cookies & revoke refresh token |
| `GET` | `/api/auth/profile` | Staff JWT | Fetch cached Admin profile |
| `GET` | `/api/auth/all-admins` | `superadmin` | List all admin accounts |
| `PATCH` | `/api/auth/update-role/:id` | `superadmin` | Update admin RBAC role + invalidate profile cache |
| `DELETE` | `/api/auth/delete-admin/:id` | `superadmin` | Delete admin + instant Redis revocation |
| `GET` | `/api/auth/audit-logs` | `superadmin` | Fetch Kafka-ingested audit logs |

### 2. Consumer Auth, Household Profiles & Subscriber Moderation (`/api/user-auth`)
| Method | Endpoint | Auth Required | Description |
|---|---|---|---|
| `POST` | `/api/user-auth/signup` | No | Create subscriber account + default profile |
| `POST` | `/api/user-auth/login` | No | Authenticate consumer (blocks suspended accounts) |
| `POST` | `/api/user-auth/refresh` | Refresh Token | Rotate consumer refresh token |
| `GET` | `/api/user-auth/me` | Consumer JWT | Fetch cached user + household profiles (`hasPin`, Kids flag) |
| `POST` | `/api/user-auth/profile` | Consumer JWT | Create Adult or Kids profile (up to 5, optional PIN) |
| `POST` | `/api/user-auth/profiles/:profileId/verify-pin` | Consumer JWT | Verify Parental PIN before exiting Kids Safe Mode |
| `DELETE` | `/api/user-auth/profile/:profileId` | Consumer JWT | Remove household profile |
| `POST` | `/api/user-auth/logout-all` | Consumer JWT | Revoke all consumer device sessions |
| `GET` | `/api/user-auth/admin/users` | Staff JWT | Searchable paginated subscriber list + active device counts |
| `PATCH` | `/api/user-auth/admin/users/:userId/status` | Staff JWT | Suspend/reactivate subscriber + instant Redis access block |
| `POST` | `/api/user-auth/admin/users/:userId/logout-all` | Staff JWT | Force-logout subscriber from all devices immediately |

### 3. Video Catalog, Series, Merchandising & Authenticated AES-128 HLS Key Delivery (`/api/videos`)
| Method | Endpoint | Auth Required | Description |
|---|---|---|---|
| `GET` | `/api/videos` | Optional | Paginated videos (enforces release visibility for consumers; L1+L2 Redis cached) |
| `GET` | `/api/videos/detail/:id` | Optional | Full video detail + series episodes + intro/credits cues |
| `POST` | `/api/videos/upload` | Staff JWT | Persist metadata & queue `VIDEO_UPLOADED` atomically via Outbox |
| `PUT` | `/api/videos/:id` | Staff JWT | Update metadata, assets, publish window, or `introStartSec`/`introEndSec`/`creditsStartSec` |
| `DELETE` | `/api/videos/:id` | Staff JWT | Remove video & cascade S3/FFmpeg/ES cleanup via Kafka |
| `POST` | `/api/videos/:id/subtitles` | Staff JWT | Attach post-upload `.vtt`/`.srt` subtitle track |
| `DELETE` | `/api/videos/:id/subtitles/:language` | Staff JWT | Remove external subtitle track |
| `POST` | `/api/videos/:id/view` | Optional | Increment buffered view count (`HINCRBY video:views:buffer`) |
| `GET` | `/api/videos/transcode-progress/:videoId` | Public | Real-time SSE stream of FFmpeg `%` transcode progress |
| `GET` | `/api/videos/hls-key/:videoId` | Consumer / Staff JWT | Retrieve HMAC-derived AES-128 HLS decryption key |
| `GET` | `/api/videos/series` | Optional | List Web Series containers & episodes |
| `GET` | `/api/videos/merchandising/home` | Optional | Hero Spotlight slides, live Editorial Collections & catalog (Redis cached) |
| `PUT` | `/api/videos/merchandising/hero-order` | Staff JWT | Reorder Hero Spotlight slides |
| `POST` | `/api/videos/merchandising/collections` | Staff JWT | Create curated Editorial Collection rail |

### 4. Categories, Files, Search, Engagement & Resilience
| Domain | Method | Endpoint | Auth | Description |
|---|---|---|---|---|
| **Categories** | `GET` | `/api/categories` | Public | List cached categories |
| **Categories** | `POST` | `/api/categories/create` | Staff JWT | Create category + invalidate cache + emit Kafka event |
| **Files (S3)** | `POST` | `/api/files/generate-presigned-url` | Staff JWT | Presigned PUT URL for video/poster/backdrop/subtitle |
| **Files (S3)** | `POST` | `/api/files/signed-url` | Consumer/Staff JWT | Generate Nginx Edge `secure_link` URL |
| **Files (S3)** | `GET` / `DELETE` | `/api/files/list`, `/api/files/objects` | Staff JWT | Audit MinIO bucket objects & bulk delete orphans |
| **Search** | `GET` | `/api/search?q=...&category=...` | Public (Rate-Limited) | Elasticsearch fuzzy search (O(1) versioned Redis cache) |
| **Search** | `GET` | `/api/search/suggest?q=...` | Public (Rate-Limited) | Autocomplete prefix suggestions (Redis cached) |
| **Engagement** | `POST` | `/api/engagement/progress` | Public/Consumer | 5s playback heartbeat (Redis resume + MySQL upsert + Kafka) |
| **Engagement** | `GET` | `/api/engagement/resume/:userId/:videoId` | Public/Consumer | Fetch resume timestamp (Redis -> MySQL) |
| **Engagement** | `GET` | `/api/engagement/recommendations/:profileId` | Public/Consumer | 2-Stage ML personalized recommendations + MMR diversity |
| **Engagement** | `POST` | `/api/engagement/reactions/toggle` | Public/Consumer | Toggle emoji reaction & update affinity score |
| **Engagement** | `GET` | `/api/engagement/analytics?days=7` | Admin Studio | Trends, completion rates & first-party retention funnels |
| **Sessions** | `POST` | `/api/sessions/start`, `/heartbeat`, `/end` | Consumer JWT | Enforce per-account active screen concurrency limit |
| **Resilience** | `GET` | `/api/resilience/registry`, `/probe?target=...` | Public | View Redis Service Registry & test live Opossum circuit breaker |

---

## 📬 Kafka Event Topics & Payload Schemas

- **`video-events`:** `VIDEO_UPLOADED`, `VIDEO_UPDATED`, `VIDEO_DELETED`, `TRANSCODING_FINISHED`, `TRANSCODING_FAILED` (carries `W3C traceparent` header)
- **`category-events`:** `CATEGORY_CREATED`, `CATEGORY_UPDATED`, `CATEGORY_DELETED`
- **`playback-heartbeats`:** 5s viewer progress pulses (`{ userId, videoId, seconds, durationSeconds, timestamp }`)
- **`admin-events`:** `ADMIN_CREATED`, `ADMIN_UPDATED`, `ADMIN_ROLE_UPDATE`, `ADMIN_DELETED`
- **DLQs:** `video-events-dlq`, `video-events.DLQ`

```json
// Example: TRANSCODING_FINISHED (transcoder-worker -> video-service & search-service)
{
  "event": "TRANSCODING_FINISHED",
  "data": {
    "videoId": "a2927100-db0d-4323-9040-178dac58d74f",
    "hlsKey": "processed/a2927100-db0d-4323-9040-178dac58d74f/master.m3u8",
    "durationSeconds": 148,
    "maxResolution": "1080p",
    "audioTracks": [{ "index": 0, "languageCode": "eng", "label": "English" }],
    "subtitleTracks": [{ "index": 0, "languageCode": "en", "label": "English" }],
    "isEncrypted": true
  }
}
```

---

## 🧪 Load Testing, Transcoder Benchmarks & Chaos Engineering

```powershell
# 1. Registry + All 10 /metrics + Live Opossum Fault-Injection & Self-Healing Drill
powershell -ExecutionPolicy Bypass -File load-tests/chaos-resilience-test.ps1

# 2. Playback Heartbeat + Recommendations Benchmark (500 VUs)
k6 run load-tests/playback-heartbeat-load.js

# 3. Catalog Browse + Merchandising + Elasticsearch Search Benchmark (250 VUs)
k6 run load-tests/catalog-search-load.js

# 4. HLS Media Chunk Streaming Benchmark (150 VUs via Nginx Edge :8080 or MinIO :9000)
k6 run load-tests/hls-media-load.js

# 5. Isolated FFmpeg 4-Tier ABR Concurrency Benchmark (Concurrency=1 vs Concurrency=2)
npm --prefix backend/transcoder-worker exec tsx backend/transcoder-worker/scripts/transcoder-benchmark.ts
```

### Measured Benchmark Results (12-Core Local Host — Updated 2026-12-30)

| Test | Scope | Throughput | Failure Rate | Latency / Speed |
|---|---|---:|---:|---|
| **`playback-heartbeat-load.js`** | 500 VUs (`1m 30s`) | `264.63 req/s` (`24,054` reqs) | **0.00%** | `med=4.06 ms`, **`p(95)=36.17 ms`**, **`p(99)=72.89 ms`** (**PASSED**) |
| **`catalog-search-load.js`** | 250 VUs (`1m 00s`) | `264.16 req/s` (`15,884` reqs) | **0.00%** | `med=5.27 ms`, **`p(95)=125.75 ms`**, **`p(99)=300.30 ms`** (**PASSED**) |
| **`hls-media-load.js` (Nginx `:8080`)** | 150 VUs (`50s`) | **`83 MB/s`** (`4.3 GB` streamed) | **0.00%** | `med=5.33 s`, `p(90)=8.67 s`, `p(95)=9.23 s` |
| **`hls-media-load.js` (MinIO `:9000`)** | 150 VUs (`50s`) | **`83 MB/s`** (`4.2 GB` streamed) | **0.00%** | `med=4.36 s`, `p(90)=9.33 s`, `p(95)=10.02 s` |
| **`transcoder-benchmark.ts`** | `10s` 1080p -> 4 ABR + Sprites | `1.40x` realtime (`Concurrency=1`) | **0%** | `7.14 s` single / `12.87 s` for 2 parallel (`1.55x` agg.) |
| **`chaos-resilience-test.ps1`** | Live Opossum Fault Injection | All 8 Services Registered | **0%** | `CLOSED -> OPEN (degraded=True) -> CLOSED` verified |

### Unit & Outbox MySQL Integration Tests

```powershell
# Unit tests (no live DB/Redis/Kafka required)
npm --prefix backend/video-service test
npm --prefix backend/transcoder-worker test

# 1. Create an isolated test database on the running MySQL 8 container (mysql-video-db)
docker exec mysql-video-db mysql -uroot -p<MYSQL_ROOT_PASSWORD> -e "CREATE DATABASE IF NOT EXISTS video_test_db;"

# 2. Push Prisma schema and run the real MySQL outbox concurrency integration test
#    (refuses to run unless DATABASE_URL targets a database containing "test" or "ci")
$env:DATABASE_URL="mysql://root:<MYSQL_ROOT_PASSWORD>@127.0.0.1:3307/video_test_db"
npx --prefix backend/video-service prisma db push --skip-generate
npm --prefix backend/video-service run test:integration
```

---

## 🛡️ Security, Identity & RBAC Matrix

| Actor / Role | Portal | Capabilities & Controls |
|---|---|---|
| **Kids Profile** | Consumer (`:3001`) | Restricted to `U`, `U/A 7+`, and `U/A 13+` catalog items; switching to a PIN-protected Adult profile requires `/verify-pin` |
| **Adult Subscriber** | Consumer (`:3001`) | Full catalog streaming (published, un-expired items), Watchlist, Emoji Reactions, Personal Recommendations, Multi-Device Sessions (`user-auth-service`, `USER_JWT_SECRET`, 15m JWT + 30d rotating refresh, instant Redis suspension/revocation) |
| **Admin (`admin`)** | Operations Studio (`:3002`) | Upload & edit assigned content, subtitles, intro/credits markers, Hero Spotlight ordering, Collections, Categories, Engagement analytics & screen moderation (`admin-auth-service`, `JWT_SECRET`, 1h JWT + 7d refresh) |
| **Superadmin (`superadmin`)** | Operations Studio (`:3002`) | All Admin capabilities + Admin Staff onboarding, role updates, account deletion, subscriber suspension/force-logout, S3 storage cleanup, and Kafka Audit Logs |
