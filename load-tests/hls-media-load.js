import http from 'k6/http';
import { check, sleep } from 'k6';

const GATEWAY_URL = __ENV.BASE_URL || 'http://localhost:4000';
const OVERRIDE_HLS_URL = __ENV.HLS_URL || '';
const EDGE_ORIGIN = __ENV.EDGE_ORIGIN || 'http://localhost:8080';

function rewriteToEdge(url) {
  if (!EDGE_ORIGIN) return url;
  return url.replace(/^https?:\/\/(localhost|127\.0\.0\.1):9000/i, EDGE_ORIGIN);
}

export const options = {
  stages: [
    { duration: '10s', target: 40 },
    { duration: '30s', target: 150 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    http_req_failed: ['rate<0.02'],
  },
};

function resolveRelativeUrl(baseUrl, relativePath) {
  const cleanBase = baseUrl.substring(0, baseUrl.lastIndexOf('/') + 1);
  return `${cleanBase}${relativePath.trim()}`;
}

export function setup() {
  let masterUrls = OVERRIDE_HLS_URL ? [OVERRIDE_HLS_URL] : [];

  if (masterUrls.length === 0) {
    const res = http.get(`${GATEWAY_URL}/api/videos?page=1&limit=10&publishedOnly=true`);
    if (res.status === 200) {
      const data = JSON.parse(res.body);
      const videos = Array.isArray(data.videos) ? data.videos : [];
      masterUrls = videos
        .filter((v) => v.status === 'READY' && typeof v.hlsUrl === 'string' && v.hlsUrl.includes('.m3u8'))
        .map((v) => rewriteToEdge(v.hlsUrl));
    }
  }

  if (masterUrls.length === 0) {
    throw new Error('No READY HLS videos found to benchmark. Set HLS_URL env var or seed a READY video.');
  }

  const targets = [];

  for (const masterUrl of masterUrls) {
    const masterRes = http.get(masterUrl);
    if (masterRes.status !== 200) continue;

    const lines = String(masterRes.body)
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const variantLines = lines.filter((l) => !l.startsWith('#') && l.endsWith('.m3u8'));
    // Prefer 1080p if present, else highest available variant (usually last)
    const chosenVariant =
      variantLines.find((v) => v.includes('1080p')) || variantLines[variantLines.length - 1];

    if (!chosenVariant) continue;

    const variantUrl = resolveRelativeUrl(masterUrl, chosenVariant);
    const variantRes = http.get(variantUrl);
    if (variantRes.status !== 200) continue;

    const segLines = String(variantRes.body)
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#') && l.endsWith('.ts'));

    // Take up to first 6 segments per video so MinIO exercises real segment streaming without hot-caching only 1 file
    const segments = segLines.slice(0, 6).map((s) => resolveRelativeUrl(variantUrl, s));

    if (segments.length > 0) {
      targets.push({ masterUrl, variantUrl, segments });
    }
  }

  if (targets.length === 0) {
    throw new Error('Discovered master.m3u8 playlists contained no reachable .ts segments.');
  }

  return { targets };
}

export default function (data) {
  const target = data.targets[Math.floor(Math.random() * data.targets.length)];
  const segUrl = target.segments[Math.floor(Math.random() * target.segments.length)];

  // 15% of requests simulate initial player startup (master + variant playlist fetch),
  // 85% simulate steady-state 1080p .ts media chunk downloads
  if (Math.random() < 0.15) {
    const mRes = http.get(target.masterUrl, { tags: { media_type: 'playlist' } });
    check(mRes, {
      'master.m3u8 HTTP 200': (r) => r.status === 200,
    });
  }

  const segRes = http.get(segUrl, {
    responseType: 'none', // avoid keeping multi-MB buffers in k6 JS memory at 150 VUs while still transferring full body over TCP
    tags: { media_type: 'ts_segment' },
  });

  check(segRes, {
    'segment HTTP 200': (r) => r.status === 200,
  });

  sleep(0.5);
}
