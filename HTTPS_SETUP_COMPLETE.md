# CMCS Document Scanner - HTTPS Setup Complete ✓

Your CMCS application is now configured for HTTPS to enable camera access on mobile devices.

---

## Quick Start Guide

### 1. Install Certificate on Your Android Phone

The root CA certificate is ready at: `certificates\rootCA.pem`

**Transfer to your phone:**
- USB cable → Copy to phone's Downloads folder
- Email → Send `rootCA.pem` to yourself as attachment
- Cloud → Upload to Google Drive/OneDrive and download on phone

**Install on Android:**
1. Open **Settings** → **Security** → **Encryption & credentials**
2. Tap **Install a certificate** → **CA certificate**
3. You'll see a warning → Tap **Install anyway**
4. Navigate to Downloads and select `rootCA.pem`
5. Verify: **Settings** → **Security** → **Trusted credentials** → **User** tab

> **Note:** Certificate installation steps vary by manufacturer. See `ANDROID_CERTIFICATE_SETUP.md` for detailed instructions for Samsung, Pixel, and other devices.

---

### 2. Start the HTTPS Development Server

On your Windows machine:

```powershell
npm run dev:https
```

Wait for:
```
✓ Ready on https://0.0.0.0:3000
```

---

### 3. Access from Your Android Phone

Open Chrome on your phone and navigate to:

```
https://192.168.7.125:3000
```

**You should see:**
- ✅ Padlock icon in address bar (no certificate warnings)
- ✅ Page loads normally
- ✅ Camera works in the scanner

---

## Verification Steps

### Test 1: Certificate Trust

1. Open `https://192.168.7.125:3000` on your phone
2. **Expected:** Page loads immediately without warnings
3. **If you see warnings:** Certificate not installed correctly (see troubleshooting below)

### Test 2: Secure Context

1. Open `https://192.168.7.125:3000/test-camera` on your phone
2. Check that "Secure Context" shows: **✓ Yes (HTTPS or localhost)**
3. Check that "navigator.mediaDevices" shows: **✓ Available**
4. Check that "getUserMedia" shows: **✓ Available**

### Test 3: Camera Permission

1. On the test page, tap **"Test Camera Access"**
2. Grant camera permission when prompted
3. **Expected:** "✓ Camera access granted!"

### Test 4: Document Scanner

1. Navigate to the scanner page in CMCS
2. Tap the camera button
3. **Expected:** Camera opens immediately (no "Camera requires HTTPS" error)
4. Point at a document → Edge detection should work
5. Tap shutter → Document captured successfully

---

## What Was Changed

### 1. Certificates Generated ✓
- `certificates/localhost.pem` - SSL certificate (valid for localhost, 127.0.0.1, 192.168.7.125, ::1)
- `certificates/localhost-key.pem` - Private key
- `certificates/rootCA.pem` - Root CA certificate (install this on Android)

### 2. Package.json ✓
- Added `dev:https` script: `next dev --experimental-https --hostname 0.0.0.0`
- Original `dev` script unchanged

### 3. Next.js Config ✓
- `allowedDevOrigins` includes: `localhost`, `127.0.0.1`, `192.168.7.125`

### 4. LiveCamera Component ✓
- Dynamic HTTPS redirect using `window.location.host`
- Preserves current path and query parameters
- Adapts to IP address changes automatically

---

## Network Requirements

**Both devices must be on the same Wi-Fi network:**
- Windows machine: `192.168.7.125` (current)
- Android phone: `192.168.7.x` (any address on same subnet)

**Firewall:**
- Node.js may request firewall permission on first run → **Allow**
- Port 3000 must be accessible from other devices on the network

---

## Troubleshooting

### "Your connection is not private" / Certificate Error

**Problem:** Chrome shows certificate warning on Android.

**Solutions:**
1. Verify certificate installed under **CA certificate** (not "VPN & app user")
2. Clear Chrome cache: **Chrome Settings** → **Privacy** → **Clear browsing data**
3. Restart Chrome completely
4. Check you're using `https://192.168.7.125:3000` (not `http://`)
5. Verify both devices on same Wi-Fi network

### "Camera requires HTTPS" Still Shows

**Problem:** Camera error appears even on HTTPS.

