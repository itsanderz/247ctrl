@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "ARCHIVE="
set "SETUP_MEDIA_APPROVED="
title 247ctrl - Local setup
cd /d "%~dp0" || exit /b 1
echo.
echo   247ctrl  /  Local setup
echo   -----------------------
if not exist "bin\desktop.mjs" goto unpack
if not exist "server.js" goto unpack
echo   1 of 3   Checking your computer...
set "TOOLS=%LOCALAPPDATA%\247ctrl\tools"
set "PATH=%TOOLS%\node-v22.24.0-win-x64;%PATH%"
node -e "process.exit(+process.versions.node.split('.')[0] < 22 ? 1 : 0)" >nul 2>&1 && goto launch
if /i "%PROCESSOR_ARCHITECTURE%"=="x86" if not defined PROCESSOR_ARCHITEW6432 goto arch
echo.
echo   Let's set up the playback tools for 247ctrl.
echo   We need Node.js from nodejs.org and, if missing, FFmpeg from GyanD on GitHub.
echo   Up to about 155 MB for your account. No administrator password needed.
if "%SETUP_ACCEPT_DOWNLOADS%"=="1" goto download
choice /c YN /n /m "  Press Y to download and verify these tools, or N to cancel. "
if errorlevel 2 goto cancelled
if not errorlevel 1 goto cancelled
set "SETUP_MEDIA_APPROVED=1"
:download
if not exist "%TOOLS%" mkdir "%TOOLS%" || goto storage
set "ARCHIVE=%TOOLS%\node-%RANDOM%-%RANDOM%.zip"
curl.exe --fail --location --proto "=https" --retry 2 --connect-timeout 15 --max-time 600 --progress-bar -o "%ARCHIVE%" "https://nodejs.org/dist/v22.24.0/node-v22.24.0-win-x64.zip" || goto network
echo   Verifying the download...
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $file=[IO.File]::OpenRead($env:ARCHIVE); try { $hex=[BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($file)).Replace('-','') } finally { $file.Dispose() }; if ($hex -ne '4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366') { exit 1 }" || goto checksum
tar.exe -xf "%ARCHIVE%" -C "%TOOLS%" "node-v22.24.0-win-x64/node.exe" || goto storage
del /q "%ARCHIVE%"
:launch
node "bin\desktop.mjs"
if errorlevel 1 goto problem
exit /b 0
:unpack
echo   Extract the whole ZIP first. Open Start 247.cmd from the extracted folder.
goto problem
:arch
echo   This download requires 64-bit Windows. Use Docker or another computer.
goto problem
:network
echo   Could not download Node.js. Check your connection and reopen Start 247.cmd.
goto problem
:checksum
echo   Verification failed. The download was not installed. Try again on a trusted network.
goto problem
:storage
echo   Check free space and write access to your local app folder. Then try again.
goto problem
:cancelled
echo   Setup cancelled. Reopen Start 247.cmd whenever you are ready.
exit /b 0
:problem
if defined ARCHIVE if exist "%ARCHIVE%" del /q "%ARCHIVE%"
echo   Help: https://github.com/itsanderz/247ctrl/blob/main/docs/guide.md#local-setup
if not "%NO_BROWSER%"=="1" pause
exit /b 1
