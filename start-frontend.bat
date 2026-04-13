@echo off
REM BDD Test Executor - Frontend Startup Script

echo.
echo ========================================
echo   BDD Test Frontend
echo ========================================
echo.
echo Starting frontend server...
echo.

cd /d "%~dp0frontend"

echo Installing dependencies if needed...
if not exist "node_modules" (
    npm install --legacy-peer-deps
)

echo.
echo Starting frontend on port 3000...
echo The browser should open automatically
echo Backend should be running on port 3001
echo.

npm start

pause
