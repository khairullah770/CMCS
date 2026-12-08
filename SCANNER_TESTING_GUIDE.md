# CMCS Scanner Testing Guide

## Quick Start

```powershell
# 1. Ensure HTTPS server is running
npm run dev:https

# 2. Access from Android Chrome
https://192.168.7.125:3000
```

---

## Test Scenarios

### Test 1: White Paper on Dark Table (Your Screenshot Scenario)

**Setup:**
- Place white paper/document on dark wooden table
- Ensure good lighting
- Paper should cover 40-70% of camera view

**Expected Before Fix:**
- ❌ Purple quad selects entire table surface
- ❌ Quad edges align with table edges, not paper

**Expected After Fix:**
- ✅ Purple quad tightly bounds paper edges
- ✅ All 4 corners are on paper, not background
- ✅ Quad ignores table surface

**How to Test:**
1. Open scanner camera
2. Point at paper on table
3. Wait for auto-detection (purple quad appears)
4. Verify quad matches paper boundaries

---

### Test 2: Page Editor Controls

**All Controls to Test:**

#### Crop Tab
- [ ] **Auto Detect Button**
  - Opens camera permissions if needed
  - Shows "Detecting..." spinner
  - Updates quad when successful
  - Shows message if no edges found

- [ ] **Full Page Button**
  - Quad expands to fill entire image
  - All 4 corners move to image edges
  - Works instantly (no delay)

- [ ] **Manual Corner Dragging**
  - Tap and drag any of 4 blue corner handles
  - Magnifier loupe appears above/below finger
  - Crosshair in loupe shows exact corner position
  - Quad turns red if corners cross (invalid)
  - Edge midpoint handles move entire edge

- [ ] **Rotate Button**
  - Each tap rotates 90° clockwise
  - Preview updates showing rotation
  - After 4 taps, returns to original orientation

- [ ] **Reset Button**
  - Reverts all changes
  - Returns to initial detection quad
  - Clears rotation, filters, brightness, contrast

#### Enhance Tab (Filters)
- [ ] **Original Filter**
  - Shows unprocessed image
  - Default selection

- [ ] **Magic Filter**
  - Removes shadows
  - Enhances text contrast
  - Works best for documents with shadows

- [ ] **Grayscale Filter**
  - Converts to black and white
  - Maintains full tonal range

- [ ] **B&W Filter**
  - High contrast black and white
  - Text becomes pure black, paper pure white
  - Best for text documents

- [ ] **Lighten Filter**
  - Brightens shadows
  - Useful for dark photos

#### Adjustments
- [ ] **Brightness Slider**
  - Drag left: -100 (darker)
  - Drag right: +100 (brighter)
  - Preview updates after releasing (300ms debounce)
  - Value shown above slider

- [ ] **Contrast Slider**
  - Drag left: 0% (flat, grey)
  - Center: 100% (normal)
  - Drag right: 200% (high contrast)
  - Preview updates after releasing
  - Value shown as percentage

#### Actions
- [ ] **Cancel Button**
  - Closes editor
  - Discards all changes
  - Returns to previous screen

- [ ] **Save Changes Button**
  - Disabled if corners are crossed (invalid quad)
  - Applies all adjustments
  - Returns processed image
  - Shows "Saving..." state

---

### Test 3: Performance

**Test on Low/Mid-Range Android:**

1. **Camera Detection Speed**
   - Point camera at document
   - Purple quad should appear within 1-2 seconds
   - Detection should NOT freeze camera preview
   - ✅ PASS if smooth, ❌ FAIL if laggy

2. **Preview Generation**
   - Open page editor
   - Change filter (e.g., Original → Magic)
   - Preview should update within 1 second
   - Changing multiple times quickly should not queue up
   - ✅ PASS if responsive

3. **Corner Dragging**
   - Drag corner handle
   - Should follow finger smoothly (no lag)
   - Magnifier loupe should update in real-time
   - ✅ PASS if 60fps, ❌ FAIL if stuttering

4. **Brightness/Contrast Sliders**
   - Drag slider rapidly back and forth
   - Preview should update after releasing (300ms)
   - Should NOT update on every pixel of drag (would be slow)
   - ✅ PASS if debounced properly

---

### Test 4: Edge Cases

#### Case 1: Very Bright White Paper on White Background
**Expected:** Algorithm uses saturation channel to find edges
**Result:** Should still detect paper (may require good lighting)

