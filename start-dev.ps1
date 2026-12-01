# Arranca el backend FastAPI y Expo (ChefMenu Irlanda) en dos ventanas de PowerShell
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Iniciando ChefMenu Backend (FastAPI en http://localhost:8000)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\backend'; .\.venv\Scripts\python.exe -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload"

Start-Sleep -Seconds 2

Write-Host "Iniciando ChefMenu Mobile (Expo)..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\mobile'; npx expo start --web"
