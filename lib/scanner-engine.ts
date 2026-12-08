"use client";

/**
 * CMCS Scanner Engine
 * Wraps document-scanner-worker.js — OpenCV runs in the Worker, never on the UI thread.
 */

export type Pt = [number, number];
/** Quad corners normalised 0..1: [tl, tr, br, bl] */
export type Quad = [Pt, Pt, Pt, Pt];
export type ScanFilter = "original" | "magic" | "grayscale" | "bw" | "lighten";
export type Rotation = 0 | 90 | 180 | 270;

export const FULL_QUAD: Quad = [[0, 0], [1, 0], [1, 1], [0, 1]];

export const FILTER_OPTIONS: { value: ScanFilter; label: string }[] = [
  { value: "original", label: "Original" },
  { value: "magic",    label: "Magic" },
  { value: "grayscale",label: "Grayscale" },
  { value: "bw",       label: "B&W" },
  { value: "lighten",  label: "Lighten" },
];

export interface DetectResult {
  quad: Quad;
  score: number;
  support: number;
}

export type EngineState = "idle" | "loading" | "ready" | "error";

export interface EngineStatus {
  state: EngineState;
  loaded: number;
  total: number;
  error?: string;
}

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void };

class ScanEngine {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<number, Pending>();
  private readyPromise: Promise<void> | null = null;
  status: EngineStatus = { state: "idle", loaded: 0, total: 0 };
  private listeners = new Set<() => void>();

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => { this.listeners.delete(cb); };
  };

  getStatus = (): EngineStatus => this.status;

  private setStatus(s: Partial<EngineStatus>) {
    this.status = { ...this.status, ...s };
    this.listeners.forEach((l) => l());
  }

  init(): Promise<void> {
    if (this.readyPromise) return this.readyPromise;
    if (typeof Worker === "undefined") {
      const msg = "Web Workers are not supported in this environment.";
      this.setStatus({ state: "error", error: msg });
      return Promise.reject(new Error(msg));
    }
    this.setStatus({ state: "loading" });
    const readyPromise = new Promise<void>((resolve, reject) => {
      const w = new Worker("/document-scanner-worker.js");
      this.worker = w;

      w.onmessage = (e: MessageEvent) => {
        const m = e.data as {
          type?: string;
          id?: number;
          ok?: boolean;
          error?: string;
          loaded?: number;
          total?: number;
        };

        if (m.type === "progress") {
          this.setStatus({ loaded: m.loaded ?? 0, total: m.total ?? 0 });
          return;
        }
        if (m.type === "ready") {
          this.setStatus({ state: "ready" });
          resolve();
          return;
        }
        if (m.type === "error") {
          const error = new Error(m.error ?? "Scanner failed to initialize");
          this.setStatus({ state: "error", error: error.message });
          this.readyPromise = null;
          this.worker?.terminate();
          this.worker = null;
          this.pending.forEach((p) => p.reject(error));
          this.pending.clear();
          reject(error);
          return;
        }
        if (typeof m.id === "number") {
          const p = this.pending.get(m.id);
          if (!p) return;
          this.pending.delete(m.id);
          if (m.ok) p.resolve(m);
          else p.reject(new Error(m.error ?? "Scanner error"));
        }
      };

      w.onerror = (e) => {
        const msg = e.message || "Scanner worker crashed";
        this.setStatus({ state: "error", error: msg });
        this.pending.forEach((p) => p.reject(new Error(msg)));
        this.pending.clear();
        this.readyPromise = null;
        w.terminate();
        this.worker = null;
        reject(new Error(msg));
      };

      w.postMessage({ type: "init" });
    });

    this.readyPromise = readyPromise;
    void readyPromise.catch((reason: unknown) => {
      if (this.readyPromise === readyPromise) {
        this.readyPromise = null;
        const message = reason instanceof Error ? reason.message : String(reason);
        this.setStatus({ state: "error", error: message });
      }
    });
    return readyPromise;
  }

  get ready() { return this.status.state === "ready"; }

  private call<T>(msg: Record<string, unknown>, transfer: Transferable[] = []): Promise<T> {
    return this.init().then(
      () => new Promise<T>((resolve, reject) => {
        const id = ++this.seq;
        this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
        try {
          this.worker!.postMessage({ ...msg, id }, transfer);
        } catch (error) {
          this.pending.delete(id);
          reject(error instanceof Error ? error : new Error(String(error)));
        }
      }),
    );
  }

  /** Fast live-preview detection from a downscaled RGBA frame. */
  detectFrame(img: ImageData): Promise<{ result: DetectResult | null; ms: number }> {
    const buf = img.data.buffer as ArrayBuffer;
    return this.call<{ result: DetectResult | null; ms?: number }>(
      { type: "detect", width: img.width, height: img.height, buffer: buf },
      [buf],
    ).then((r) => ({ result: r.result, ms: r.ms ?? 0 }));
  }

  /** Thorough detection on a full-resolution captured image. */
  async detectBlob(blob: Blob): Promise<DetectResult | null> {
    const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
    const r = await this.call<{ result: DetectResult | null }>(
      { type: "detectBitmap", bitmap },
      [bitmap],
    );
    return r.result;
  }

  /** Warp + rotate + filter a captured image blob. */
  async process(
    blob: Blob,
    opts: {
      quad: Quad | null;
      rotation: Rotation;
      filter: ScanFilter;
      maxEdge: number;
      quality: number;
    },
  ): Promise<{ blob: Blob; width: number; height: number }> {
    const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
    const r = await this.call<{ blob: Blob; width: number; height: number }>(
      { type: "process", bitmap, ...opts },
      [bitmap],
    );
    return r;
  }

  /** Process image with brightness/contrast support. */
  async processImage(
    bitmap: ImageBitmap,
    opts: {
      quad: Quad;
      rotation?: Rotation;
      filter?: ScanFilter;
      brightness?: number;
      contrast?: number;
      maxEdge?: number;
      quality?: number;
    },
  ): Promise<{ blob: Blob; width: number; height: number }> {
    const r = await this.call<{ blob: Blob; width: number; height: number }>(
      {
        type: "process",
        bitmap,
        quad: opts.quad,
        rotation: opts.rotation || 0,
        filter: opts.filter || "original",
        brightness: opts.brightness || 0,
        contrast: opts.contrast !== undefined ? opts.contrast : 100,
        maxEdge: opts.maxEdge || 2000,
        quality: opts.quality || 0.92,
      },
      [bitmap],
    );
    return r;
  }

  /** Detect document boundaries from bitmap. */
  async detectBitmap(bitmap: ImageBitmap): Promise<DetectResult | null> {
    const r = await this.call<{ result: DetectResult | null }>(
      { type: "detectBitmap", bitmap },
      [bitmap],
    );
    return r.result;
  }

  destroy() {
    this.worker?.terminate();
    this.worker = null;
    this.readyPromise = null;
    this.pending.forEach((p) => p.reject(new Error("Engine destroyed")));
    this.pending.clear();
    this.setStatus({ state: "idle" });
  }
}

let engine: ScanEngine | null = null;

export function getScanEngine(): ScanEngine {
  if (!engine) engine = new ScanEngine();
  return engine;
}

/** Natural size of an image blob (EXIF-oriented). */
export async function imageSize(blob: Blob): Promise<{ width: number; height: number }> {
  const b = await createImageBitmap(blob, { imageOrientation: "from-image" });
  const s = { width: b.width, height: b.height };
  b.close();
  return s;
}

/** Convert a data URL to a Blob. */
export function dataUrlToBlob(dataUrl: string): Blob {
  const [header] = dataUrl.split(",");
  const mime = header.match(/data:([^;]+)/)?.[1] ?? "application/octet-stream";
  const binary = atob(dataUrl.split(",")[1]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Convert a Blob to a data URL. */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error("Could not read blob"));
    r.readAsDataURL(blob);
  });
}
