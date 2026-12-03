const http = require('http');

const BASE_URL = 'http://localhost:4000';

function request({ method = 'GET', path, headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: {
        'Content-Type': 'application/json',
        ...headers,
      },
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        let parsed = null;
        try {
          parsed = JSON.parse(data);
        } catch (e) {
          parsed = data;
        }
        resolve({
          status: res.statusCode,
          headers: res.headers,
          data: parsed,
        });
      });
    });

    req.on('error', reject);

    if (body) {
      req.write(typeof body === 'string' ? body : JSON.stringify(body));
    }
    req.end();
  });
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

let passed = 0;
let failed = 0;

async function run() {
  console.log('\n\x1b[1m\x1b[36m============================================================\x1b[0m');
  console.log('\x1b[1m\x1b[36m   Postman Automated API Test Suite - StreamPulse Platform  \x1b[0m');
  console.log('\x1b[1m\x1b[36m============================================================\x1b[0m\n');

  let adminToken = '';
  let userToken = '';
  let userRefreshToken = '';
  let testUserId = '';
  let session1Id = '';
  let session2Id = '';
  const testEmail = `postman_tester_${Date.now()}@example.com`;
  const testPassword = 'Password123!';
  const testVideoId = 'b7f31687-b63c-4de0-b05b-edbbd5b9bc9d';

  // 1. API GATEWAY TESTS
  test('Gateway - GET / (Live Check)', async () => {
    const res = await request({ path: '/' });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
    if (!res.headers['x-correlation-id']) throw new Error('Missing X-Correlation-ID header');
  });

  test('Gateway - GET /health/deep (Redis, ES, MinIO Deep Check)', async () => {
    const res = await request({ path: '/health/deep' });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
    if (res.data?.status !== 'HEALTHY') throw new Error(`Expected status HEALTHY, got ${res.data?.status}`);
  });

  // 2. ADMIN AUTH TESTS
  test('Admin Auth - POST /api/auth/login (Seed Superadmin)', async () => {
    const res = await request({
      method: 'POST',
      path: '/api/auth/login',
      body: { email: 'admin@streampulse.io', password: 'admin1234' },
    });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status} (${JSON.stringify(res.data)})`);
    if (!res.data.token) throw new Error('No JWT token returned');
    adminToken = res.data.token;
  });

  test('Admin Auth - GET /api/auth/all-admins (Protected with Admin JWT)', async () => {
    const res = await request({
      method: 'GET',
      path: '/api/auth/all-admins',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
  });

  // 3. CONSUMER USER AUTH TESTS
  test('Consumer Auth - POST /api/user-auth/signup (Create Account)', async () => {
    const res = await request({
      method: 'POST',
      path: '/api/user-auth/signup',
      body: { email: testEmail, password: testPassword, name: 'Postman User' },
    });
    if (res.status !== 201) throw new Error(`Expected 201, got ${res.status} (${JSON.stringify(res.data)})`);
    if (!res.data.token || !res.data.refreshToken) throw new Error('Missing access or refresh token');
    userToken = res.data.token;
    userRefreshToken = res.data.refreshToken;
    testUserId = res.data.user.id;
  });

  test('Consumer Auth - POST /api/user-auth/login (Verify Credentials)', async () => {
    const res = await request({
      method: 'POST',
      path: '/api/user-auth/login',
      body: { email: testEmail, password: testPassword },
    });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
    userToken = res.data.token;
  });

  test('Consumer Auth - GET /api/user-auth/me (Account Profile)', async () => {
    const res = await request({
      method: 'GET',
      path: '/api/user-auth/me',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
    if (res.data.user?.email !== testEmail) throw new Error(`Email mismatch: ${res.data.user?.email}`);
  });

  test('Consumer Auth - POST /api/user-auth/profile (Add Kids Profile)', async () => {
    const res = await request({
      method: 'POST',
      path: '/api/user-auth/profile',
      headers: { Authorization: `Bearer ${userToken}` },
      body: { name: 'Junior Kids', isKids: true },
    });
    if (res.status !== 201) throw new Error(`Expected 201, got ${res.status}`);
    if (!res.data.profile?.isKids) throw new Error('Profile isKids flag false');
  });

  test('Consumer Auth - POST /api/user-auth/refresh (Silent Dual-Token Rotation)', async () => {
    const res = await request({
      method: 'POST',
      path: '/api/user-auth/refresh',
      body: { refreshToken: userRefreshToken },
    });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
    if (!res.data.token || !res.data.refreshToken) throw new Error('Missing rotated tokens');
    userToken = res.data.token;
    userRefreshToken = res.data.refreshToken;
  });

  test('Consumer Auth - GET /api/user-auth/active-sessions (Device Audit)', async () => {
    const res = await request({
      method: 'GET',
      path: '/api/user-auth/active-sessions',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
    if (!Array.isArray(res.data.sessions)) throw new Error('Sessions is not an array');
  });

  // 4. PLAYBACK SESSION CONCURRENCY LIMITS TESTS
  test('Playback Sessions - POST /api/sessions/start (Screen 1 - Allowed)', async () => {
    const res = await request({
      method: 'POST',
      path: '/api/sessions/start',
      headers: { Authorization: `Bearer ${userToken}` },
      body: { videoId: testVideoId, userId: testUserId },
    });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status} (${JSON.stringify(res.data)})`);
    if (!res.data.sessionId) throw new Error('Missing sessionId');
    session1Id = res.data.sessionId;
  });

  test('Playback Sessions - POST /api/sessions/heartbeat (Screen 1 - Active Pulse)', async () => {
    const res = await request({
      method: 'POST',
      path: '/api/sessions/heartbeat',
      headers: { Authorization: `Bearer ${userToken}` },
      body: { videoId: testVideoId, userId: testUserId, sessionId: session1Id },
    });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
  });

  test('Playback Sessions - POST /api/sessions/start (Screen 2 - Allowed)', async () => {
    const res = await request({
      method: 'POST',
      path: '/api/sessions/start',
      headers: { Authorization: `Bearer ${userToken}` },
      body: { videoId: testVideoId, userId: testUserId },
    });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
    session2Id = res.data.sessionId;
  });

  test('Playback Sessions - POST /api/sessions/start (Screen 3 - Blocked at Max 2 Limit)', async () => {
    const res = await request({
      method: 'POST',
      path: '/api/sessions/start',
      headers: { Authorization: `Bearer ${userToken}` },
      body: { videoId: testVideoId, userId: testUserId },
    });
    if (res.status !== 429) throw new Error(`Expected 429 concurrency limit, got ${res.status}`);
  });

  test('Playback Sessions - POST /api/sessions/end (Screen 1 Teardown)', async () => {
    const res = await request({
      method: 'POST',
      path: '/api/sessions/end',
      headers: { Authorization: `Bearer ${userToken}` },
      body: { userId: testUserId, sessionId: session1Id },
    });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
  });

  // 5. CATEGORIES SERVICE TESTS
  test('Category Service - GET /api/categories (Redis Sentinel Cache)', async () => {
    const res = await request({ path: '/api/categories' });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
  });

  // 6. VIDEO SERVICE TESTS
  test('Video Service - GET /api/videos (Catalog Discovery)', async () => {
    const res = await request({ path: '/api/videos' });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
  });

  test('Video Service - GET /api/videos/detail/:id (Metadata Lookup)', async () => {
    const res = await request({ path: `/api/videos/detail/${testVideoId}` });
    if (res.status !== 200 && res.status !== 304 && res.status !== 404) {
      throw new Error(`Unexpected status ${res.status}`);
    }
  });

  // 7. SEARCH SERVICE TESTS
  test('Search Service - GET /api/search?q=movie (Elasticsearch Query)', async () => {
    const res = await request({ path: '/api/search?q=movie' });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
  });

  test('Search Service - GET /api/search/suggestions?q=ex (Auto-suggest)', async () => {
    const res = await request({ path: '/api/search/suggestions?q=ex' });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
  });

  // 8. ENGAGEMENT SERVICE TESTS
  test('Engagement Service - POST /api/engagement/progress (Kafka Progress Tracker)', async () => {
    const res = await request({
      method: 'POST',
      path: '/api/engagement/progress',
      body: { userId: testUserId, videoId: testVideoId, seconds: 45 },
    });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
  });

  test('Engagement Service - GET /api/engagement/resume/:userId/:videoId (Watch Position)', async () => {
    const res = await request({
      method: 'GET',
      path: `/api/engagement/resume/${testUserId}/${testVideoId}`,
    });
    if (res.status !== 200) throw new Error(`Expected 200, got ${res.status}`);
  });

  // RUN ALL TESTS SEQUENTIALLY
  for (const t of tests) {
    try {
      await t.fn();
      console.log(` \x1b[32m✔ PASS\x1b[0m ${t.name}`);
      passed++;
    } catch (err) {
      console.error(` \x1b[31m✖ FAIL\x1b[0m ${t.name}`);
      console.error(`   \x1b[90m↳ ${err.message}\x1b[0m`);
      failed++;
    }
  }

  console.log('\n\x1b[1m------------------------------------------------------------\x1b[0m');
  console.log(` Total Tests: ${tests.length} | \x1b[32mPassed: ${passed}\x1b[0m | \x1b[31mFailed: ${failed}\x1b[0m`);
  console.log('\x1b[1m------------------------------------------------------------\x1b[0m\n');
}

run();