**Solutions:**
1. Check address bar shows padlock icon (indicates HTTPS is working)
2. Visit `https://192.168.7.125:3000/test-camera` to verify secure context
3. Clear site data: **Chrome** → **Three dots** → **Settings** → **Site settings** → Find your site → **Clear & reset**
4. Force refresh: Pull down on page to reload

### IP Address Changed

**Problem:** Your Windows machine got a different IP from router.

**Solution:**
1. Find new IP:
   ```powershell
   ipconfig | Select-String "IPv4"
   ```
2. If different, regenerate certificates:
   ```powershell
   .\setup-cert.ps1
   ```
3. You don't need to reinstall the root CA on Android (it stays the same)
4. Update the URL on your phone to the new IP address

### Cannot Access from Phone

**Problem:** Page doesn't load at all.

**Solutions:**
1. Verify server is running: `npm run dev:https`
2. Check both devices on same network: **Phone Settings** → **Wi-Fi** (should show same network name)
3. Test with HTTP first: `http://192.168.7.125:3000` (should work but camera will be disabled)
4. Windows Firewall: Ensure Node.js is allowed through firewall
5. Try restarting the dev server

### Certificate Installation Not Available

**Android 13+ Note:** Some manufacturers have moved certificate settings.

**Try these paths:**
- **Settings** → **Security** → **More security settings** → **Encryption & credentials**
- **Settings** → **About phone** → **Certificates**
- **Settings** → **Biometrics and security** → **Install from device storage**
- Use search: Search for "certificate" in Settings

---

## Development Workflow

### Starting Development

```powershell
# Windows machine
npm run dev:https
```

```
# Android phone browser
https://192.168.7.125:3000
```

### Regular HTTP Development (without camera)

You can still use regular HTTP for non-camera features:

```powershell
# Windows machine
npm run dev
```

```
# Any browser
http://localhost:3000
```

---

## Security Notes

### Safe for Development ✅
- Certificates are only trusted on devices where you installed the root CA
- Other people on your network cannot access your site (Windows Firewall)
- Certificates are signed by a CA that only exists on your machine

### Do NOT Use in Production ❌
- These certificates are for local development only
- mkcert CA is not trusted by browsers without manual installation
- Production should use proper SSL from Let's Encrypt, Cloudflare, etc.

### Remove Certificate After Development
When done developing:
1. **Android:** Settings → Security → Trusted credentials → User tab → Tap certificate → Remove
2. This prevents any other mkcert-generated certificate from being trusted

---

## Available Scripts

| Script | Purpose | URL |
|--------|---------|-----|
| `npm run dev` | Regular HTTP development (camera disabled) | `http://localhost:3000` |
| `npm run dev:https` | HTTPS development (camera enabled) | `https://192.168.7.125:3000` |
| `.\setup-cert.ps1` | Regenerate SSL certificates | - |
| `.\export-root-cert.ps1` | Export root CA for Android | - |
| `.\test-https-setup.ps1` | Verify HTTPS configuration | - |

---

## Test URLs

| URL | Purpose |
|-----|---------|
| `https://192.168.7.125:3000` | Main CMCS application |
| `https://192.168.7.125:3000/test-camera` | Verify HTTPS and camera API availability |
| `http://192.168.7.125:3000` | HTTP version (camera disabled, shows error) |

---

## Support & Documentation

- **Detailed Android guide:** `ANDROID_CERTIFICATE_SETUP.md`
- **Certificate setup script:** `setup-cert.ps1`
- **Export root CA:** `export-root-cert.ps1`
- **Verify setup:** `test-https-setup.ps1`

---

## Certificate Validity

- **Issued for:** localhost, 127.0.0.1, 192.168.7.125, ::1
- **Valid until:** March 1, 2029
- **Authority:** mkcert (local development only)

---

## Success Checklist

- [ ] Root CA certificate installed on Android
- [ ] Certificate visible in Trusted credentials → User tab
- [ ] `npm run dev:https` running on Windows
- [ ] `https://192.168.7.125:3000` opens without warnings on phone
- [ ] Test page shows all green checks
- [ ] Scanner camera opens without "requires HTTPS" error
- [ ] Document edge detection works
- [ ] Image capture and upload work

---

## Ready to Go!

Your setup is complete. Start the server and enjoy full document scanner functionality on your Android phone:

```powershell
npm run dev:https
```

Then open on your phone: **`https://192.168.7.125:3000`**
