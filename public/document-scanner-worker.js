/**
 * CMCS Document Scanner Worker
 * Improved implementation inspired by Waraq's scanner engine.
 *
 * Key improvements over the original:
 * - OpenCV cached in Cache Storage (loads once, works offline)
 * - Multi-pass detection: Canny (auto thresholds) + Otsu + adaptive + saturation
 * - Corner refinement: sub-pixel edge snapping
 * - Perspective-aware aspect ratio estimation
 * - Live detect (fast) vs thorough detect (still photo)
 * - Image enhancement: shadow removal, magic filter, grayscale, B&W
 *
 * Messages in:
 *   {type:"init"}
 *   {id, type:"detect", width, height, buffer}         RGBA frame (transferred)
 *   {id, type:"detectBitmap", bitmap}                  full photo (ImageBitmap)
 *   {id, type:"process", bitmap, quad, rotation, filter, maxEdge, quality}
 *
 * Messages out:
 *   {type:"progress", loaded, total} | {type:"ready"} | {type:"error", error}
 *   {id, ok:true, ...result} | {id, ok:false, error}
 */
/* eslint-disable */
"use strict";

var OPENCV_VERSION = "3.3.1-1-g21c8e6d-dirty";
var OPENCV_JS_URL = "/opencv.js";  // Local copy (faster, works offline)
var OPENCV_JS_SIZE = 7_950_000; // approx
var VENDOR_CACHE_NAME = "cmcs-scanner-opencv-" + OPENCV_VERSION;

var cvReady = null;
var initTimings = null;

function post(msg, transfer) {
  self.postMessage(msg, transfer || []);
}

function now() {
  return (self.performance && performance.now) ? performance.now() : Date.now();
}

// ─── OpenCV loading with Cache Storage ────────────────────────────────────────

async function getCache() {
  try {
    if (!self.caches) return null;
    var c = await caches.open(VENDOR_CACHE_NAME);
    // clean up old cached versions
    caches.keys().then(function(names) {
      names.forEach(function(n) {
        if (n.startsWith("cmcs-scanner-opencv-") && n !== VENDOR_CACHE_NAME) {
          caches.delete(n).catch(function(){});
        }
      });
    }).catch(function(){});
    return c;
  } catch(e) {
    return null;
  }
}

async function fetchWithProgress(url, cache) {
  // try cache first
  if (cache) {
    try {
      var hit = await cache.match(url);
      if (hit && hit.ok) return { res: hit, cached: true };
    } catch(e) {}
  }
  var res = await fetch(url, { credentials: "same-origin" });
  var ct = (res.headers.get("content-type") || "").toLowerCase();
  if (!res.ok || ct.indexOf("text/html") !== -1) {
    throw new Error("Could not download OpenCV (" + res.status + ")");
  }
  if (cache) cache.put(url, res.clone()).catch(function(){});
  return { res: res, cached: false };
}

async function readAllWithProgress(res, total) {
  if (!res.body || !res.body.getReader) {
    return new Uint8Array(await res.arrayBuffer());
  }
  var reader = res.body.getReader();
  var chunks = [];
  var loaded = 0;
  var lastPost = 0;
  for (;;) {
    var r = await reader.read();
    if (r.done) break;
    chunks.push(r.value);
    loaded += r.value.byteLength;
    var t = Date.now();
    if (total && t - lastPost > 100) {
      lastPost = t;
      post({ type: "progress", loaded: Math.min(loaded, total), total: total });
    }
  }
  var out = new Uint8Array(loaded);
  var off = 0;
  for (var i = 0; i < chunks.length; i++) {
    out.set(chunks[i], off);
    off += chunks[i].byteLength;
  }
  return out;
}

function loadOpenCV() {
  if (cvReady) return cvReady;
  cvReady = (async function() {
    var t0 = now();
    var cache = await getCache();
    var js = await fetchWithProgress(OPENCV_JS_URL, cache);
    var jsBytes = await readAllWithProgress(js.res, js.cached ? 0 : OPENCV_JS_SIZE);
    post({ type: "progress", loaded: OPENCV_JS_SIZE, total: OPENCV_JS_SIZE });

    // Load the script into the worker context
    var url = URL.createObjectURL(new Blob([jsBytes], { type: "text/javascript" }));
    try {
      importScripts(url);
    } finally {
      URL.revokeObjectURL(url);
    }

    // Wait for OpenCV WASM runtime to be ready
    await new Promise(function(resolve, reject) {
      var done = false;
      function ok() {
        if (done) return;
        done = true;
        resolve();
      }
      var m = self.cv;
      if (!m) return reject(new Error("OpenCV failed to initialise"));
      if (m.Mat) return ok();
      m.onRuntimeInitialized = ok;
      var started = Date.now();
      var iv = setInterval(function() {
        if (self.cv && self.cv.Mat) { clearInterval(iv); ok(); }
        else if (Date.now() - started > 90000) { clearInterval(iv); if (!done) reject(new Error("OpenCV timed out")); }
      }, 50);
    });

    initTimings = { ms: Math.round(now() - t0), cached: js.cached };
    post({ type: "progress", loaded: OPENCV_JS_SIZE, total: OPENCV_JS_SIZE });
  })();
  cvReady.catch(function() { cvReady = null; });
  return cvReady;
}

