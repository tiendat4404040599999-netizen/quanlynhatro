$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $RootDir "backend"
$FrontendDir = Join-Path $RootDir "frontend"
$UvicornExe = Join-Path $BackendDir ".venv\Scripts\uvicorn.exe"

if (-not (Test-Path $UvicornExe)) {
    Write-Error "Khong tim thay $UvicornExe. Hay tao .venv va cai requirements.txt trong backend truoc."
    exit 1
}

Write-Host "Khoi dong FastAPI Backend (http://127.0.0.1:8000)..." -ForegroundColor Cyan
$BackendProc = Start-Process -FilePath $UvicornExe `
    -ArgumentList "app.main:app", "--reload", "--host", "127.0.0.1", "--port", "8000" `
    -WorkingDirectory $BackendDir `
    -PassThru

try {
    Write-Host "Khoi dong Vite Frontend (http://127.0.0.1:5173)..." -ForegroundColor Green
    Write-Host "Nhan Ctrl+C de dung ca Frontend lan Backend." -ForegroundColor Yellow
    Set-Location $FrontendDir
    npm run dev
}
finally {
    if ($BackendProc -and -not $BackendProc.HasExited) {
        Write-Host "Dang dung Backend (PID $($BackendProc.Id))..." -ForegroundColor Yellow
        Stop-Process -Id $BackendProc.Id -Force -ErrorAction SilentlyContinue
    }
}
