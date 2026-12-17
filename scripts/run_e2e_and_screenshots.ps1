$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $root "backend"
$frontendDir = Join-Path $root "frontend"

$beProc = Start-Process -FilePath (Join-Path $backendDir ".venv\Scripts\uvicorn.exe") `
    -ArgumentList "app.main:app --host 127.0.0.1 --port 8000" `
    -WorkingDirectory $backendDir -PassThru -WindowStyle Hidden

$feProc = Start-Process -FilePath "npm.cmd" `
    -ArgumentList "run start -- -p 3000 -H 127.0.0.1" `
    -WorkingDirectory $frontendDir -PassThru -WindowStyle Hidden

try {
    Write-Host "Waiting for backend (127.0.0.1:8000/health) and frontend (127.0.0.1:3000)..."
    $beReady = $false
    $feReady = $false
    for ($i = 0; $i -lt 45; $i++) {
        Start-Sleep -Seconds 1
        if (-not $beReady) {
            try {
                $r = Invoke-RestMethod "http://127.0.0.1:8000/health" -TimeoutSec 2
                if ($r.status -eq "healthy") { $beReady = $true; Write-Host "Backend ready!" }
            } catch {}
        }
        if (-not $feReady) {
            try {
                $r2 = Invoke-WebRequest "http://127.0.0.1:3000" -UseBasicParsing -TimeoutSec 2
                if ($r2.StatusCode -eq 200) { $feReady = $true; Write-Host "Frontend ready!" }
            } catch {}
        }
        if ($beReady -and $feReady) { break }
    }

    if (-not ($beReady -and $feReady)) {
        throw "Services failed to become ready in time (backend=$beReady, frontend=$feReady)"
    }

    Write-Host "Capturing real application screenshots..."
    node (Join-Path $root "scripts\capture_screenshots.mjs")
    if ($LASTEXITCODE -ne 0) { throw "Screenshot capture failed" }

    Write-Host "Running Playwright E2E test suite..."
    Push-Location $frontendDir
    $env:NODE_PATH = (Join-Path $frontendDir "node_modules")
    npx playwright test
    $e2eExit = $LASTEXITCODE
    Pop-Location
    if ($e2eExit -ne 0) { throw "Playwright E2E tests failed with exit code $e2eExit" }

    Write-Host "E2E tests and screenshots completed successfully!"
} finally {
    if ($beProc -and -not $beProc.HasExited) { Stop-Process -Id $beProc.Id -Force -ErrorAction SilentlyContinue }
    if ($feProc -and -not $feProc.HasExited) { Stop-Process -Id $feProc.Id -Force -ErrorAction SilentlyContinue }
}
