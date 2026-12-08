# Start HTTPS development server
# This script runs the server and keeps the window open to see any errors

Write-Host "Starting CMCS HTTPS Development Server..." -ForegroundColor Cyan
Write-Host "Press Ctrl+C to stop the server" -ForegroundColor Yellow
Write-Host ""

npm run dev:https