// ─── Message handler ──────────────────────────────────────────────────────────

self.onmessage = async function(event) {
  var data = event.data;
  var id = data.id;
  var type = data.type;

  try {
    if (type === "init") {
      await loadOpenCV();
      post({ type: "ready", timings: initTimings });
      return;
    }

    await loadOpenCV();

    if (type === "detect") {
      // Live preview: fast single pass
      var t0 = now();
      var imgData = new ImageData(new Uint8ClampedArray(data.buffer), data.width, data.height);
      var result = detectQuad(imgData.data, data.width, data.height, { thorough: false });
      post({ id: id, ok: true, result: result, ms: Math.round(now() - t0) });
      return;
    }

    if (type === "detectBitmap") {
      var t0 = now();
      var bitmap = data.bitmap;
      var result;
      try {
        result = detectStillBitmap(bitmap);
      } finally {
        bitmap.close();
      }
      post({ id: id, ok: true, result: result, ms: Math.round(now() - t0) });
      return;
    }

    if (type === "process") {
      var t0 = now();
      var bitmap = data.bitmap;
      var quad = data.quad;
      var rotation = data.rotation || 0;
      var filter = data.filter || "original";
      var brightness = data.brightness || 0;
      var contrast = data.contrast !== undefined ? data.contrast : 100;
      var maxEdge = data.maxEdge || 2000;
      var quality = data.quality || 0.92;

      // Scale down if needed
      var scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
      var w = Math.round(bitmap.width * scale);
      var h = Math.round(bitmap.height * scale);
      var srcCanvas = new OffscreenCanvas(w, h);
      var sctx = srcCanvas.getContext("2d");
      sctx.drawImage(bitmap, 0, 0, w, h);
      bitmap.close();
      var imgData = sctx.getImageData(0, 0, w, h);

      var outCanvas = perspectiveWarp(imgData, w, h, quad);
      outCanvas = applyRotation(outCanvas, rotation);
      outCanvas = applyFilter(outCanvas, filter);
      outCanvas = applyBrightnessContrast(outCanvas, brightness, contrast);

      var blob = await outCanvas.convertToBlob({ type: "image/jpeg", quality: quality });
      post({ id: id, ok: true, blob: blob, width: outCanvas.width, height: outCanvas.height, ms: Math.round(now() - t0) }, []);
      return;
    }

    post({ id: id, ok: false, error: "Unknown message type: " + type });
  } catch(e) {
    var error = (e && e.message) ? e.message : String(e);
    if (type === "init") post({ type: "error", error: error });
    else post({ id: id, ok: false, error: error });
  }
};

// ─── Geometry utilities ───────────────────────────────────────────────────────

function orderQuad(pts) {
  // Sort clockwise around centroid, then start at top-left (min x+y).
  var cx = 0, cy = 0;
  for (var i = 0; i < 4; i++) { cx += pts[i][0] / 4; cy += pts[i][1] / 4; }
  var cw = pts.slice().sort(function(a, b) {
    return Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx);
  });
  var start = 0;
  for (var k = 1; k < 4; k++) {
    if (cw[k][0] + cw[k][1] < cw[start][0] + cw[start][1]) start = k;
  }
  return [cw[start], cw[(start+1)%4], cw[(start+2)%4], cw[(start+3)%4]];
}

function isConvexQuad(q) {
  if (!q || q.length !== 4) return false;
  var sign = 0;
  for (var i = 0; i < 4; i++) {
    var a = q[i], b = q[(i+1)%4], c = q[(i+2)%4];
    if (!Number.isFinite(a[0]) || !Number.isFinite(a[1])) return false;
    var cross = (b[0]-a[0])*(c[1]-b[1]) - (b[1]-a[1])*(c[0]-b[0]);
    if (Math.abs(cross) < 1e-6) return false;
    var sg = cross > 0 ? 1 : -1;
    if (!sign) sign = sg;
    else if (sg !== sign) return false;
  }
  return sign !== 0 && polyArea(q) > 1;
}

function quadAngles(q) {
  var out = [];
  for (var i = 0; i < 4; i++) {
    var p = q[(i+3)%4], c = q[i], n = q[(i+1)%4];
    var a1 = Math.atan2(p[1]-c[1], p[0]-c[0]);
    var a2 = Math.atan2(n[1]-c[1], n[0]-c[0]);
    var d = Math.abs(a1-a2) * (180/Math.PI);
    if (d > 180) d = 360 - d;
    out.push(d);
  }
  return out;
}

function polyArea(q) {
  var a = 0;
  for (var i = 0; i < q.length; i++) {
    var j = (i+1) % q.length;
    a += q[i][0]*q[j][1] - q[j][0]*q[i][1];
  }
  return Math.abs(a) / 2;
}

function distPt(a, b) { return Math.hypot(a[0]-b[0], a[1]-b[1]); }

