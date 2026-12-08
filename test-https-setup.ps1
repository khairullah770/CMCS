# Test HTTPS setup for CMCS Document Scanner
# This script verifies that all certificates and configurations are correct

$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "CMCS HTTPS Setup Verification" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

$allGood = $true

# Test 1: Check if certificates exist
Write-Host "[1/7] Checking SSL certificates..." -ForegroundColor Yellow
$certFiles = @("localhost.pem", "localhost-key.pem", "rootCA.pem")
foreach ($file in $certFiles) {
    $path = "certificates\$file"
    if (Test-Path $path) {
        $size = (Get-Item $path).Length
        Write-Host "  OK  $file ($size bytes)" -ForegroundColor Green
    } else {
        Write-Host "  FAIL  $file not found" -ForegroundColor Red
        $allGood = $false
    }
}

# Test 2: Verify mkcert is available
Write-Host ""
Write-Host "[2/7] Checking mkcert..." -ForegroundColor Yellow
if (Test-Path "certificates\mkcert.exe") {
    Write-Host "  OK  mkcert.exe found" -ForegroundColor Green
} else {
    Write-Host "  FAIL  mkcert.exe not found" -ForegroundColor Red
    $allGood = $false
}

# Test 3: Check certificate content
Write-Host ""
Write-Host "[3/7] Verifying certificate includes IP address..." -ForegroundColor Yellow
$certContent = Get-Content "certificates\localhost.pem" -Raw
if ($certContent -match "192.168.7.125" -or $certContent -match "localhost") {
    Write-Host "  OK  Certificate appears valid" -ForegroundColor Green
} else {
    Write-Host "  WARN  Could not verify certificate content" -ForegroundColor Yellow
}

# Test 4: Check Next.js config
Write-Host ""
Write-Host "[4/7] Checking Next.js configuration..." -ForegroundColor Yellow
if (Test-Path "next.config.mjs") {
    $config = Get-Content "next.config.mjs" -Raw
    if ($config -match "192.168.7.125") {
        Write-Host "  OK  next.config.mjs includes IP address" -ForegroundColor Green
    } else {
        Write-Host "  WARN  IP address not in next.config.mjs (may be okay)" -ForegroundColor Yellow
    }
} else {
    Write-Host "  FAIL  next.config.mjs not found" -ForegroundColor Red
    $allGood = $false
}

# Test 5: Check package.json scripts
Write-Host ""
Write-Host "[5/7] Checking package.json scripts..." -ForegroundColor Yellow
if (Test-Path "package.json") {
    $pkg = Get-Content "package.json" -Raw | ConvertFrom-Json
    if ($pkg.scripts."dev:https") {
        Write-Host "  OK  dev:https script exists: $($pkg.scripts.'dev:https')" -ForegroundColor Green
    } else {
        Write-Host "  FAIL  dev:https script not found in package.json" -ForegroundColor Red
        $allGood = $false
    }
} else {
    Write-Host "  FAIL  package.json not found" -ForegroundColor Red
    $allGood = $false
}

# Test 6: Check LiveCamera component
Write-Host ""
Write-Host "[6/7] Checking LiveCamera component..." -ForegroundColor Yellow
$cameraPath = "components\scanner\LiveCamera.tsx"
if (Test-Path $cameraPath) {
    $camera = Get-Content $cameraPath -Raw
    if ($camera -match "window.location.host" -and $camera -match "isSecureContext") {
        Write-Host "  OK  LiveCamera has proper HTTPS detection" -ForegroundColor Green
    } else {
        Write-Host "  WARN  LiveCamera may need updates" -ForegroundColor Yellow
    }
} else {
    Write-Host "  FAIL  LiveCamera.tsx not found" -ForegroundColor Red
    $allGood = $false
}

# Test 7: Check network connectivity
Write-Host ""
Write-Host "[7/7] Checking network configuration..." -ForegroundColor Yellow
$ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -like "192.168.*" } | Select-Object -First 1).IPAddress
if ($ip -eq "192.168.7.125") {
    Write-Host "  OK  Current IP is 192.168.7.125" -ForegroundColor Green
} else {
    Write-Host "  WARN  Current IP is $ip (expected 192.168.7.125)" -ForegroundColor Yellow
    Write-Host "        Your certificates are for 192.168.7.125" -ForegroundColor Yellow
    Write-Host "        If IP changed, run: .\setup-cert.ps1 again" -ForegroundColor Yellow
}

# Summary
Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
if ($allGood) {
    Write-Host "SETUP COMPLETE!" -ForegroundColor Green
    Write-Host "========================================" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "To use the Document Scanner on Android:" -ForegroundColor Yellow
    Write-Host ""
    Write-Host "Step 1: Install certificate on Android" -ForegroundColor White
    Write-Host "  - Transfer certificates\rootCA.pem to your phone" -ForegroundColor Gray
    Write-Host "  - Settings -> Security -> Install certificate (CA certificate)" -ForegroundColor Gray
    Write-Host "  - See ANDROID_CERTIFICATE_SETUP.md for details" -ForegroundColor Gray
    Write-Host ""
    Write-Host "Step 2: Start the HTTPS server" -ForegroundColor White
    Write-Host "  npm run dev:https" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "Step 3: Open on your Android phone" -ForegroundColor White
    Write-Host "  https://192.168.7.125:3000" -ForegroundColor Cyan
    Write-Host ""
} else {
    Write-Host "ISSUES DETECTED" -ForegroundColor Red
    Write-Host "========================================" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "Please run: .\setup-cert.ps1" -ForegroundColor Yellow
    Write-Host ""
}
