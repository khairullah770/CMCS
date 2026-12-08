# Android Certificate Installation Guide

## Overview
To use the CMCS Document Scanner camera on your Android phone over HTTPS, you need to install the mkcert root certificate on your phone. This allows your phone to trust the locally-generated SSL certificate.

## Prerequisites
- Windows development machine and Android phone on the same Wi-Fi network
- USB cable or file transfer method (email, cloud storage, etc.)

---

## Step 1: Locate the Root Certificate on Windows

The mkcert root certificate is stored in your Windows user profile.

1. Open File Explorer
2. Navigate to: `C:\Users\4G TRADERS\AppData\Local\mkcert`
3. Find the file named `rootCA.pem`

**Alternative method using PowerShell:**
```powershell
# Copy the certificate to your CMCS project folder for easy access
Copy-Item "$env:LOCALAPPDATA\mkcert\rootCA.pem" -Destination "C:\Users\4G TRADERS\cmcs management\CMCS\certificates\rootCA.pem"
```

---

## Step 2: Transfer the Certificate to Your Android Phone

Choose one of these methods:

### Method A: USB Cable
1. Connect your phone to your computer via USB
2. Enable "File Transfer" mode on your phone
3. Copy `rootCA.pem` to your phone's Downloads folder

### Method B: Email
1. Email `rootCA.pem` to yourself as an attachment
2. Open the email on your Android phone
3. Download the attachment

### Method C: Cloud Storage (Google Drive, OneDrive, etc.)
1. Upload `rootCA.pem` to your cloud storage
2. Open the cloud storage app on your phone
3. Download the file

---

## Step 3: Install the Certificate on Android

### For Android 11 and newer:

1. **Open Settings** on your Android phone
2. Navigate to: **Security → Encryption & credentials** (path may vary by manufacturer)
   - Samsung: **Settings → Biometrics and security → Other security settings → Install from device storage**
   - Google Pixel: **Settings → Security → Encryption & credentials → Install a certificate**
   - Other brands: Look for **Install from device storage** or **Install certificates**

3. Select **CA certificate** (not VPN & app user certificate)

4. You'll see a warning: **"If you install a CA certificate, a third party may be able to monitor your network traffic"**
   - This is expected. mkcert creates a local CA that only you control.
   - Tap **Install anyway**

5. You may need to enter your PIN, pattern, or password

6. Navigate to your Downloads folder and select `rootCA.pem`

7. Android may prompt you to name the certificate
   - You can name it "mkcert Development" or leave the default

8. Tap **OK**

### For Android 10 and older:

1. **Open Settings**
2. Go to: **Security → Install from SD card** or **Install certificates**
3. Browse to Downloads and select `rootCA.pem`
4. Enter your lock screen PIN/password if prompted
5. Name the certificate (e.g., "mkcert Development")
6. Tap **OK**

---

## Step 4: Verify Certificate Installation

1. Go to **Settings → Security → Trusted credentials** (or **Encryption & credentials → Trusted credentials**)
2. Switch to the **User** tab
3. You should see "mkcert [your computer name]" in the list
4. This confirms the certificate is installed

---

## Step 5: Test HTTPS Connection

1. **On your Windows machine**, start the HTTPS development server:
   ```powershell
   npm run dev:https
   ```

2. Wait for the message: `Ready on https://0.0.0.0:3000`

3. **On your Android phone**, open Chrome and navigate to:
   ```
   https://192.168.7.125:3000
   ```

4. The page should load **without any certificate warnings**

5. Navigate to the scanner page and test the camera:
   - Tap the camera button
   - Grant camera permissions when prompted
   - The camera should open without the "Camera requires HTTPS" error

---

## Troubleshooting

### "Your connection is not private" / Certificate Error

**Problem:** Android still shows a certificate warning.

**Solutions:**
1. Verify you installed the certificate under **CA certificate**, not "VPN & app user"
2. Clear Chrome's cache: **Chrome Settings → Privacy → Clear browsing data → Cached images and files**
3. Restart Chrome completely
4. Check that you're using the correct IP address (192.168.7.125)
5. Verify both devices are on the same Wi-Fi network

### Cannot Find Certificate Settings

**Android 13+ Note:** Some manufacturers have moved certificate installation to different locations.

Try these paths:
- **Settings → Security → More security settings → Encryption & credentials**
- **Settings → About phone → Certificates**
- **Settings → Biometrics and security → Install from device storage**

You can also use the Settings search: Search for "certificate" or "CA certificate"

### Certificate Not Showing in Trusted Credentials

1. The file must be named with `.pem` or `.crt` extension
2. Try renaming `rootCA.pem` to `rootCA.crt` before installing
3. Ensure the file isn't corrupted during transfer (should be ~1-2 KB)

### Camera Still Says "Requires HTTPS"

1. Verify you're accessing `https://192.168.7.125:3000` (not `http://`)
2. Check that the page shows a padlock icon in Chrome's address bar
3. Clear site data: **Chrome → Three dots → Settings → Site settings → Find your site → Clear & reset**
4. Force-refresh: Pull down on the page to reload

### "NET::ERR_CERT_AUTHORITY_INVALID"

This means the certificate wasn't trusted. Ensure:
1. You installed the **root CA certificate** (`rootCA.pem`), not the site certificate (`localhost.pem`)
2. You selected **CA certificate** type during installation
3. Restart Chrome after installing the certificate

---

## Security Notes

- The mkcert CA certificate is **only for local development**
- It only trusts certificates generated on your Windows machine
- Remove the certificate when you're done developing:
  - **Settings → Security → Trusted credentials → User tab**
  - Tap the certificate → **Remove** or **Disable**

- **Never** share your `rootCA.pem` or `rootCA-key.pem` files with anyone
- These certificates will not work in production or on other networks

---

## Alternative: IP Address Change Handling

If your Windows machine's IP address changes (e.g., router DHCP reassignment):

1. Find your new IP address:
   ```powershell
   ipconfig | Select-String "IPv4"
   ```

2. If it's different from 192.168.7.125, regenerate certificates:
   ```powershell
   cd "C:\Users\4G TRADERS\cmcs management\CMCS"
   .\setup-cert.ps1
   ```

3. The certificates will include the new IP address
4. You don't need to reinstall the root CA on your phone (it stays the same)

---

## Quick Reference

| Task | Command/URL |
|------|-------------|
| Start HTTPS server | `npm run dev:https` |
| Access from Android | `https://192.168.7.125:3000` |
| Certificate location | `C:\Users\4G TRADERS\AppData\Local\mkcert\rootCA.pem` |
| Check IP address | `ipconfig` (Windows) |
| Test secure context | Open browser console: `console.log(window.isSecureContext)` → should be `true` |

---

## Support

If you continue to have issues:
1. Check that both devices are on the same network
2. Verify firewall isn't blocking port 3000
3. Test with `http://192.168.7.125:3000` to confirm network connectivity
4. Check Windows Firewall: Allow Node.js through firewall when prompted