function bilinear(gray, w, h, x, y) {
  if (x < 0 || y < 0 || x > w-1.001 || y > h-1.001) return -1;
  var x0 = Math.floor(x), y0 = Math.floor(y);
  var fx = x-x0, fy = y-y0;
  var o = y0*w+x0;
  return gray[o]*(1-fx)*(1-fy) + gray[o+1]*fx*(1-fy) + gray[o+w]*(1-fx)*fy + gray[o+w+1]*fx*fy;
}

function fitLine(pts) {
  function fit(ps) {
    var n = ps.length, mx=0, my=0;
    for (var i=0;i<n;i++){mx+=ps[i][0]/n;my+=ps[i][1]/n;}
    var sxx=0,syy=0,sxy=0;
    for (var j=0;j<n;j++){var dx=ps[j][0]-mx,dy=ps[j][1]-my;sxx+=dx*dx;syy+=dy*dy;sxy+=dx*dy;}
    var ang=0.5*Math.atan2(2*sxy,sxx-syy);
    return {px:mx,py:my,dx:Math.cos(ang),dy:Math.sin(ang)};
  }
  if (pts.length < 4) return null;
  var l = fit(pts);
  var keep = pts;
  for (var round=0;round<2;round++){
    var res=keep.map(function(p){return Math.abs((p[0]-l.px)*-l.dy+(p[1]-l.py)*l.dx);});
    var sorted=res.slice().sort(function(a,b){return a-b;});
    var cut=Math.max(1.2, sorted[Math.floor(sorted.length*0.6)]*2.5);
    var next=keep.filter(function(_,i){return res[i]<=cut;});
    if(next.length<4) return null;
    keep=next;
    l=fit(keep);
  }
  return l;
}

function intersectLines(a, b) {
  var den = a.dx*b.dy - a.dy*b.dx;
  if (Math.abs(den) < 1e-6) return null;
  var t = ((b.px-a.px)*b.dy - (b.py-a.py)*b.dx) / den;
  return [a.px+a.dx*t, a.py+a.dy*t];
}

/**
 * Refine each side of a coarse quad by finding the strongest brightness step
 * along the normal, then fitting a line and intersecting neighbours.
 * Returns improved quad or null.
 */
function refineQuad(gray, w, h, quad, searchRatio) {
  var R = Math.max(4, Math.round(Math.max(w,h) * (searchRatio || 0.02)));
  var cx=0, cy=0;
  for (var i=0;i<4;i++){cx+=quad[i][0]/4;cy+=quad[i][1]/4;}
  var border = Math.max(3, Math.max(w,h)*0.004);
  var lines = [];

  for (var sIdx=0;sIdx<4;sIdx++) {
    var p=quad[sIdx], q=quad[(sIdx+1)%4];
    var dx=q[0]-p[0], dy=q[1]-p[1];
    var len=Math.hypot(dx,dy);
    if (len < 15) return null;
    var ux=dx/len, uy=dy/len;
    var nx=-uy, ny=ux;
    var mx=(p[0]+q[0])/2, my=(p[1]+q[1])/2;
    // normal pointing inward
    if ((cx-mx)*nx+(cy-my)*ny < 0) { nx=-nx; ny=-ny; }

    var onBorder = (Math.abs(p[0])<border&&Math.abs(q[0])<border) ||
      (Math.abs(p[1])<border&&Math.abs(q[1])<border) ||
      (Math.abs(p[0]-w)<border&&Math.abs(q[0]-w)<border) ||
      (Math.abs(p[1]-h)<border&&Math.abs(q[1]-h)<border);
    if (onBorder) { lines.push({px:p[0],py:p[1],dx:ux,dy:uy,border:true}); continue; }

    var pos=[], neg=[];
    var N=48;
    for (var t=1;t<N;t++) {
      var f=0.06+(0.88*t)/N;
      var bx=p[0]+dx*f, by=p[1]+dy*f;
      var bestP=0,bestPS=null,bestN=0,bestNS=null;
      for (var sv=-R;sv<=R;sv+=0.5) {
        var a=bilinear(gray,w,h,bx+nx*(sv-1.5),by+ny*(sv-1.5));
        var b=bilinear(gray,w,h,bx+nx*(sv+1.5),by+ny*(sv+1.5));
        if (a<0||b<0) continue;
        var g=(b-a)*(1-(0.35*Math.abs(sv))/R);
        if (g>bestP){bestP=g;bestPS=sv;}
        if (-g>bestN){bestN=-g;bestNS=sv;}
      }
      if (bestPS!==null&&bestP>8) pos.push([bx+nx*bestPS,by+ny*bestPS,bestP,f]);
      if (bestNS!==null&&bestN>8) neg.push([bx+nx*bestNS,by+ny*bestNS,bestN,f]);
    }
    var sp=0,sn=0;
    for(var k=0;k<pos.length;k++) sp+=pos[k][2];
    for(var k=0;k<neg.length;k++) sn+=neg[k][2];
    var found = sp>=sn ? pos : neg;
    if (found.length < N*0.3) return null;
    var line = fitLine(found);
    if (!line) return null;
    lines.push(line);
  }

  var out = [];
  for (var c=0;c<4;c++) {
    var L1=lines[(c+3)%4], L2=lines[c];
    if (L1.border || L2.border) { out.push(quad[c]); continue; }
    var pt = intersectLines(L1,L2);
    if (!pt) return null;
    var d = distPt(pt, quad[c]);
    if (d > R*2.5) return null;
    out.push([Math.max(0,Math.min(w,pt[0])), Math.max(0,Math.min(h,pt[1]))]);
  }
  return isConvexQuad(out) ? out : null;
}

