# Start LedgerGuard Backend & Frontend concurrently in local development
$ErrorActionPreference = "Stop"

Write-Host "Starting LedgerGuard Backend on http://localhost:8000 ..."
$backend = Start-Process -FilePath "backend\.venv\Scripts\uvicorn.exe" `
    -ArgumentList "app.main:app --host 0.0.0.0 --port 8000 --reload" `
    -WorkingDirectory "backend" -PassThru

Write-Host "Starting LedgerGuard Frontend on http://localhost:3000 ..."
$frontend = Start-Process -FilePath "npm.cmd" `
    -ArgumentList "run dev" `
    -WorkingDirectory "frontend" -PassThru

Write-Host "Press Ctrl+C to stop both services."
try {
    Wait-Process -Id $backend.Id, $frontend.Id
} finally {
    Stop-Process -Id $backend.Id -ErrorAction SilentlyContinue
    Stop-Process -Id $frontend.Id -ErrorAction SilentlyContinue
}
