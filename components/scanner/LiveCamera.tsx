"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Camera, SwitchCamera, X, Zap, ZapOff, Image } from "lucide-react";
import { getScanEngine, type Quad } from "../../lib/scanner-engine";

export interface CapturedImage {
  blob: Blob;
  width: number;
  height: number;
  quad: Quad | null;
}

type CamState =
  | { kind: "starting" }
  | { kind: "live" }
  | { kind: "denied"; message: string }
  | { kind: "unavailable"; message: string };

const DETECT_EDGE = 360;
const DETECT_INTERVAL = 110;
const STABLE_FRAMES = 9;

function getHttpsUrl(): string {
  const url = new URL(window.location.href);
  url.protocol = "https:";
  return url.href;
}

// Lens filtering: avoid tele/ultra-wide/depth cameras
const SECONDARY_LENS = /tele|zoom|macro|depth|infrared|\bir\b|ultra|fisheye|\b0[.,]5|uw\b/i;
const BACK_LENS = /back|rear|environment|world|camera2 \d+, facing back/i;

interface Lens { id: string; label: string }

function rankBackLenses(devices: MediaDeviceInfo[], currentId?: string): Lens[] {
  const backs = devices.filter((d) => d.kind === "videoinput" && BACK_LENS.test(d.label));
  const score = (d: MediaDeviceInfo) => {
    let s = 0;
    if (SECONDARY_LENS.test(d.label)) s += 100;
    const n = /camera2 (\d+)/.exec(d.label);
    if (n) s += Number(n[1]);
    if (d.deviceId === currentId) s -= 0.5;
    return s;
  };
  return backs
    .slice()
    .sort((a, b) => score(a) - score(b))
    .map((d, i) => ({ id: d.deviceId, label: lensName(d.label, i) }));
}

function lensName(label: string, i: number): string {
  if (/tele|zoom/i.test(label)) return "Telephoto";
  if (/ultra|0[.,]5|uw\b/i.test(label)) return "Ultra wide";
  if (/macro/i.test(label)) return "Macro";
  return i === 0 ? "Main" : `Camera ${i + 1}`;
}

/**
 * Try 4:3 native mode (no browser crop), then 4:3 at any resolution, then 1080p.
 * Avoids 16:9 modes which look zoomed in and waste document area.
 */
function videoAttempts(deviceId?: string): MediaTrackConstraints[] {
  const base: MediaTrackConstraints = deviceId
    ? { deviceId: { exact: deviceId } }
    : { facingMode: { ideal: "environment" } };
  const native = { resizeMode: "none" } as MediaTrackConstraints;
  return [
    { ...base, ...native, aspectRatio: { min: 1.3, max: 1.37 }, width: { ideal: 3264 }, height: { ideal: 2448 } },
    { ...base, ...native, aspectRatio: { min: 0.73, max: 0.77 }, width: { ideal: 2448 }, height: { ideal: 3264 } },
    { ...base, ...native, width: { ideal: 3264 }, height: { ideal: 2448 } },
    { ...base, width: { ideal: 1920 }, height: { ideal: 1440 } },
    { ...base, width: { ideal: 1280 }, height: { ideal: 720 } },
  ];
}

async function openCamera(deviceId?: string): Promise<MediaStream> {
  let last: unknown = null;
  for (const [, video] of videoAttempts(deviceId).entries()) {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video });
      const mode = (s.getVideoTracks()[0]?.getSettings() as MediaTrackSettings & { resizeMode?: string }).resizeMode;
      if ("resizeMode" in video && mode && mode !== "none") {
        s.getTracks().forEach((t) => t.stop());
        continue;
      }
      return s;
    } catch (e) {
      last = e;
      const name = e instanceof DOMException ? e.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") throw e;
    }
  }
  throw last;
}

type ZoomCaps = MediaTrackCapabilities & { zoom?: { min: number; max: number }; torch?: boolean; focusMode?: string[] };

async function resetZoom(track: MediaStreamTrack) {
  const caps = (track.getCapabilities?.() ?? {}) as ZoomCaps;
  if (!caps.zoom) return;
  const target = caps.zoom.min <= 1 && caps.zoom.max >= 1 ? 1 : caps.zoom.min;
  await track.applyConstraints({ advanced: [{ zoom: target } as MediaTrackConstraintSet] }).catch(() => {});
}

