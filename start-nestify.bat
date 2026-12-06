@echo off
rem Starts nestify for this computer and the office network.
rem Its messages go to storage\logs\server.log, so clicking inside this window never pauses the system.
title nestify - keep this window open (closing it stops the system)
cd /d "%~dp0"
set PHP=C:\xampp\php\php.exe
if not exist "%PHP%" set PHP=php
echo.
echo   nestify is running.
echo.
echo   On this computer:      http://127.0.0.1:8000
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do for /f "tokens=*" %%b in ("%%a") do echo   From other computers:  http://%%b:8000
echo.
echo   Keep this window open. Close it to stop the system.
echo   Clicking inside it is safe: it no longer pauses anything.
echo.
start "" cmd /c "timeout /t 3 /nobreak >nul & start http://127.0.0.1:8000"
"%PHP%" artisan serve --host=0.0.0.0 --port=8000 > storage\logs\server.log 2>&1