function matToPoints(m) {
  var out=[], d=m.data32S;
  for (var i=0;i<m.rows;i++) out.push([d[i*2],d[i*2+1]]);
  return out;
}

function percentileOf(d, p) {
  var hist=new Uint32Array(256), n=0;
  for (var i=0;i<d.length;i++){hist[d[i]]++;n++;}
  var target=n*p, acc=0;
  for (var v=0;v<256;v++){acc+=hist[v];if(acc>=target)return v;}
  return 255;
}

function odd(n) { n=Math.max(3,Math.round(n)); return n%2===0?n+1:n; }

function quadsFromPoly(poly, w, h) {
  var n = poly.length;
  if (n === 4) return [poly];
  if (n < 4 || n > 8) return [];
  var area = polyArea(poly);
  var sides = [];
  for (var i=0;i<n;i++) {
    var a=poly[i], b=poly[(i+1)%n];
    var l=distPt(a,b)||1;
    sides.push({line:{px:a[0],py:a[1],dx:(b[0]-a[0])/l,dy:(b[1]-a[1])/l}});
  }
  var out=[];
  for (var a=0;a<n;a++) for (var b=a+1;b<n;b++) for (var c=b+1;c<n;c++) for (var d=c+1;d<n;d++) {
    var ss=[sides[a],sides[b],sides[c],sides[d]];
    var q=[];
    var ok=true;
    for (var k=0;k<4&&ok;k++) {
      var pt=intersectLines(ss[k].line,ss[(k+1)%4].line);
      if (!pt||pt[0]<-0.25*w||pt[0]>1.25*w||pt[1]<-0.25*h||pt[1]>1.25*h) ok=false;
      else q.push(pt);
    }
    if (!ok||!isConvexQuad(q)) continue;
    var qa=polyArea(q);
    if (qa<area*0.97||qa>area*1.3) continue;
    out.push(q);
  }
  return out;
}

function collectQuads(cv, bin, minArea, mode, w, h, out) {
  var contours=new cv.MatVector();
  var hier=new cv.Mat();
  cv.findContours(bin,contours,hier,mode,cv.CHAIN_APPROX_SIMPLE);
  var n=contours.size();
  var items=[];
  for (var i=0;i<n;i++){
    var c=contours.get(i);
    var area=cv.contourArea(c);
    if(area>=minArea) items.push({c:c,area:area});
    else c.delete();
  }
  items.sort(function(a,b){return b.area-a.area;});
  for (var j=0;j<Math.min(items.length,10);j++) {
    var it=items[j];
    var hull=new cv.Mat();
    cv.convexHull(it.c,hull,false,true);
    var peri=cv.arcLength(hull,true);
    var epsilons=[0.006,0.012,0.02,0.035,0.06];
    for (var k=0;k<epsilons.length;k++) {
      var approx=new cv.Mat();
      cv.approxPolyDP(hull,approx,epsilons[k]*peri,true);
      if (approx.rows>=4&&approx.rows<=8) {
        var qs=quadsFromPoly(matToPoints(approx),w,h);
        for (var m=0;m<qs.length;m++) out.push(qs[m]);
      }
      approx.delete();
    }
    hull.delete();
    it.c.delete();
  }
  contours.delete();
  hier.delete();
}