type ImageCaptureLike = { takePhoto: (s?: Record<string, unknown>) => Promise<Blob> };
const failedStillLenses = new Set<string>();

async function takeStill(
  track: MediaStreamTrack,
  v: HTMLVideoElement,
  torchOn: boolean,
): Promise<{ blob: Blob; width: number; height: number } | { skipped: string }> {
  const IC = (window as unknown as { ImageCapture?: new (t: MediaStreamTrack) => ImageCaptureLike }).ImageCapture;
  if (!IC) return { skipped: "no ImageCapture" };
  const lens = track.label || "default";
  if (torchOn) return { skipped: "torch enabled" };
  if (failedStillLenses.has(lens)) return { skipped: "still capture unavailable for this lens" };
  try {
    const ic = new IC(track);
    let timeoutId = 0;
    let photo: Blob | null;
    try {
      photo = await Promise.race([
        ic.takePhoto({ fillLightMode: "off" }).catch(() => ic.takePhoto()),
        new Promise<null>((resolve) => {
          timeoutId = window.setTimeout(() => resolve(null), 2500);
        }),
      ]);
    } finally {
      if (timeoutId) window.clearTimeout(timeoutId);
    }
    if (!photo) {
      failedStillLenses.add(lens);
      return { skipped: "timeout" };
    }
    const bmp = await createImageBitmap(photo, { imageOrientation: "from-image" });
    try {
      const va = v.videoWidth / v.videoHeight;
      const pa = bmp.width / bmp.height;
      if (
        Math.abs(pa / va - 1) > 0.025 ||
        Math.max(bmp.width, bmp.height) <= Math.max(v.videoWidth, v.videoHeight)
      ) {
        failedStillLenses.add(lens);
        return { skipped: "no gain" };
      }
      const scale = Math.min(1, 4000 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * scale);
      c.height = Math.round(bmp.height * scale);
      const context = c.getContext("2d");
      if (!context) throw new Error("Could not prepare the camera image.");
      context.imageSmoothingQuality = "high";
      context.drawImage(bmp, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.92));
      const width = c.width;
      const height = c.height;
      c.width = c.height = 0;
      if (!blob) {
        failedStillLenses.add(lens);
        return { skipped: "encode" };
      }
      return { blob, width, height };
    } finally {
      bmp.close();
    }
  } catch {
    failedStillLenses.add(lens);
    return { skipped: `error (${lens})` };
  }
}

function useEngineStatus() {
  const e = getScanEngine();
  return useSyncExternalStore(e.subscribe, e.getStatus, e.getStatus);
}

