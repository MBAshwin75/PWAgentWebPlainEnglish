@echo off
REM BDD Test Executor - Backend Startup Script

echo.
echo ========================================
echo   BDD Test Backend Server
echo ========================================
echo.
echo Starting backend server...
echo.

cd /d "%~dp0backend"

echo Installing dependencies if needed...
if not exist "node_modules" (
    npm install
)

echo.
echo Starting backend on port 3001...
echo Visit: http://localhost:3001/api/health to verify
echo.

npm run dev

pause
