# CMCS Document Scanner - HTTPS Setup Instructions

## ✅ Setup Complete!

All certificates and configurations are ready. Follow these steps to use the camera on your Android phone.

---

## Step 1: Install Certificate on Android (One-Time Setup)

### 1.1 Get the Certificate File

The root CA certificate is at: **`certificates\rootCA.pem`** (1,850 bytes)

**Transfer it to your Android phone using ONE of these methods:**

#### Option A: USB Cable
1. Connect phone to computer with USB cable
2. Enable "File Transfer" on phone notification
3. Copy `certificates\rootCA.pem` to phone's `Downloads` folder

#### Option B: Email
1. Email `certificates\rootCA.pem` to yourself
2. Open email on phone and download attachment

#### Option C: Cloud Storage
1. Upload `certificates\rootCA.pem` to Google Drive/OneDrive
2. Download on phone using the app

### 1.2 Install on Android

1. Open **Settings** on your Android phone

2. Navigate to certificate installation:
   - **Most phones:** Settings → Security → Encryption & credentials → Install a certificate
   - **Samsung:** Settings → Biometrics and security → Other security settings → Install from device storage
   - **Google Pixel:** Settings → Security → Encryption & credentials → Install a certificate
   - **Can't find it?** Use Settings search and type "certificate"

3. Select **CA certificate** (NOT "VPN & app user certificate")

4. You'll see a security warning:
   ```
   "If you install a CA certificate, a third party may be able to monitor your network traffic"
   ```
   This is normal for development certificates. Tap **Install anyway**

5. Enter your phone's PIN/password if prompted

6. Navigate to your Downloads folder and select **`rootCA.pem`**

7. The certificate will be installed (you may see a brief success message)

### 1.3 Verify Installation

1. Go to **Settings** → **Security** → **Trusted credentials**
2. Switch to the **User** tab
3. You should see **"mkcert [your computer name]"** in the list
4. ✅ Certificate is installed!

---

## Step 2: Start the HTTPS Server

On your **Windows machine**, open PowerShell in the CMCS folder and run:

```powershell
npm run dev:https
```

**Wait for this message:**
```
✓ Ready on https://0.0.0.0:3000
```

> **Note:** The first time, Windows Firewall may ask for permission → Click **Allow access**

**Keep this terminal window open** while using the app on your phone.

---

## Step 3: Open CMCS on Your Phone

On your **Android phone**, open **Chrome** and navigate to:

```
https://192.168.7.125:3000
```

### Expected Result ✅

- Padlock icon 🔒 appears in address bar (no warnings)
- Page loads normally
- When you open the scanner camera:
  - Camera opens immediately
  - No "Camera requires HTTPS" error
  - Document edge detection works
  - Capture and upload work perfectly

### If You See Certificate Warning ⚠️

If Chrome shows "Your connection is not private":

1. **Go back and verify** certificate installation:
   - Settings → Security → Trusted credentials → User tab
   - Should show "mkcert" certificate

2. **Ensure you selected "CA certificate"** (not "VPN & app user")

3. **Clear Chrome cache:**
   - Chrome Settings → Privacy → Clear browsing data
   - Select "Cached images and files"
   - Tap Clear data

4. **Restart Chrome completely:**
   - Close all tabs
   - Force stop: Phone Settings → Apps → Chrome → Force stop
   - Reopen Chrome and try again

---

## Step 4: Test the Camera

### Quick Test Page

Visit: **`https://192.168.7.125:3000/test-camera`**

This page shows:
- ✓ Secure Context: Yes (HTTPS or localhost)
- ✓ navigator.mediaDevices: Available
- ✓ getUserMedia: Available

Tap **"Test Camera Access"** → Grant permission → Should show "✓ Camera access granted!"

### Full Scanner Test

1. Navigate to the CMCS scanner page
2. Tap the camera button
3. Grant camera permission when prompted
4. Point camera at a document
5. Blue outline should appear around the document (edge detection)
6. Tap the shutter button to capture
7. Document is processed and uploaded

**Everything should work smoothly with no HTTPS errors!**

---

## Troubleshooting

### Problem: "Camera requires HTTPS" error

**Solution:**
1. Check you're using `https://` (not `http://`)
2. Check padlock 🔒 icon appears in address bar
3. Visit test page: `https://192.168.7.125:3000/test-camera`
4. All checks should be green

### Problem: Certificate warning in Chrome

**Solution:**
1. Certificate not installed correctly
2. Go to Settings → Security → Trusted credentials → User tab
3. Should see "mkcert" certificate
4. If not there, reinstall: Settings → Security → Install certificate → CA certificate → Select rootCA.pem

### Problem: Page doesn't load at all

**Solution:**
1. Check server is running: Terminal should show "Ready on https://0.0.0.0:3000"
2. Check both devices on same Wi-Fi network
3. Test HTTP first: `http://192.168.7.125:3000` (camera won't work but page should load)
4. Windows Firewall: Allow Node.js when prompted

### Problem: IP address changed

**Solution:**
1. Find new IP:
   ```powershell
   ipconfig | Select-String "IPv4"
   ```
2. If different from 192.168.7.125, regenerate certificates:
   ```powershell
   .\setup-cert.ps1
   ```
3. You don't need to reinstall root CA on phone
4. Use new IP address in browser

---

## Quick Reference

### Commands

| Command | Purpose |
|---------|---------|
| `npm run dev:https` | Start HTTPS development server |
| `.\test-https-setup.ps1` | Verify setup is correct |
| `.\export-root-cert.ps1` | Re-export root CA certificate |
| `.\setup-cert.ps1` | Regenerate SSL certificates |

### URLs

| URL | Purpose |
|-----|---------|
| `https://192.168.7.125:3000` | CMCS application (camera works) |
| `https://192.168.7.125:3000/test-camera` | Test HTTPS and camera API |
| `http://192.168.7.125:3000` | HTTP version (camera disabled) |

### Files

| File | Purpose |
|------|---------|
| `certificates/rootCA.pem` | Install this on Android |
| `certificates/localhost.pem` | SSL certificate (don't install this) |
| `START_HERE.md` | This file |
| `ANDROID_CERTIFICATE_SETUP.md` | Detailed Android guide |
| `HTTPS_SETUP_COMPLETE.md` | Complete reference |

---

## Success Checklist

Before using the scanner, verify:

- [ ] Root CA certificate transferred to phone
- [ ] Certificate installed: Settings → Security → Trusted credentials → User → "mkcert" visible
- [ ] HTTPS server running: `npm run dev:https` in terminal
- [ ] Terminal shows: "✓ Ready on https://0.0.0.0:3000"
- [ ] Phone and computer on same Wi-Fi network
- [ ] Browser shows: `https://192.168.7.125:3000` (with padlock 🔒)
- [ ] No certificate warnings in browser
- [ ] Test page shows all green checks
- [ ] Camera opens without "requires HTTPS" error

---

## Ready to Use!

**Command to run:**

```powershell
npm run dev:https
```

**URL to open on phone:**

```
https://192.168.7.125:3000
```

**Certificate file for Android:**

```
certificates\rootCA.pem
```

That's it! Your CMCS Document Scanner now works perfectly on Android over HTTPS.

---

## Need Help?

- **Certificate installation steps:** See `ANDROID_CERTIFICATE_SETUP.md`
- **Complete guide:** See `HTTPS_SETUP_COMPLETE.md`
- **Verify setup:** Run `.\test-https-setup.ps1`
