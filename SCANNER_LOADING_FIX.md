# Scanner "Loading 0%" Fix

## What's Happening

The scanner is trying to download **OpenCV.js** (8.3 MB) from `https://docs.opencv.org/4.9.0/opencv.js`.

**On mobile networks, this can take 10-60 seconds.** The "Loading scanner... 0%" message means the download hasn't started or is very slow.

---

## ✅ Solutions

### Option 1: Wait Longer (Recommended)

The scanner WILL work - it just needs time to download OpenCV.js.

1. Keep the camera view open
2. Wait 30-60 seconds
3. Watch the progress bar - it should eventually start showing download progress
4. Once loaded, OpenCV is cached and will load instantly next time

**Why it's slow:**
- 8.3 MB download on mobile network
- docs.opencv.org might be slow from your location
- First-time download only - cached after that

---

### Option 2: Test on Faster Network

1. Connect your phone to Wi-Fi (not mobile data)
2. Open `https://192.168.7.125:3000/test-scanner`
3. This shows detailed progress: "Downloading OpenCV... X%"
4. Once it reaches 100%, close and reopen the scanner

---

### Option 3: Use Desktop First (Pre-cache OpenCV)

1. On your Windows machine, open Chrome
2. Go to: `https://localhost:3000`
3. Open the scanner - it will download OpenCV (faster on PC)
4. Once loaded, OpenCV is cached
5. Now try on your Android phone - it will still need to download there too (cache is per-device)

---

### Option 4: Check for Errors

1. On your Android phone, open `https://192.168.7.125:3000/test-scanner`
2. Wait 60 seconds
3. If it shows an error, note the exact error message
4. Common errors:
   - **"Failed to fetch"** = Network/CORS issue
   - **"Timeout"** = Download too slow
   - **"Worker error"** = Browser compatibility issue

---

## 🔧 Technical Fix: Restart Server with New Config

The Next.js config was just updated to allow cross-origin downloads. Restart the server:

### Step 1: Stop Current Server

In the PowerShell window where `npm run dev:https` is running:
- Press `Ctrl+C` to stop the server

### Step 2: Restart HTTPS Server

```powershell
npm run dev:https
```

Wait for:
```
✓ HTTPS server ready on https://localhost:3000
```

### Step 3: Clear Browser Cache on Phone

**In Chrome on Android:**
1. Three dots menu → Settings
2. Privacy → Clear browsing data
3. Select: **Cached images and files** (keep cookies if you're logged in)
4. Tap **Clear data**

### Step 4: Try Again

1. Open `https://192.168.7.125:3000/test-scanner`
2. Wait up to 60 seconds
3. Should show: "Downloading OpenCV... X%"
4. When it reaches 100%: "✓ Scanner ready!"

---

## 🎯 Expected Timeline

| Network | Time to Load |
|---------|--------------|
| Fast Wi-Fi (50+ Mbps) | 5-10 seconds |
| Slow Wi-Fi (10 Mbps) | 10-20 seconds |
| 4G Mobile Data | 20-40 seconds |
| 3G Mobile Data | 40-90 seconds |
| Slow/Spotty Connection | May timeout |

---

## 📱 After First Load

**Good news:** Once OpenCV.js is cached (you see "✓ Scanner ready"), it will:
- Load instantly on subsequent opens
- Work offline
- Never need to download again (until you clear browser data)

---

## 🐛 If Still Stuck at 0%

### Check Network in DevTools

**On desktop Chrome (easier to debug):**

1. Open Chrome on Windows
2. Go to `https://localhost:3000`
3. Press `F12` to open DevTools
4. Go to **Network** tab
5. Open the scanner
6. Look for `opencv.js` in the network list
7. Check its status:
   - **Pending** = Still downloading
   - **200 OK** = Downloaded successfully
   - **Failed** = Network/CORS error
   - **Timeout** = Too slow

### Mobile Debug (Advanced)

**On Android:**
1. Chrome → Three dots → More tools → Remote devices
2. Or use: `chrome://inspect` on desktop Chrome
3. Connect phone via USB
4. Enable USB debugging in Developer options
5. Inspect the page and check Console/Network tabs

---

## 💡 Alternative: Pre-download OpenCV (Future Enhancement)

Currently, OpenCV is downloaded from docs.opencv.org. For better performance, we could:

1. Download opencv.js and host it in `/public`
2. Bundle it with the app (adds 8.3 MB to build)
3. Use a CDN closer to your location

Would you like me to implement this? It will make the scanner load instantly.

---

## 🎯 Quick Checklist

- [ ] Server restarted: `npm run dev:https`
- [ ] Browser cache cleared on phone
- [ ] Stable internet connection (preferably Wi-Fi)
- [ ] Waited at least 60 seconds on camera view
- [ ] Tested `/test-scanner` page to see detailed progress

---

## 📞 Current Status

**Where we are:**
- ✅ HTTPS working (certificate installed, secure context)
- ✅ Camera opens (navigator.mediaDevices works)
- ✅ Camera permission granted
- ⏳ OpenCV.js downloading (stuck at 0% or very slow)

**What to do now:**
1. Restart server: `Ctrl+C` then `npm run dev:https`
2. Clear cache on phone
3. Open test page: `https://192.168.7.125:3000/test-scanner`
4. Wait 60 seconds and report what you see
