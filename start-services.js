const { spawn } = require('child_process');
const path = require('path');

const SERVICES = [
  { name: 'GATEWAY', dir: 'backend/api-gateway', port: 4000, color: '\x1b[36m' },
  { name: 'ADMIN-AUTH', dir: 'backend/admin-auth-service', port: 4001, color: '\x1b[35m' },
  { name: 'VIDEO', dir: 'backend/video-service', port: 4002, color: '\x1b[34m' },
  { name: 'CATEGORY', dir: 'backend/category-service', port: 4003, color: '\x1b[32m' },
  { name: 'FILE', dir: 'backend/file-service', port: 4004, color: '\x1b[33m' },
  { name: 'SEARCH', dir: 'backend/search-service', port: 4005, color: '\x1b[31m' },
  { name: 'ENGAGEMENT', dir: 'backend/engagement-service', port: 4006, color: '\x1b[35m' },
  { name: 'USER-AUTH', dir: 'backend/user-auth-service', port: 4007, color: '\x1b[96m' },
  { name: 'SESSIONS', dir: 'backend/playback-session-service', port: 4008, color: '\x1b[92m' },
  { name: 'TRANSCODER', dir: 'backend/transcoder-worker', port: 9100, color: '\x1b[93m' },
  { name: 'FRONTEND', dir: 'frontend', port: 3000, color: '\x1b[95m' },
];

const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';

const isBackendOnly = process.argv.includes('--backend-only') || process.argv.includes('--backend');
const activeServices = isBackendOnly ? SERVICES.filter(s => s.name !== 'FRONTEND') : SERVICES;

console.log(`${BOLD}\x1b[94m============================================================${RESET}`);
console.log(`${BOLD}\x1b[94m   Starting StreamPulse ${isBackendOnly ? 'Backend Microservices' : 'Platform & Frontend Portal'}     ${RESET}`);
console.log(`${BOLD}\x1b[94m============================================================${RESET}\n`);

const children = [];

function startService(svc) {
  const fullDir = path.resolve(__dirname, svc.dir);
  console.log(`${svc.color}[${svc.name}]${RESET} Launching in ${svc.dir}...`);

  const child = spawn('npm', ['run', 'dev'], {
    cwd: fullDir,
    shell: true,
    env: { ...process.env, FORCE_COLOR: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child.stdout.on('data', (data) => {
    const lines = data.toString().split(/\r?\n/).filter(line => line.trim().length > 0);
    for (const line of lines) {
      console.log(`${svc.color}[${svc.name}]${RESET} ${line}`);
    }
  });

  child.stderr.on('data', (data) => {
    const lines = data.toString().split(/\r?\n/).filter(line => line.trim().length > 0);
    for (const line of lines) {
      console.error(`${svc.color}[${svc.name}] (ERR)${RESET} ${line}`);
    }
  });

  child.on('close', (code) => {
    console.log(`${svc.color}[${svc.name}]${RESET} Process exited with code ${code}`);
  });

  children.push(child);
}

// Start active services
activeServices.forEach(startService);

function shutdown() {
  console.log(`\n${BOLD}\x1b[91m[SHUTDOWN] Stopping all microservices...${RESET}`);
  for (const child of children) {
    try {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/pid', child.pid, '/f', '/t']);
      } else {
        child.kill('SIGTERM');
      }
    } catch (e) {}
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
