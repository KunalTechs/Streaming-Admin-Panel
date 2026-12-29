param(
  [string]$GatewayUrl = "http://localhost:4000"
)

Write-Host "=== Velorix Resilience, Discovery & Chaos Verification Drill ===" -ForegroundColor Cyan

# 1. Gateway Health & Deep Infrastructure Check
try {
  $health = Invoke-RestMethod -UseBasicParsing -Uri "$GatewayUrl/api/health" -Method Get -TimeoutSec 5
  Write-Host "[OK] API Gateway /api/health -> $($health.status)" -ForegroundColor Green
} catch {
  Write-Host "[FAIL] API Gateway unreachable at $GatewayUrl" -ForegroundColor Red
  exit 1
}

try {
  $deep = Invoke-RestMethod -UseBasicParsing -Uri "$GatewayUrl/api/health/deep" -Method Get -TimeoutSec 10
  Write-Host "[INFO] Deep Infrastructure Health: $($deep.status)" -ForegroundColor Yellow
  $deep.checks | Format-Table | Out-Host
} catch {
  Write-Host "[WARN] /api/health/deep returned non-200" -ForegroundColor Yellow
}

# 2. Redis Dynamic Service Registry Check
Write-Host "`n--- Checking Dynamic Redis Service Registry ---" -ForegroundColor Cyan
try {
  $reg = Invoke-RestMethod -UseBasicParsing -Uri "$GatewayUrl/api/resilience/registry" -Method Get -TimeoutSec 5
  foreach ($svcProp in $reg.services.PSObject.Properties) {
    $entry = $svcProp.Value[0]
    $state = if ($entry.healthy) { "REGISTERED" } else { "DEGRADED" }
    Write-Host "[$state] $($svcProp.Name) -> $($entry.url) (latency: $($entry.latencyMs)ms)" -ForegroundColor Green
  }
} catch {
  Write-Host "[WARN] Registry endpoint unreachable: $($_.Exception.Message)" -ForegroundColor Yellow
}

# 3. Live Opossum Circuit Breaker Chaos Fault-Injection Drill (Non-destructive ephemeral server)
Write-Host "`n--- Running Live Opossum Circuit Breaker Chaos Drill ---" -ForegroundColor Cyan
$chaosPort = 18099
$chaosTarget = "http://127.0.0.1:$chaosPort/ping"

$startResponder = {
  param($port)
  Start-Process -FilePath "node" -ArgumentList @("-e", "require('http').createServer((req,res)=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:true,source:'ephemeral-mock'}));}).listen($port,'127.0.0.1');") -NoNewWindow -PassThru
}

$proc = & $startResponder $chaosPort
Start-Sleep -Milliseconds 600

try {
  $p1 = Invoke-RestMethod -UseBasicParsing -Uri "$GatewayUrl/api/resilience/probe?target=$([uri]::EscapeDataString($chaosTarget))" -TimeoutSec 5
  Write-Host "[1/3 CLOSED]   Normal upstream -> breakerState=$($p1.breakerState) | ok=$($p1.data.ok)" -ForegroundColor Green

  # Inject Fault: Kill ephemeral downstream under traffic
  Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue
  $proc = $null
  $null = Invoke-RestMethod -UseBasicParsing -Uri "$GatewayUrl/api/resilience/probe?target=$([uri]::EscapeDataString($chaosTarget))" -TimeoutSec 5
  $p2 = Invoke-RestMethod -UseBasicParsing -Uri "$GatewayUrl/api/resilience/probe?target=$([uri]::EscapeDataString($chaosTarget))" -TimeoutSec 5
  Write-Host "[2/3 OPEN]     Fault injected (upstream killed) -> breakerState=$($p2.breakerState) | degraded=$($p2.data.degraded)" -ForegroundColor Yellow

  if ($p2.breakerState -ne "OPEN" -and -not $p2.data.degraded) {
    throw "Expected circuit breaker fallback to trigger on killed upstream!"
  }

  # Self-Healing Recovery: Restart ephemeral upstream and wait past resetTimeout (4s)
  $proc = & $startResponder $chaosPort
  Start-Sleep -Seconds 5
  $p3 = Invoke-RestMethod -UseBasicParsing -Uri "$GatewayUrl/api/resilience/probe?target=$([uri]::EscapeDataString($chaosTarget))" -TimeoutSec 5
  Write-Host "[3/3 RECOVERED] Upstream restored -> breakerState=$($p3.breakerState) | ok=$($p3.data.ok)" -ForegroundColor Green
} finally {
  if ($proc) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue }
}

# 4. Prometheus /metrics Probe
$metricsTargets = @(
  @{ Name = "api-gateway"; Url = "http://localhost:4000/metrics" },
  @{ Name = "admin-auth-service"; Url = "http://localhost:4001/metrics" },
  @{ Name = "video-service"; Url = "http://localhost:4002/metrics" },
  @{ Name = "category-service"; Url = "http://localhost:4003/metrics" },
  @{ Name = "file-service"; Url = "http://localhost:4004/metrics" },
  @{ Name = "search-service"; Url = "http://localhost:4005/metrics" },
  @{ Name = "engagement-service"; Url = "http://localhost:4006/metrics" },
  @{ Name = "user-auth-service"; Url = "http://localhost:4007/metrics" },
  @{ Name = "playback-session-service"; Url = "http://localhost:4008/metrics" },
  @{ Name = "transcoder-worker"; Url = "http://localhost:9100/metrics" }
)

Write-Host "`n--- Checking Prometheus /metrics Endpoints ---" -ForegroundColor Cyan
foreach ($t in $metricsTargets) {
  try {
    $resp = Invoke-WebRequest -Uri $t.Url -Method Get -TimeoutSec 3 -UseBasicParsing
    Write-Host "[UP]   $($t.Name) ($($t.Url)) -> HTTP $($resp.StatusCode)" -ForegroundColor Green
  } catch {
    Write-Host "[DOWN] $($t.Name) ($($t.Url)) -> not reachable" -ForegroundColor DarkYellow
  }
}

Write-Host "`n=== Drill Complete ===" -ForegroundColor Cyan
