@echo off
setlocal
cd /d "%~dp0"
curl.exe --noproxy "*" -fsS --max-time 2 http://127.0.0.1:3247/api/health 2>nul | findstr /C:"247" >nul && goto ready
docker compose up -d --wait --wait-timeout 90 || goto error
:ready
start "" http://127.0.0.1:3247/dashboard
exit /b 0
:error
echo Start Docker Desktop with Compose and try again.
pause
exit /b 1
