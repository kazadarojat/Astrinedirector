@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
    echo Studio belum dipasang. Buka STUDIO.md untuk petunjuk instalasi.
    exit /b 1
)
".venv\Scripts\python.exe" -m app.studio_doctor --quiet
if errorlevel 1 (
    echo Perbaiki dependensi di atas lalu jalankan ulang start-studio.bat.
    exit /b 1
)
set "STUDIO_URL=http://127.0.0.1:18765/"
set "BRAVE=%ProgramFiles%\BraveSoftware\Brave-Browser\Application\brave.exe"
if not exist "%BRAVE%" set "BRAVE=%LOCALAPPDATA%\BraveSoftware\Brave-Browser\Application\brave.exe"
if not exist "%BRAVE%" set "BRAVE="
".venv\Scripts\python.exe" -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:18765/api/health', timeout=2)" >nul 2>nul
if not errorlevel 1 (
    echo Astrine Studio sudah berjalan di %STUDIO_URL%
    if defined BRAVE (start "" "%BRAVE%" "%STUDIO_URL%") else (start "" "%STUDIO_URL%")
    exit /b 0
)
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for ($i = 0; $i -lt 30; $i++) { try { Invoke-WebRequest -UseBasicParsing -ErrorAction Stop '%STUDIO_URL%' -TimeoutSec 1 | Out-Null; break } catch { Start-Sleep -Milliseconds 500 } }; if ($env:BRAVE) { Start-Process -FilePath $env:BRAVE -ArgumentList $env:STUDIO_URL } else { Start-Process $env:STUDIO_URL }"
".venv\Scripts\python.exe" -m app.studio