function scoreQuad(q, edgeData, gradX, gradY, w, h) {
  if (!isConvexQuad(q)) return null;
  var area=polyArea(q);
  var frac=area/(w*h);
  if (frac<0.08||frac>0.985) return null;
  
  var ang=quadAngles(q);
  for (var i=0;i<4;i++) if(ang[i]<35||ang[i]>145) return null;
  var s0=distPt(q[0],q[1]),s1=distPt(q[1],q[2]),s2=distPt(q[2],q[3]),s3=distPt(q[3],q[0]);
  if (Math.min(s0,s2)/Math.max(s0,s2)<0.4||Math.min(s1,s3)/Math.max(s1,s3)<0.4) return null;
  if (Math.min(s0,s1,s2,s3)<Math.min(w,h)*0.12) return null;

  var d=edgeData;
  var bd=Math.max(3,Math.round(Math.max(w,h)*0.008));
  var tolR=Math.max(2,Math.round(Math.max(w,h)*0.012));
  var sideScores=[];
  var borderSides=0;
  for (var sIdx=0;sIdx<4;sIdx++) {
    var a=q[sIdx],b=q[(sIdx+1)%4];
    var sl=distPt(a,b)||1;
    var nx=-(b[1]-a[1])/sl, ny=(b[0]-a[0])/sl;
    var N=42, hit=0, border=0;
    for (var t=0;t<N;t++) {
      var f=0.08+(0.84*(t+0.5))/N;
      var x=Math.round(a[0]+(b[0]-a[0])*f);
      var y=Math.round(a[1]+(b[1]-a[1])*f);
      if (x<=bd||y<=bd||x>=w-1-bd||y>=h-1-bd) { border++; continue; }
      var hv=0;
      for (var o=0;o<=tolR&&!hv;o++) {
        var xa=Math.round(x+nx*o),ya=Math.round(y+ny*o);
        var xb=Math.round(x-nx*o),yb=Math.round(y-ny*o);
        var index=xa>=0&&ya>=0&&xa<w&&ya<h&&d[ya*w+xa]?ya*w+xa:
          xb>=0&&yb>=0&&xb<w&&yb<h&&d[yb*w+xb]?yb*w+xb:-1;
        if (index>=0) {
          var gx=gradX[index], gy=gradY[index], magnitude=Math.hypot(gx,gy);
          if (magnitude<14||Math.abs(gx*nx+gy*ny)/magnitude>=0.52) {
            hv=o<=1?1:1-(0.4*(o-1))/tolR;
          }
        }
      }
      hit+=hv;
    }
    if (border>N*0.55) { borderSides++; sideScores.push(0.6); }
    else sideScores.push(hit/Math.max(1,N-border));
  }
  
  if (borderSides>2) return null;
  
  var mean=(sideScores[0]+sideScores[1]+sideScores[2]+sideScores[3])/4;
  var min=Math.min(...sideScores);
  
  // IMPROVED: Require stronger edge support
  var support=0.65*mean+0.35*min;
  if (support<0.38) return null;
  
  var angPen=0;
  for (var j=0;j<4;j++) angPen+=Math.abs(ang[j]-90);
  var angF=1-Math.min(0.3,angPen/4/180);
  
  var sizePenalty = frac > 0.9 ? 0.86 : 1.0;
  
  return { 
    support:support, 
    frac:frac, 
    score:support*support*Math.sqrt(frac)*angF*sizePenalty, 
    sides:sideScores, 
    border:borderSides 
  };
}

// ─── Main detection function ───────────────────────────────────────────────────

