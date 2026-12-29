const { spawn } = require('child_process');
const fs = require('fs');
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
  { name: 'TRANSCODER', dir: 'backend/transcoder-worker', port: 9100, color: '\x1b[93m', script: 'dev' },
  { name: 'USER-PORTAL', dir: 'frontend', port: 3001, color: '\x1b[95m', script: 'dev:user' },
  { name: 'ADMIN-STUDIO', dir: 'frontend', port: 3002, color: '\x1b[36m', script: 'dev:admin' },
];

const RESET = '\x1b[0m';
const BOLD = '\x1b[1m';

const isBackendOnly = process.argv.includes('--backend-only') || process.argv.includes('--backend');
const activeServices = isBackendOnly
  ? SERVICES.filter((s) => s.name !== 'USER-PORTAL' && s.name !== 'ADMIN-STUDIO')
  : SERVICES;

console.log(`${BOLD}\x1b[94m============================================================${RESET}`);
console.log(`${BOLD}\x1b[94m   Starting Velorix ${isBackendOnly ? 'Backend Microservices' : 'User Portal (:3001) & Admin Studio (:3002)'}     ${RESET}`);
console.log(`${BOLD}\x1b[94m============================================================${RESET}\n`);

const children = [];
const logsDir = path.resolve(__dirname, 'logs');
fs.mkdirSync(logsDir, { recursive: true });

function startService(svc) {
  const fullDir = path.resolve(__dirname, svc.dir);
  const npmScript = svc.script || 'dev';
  const logFile = path.join(logsDir, `${svc.name.toLowerCase()}.log`);
  const logStream = fs.createWriteStream(logFile, { flags: 'a' });
  console.log(`${svc.color}[${svc.name}]${RESET} Launching in ${svc.dir} (npm run ${npmScript})...`);

  const child = spawn('npm', ['run', npmScript], {
    cwd: fullDir,
    shell: true,
    env: { ...process.env, FORCE_COLOR: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const stripAnsi = (str) => str.replace(/\x1b\[[0-9;]*m/g, '');

  child.stdout.on('data', (data) => {
    const lines = data.toString().split(/\r?\n/).filter(line => line.trim().length > 0);
    for (const line of lines) {
      console.log(`${svc.color}[${svc.name}]${RESET} ${line}`);
      logStream.write(`${new Date().toISOString()} [${svc.name}] ${stripAnsi(line)}\n`);
    }
  });

  child.stderr.on('data', (data) => {
    const lines = data.toString().split(/\r?\n/).filter(line => line.trim().length > 0);
    for (const line of lines) {
      console.error(`${svc.color}[${svc.name}] (ERR)${RESET} ${line}`);
      logStream.write(`${new Date().toISOString()} [${svc.name}] [ERR] ${stripAnsi(line)}\n`);
    }
  });

  child.on('close', (code) => {
    console.log(`${svc.color}[${svc.name}]${RESET} Process exited with code ${code}`);
    logStream.end();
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
