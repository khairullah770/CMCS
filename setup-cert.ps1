# PowerShell script to set up HTTPS certificates for local development
# This script downloads and uses mkcert to generate locally-trusted certificates

$ErrorActionPreference = "Stop"

Write-Host "Setting up HTTPS certificates for local development..." -ForegroundColor Cyan

# Create certificates directory if it doesn't exist
$certDir = "certificates"
if (-not (Test-Path $certDir)) {
    New-Item -ItemType Directory -Path $certDir | Out-Null
    Write-Host "Created certificates directory" -ForegroundColor Green
}

# Download mkcert for Windows
$mkcertUrl = "https://github.com/FiloSottile/mkcert/releases/download/v1.4.4/mkcert-v1.4.4-windows-amd64.exe"
$mkcertExe = Join-Path (Get-Location) "$certDir\mkcert.exe"

if (-not (Test-Path $mkcertExe)) {
    Write-Host "Downloading mkcert from GitHub..." -ForegroundColor Yellow
    Invoke-WebRequest -Uri $mkcertUrl -OutFile $mkcertExe
    Write-Host "mkcert downloaded successfully" -ForegroundColor Green
} else {
    Write-Host "mkcert already downloaded" -ForegroundColor Green
}

# Install the local CA
Write-Host "`nInstalling local CA (you may see a security prompt - click YES)..." -ForegroundColor Yellow
& $mkcertExe -install

# Generate certificates for localhost and IP address
Write-Host "`nGenerating certificates for localhost and 192.168.7.125..." -ForegroundColor Yellow
$certPath = Join-Path (Get-Location) $certDir
Set-Location $certPath
& $mkcertExe localhost 127.0.0.1 192.168.7.125 ::1
Set-Location ..

# Rename the generated files to match Next.js expectations
$generatedCert = Get-ChildItem -Path $certDir -Filter "localhost+*.pem" | Where-Object { $_.Name -notlike "*-key.pem" } | Select-Object -First 1
$generatedKey = Get-ChildItem -Path $certDir -Filter "localhost+*-key.pem" | Select-Object -First 1

if ($generatedCert -and $generatedKey) {
    Copy-Item $generatedCert.FullName -Destination (Join-Path $certDir "localhost.pem") -Force
    Copy-Item $generatedKey.FullName -Destination (Join-Path $certDir "localhost-key.pem") -Force
    
    Write-Host "`n========================================" -ForegroundColor Green
    Write-Host "Certificates generated successfully!" -ForegroundColor Green
    Write-Host "========================================" -ForegroundColor Green
    Write-Host "`nCertificate files created:" -ForegroundColor Cyan
    Write-Host "  - certificates\localhost.pem" -ForegroundColor White
    Write-Host "  - certificates\localhost-key.pem" -ForegroundColor White
    Write-Host "`nYou can now run: npm run dev" -ForegroundColor Yellow
    Write-Host "`nAccess your site at:" -ForegroundColor Cyan
    Write-Host "  - https://localhost:3000" -ForegroundColor White
    Write-Host "  - https://192.168.7.125:3000" -ForegroundColor White
    Write-Host "`nBoth URLs will now work without certificate errors!" -ForegroundColor Green
} else {
    Write-Host "`nError: Certificate generation failed" -ForegroundColor Red
    Write-Host "Generated files in certificates directory:" -ForegroundColor Yellow
    Get-ChildItem -Path $certDir
    exit 1
}
