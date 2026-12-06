@echo off
rem Puts a "Nestify" shortcut on the desktop. Run it once.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0nestify.ps1" -Install
pause
