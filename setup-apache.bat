@echo off
rem Sets up XAMPP's Apache to serve nestify on port 8000 for this computer and the office network.
rem Apache answers many requests at once, so pages never hang the way "artisan serve" can.
rem Safe to run again: it adds the settings only once, and keeps a copy of the file it changes.
setlocal
title nestify - set up Apache
set "XAMPP=C:\xampp"
set "CONF=%XAMPP%\apache\conf\extra\httpd-vhosts.conf"
set "HTTPD=%XAMPP%\apache\bin\httpd.exe"
if not exist "%CONF%" (
  echo Could not find "%CONF%".
  echo Is XAMPP installed in C:\xampp ?
  pause
  exit /b 1
)
set "ROOT=%~dp0public"
set "ROOT=%ROOT:\=/%"
findstr /c:"# nestify-begin" "%CONF%" >nul
if %errorlevel%==0 goto check
copy /y "%CONF%" "%CONF%.before-nestify" >nul
>>"%CONF%" echo.
>>"%CONF%" echo # nestify-begin
>>"%CONF%" echo Listen 8000
>>"%CONF%" echo ^<VirtualHost *:8000^>
>>"%CONF%" echo     DocumentRoot "%ROOT%"
>>"%CONF%" echo     ^<Directory "%ROOT%"^>
>>"%CONF%" echo         AllowOverride All
>>"%CONF%" echo         Require all granted
>>"%CONF%" echo     ^</Directory^>
>>"%CONF%" echo ^</VirtualHost^>
>>"%CONF%" echo # nestify-end
echo nestify was added to Apache (a copy of the old file is in httpd-vhosts.conf.before-nestify).
:check
echo.
echo Checking Apache's settings...
"%HTTPD%" -t
if errorlevel 1 (
  echo.
  echo Apache reports a problem in its settings. Send a photo of this window.
  pause
  exit /b 1
)
echo.
echo Done. Now:
echo   1. Close the old black nestify window, so port 8000 is free.
echo   2. In XAMPP Control Panel press Stop, then Start, next to Apache.
echo   3. Open http://127.0.0.1:8000  -  other computers use the same address as before.
echo.
pause
