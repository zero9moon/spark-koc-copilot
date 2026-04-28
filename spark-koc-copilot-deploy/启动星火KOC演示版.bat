@echo off
setlocal
cd /d "%~dp0"

set "NODE_EXE=C:\Users\28217\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
set "APP_ENTRY=%~dp0demo-server.mjs"
set "APP_URL=http://localhost:3088"

if not exist "%NODE_EXE%" (
  echo Node runtime not found:
  echo %NODE_EXE%
  pause
  exit /b 1
)

if not exist "%APP_ENTRY%" (
  echo App entry not found:
  echo %APP_ENTRY%
  pause
  exit /b 1
)

for /f "tokens=5" %%a in ('netstat -ano ^| findstr ":3088" ^| findstr "LISTENING"') do (
  taskkill /PID %%a /F >nul 2>nul
)

start "Spark KOC Demo Server" cmd /k ""%NODE_EXE%" "%APP_ENTRY%""
timeout /t 2 /nobreak >nul
start "" "%APP_URL%"

echo Spark KOC demo started.
echo URL: %APP_URL%
echo Close the window titled "Spark KOC Demo Server" to stop the service.
timeout /t 2 /nobreak >nul
