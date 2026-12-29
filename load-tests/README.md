# Velorix Load Tests, Observability & Chaos Verification

## 1. Start Observability Stack (Prometheus + Grafana + Loki)
```bash
docker compose -f docker-compose.observability.yml up -d
```
- **Grafana:** http://localhost:3000 (Login: `admin` / `admin` -> Dashboard: **Velorix Platform Overview**)
- **Prometheus:** http://localhost:9090
- **Loki:** http://localhost:3100

## 2. Run k6 Load Benchmarks
Requires [k6](https://k6.io/docs/get-started/installation/):

```bash
# Playback Heartbeat + 2-Stage Recommendation Feed Benchmark (up to 500 VUs)
k6 run load-tests/playback-heartbeat-load.js

# Catalog Browse, Merchandising Hero & Elasticsearch Benchmark (up to 250 VUs)
k6 run load-tests/catalog-search-load.js

# MinIO HLS Media Streaming & Segment Bandwidth Benchmark (up to 150 VUs downloading .ts chunks)
k6 run load-tests/hls-media-load.js
```

## 3. Run Transcoder Worker FFmpeg CPU & Concurrency Benchmark
Runs an isolated temporary 1080p synthetic ABR encode (`360p/480p/720p/1080p` + audio + thumbnails) at `Concurrency=1` vs `Concurrency=2` and cleans up temp files automatically:
```powershell
npm --prefix backend/transcoder-worker exec tsx backend/transcoder-worker/scripts/transcoder-benchmark.ts
```

## 4. Run Resilience & Metrics Probe Drill (Windows PowerShell)
```powershell
powershell -ExecutionPolicy Bypass -File load-tests/chaos-resilience-test.ps1
```