#### Case 2: Heavily Angled Document (45°+)
**Expected:** Detection works up to ~60° angle from camera
**Result:** Should detect if all corners visible

#### Case 3: Document with Complex Background (Books, Papers, etc.)
**Expected:** Border proximity check rejects background objects
**Result:** Should select foreground document, not background items

#### Case 4: Very Small Document in Frame (<20%)
**Expected:** Minimum area check rejects tiny candidates
**Result:** May not auto-detect (use manual corner adjustment)

#### Case 5: Document Fills Entire Frame (95%+)
**Expected:** Maximum area check rejects full-frame quads
**Result:** May not auto-detect (use "Full Page" button if intended)

---

## Diagnostic Tools

### Check Secure Context (Test Page)
```
https://192.168.7.125:3000/test-camera
```

Should show:
- ✅ Secure Context: Yes (HTTPS or localhost)
- ✅ navigator.mediaDevices: Available
- ✅ getUserMedia: Available

### Check Scanner Engine Loading
```
https://192.168.7.125:3000/test-scanner
```

Should show:
- "Downloading OpenCV... X%" → 100%
- "✓ Scanner ready!"
- If stuck at 0%: See SCANNER_LOADING_FIX.md

### Browser Console
Press F12 (or use Chrome DevTools remote debugging) and check for:
- ❌ CORS errors → Check server headers
- ❌ "SharedArrayBuffer is not defined" → Check HTTPS
- ❌ "Worker error" → Check worker script path
- ✅ No errors → Scanner should work

---

## Comparison: Before vs. After

### Detection Accuracy
| Scenario | Before | After |
|----------|--------|-------|
| Paper on table | Selects table (95%) | Selects paper (50-70%) |
| White on white | Fails often | Uses saturation edges |
| Angled document | Background rectangle | Correct paper edges |
| Document with shadow | Shadow edge detected | Paper edge detected |

### Page Editor Speed
| Action | Before | After |
|--------|--------|-------|
| Filter change | N/A (not implemented) | <1 second |
| Brightness adjust | N/A (not implemented) | <1 second (debounced) |
| Corner drag | Smooth | Smooth (unchanged) |
| Auto-detect | N/A (button missing) | 1-2 seconds |

---

## Common Issues

### Issue: Purple quad still selects table, not paper
**Possible Causes:**
1. Lighting too dim (camera sees everything as dark blob)
2. Paper too similar to table color
3. Paper fills <8% or >92% of frame

**Solutions:**
- Improve lighting
- Move camera closer/farther to adjust paper size
- Use manual corner adjustment
- Tap "Full Page" if paper is correctly edge-to-edge

### Issue: Auto-detect button does nothing
**Possible Causes:**
1. OpenCV not loaded yet
2. Worker crashed
3. Network error loading opencv.js

**Solutions:**
- Wait for "Engine ready" status
- Check /test-scanner page
- Reload page
- Clear cache and reload

### Issue: Preview is slow (>3 seconds)
**Possible Causes:**
1. Very large image (>5000px)
2. Old/slow Android device
3. Worker busy with other task

**Solutions:**
- Preview is capped at 1200px (should be fast)
- Wait for previous operation to complete
- Close other browser tabs

### Issue: Magnifier loupe doesn't appear when dragging corner
**Possible Causes:**
1. Using edge midpoint handle (loupe only on corners)
2. CSS not loaded
3. Touch vs. mouse event handling

**Solutions:**
- Verify you're dragging a corner (round blue circle), not edge (pill shape)
- Check globals.css is loaded
- Try on actual device (not emulator)

---

## Acceptance Criteria

Before deploying to production, verify:

- [ ] Detection works on 8/10 test photos (various backgrounds)
- [ ] All page editor buttons respond within 1 second
- [ ] Brightness/contrast sliders work smoothly
- [ ] All 5 filters render correctly
- [ ] Manual corner adjustment works without lag
- [ ] Save button produces correct output
- [ ] No TypeScript errors: `npm run typecheck`
- [ ] No console errors on Android Chrome
- [ ] Works on both Wi-Fi and mobile data (HTTPS)

---

## Reporting Issues

If you find issues, provide:

1. **Photo of the problem**
   - Screenshot showing incorrect detection
   - Or video of laggy interaction

2. **Device info**
   - Android version
   - Chrome version
   - Device model

3. **Console logs**
   - Use Chrome remote debugging
   - Copy any error messages

4. **Steps to reproduce**
   - Exact sequence of actions
   - Lighting conditions
   - Document type/color
