# Export mkcert root certificate for Android installation
# Run this script to copy the root CA certificate to the project folder

$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Export mkcert Root Certificate" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

$rootCA = Join-Path $env:LOCALAPPDATA "mkcert\rootCA.pem"
$destination = "certificates\rootCA.pem"

if (-not (Test-Path $rootCA)) {
    Write-Host "Error: Root CA certificate not found at:" -ForegroundColor Red
    Write-Host "  $rootCA" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "This usually means mkcert hasn't been run yet." -ForegroundColor Yellow
    Write-Host "Run: .\setup-cert.ps1 first" -ForegroundColor Yellow
    exit 1
}

Copy-Item $rootCA -Destination $destination -Force

Write-Host "Root CA certificate exported successfully!" -ForegroundColor Green
Write-Host ""
Write-Host "Location: $destination" -ForegroundColor Cyan
$fileSize = (Get-Item $destination).Length
Write-Host "Size: $fileSize bytes" -ForegroundColor Gray

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Next Steps:" -ForegroundColor Yellow
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "1. Transfer certificates\rootCA.pem to your Android phone" -ForegroundColor White
Write-Host "   Methods: USB cable, email, Google Drive, etc." -ForegroundColor Gray
Write-Host ""
Write-Host "2. On Android: Settings -> Security -> Install certificate" -ForegroundColor White
Write-Host "   Choose 'CA certificate' and select the rootCA.pem file" -ForegroundColor Gray
Write-Host ""
Write-Host "3. Start the HTTPS server:" -ForegroundColor White
Write-Host "   npm run dev:https" -ForegroundColor Cyan
Write-Host ""
Write-Host "4. Open on your phone:" -ForegroundColor White
Write-Host "   https://192.168.7.125:3000" -ForegroundColor Cyan
Write-Host ""
Write-Host "See ANDROID_CERTIFICATE_SETUP.md for detailed instructions" -ForegroundColor Yellow
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