function detectQuad(data, width, height, opts) {
  var cv = self.cv;
  if (!cv || !cv.Mat) return null;
  opts = opts || {};
  var thorough = !!opts.thorough;
  var w=width, h=height;
  var minArea=w*h*0.04;

  var src=new cv.Mat(h,w,cv.CV_8UC4);
  src.data.set(data);
  var mats=[];
  function M(){var m=new cv.Mat();mats.push(m);return m;}
  var kernel=cv.getStructuringElement(cv.MORPH_RECT,new cv.Size(3,3));
  var cands=[];
  var best=null;
  var scored=[];

  try {
    var rgb=M(); cv.cvtColor(src,rgb,cv.COLOR_RGBA2RGB);
    var gray=M(); cv.cvtColor(rgb,gray,cv.COLOR_RGB2GRAY);
    var blur=M(); cv.GaussianBlur(gray,blur,new cv.Size(5,5),0);

    // Scoring edge map
    var scoreEdges=M();
    cv.Canny(blur,scoreEdges,12,36);
    cv.dilate(scoreEdges,scoreEdges,kernel,new cv.Point(-1,-1),1);
    var edgeData = new Uint8Array(scoreEdges.data);
    var gradXM=M(), gradYM=M();
    cv.Sobel(blur,gradXM,cv.CV_16S,1,0,3);
    cv.Sobel(blur,gradYM,cv.CV_16S,0,1,3);
    var gradX=new Int16Array(gradXM.data16S);
    var gradY=new Int16Array(gradYM.data16S);

    // Also compute saturation channel for coloured backgrounds
    var hsv=M(); cv.cvtColor(rgb,hsv,cv.COLOR_RGB2HSV);
    var hsvCh=new cv.MatVector(); cv.split(hsv,hsvCh);
    var sat=M(); hsvCh.get(1).copyTo(sat); hsvCh.delete();
    cv.GaussianBlur(sat,sat,new cv.Size(5,5),0);

    function evaluate(start) {
      for (var i=start;i<cands.length;i++) {
        var q=orderQuad(cands[i]);
        var s=scoreQuad(q,edgeData,gradX,gradY,w,h);
        if (!s) continue;
        var c={quad:q,score:s.score,support:s.support,frac:s.frac,sides:s.sides,border:s.border};
        scored.push(c);
        if (!best||c.score>best.score) best=c;
      }
      return cands.length;
    }

    function edgePass(img,lo,hi,iters) {
      var e=M();
      cv.Canny(img,e,lo,hi);
      cv.morphologyEx(e,e,cv.MORPH_CLOSE,kernel,new cv.Point(-1,-1),iters||2);
      collectQuads(cv,e,minArea,cv.RETR_LIST,w,h,cands);
    }

    var done=0;

    // Pass 1: Canny with auto thresholds from median
    var med=percentileOf(new Uint8Array(blur.data),0.5);
    var lo=Math.max(10,0.66*med), hi=Math.min(255,Math.max(lo+30,1.33*med));
    edgePass(blur,lo,hi,2);

    // Pass 2: Otsu threshold
    var bin=M();
    cv.threshold(blur,bin,0,255,cv.THRESH_BINARY+cv.THRESH_OTSU);
    cv.morphologyEx(bin,bin,cv.MORPH_CLOSE,kernel,new cv.Point(-1,-1),2);
    collectQuads(cv,bin,minArea,cv.RETR_EXTERNAL,w,h,cands);
    done=evaluate(done);
    if (!thorough&&best&&best.support>0.82&&best.frac>0.1) return finish();

    // Pass 3: Low thresholds (white page on light table)
    edgePass(blur,8,24,2);

    // Pass 4: Saturation edges (white paper on coloured surface)
    edgePass(sat,14,42,2);

    // Pass 5: Whiteness (bright + unsaturated)
    var white=M(); cv.subtract(blur,sat,white);
    var binW=M();
    cv.threshold(white,binW,0,255,cv.THRESH_BINARY+cv.THRESH_OTSU);
    cv.morphologyEx(binW,binW,cv.MORPH_OPEN,kernel,new cv.Point(-1,-1),2);
    collectQuads(cv,binW,minArea,cv.RETR_EXTERNAL,w,h,cands);
    done=evaluate(done);
    if (!thorough&&best&&best.support>0.72) return finish();

    // Pass 6: Adaptive threshold
    var blur2=M(); cv.GaussianBlur(gray,blur2,new cv.Size(9,9),0);
    var ad=M();
    cv.adaptiveThreshold(blur2,ad,255,cv.ADAPTIVE_THRESH_MEAN_C,cv.THRESH_BINARY,odd(Math.max(w,h)/6),-4);
    cv.morphologyEx(ad,ad,cv.MORPH_OPEN,kernel,new cv.Point(-1,-1),2);
    collectQuads(cv,ad,minArea,cv.RETR_EXTERNAL,w,h,cands);

    // Pass 7: High thresholds (busy background)
    edgePass(blur,60,160,1);
    done=evaluate(done);

    return finish();
  } finally {
    src.delete();
    kernel.delete();
    for (var i=0;i<mats.length;i++) mats[i].delete();
  }

  function finish() {
    if (!best) return null;
    var quad=best.quad;

    // Sub-pixel corner refinement using the grayscale image
    if (thorough) {
      var grayData = new Uint8Array(self.cv.Mat ? new Uint8Array(0) : []);
      try {
        var gm = new self.cv.Mat(h,w,self.cv.CV_8UC4);
        gm.data.set(data);
        var grayR = new self.cv.Mat();
        self.cv.cvtColor(gm, grayR, self.cv.COLOR_RGBA2GRAY);
        grayData = new Uint8Array(grayR.data);
        grayR.delete(); gm.delete();
      } catch(e) {}
      if (grayData.length) {
        var refined = refineQuad(grayData, w, h, quad, 0.016);
        if (refined) quad = refined;
      }
    }

    // Normalize to 0..1
    var normalised = orderQuad(quad).map(function(p){ return [p[0]/w, p[1]/h]; });
    return { quad: normalised, score: best.score, support: best.support };
  }
}

// ─── Image processing ─────────────────────────────────────────────────────────

function bitmapImageData(bitmap, maxEdge) {
  var scale=Math.min(1,maxEdge/Math.max(bitmap.width,bitmap.height));
  var width=Math.max(1,Math.round(bitmap.width*scale));
  var height=Math.max(1,Math.round(bitmap.height*scale));
  var canvas=new OffscreenCanvas(width,height);
  var context=canvas.getContext("2d",{willReadFrequently:true});
  if (!context) throw new Error("Could not read the captured image.");
  context.imageSmoothingQuality="high";
  context.drawImage(bitmap,0,0,width,height);
  return {data:context.getImageData(0,0,width,height).data,width:width,height:height};
}

function drawMat(canvas, mat) {
  var context=canvas.getContext("2d");
  if (!context) throw new Error("Could not write the processed image.");
  context.putImageData(new ImageData(new Uint8ClampedArray(mat.data),mat.cols,mat.rows),0,0);
}

function refineBitmapQuad(imageData, quad, searchRatio) {
  var rgba=null, gray=null;
  try {
    rgba=new self.cv.Mat(imageData.height,imageData.width,self.cv.CV_8UC4);
    rgba.data.set(imageData.data);
    gray=new self.cv.Mat();
    self.cv.cvtColor(rgba,gray,self.cv.COLOR_RGBA2GRAY);
    var points=quad.map(function(p){return [p[0]*imageData.width,p[1]*imageData.height];});
    var refined=refineQuad(new Uint8Array(gray.data),imageData.width,imageData.height,points,searchRatio);
    return refined&&isConvexQuad(refined)
      ? orderQuad(refined).map(function(p){return [p[0]/imageData.width,p[1]/imageData.height];})
      : null;
  } finally {
    if (gray) gray.delete();
    if (rgba) rgba.delete();
  }
}

