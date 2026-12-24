@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
    echo Studio belum dipasang. Buka STUDIO.md untuk petunjuk instalasi.
    exit /b 1
)
set "STUDIO_URL=http://127.0.0.1:18765/"
set "BRAVE=%ProgramFiles%\BraveSoftware\Brave-Browser\Application\brave.exe"
if not exist "%BRAVE%" set "BRAVE=%LOCALAPPDATA%\BraveSoftware\Brave-Browser\Application\brave.exe"
if not exist "%BRAVE%" set "BRAVE="
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 3; if ($env:BRAVE) { Start-Process -FilePath $env:BRAVE -ArgumentList $env:STUDIO_URL } else { Start-Process $env:STUDIO_URL }"
".venv\Scripts\python.exe" -m app.studio
