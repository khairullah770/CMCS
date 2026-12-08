# Download OpenCV.js to serve it locally
# This fixes the "Loading scanner 0%" issue by avoiding external downloads

$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Downloading OpenCV.js" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

$opencvUrl = "https://cdn.jsdelivr.net/npm/opencv.js@1.2.1/opencv.js"
$destination = "public\opencv.js"

Write-Host "Downloading from: $opencvUrl" -ForegroundColor Yellow
Write-Host "Saving to: $destination" -ForegroundColor Yellow
Write-Host ""
Write-Host "This is an 8.3 MB file, please wait..." -ForegroundColor Gray
Write-Host ""

try {
    # Download with progress
    $ProgressPreference = 'SilentlyContinue'
    Invoke-WebRequest -Uri $opencvUrl -OutFile $destination -UseBasicParsing
    $ProgressPreference = 'Continue'
    
    $fileSize = (Get-Item $destination).Length
    $fileSizeMB = [math]::Round($fileSize / 1MB, 2)
    
    Write-Host "Download complete!" -ForegroundColor Green
    Write-Host "File size: $fileSizeMB MB" -ForegroundColor Gray
    Write-Host ""
    Write-Host "OpenCV.js is now available at: /opencv.js" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "Next step: Update the worker to use local OpenCV" -ForegroundColor Yellow
    
} catch {
    Write-Host "Failed to download OpenCV.js" -ForegroundColor Red
    Write-Host "Error: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