function detectStillBitmap(bitmap) {
  var coarse=bitmapImageData(bitmap,640);
  var result=detectQuad(coarse.data,coarse.width,coarse.height,{thorough:true});
  if (!result) return null;

  var maxDimension=Math.max(bitmap.width,bitmap.height);
  var passes=[
    {edge:1280,searchRatio:0.008},
    {edge:2200,searchRatio:0.004},
  ];
  var previousEdge=Math.max(coarse.width,coarse.height);
  for (var i=0;i<passes.length;i++) {
    var pass=passes[i];
    if (maxDimension<=previousEdge) break;
    var imageData=bitmapImageData(bitmap,pass.edge);
    var currentEdge=Math.max(imageData.width,imageData.height);
    if (currentEdge<=previousEdge*1.1) continue;
    var refined=refineBitmapQuad(imageData,result.quad,pass.searchRatio);
    if (refined) result.quad=refined;
    previousEdge=currentEdge;
  }
  return result;
}

function perspectiveWarp(imgData, srcW, srcH, quad) {
  var cv = self.cv;
  if (!cv || !cv.Mat || !quad) {
    // No quad or no OpenCV: return as-is
    var out = new OffscreenCanvas(srcW, srcH);
    var ctx = out.getContext("2d");
    ctx.putImageData(imgData, 0, 0);
    return out;
  }

  var src = null, dst = null, matrix = null, srcPts = null, dstPts = null;
  try {
    // quad is normalised [tl,tr,br,bl] in 0..1
    var pts = quad.map(function(p){ return [p[0]*srcW, p[1]*srcH]; });

    // Output dimensions: use max of opposite sides
    var topW = distPt(pts[0],pts[1]), botW = distPt(pts[3],pts[2]);
    var leftH = distPt(pts[0],pts[3]), rightH = distPt(pts[1],pts[2]);
    var outW = Math.round(Math.max(topW,botW));
    var outH = Math.round(Math.max(leftH,rightH));
    var outputScale=Math.min(1,3000/Math.max(outW,outH));
    outW = Math.max(1, Math.round(outW*outputScale));
    outH = Math.max(1, Math.round(outH*outputScale));

    src = cv.matFromImageData(imgData);
    dst = new cv.Mat();
    srcPts = cv.matFromArray(4,1,cv.CV_32FC2, pts.flatMap(function(p){return[p[0],p[1]];}));
    dstPts = cv.matFromArray(4,1,cv.CV_32FC2, [0,0,outW-1,0,outW-1,outH-1,0,outH-1]);
    matrix = cv.getPerspectiveTransform(srcPts, dstPts);
    var interpolation=outW*outH>6000000?cv.INTER_LINEAR:cv.INTER_CUBIC;
    cv.warpPerspective(src, dst, matrix, new cv.Size(outW, outH), interpolation);

    var out = new OffscreenCanvas(outW, outH);
    drawMat(out, dst);
    return out;
  } finally {
    src && src.delete();
    dst && dst.delete();
    matrix && matrix.delete();
    srcPts && srcPts.delete();
    dstPts && dstPts.delete();
  }
}

function applyRotation(canvas, rotation) {
  rotation = ((rotation % 360) + 360) % 360;
  if (rotation === 0) return canvas;
  var turns = rotation / 90;
  var swapped = turns % 2 === 1;
  var out = new OffscreenCanvas(swapped ? canvas.height : canvas.width, swapped ? canvas.width : canvas.height);
  var ctx = out.getContext("2d");
  ctx.translate(out.width/2, out.height/2);
  ctx.rotate(turns * Math.PI / 2);
  ctx.drawImage(canvas, -canvas.width/2, -canvas.height/2);
  return out;
}

