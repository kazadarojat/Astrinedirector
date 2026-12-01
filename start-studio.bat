@echo off
setlocal
cd /d "%~dp0"
if exist ".venv\Scripts\python.exe" (
    ".venv\Scripts\python.exe" -m app.studio
) else (
    echo Studio belum dipasang. Buka STUDIO.md untuk petunjuk instalasi.
    exit /b 1
)
