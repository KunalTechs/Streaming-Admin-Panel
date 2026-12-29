import http from 'k6/http';
import { check, sleep } from 'k6';

// Treat HTTP 429 rate-limit responses from gateway heartbeatLimiter as valid bounded responses
http.setResponseCallback(http.expectedStatuses({ min: 200, max: 299 }, 429));

const BASE_URL = __ENV.BASE_URL || 'http://localhost:4000';
const SAMPLE_VIDEO_ID = __ENV.VIDEO_ID || 'a2927100-db0d-4323-9040-178dac58d74f';

export const options = {
  stages: [
    { duration: '15s', target: 50 },
    { duration: '30s', target: 250 },
    { duration: '30s', target: 500 },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<150', 'p(99)<300'],
    http_req_failed: ['rate<0.02'],
  },
};

export default function () {
  const userId = `load-user-${__VU}`;
  const seconds = Math.floor(Math.random() * 600) + 10;

  const progressRes = http.post(
    `${BASE_URL}/api/engagement/progress`,
    JSON.stringify({
      userId,
      videoId: SAMPLE_VIDEO_ID,
      seconds,
      durationSeconds: 1800,
    }),
    { headers: { 'Content-Type': 'application/json' } }
  );

  check(progressRes, {
    'no 5xx server error on heartbeat': (r) => r.status < 500,
    'heartbeat status is 200 or 429': (r) => r.status === 200 || r.status === 429,
  });

  if (__ITER % 5 === 0) {
    const recRes = http.get(`${BASE_URL}/api/engagement/recommendations/${userId}?limit=12`);
    check(recRes, {
      'recommendations status 200': (r) => r.status === 200,
    });
  }

  sleep(1);
}
