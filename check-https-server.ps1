# Check if HTTPS server is running correctly

Write-Host ""
Write-Host "Checking HTTPS Server Status..." -ForegroundColor Cyan
Write-Host ""

# Check if port 3000 is listening
$port = netstat -ano | Select-String ":3000" | Select-String "LISTENING" | Select-Object -First 1
if ($port) {
    Write-Host "Server is listening on port 3000" -ForegroundColor Green
    Write-Host "  $port" -ForegroundColor Gray
} else {
    Write-Host "No server listening on port 3000" -ForegroundColor Red
    Write-Host "  Run: npm run dev:https" -ForegroundColor Yellow
    exit 1
}

# Check if certificates exist
Write-Host ""
Write-Host "Checking certificates..." -ForegroundColor Cyan
$certExists = Test-Path "certificates\localhost.pem"
$keyExists = Test-Path "certificates\localhost-key.pem"

if ($certExists -and $keyExists) {
    Write-Host "SSL certificates found" -ForegroundColor Green
    $certInfo = Get-Item "certificates\localhost.pem"
    Write-Host "  Certificate: $($certInfo.Length) bytes, modified: $($certInfo.LastWriteTime)" -ForegroundColor Gray
} else {
    Write-Host "SSL certificates missing" -ForegroundColor Red
    exit 1
}

# Get current IP
Write-Host ""
Write-Host "Network Information:" -ForegroundColor Cyan
$ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -like "192.168.*" } | Select-Object -First 1).IPAddress
if ($ip) {
    Write-Host "  Current IP: $ip" -ForegroundColor Gray
    if ($ip -eq "192.168.7.125") {
        Write-Host "  IP matches certificate" -ForegroundColor Green
    } else {
        Write-Host "  IP changed! Certificate is for 192.168.7.125" -ForegroundColor Yellow
        Write-Host "  Run: .\setup-cert.ps1 to regenerate" -ForegroundColor Yellow
    }
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "URLs to access:" -ForegroundColor Yellow
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Local (Windows):   https://localhost:3000" -ForegroundColor White
Write-Host "  Network (Android): https://192.168.7.125:3000" -ForegroundColor White
Write-Host ""
Write-Host "Test page: https://192.168.7.125:3000/test-camera" -ForegroundColor Cyan
Write-Host ""
