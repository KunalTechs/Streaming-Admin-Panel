import http from 'k6/http';
import { check, sleep } from 'k6';

// Treat HTTP 429 rate-limit responses from searchLimiter as valid bounded responses
http.setResponseCallback(http.expectedStatuses({ min: 200, max: 299 }, 429));

const BASE_URL = __ENV.BASE_URL || 'http://localhost:4000';

export const options = {
  stages: [
    { duration: '15s', target: 50 },
    { duration: '30s', target: 250 },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<200', 'p(99)<400'],
    http_req_failed: ['rate<0.02'],
  },
};

const QUERIES = ['dune', 'avengers', 'extraction', 'action', 'thriller'];

export default function () {
  const roll = Math.random();
  const q = QUERIES[Math.floor(Math.random() * QUERIES.length)];

  if (roll < 0.45) {
    const res = http.get(`${BASE_URL}/api/videos/merchandising/home`);
    check(res, {
      'no 5xx on merchandising home': (r) => r.status < 500,
      'merchandising home 200': (r) => r.status === 200,
    });
  } else if (roll < 0.75) {
    const res = http.get(`${BASE_URL}/api/videos?page=1&limit=20&publishedOnly=true`);
    check(res, {
      'no 5xx on catalog list': (r) => r.status < 500,
      'catalog list 200': (r) => r.status === 200,
    });
  } else {
    const searchRes = http.get(`${BASE_URL}/api/search?q=${q}`);
    check(searchRes, {
      'no 5xx on search': (r) => r.status < 500,
      'search 200 or 429': (r) => r.status === 200 || r.status === 429,
    });
    const suggestRes = http.get(`${BASE_URL}/api/search/suggest?q=${q.slice(0, 3)}`);
    check(suggestRes, {
      'no 5xx on suggest': (r) => r.status < 500,
      'suggest 200 or 429': (r) => r.status === 200 || r.status === 429,
    });
  }

  sleep(0.5);
}