function applyFilter(canvas, filter) {
  var cv = self.cv;
  var w = canvas.width, h = canvas.height;
  var ctx = canvas.getContext("2d", { willReadFrequently: true });
  var imgData = ctx.getImageData(0, 0, w, h);
  var data = imgData.data;

  if (filter === "original") return canvas;

  if (filter === "grayscale") {
    for (var i=0;i<data.length;i+=4) {
      var g=data[i]*0.299+data[i+1]*0.587+data[i+2]*0.114;
      data[i]=data[i+1]=data[i+2]=g;
    }
    ctx.putImageData(imgData, 0, 0);
    return canvas;
  }

  if (filter === "bw") {
    var src=null, gray=null, dilated=null, kernel=null, flat=null, threshold=null;
    try {
      src=cv.matFromImageData(imgData);
      gray=new cv.Mat();
      cv.cvtColor(src,gray,cv.COLOR_RGBA2GRAY);
      var kernelSize=odd(Math.max(3,Math.max(w,h)/45));
      kernel=cv.getStructuringElement(cv.MORPH_ELLIPSE,new cv.Size(kernelSize,kernelSize));
      dilated=new cv.Mat();
      cv.dilate(gray,dilated,kernel);
      cv.GaussianBlur(dilated,dilated,new cv.Size(odd(Math.max(3,Math.max(w,h)/60)),odd(Math.max(3,Math.max(w,h)/60))),0);
      var grayPixels=new Uint8Array(gray.data);
      var backgroundPixels=new Uint8Array(dilated.data);
      var flattened=new Uint8Array(w*h);
      for (var p=0;p<flattened.length;p++) {
        flattened[p]=Math.min(255,Math.round(grayPixels[p]*250/Math.max(1,backgroundPixels[p])));
      }
      flat=new cv.Mat(h,w,cv.CV_8UC1);
      flat.data.set(flattened);
      threshold=new cv.Mat();
      var block=odd(Math.max(15,Math.min(61,Math.max(w,h)/40)));
      cv.adaptiveThreshold(flat,threshold,255,cv.ADAPTIVE_THRESH_GAUSSIAN_C,cv.THRESH_BINARY,block,7);
      cv.medianBlur(threshold,threshold,3);
      var output=new OffscreenCanvas(w,h);
      var outputContext=output.getContext("2d");
      var outputData=outputContext.createImageData(w,h);
      var binary=new Uint8Array(threshold.data);
      for (var q=0,o=0;q<binary.length;q++,o+=4) {
        outputData.data[o]=outputData.data[o+1]=outputData.data[o+2]=binary[q];
        outputData.data[o+3]=255;
      }
      outputContext.putImageData(outputData,0,0);
      return output;
    } finally {
      if (threshold) threshold.delete();
      if (flat) flat.delete();
      if (kernel) kernel.delete();
      if (dilated) dilated.delete();
      if (gray) gray.delete();
      if (src) src.delete();
    }
  }

  if (filter === "lighten" || filter === "magic") {
    var src=null, gray=null, dilated=null, kernel=null;
    try {
      src=cv.matFromImageData(imgData);
      gray=new cv.Mat();
      cv.cvtColor(src,gray,cv.COLOR_RGBA2GRAY);
      kernel=cv.getStructuringElement(cv.MORPH_ELLIPSE,new cv.Size(odd(Math.max(3,Math.max(w,h)/45)),odd(Math.max(3,Math.max(w,h)/45))));
      dilated=new cv.Mat();
      cv.dilate(gray,dilated,kernel);
      cv.GaussianBlur(dilated,dilated,new cv.Size(odd(Math.max(3,Math.max(w,h)/60)),odd(Math.max(3,Math.max(w,h)/60))),0);
      var grayValues=new Uint8Array(gray.data);
      var backgroundValues=new Uint8Array(dilated.data);
      var out=new OffscreenCanvas(w,h);
      var outCtx=out.getContext("2d");
      var outData=outCtx.createImageData(w,h);
      var strength=filter==="magic"?1:0.5;
      for (var p=0,o=0;p<w*h;p++,o+=4) {
        var gain=Math.min(1.9,Math.max(1,244/Math.max(1,backgroundValues[p])));
        gain=Math.pow(gain,strength);
        for (var channel=0;channel<3;channel++) {
          var corrected=Math.min(255,data[o+channel]*gain);
          if (filter==="magic") corrected=255*Math.pow(corrected/255,1.04);
          outData.data[o+channel]=corrected;
        }
        outData.data[o+3]=data[o+3];
      }
      outCtx.putImageData(outData,0,0);

      if (filter==="magic"&&w*h<=4000000) {
        var sharpenInput=null, softened=null;
        try {
          sharpenInput=cv.matFromImageData(outData);
          softened=new cv.Mat();
          cv.GaussianBlur(sharpenInput,softened,new cv.Size(3,3),0.8);
          cv.addWeighted(sharpenInput,1.16,softened,-0.16,0,sharpenInput);
          drawMat(out,sharpenInput);
        } finally {
          if (softened) softened.delete();
          if (sharpenInput) sharpenInput.delete();
        }
      }
      return out;
    } finally {
      if (kernel) kernel.delete();
      if (dilated) dilated.delete();
      if (gray) gray.delete();
      if (src) src.delete();
    }
  }

  return canvas;
}

function applyBrightnessContrast(canvas, brightness, contrast) {
  if (brightness === 0 && contrast === 100) return canvas;
  
  var w = canvas.width, h = canvas.height;
  var ctx = canvas.getContext("2d", { willReadFrequently: true });
  var imgData = ctx.getImageData(0, 0, w, h);
  var data = imgData.data;
  
  var contrastFactor = contrast / 100;
  var brightnessFactor = brightness;
  
  for (var i = 0; i < data.length; i += 4) {
    var r = data[i];
    var g = data[i + 1];
    var b = data[i + 2];
    
    r = ((r - 128) * contrastFactor) + 128 + brightnessFactor;
    g = ((g - 128) * contrastFactor) + 128 + brightnessFactor;
    b = ((b - 128) * contrastFactor) + 128 + brightnessFactor;
    
    data[i] = Math.max(0, Math.min(255, r));
    data[i + 1] = Math.max(0, Math.min(255, g));
    data[i + 2] = Math.max(0, Math.min(255, b));
  }
  
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}