/** Full-screen camera overlay with live edge detection, torch, and auto-capture. */
export function LiveCamera({
  onCapture,
  onFiles,
  onClose,
  pageCount,
}: {
  onCapture: (c: CapturedImage) => void;
  onFiles: (files: File[]) => void;
  onClose: () => void;
  pageCount: number;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cam, setCam] = useState<CamState>({ kind: "starting" });
  const [torch, setTorch] = useState({ supported: false, on: false });
  const [quad, setQuad] = useState<Quad | null>(null);
  const [auto, setAuto] = useState(false);
  const [stableProgress, setStableProgress] = useState(0);
  const [capturing, setCapturing] = useState(false);
  const [flash, setFlash] = useState(0);
  const [dims, setDims] = useState({ cw: 0, ch: 0, vw: 0, vh: 0 });
  const [lenses, setLenses] = useState<Lens[]>([]);
  const [lensId, setLensId] = useState<string | undefined>(undefined);
  const [activeId, setActiveId] = useState<string | undefined>(undefined);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const engineStatus = useEngineStatus();

  const smoothed = useRef<Quad | null>(null);
  const history = useRef<Quad[]>([]);
  const cooldownUntil = useRef(0);
  const captureRef = useRef<() => void>(() => {});
  const missed = useRef(0);

  /* ─── open camera ─────────────────────────────────────────────────────── */
  useEffect(() => {
    let cancelled = false;
    const start = async () => {
      // Camera API requires a secure context (HTTPS or localhost).
      // Plain HTTP on a local IP triggers this — run with `npm run dev:https` instead.
      if (typeof window !== "undefined" && !window.isSecureContext) {
        setCam({
          kind: "unavailable",
          message: `Camera access requires HTTPS. Run npm run dev:https, trust the development certificate on this phone, then open ${getHttpsUrl()}.`,
        });
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setCam({ kind: "unavailable", message: "Camera access is unavailable here. Use HTTPS or pick a photo instead." });
        return;
      }
      try {
        let s: MediaStream;
        try {
          s = await openCamera(lensId);
        } catch (e) {
          if (!lensId || (e instanceof DOMException && e.name === "NotAllowedError")) throw e;
          s = await openCamera();
        }
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }

        let track = s.getVideoTracks()[0];
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[]);
        const currentId = track.getSettings().deviceId;
        const ranked = rankBackLenses(devices, currentId);
        // If browser gave us a tele/ultra lens, switch to main
        if (!lensId && ranked.length > 1 && currentId && ranked[0].id !== currentId && SECONDARY_LENS.test(track.label)) {
          try {
            const main = await openCamera(ranked[0].id);
            s.getTracks().forEach((t) => t.stop());
            s = main;
            track = s.getVideoTracks()[0];
          } catch { /* keep first stream */ }
        }
        if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }

        streamRef.current = s;
        setLenses(ranked);
        setActiveId(track.getSettings().deviceId);
        await resetZoom(track);

        const v = videoRef.current;
        if (v) {
          v.srcObject = s;
          await v.play().catch(() => {});
        }

        const caps = (track.getCapabilities?.() ?? {}) as ZoomCaps;
        setTorch({ supported: !!caps.torch, on: false });
        if (caps.focusMode?.includes("continuous")) {
          track.applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] }).catch(() => {});
        }
        setCam({ kind: "live" });
      } catch (e) {
        const name = e instanceof DOMException ? e.name : "";
        if (name === "NotAllowedError" || name === "SecurityError")
          setCam({ kind: "denied", message: "Camera permission was denied. Allow it in site settings, then try again." });
        else
          setCam({ kind: "unavailable", message: "No camera could be opened. You can still pick a photo." });
      }
    };
    void start();
    void getScanEngine().init().catch(() => {});
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [lensId]);

  /* ─── layout tracking ─────────────────────────────────────────────────── */
  useEffect(() => {
    const el = boxRef.current;
    const v = videoRef.current;
    if (!el || !v) return;
    const update = () => setDims({ cw: el.clientWidth, ch: el.clientHeight, vw: v.videoWidth, vh: v.videoHeight });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    v.addEventListener("loadedmetadata", update);
    v.addEventListener("resize", update);
    return () => {
      ro.disconnect();
      v.removeEventListener("loadedmetadata", update);
      v.removeEventListener("resize", update);
    };
  }, []);

  /* ─── detection loop ──────────────────────────────────────────────────── */
  useEffect(() => {
    if (cam.kind !== "live" || engineStatus.state !== "ready") return;
    let stop = false;
    let timer = 0;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    const tick = async () => {
      if (stop) return;
      const v = videoRef.current;
      const t0 = performance.now();
      if (v && ctx && v.videoWidth && document.visibilityState === "visible" && !capturing) {
        const scale = DETECT_EDGE / Math.max(v.videoWidth, v.videoHeight);
        const w = Math.round(v.videoWidth * scale);
        const h = Math.round(v.videoHeight * scale);
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        try {
          ctx.drawImage(v, 0, 0, w, h);
          const img = ctx.getImageData(0, 0, w, h);
          const { result: r } = await getScanEngine().detectFrame(img);
          if (stop) return;
          if (r) {
            missed.current = 0;
            const prev = smoothed.current;
            const moved = prev
              ? Math.max(...r.quad.map((p, i) => Math.hypot(p[0] - prev[i][0], p[1] - prev[i][1])))
              : 1;
            const a = moved > 0.12 ? 1 : moved > 0.03 ? 0.55 : 0.3;
            const next = (prev
              ? (r.quad.map((p, i) => [prev[i][0] + (p[0] - prev[i][0]) * a, prev[i][1] + (p[1] - prev[i][1]) * a]) as Quad)
              : r.quad);
            smoothed.current = next;
            history.current = [...history.current.slice(-(STABLE_FRAMES - 1)), r.quad];
            setQuad(next);
          } else if (smoothed.current && ++missed.current <= 2) {
            // Keep showing last quad for 2 missed frames (motion blur / glare)
          } else {
            smoothed.current = null;
            history.current = [];
            setQuad(null);
          }

          // Stability for auto-capture
          const hist = history.current;
          let stable = 0;
          if (hist.length >= 2) {
            const last = hist[hist.length - 1];
            for (let i = hist.length - 2; i >= 0; i--) {
              const mv = Math.max(...hist[i].map((p, k) => Math.hypot(p[0] - last[k][0], p[1] - last[k][1])));
              if (mv > 0.018) break;
              stable++;
            }
          }
          setStableProgress(Math.min(1, stable / (STABLE_FRAMES - 1)));
          if (auto && stable >= STABLE_FRAMES - 1 && Date.now() > cooldownUntil.current) {
            cooldownUntil.current = Date.now() + 2500;
            history.current = [];
            captureRef.current();
          }
        } catch { /* engine busy */ }
      }
      const elapsed = performance.now() - t0;
      timer = window.setTimeout(tick, Math.max(16, DETECT_INTERVAL - elapsed));
    };
    timer = window.setTimeout(tick, 50);
    return () => { stop = true; window.clearTimeout(timer); };
  }, [cam.kind, engineStatus.state, auto, capturing]);

  /* ─── capture ─────────────────────────────────────────────────────────── */
  const capture = useCallback(async () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth || capturing) return;
    setCapturing(true);
    setFlash((f) => f + 1);
    const quadAtShutter = smoothed.current;
    try {
      const track = streamRef.current?.getVideoTracks()[0];
      const still = track ? await takeStill(track, v, torch.on) : { skipped: "no track" };
      if ("blob" in still) {
        onCapture({ ...still, quad: quadAtShutter });
        return;
      }
      const c = document.createElement("canvas");
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      c.getContext("2d")!.drawImage(v, 0, 0, v.videoWidth, v.videoHeight);
      const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.92));
      if (blob) onCapture({ blob, width: c.width, height: c.height, quad: quadAtShutter });
      c.width = c.height = 0;
    } finally {
      setCapturing(false);
    }
  }, [capturing, onCapture]);

  useEffect(() => { captureRef.current = () => void capture(); });

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const on = !torch.on;
    try {
      await track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] });
      setTorch({ supported: true, on });
    } catch {
      setTorch({ supported: false, on: false });
    }
  };

  const switchLens = () => {
    if (lenses.length < 2) return;
    const activeLens = activeId ?? lenses[0]?.id;
    const i = Math.max(0, lenses.findIndex((l) => l.id === activeLens));
    const next = lenses[(i + 1) % lenses.length];
    smoothed.current = null;
    history.current = [];
    setQuad(null);
    setCam({ kind: "starting" });
    setLensId(next.id);
  };

  /* ─── overlay ─────────────────────────────────────────────────────────── */
  const { cw, ch, vw, vh } = dims;
  let overlay: string | null = null;
  if (quad && vw && vh && cw && ch) {
    const sc = Math.min(cw / vw, ch / vh);
    const dw = vw * sc, dh = vh * sc;
    const ox = (cw - dw) / 2, oy = (ch - dh) / 2;
    overlay = quad.map((p) => `${ox + p[0] * dw},${oy + p[1] * dh}`).join(" ");
  }

  const activeLens = activeId ?? lenses[0]?.id;
  const lensLabel = lenses.find((l) => l.id === activeLens)?.label;
  const loadingPct = engineStatus.total ? Math.round((engineStatus.loaded / engineStatus.total) * 100) : 0;

  return (
    <div className="live-camera-root">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="live-camera-file-input"
        onChange={(e) => {
          const f = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (f.length) onFiles(f);
        }}
      />

      {/* Top bar */}
      <div className="live-camera-topbar">
        <button type="button" onClick={onClose} className="live-camera-btn" aria-label="Close camera">
          <X size={22} />
        </button>
        <span className="live-camera-status-text">
          {cam.kind === "live"
            ? quad
              ? "Document found — tap to capture"
              : engineStatus.state === "error"
              ? "Scanner unavailable — capture manually"
              : engineStatus.state === "loading"
              ? `Loading scanner… ${loadingPct}%`
              : "Point camera at a document"
            : cam.kind === "starting"
            ? "Starting camera…"
            : ""}
        </span>
        <div className="live-camera-topbar-right">
          {lenses.length > 1 && cam.kind === "live" && (
            <button type="button" onClick={switchLens} className="live-camera-btn live-camera-lens-btn" title="Switch lens">
              <SwitchCamera size={20} />
              {lensLabel && <span className="live-camera-lens-label">{lensLabel}</span>}
            </button>
          )}
          {torch.supported && (
            <button
              type="button"
              onClick={toggleTorch}
              className={`live-camera-btn${torch.on ? " torch-on" : ""}`}
              aria-label={torch.on ? "Torch off" : "Torch on"}
            >
              {torch.on ? <Zap size={20} /> : <ZapOff size={20} />}
            </button>
          )}
        </div>
      </div>

      {/* Viewfinder */}
      <div ref={boxRef} className="live-camera-viewfinder">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`live-camera-video${cam.kind !== "live" ? " hidden" : ""}`}
        />

        {/* Detection overlay */}
        {overlay && (
          <svg className="live-camera-overlay-svg" width={cw} height={ch}>
            <polygon
              points={overlay}
              fill="rgba(99,102,241,0.15)"
              stroke={stableProgress >= 1 ? "#4ade80" : "#818cf8"}
              strokeWidth={2.5}
              strokeLinejoin="round"
            />
          </svg>
        )}

        {/* Flash effect */}
        {flash > 0 && (
          <div
            className="live-camera-flash"
            key={flash}
            onAnimationEnd={() => setFlash(0)}
          />
        )}

        {/* Error / permission states */}
        {(cam.kind === "denied" || cam.kind === "unavailable") && (
          <div className="live-camera-error-panel">
            <Camera size={40} className="live-camera-error-icon" />
            <p className="live-camera-error-msg">
              {cam.kind === "denied" || cam.kind === "unavailable" ? cam.message : ""}
            </p>
            {!window.isSecureContext && (
              <a
                href={getHttpsUrl()}
                className="live-camera-pick-btn"
                style={{ textDecoration: "none" }}
              >
                Open secure camera page
              </a>
            )}
            <button
              type="button"
              className="live-camera-pick-btn"
              onClick={() => fileInputRef.current?.click()}
            >
              <Image size={18} />
              Pick a photo
            </button>
          </div>
        )}
      </div>

      {/* Bottom bar */}
      <div className="live-camera-bottombar">
        {/* Gallery / file pick */}
        <button
          type="button"
          className="live-camera-gallery-btn"
          onClick={() => fileInputRef.current?.click()}
          aria-label="Pick from gallery"
        >
          <Image size={22} />
          {pageCount > 0 && <span className="live-camera-page-count">{pageCount}</span>}
        </button>

        {cam.kind === "live" ? (
          <>
            <button
              type="button"
              className={`live-camera-auto-btn${auto ? " auto-on" : ""}`}
              onClick={() => setAuto((v) => !v)}
              title="Auto capture when document is stable"
            >
              Auto
            </button>

            <button
              type="button"
              className={`live-camera-shutter${capturing ? " capturing" : ""}${quad ? " detected" : ""}`}
              onClick={() => void capture()}
              disabled={capturing}
              aria-label="Capture"
            >
              {stableProgress > 0 && stableProgress < 1 && (
                <svg className="live-camera-stability-ring" viewBox="0 0 44 44">
                  <circle
                    cx="22" cy="22" r="19"
                    fill="none"
                    stroke="#4ade80"
                    strokeWidth="3"
                    strokeDasharray={`${stableProgress * 2 * Math.PI * 19} ${2 * Math.PI * 19}`}
                    strokeDashoffset={2 * Math.PI * 19 * 0.25}
                    strokeLinecap="round"
                  />
                </svg>
              )}
              <span className="live-camera-shutter-inner" />
            </button>
          </>
        ) : (
          <span className="live-camera-bottom-hint">
            {cam.kind === "starting" ? "Starting camera…" : "Camera unavailable"}
          </span>
        )}

        <span className="live-camera-bottom-spacer" aria-hidden="true" />
      </div>
    </div>
  );
}
