# HTTPS Quick Fix - Manual Steps

## The Problem

The `--experimental-https` flag in Next.js is failing because it's trying to regenerate certificates incorrectly. We've fixed this with a custom HTTPS server.

---

## ✅ Solution: Run These Commands

### Step 1: Open a NEW PowerShell window

```powershell
cd "C:\Users\4G TRADERS\cmcs management\CMCS"
```

### Step 2: Start the HTTPS server

```powershell
npm run dev:https
```

You should see:
```
✓ HTTPS server ready on https://localhost:3000
✓ Network: https://192.168.7.125:3000

Using certificates from: certificates/localhost.pem
```

### Step 3: Keep that window open (don't close it!)

---

## 📱 On Your Android Phone

### 1. Make sure certificate is installed

- Settings → Security → Trusted credentials → User tab
- Should see "mkcert" certificate
- If not there, install `certificates\rootCA.pem`:
  - Settings → Security → Install certificate → CA certificate
  - Select rootCA.pem from Downloads

### 2: Open Chrome and go to:

```
https://192.168.7.125:3000/test-camera
```

### 3. Expected result:

- ✅ **Secure Context:** Yes (HTTPS or localhost)
- ✅ **navigator.mediaDevices:** Available
- ✅ **getUserMedia:** Available

**NOT:**
- ✗ Secure Context: No (HTTP)  ← This means you're still on HTTP

---

## 🔴 If You See Certificate Warning

If Chrome shows "Your connection is not private" with ERR_CERT_AUTHORITY_INVALID:

1. The root CA is not installed on your phone
2. Transfer `certificates\rootCA.pem` to your phone
3. Install it: Settings → Security → Install certificate → **CA certificate**
4. Must choose "CA certificate", not "VPN & app user"

---

## ✅ What We Fixed

1. **Certificates regenerated** with IP address 192.168.7.125 included
2. **Custom HTTPS server** created (`server-https.js`) that bypasses Next.js's broken `--experimental-https`
3. **package.json updated** to use `node server-https.js` instead of Next.js flag

---

## 📋 Checklist

Before testing on Android:

- [ ] PowerShell window open with server running
- [ ] Server shows: "✓ HTTPS server ready on https://localhost:3000"
- [ ] Root CA certificate installed on Android (Settings → Security → Trusted credentials → User)
- [ ] Both devices on same Wi-Fi network

---

## 🚨 If Server Won't Start

### Error: "Cannot find module 'next'"

**Solution:**
```powershell
npm install
```

### Error: "EADDRINUSE" (Port already in use)

**Solution:**
```powershell
# Kill process on port 3000
Get-Process -Id (Get-NetTCPConnection -LocalPort 3000).OwningProcess | Stop-Process -Force
```

Then run `npm run dev:https` again.

### Server starts but shows HTTP instead of HTTPS

Check the terminal output - it should explicitly say "HTTPS server ready", not "Local: http://localhost:3000"

---

## 🎯 Final Test

1. **Windows terminal shows:**
   ```
   ✓ HTTPS server ready on https://localhost:3000
   ✓ Network: https://192.168.7.125:3000
   ```

2. **Android Chrome at `https://192.168.7.125:3000/test-camera` shows:**
   - Secure Context: ✓ Yes (HTTPS or localhost)
   - navigator.mediaDevices: ✓ Available
   - getUserMedia: ✓ Available

3. **Android Chrome at `https://192.168.7.125:3000` (main app):**
   - Opens scanner
   - Camera works without "requires HTTPS" error
   - Document edge detection works

---

## ⚡ Quick Command Reference

| Task | Command |
|------|---------|
| Start HTTPS server | `npm run dev:https` |
| Check server status | `.\check-https-server.ps1` |
| Kill server | `Ctrl+C` in the PowerShell window |
| Find port 3000 process | `Get-NetTCPConnection -LocalPort 3000` |
| Check certificates | `Get-ChildItem certificates\*.pem` |

---

## 📞 Need Help?

If the server still won't start:

1. Check certificates exist:
   ```powershell
   Get-ChildItem certificates\localhost*.pem
   ```
   
   Should see:
   - localhost.pem (1671 bytes)
   - localhost-key.pem (1708 bytes)

2. Verify they include the IP address - check the timestamp is 12:03 PM or later

3. If not, regenerate:
   ```powershell
   .\setup-cert.ps1
   ```

---

**TL;DR:**
1. Run: `npm run dev:https` in PowerShell
2. Wait for: "✓ HTTPS server ready"
3. Open on phone: `https://192.168.7.125:3000/test-camera`
4. Should show all green checks ✅
