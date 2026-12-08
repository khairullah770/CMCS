"use client";

import { useEffect, useRef, useState } from "react";
import type { Pt, Quad } from "../../lib/scanner-engine";

function isConvex(q: Quad): boolean {
  if (
    q.length !== 4 ||
    q.some((point) =>
      point.some((value) => !Number.isFinite(value) || value < 0 || value > 1),
    )
  ) {
    return false;
  }

  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = q[i];
    const b = q[(i + 1) % 4];
    const c = q[(i + 2) % 4];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cross) < 1e-8) return false;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }

  const area = Math.abs(
    q.reduce((sum, point, index) => {
      const next = q[(index + 1) % 4];
      return sum + point[0] * next[1] - next[0] * point[1];
    }, 0),
  ) / 2;
  const minEdge = Math.min(
    ...q.map((point, index) => {
      const next = q[(index + 1) % 4];
      return Math.hypot(next[0] - point[0], next[1] - point[1]);
    }),
  );
  return sign !== 0 && area > 0.002 && minEdge > 0.01;
}

export function quadIsValid(q: Quad): boolean {
  return isConvex(q);
}

const LOUPE_SIZE = 112;
const LOUPE_ZOOM = 2.6;

/**
 * Corner editor overlaid on the source image.
 * Shows 4 corner handles + 4 edge midpoint handles.
 * Shows a magnifier loupe while dragging a corner.
 */
export function CropEditor({
  src,
  width,
  height,
  quad,
  onChange,
}: {
  src: string;
  width: number;
  height: number;
  quad: Quad;
  onChange: (q: Quad) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [drag, setDrag] = useState<{ handle: number; x: number; y: number } | null>(null);
  const [draftQuad, setDraftQuad] = useState<Quad | null>(null);
  const draftQuadRef = useRef<Quad | null>(null);
  const quadRef = useRef(quad);
  useEffect(() => { quadRef.current = quad; });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const pad = 28;
  const availW = Math.max(1, size.w - pad * 2);
  const availH = Math.max(1, size.h - pad * 2);
  const s = Math.min(availW / width, availH / height);
  const dw = width * s;
  const dh = height * s;
  const ox = (size.w - dw) / 2;
  const oy = (size.h - dh) / 2;
  const toPx = (p: Pt): Pt => [ox + p[0] * dw, oy + p[1] * dh];
  const displayQuad = draftQuad ?? quad;
  const pts = displayQuad.map(toPx) as [Pt, Pt, Pt, Pt];
  const valid = isConvex(displayQuad);

  const handles: { idx: number; at: Pt; corner: boolean }[] = [
    ...pts.map((p, i) => ({ idx: i, at: p, corner: true })),
    ...pts.map((p, i) => {
      const n = pts[(i + 1) % 4];
      return { idx: 4 + i, at: [(p[0] + n[0]) / 2, (p[1] + n[1]) / 2] as Pt, corner: false };
    }),
  ];

  const startRef = useRef<{ q: Quad; px: number; py: number } | null>(null);

  const onDown = (handle: number) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const r = box.current!.getBoundingClientRect();
    startRef.current = { q: quadRef.current, px: e.clientX, py: e.clientY };
    draftQuadRef.current = null;
    setDraftQuad(null);
    setDrag({ handle, x: e.clientX - r.left, y: e.clientY - r.top });
  };

  const onMove = (e: React.PointerEvent) => {
    if (!drag || !startRef.current) return;
    const r = box.current!.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    const q0 = startRef.current.q;
    const next = q0.map((p) => [...p]) as Quad;
    if (drag.handle < 4) {
      next[drag.handle] = [clamp((x - ox) / dw), clamp((y - oy) / dh)];
    } else {
      const i = drag.handle - 4;
      const j = (i + 1) % 4;
      const dx = (e.clientX - startRef.current.px) / dw;
      const dy = (e.clientY - startRef.current.py) / dh;
      next[i] = [clamp(q0[i][0] + dx), clamp(q0[i][1] + dy)];
      next[j] = [clamp(q0[j][0] + dx), clamp(q0[j][1] + dy)];
    }
    setDrag({ handle: drag.handle, x, y });
    draftQuadRef.current = next;
    setDraftQuad(next);
  };

  const onUp = () => {
    if (draftQuadRef.current) onChange(draftQuadRef.current);
    draftQuadRef.current = null;
    setDraftQuad(null);
    setDrag(null);
    startRef.current = null;
  };

  const focus = drag && drag.handle < 4 ? pts[drag.handle] : null;
  const loupeLeft = focus ? Math.min(size.w - LOUPE_SIZE - 8, Math.max(8, focus[0] - LOUPE_SIZE / 2)) : 0;
  const loupeAbove = focus ? focus[1] - LOUPE_SIZE - 52 : 0;
  const loupeTop = focus
    ? loupeAbove > 8
      ? loupeAbove
      : Math.min(size.h - LOUPE_SIZE - 8, focus[1] + 52)
    : 0;

  const outline = `M0 0H${size.w}V${size.h}H0Z M${pts.map((p) => p.join(" ")).join(" L")} Z`;
  const polyColor = valid ? "rgba(99,102,241,0.18)" : "rgba(248,113,113,0.14)";
  const strokeColor = valid ? "#818cf8" : "#f87171";

  return (
    <div
      ref={box}
      className="crop-editor-box"
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      {size.w > 0 && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt="Page to crop"
            draggable={false}
            className="crop-editor-img"
            style={{ left: ox, top: oy, width: dw, height: dh }}
          />
          <svg className="crop-editor-svg" width={size.w} height={size.h}>
            <path d={outline} fill="rgba(0,0,0,0.5)" fillRule="evenodd" />
            <polygon
              points={pts.map((p) => p.join(",")).join(" ")}
              fill={polyColor}
              stroke={strokeColor}
              strokeWidth={2}
              strokeLinejoin="round"
            />
          </svg>

          {handles.map((h) => {
            const angle = !h.corner
              ? Math.atan2(
                  pts[(h.idx - 3) % 4][1] - pts[h.idx - 4][1],
                  pts[(h.idx - 3) % 4][0] - pts[h.idx - 4][0],
                )
              : 0;
            return (
              <button
                key={h.idx}
                type="button"
                aria-label={h.corner ? `Move corner ${h.idx + 1}` : `Move edge ${h.idx - 3}`}
                onPointerDown={onDown(h.idx)}
                className="crop-editor-handle"
                style={{ left: h.at[0], top: h.at[1] }}
              >
                <span
                  className={`crop-editor-handle-dot${h.corner ? " corner" : " edge"}${drag?.handle === h.idx ? " active" : ""}${valid ? "" : " invalid"}`}
                  style={!h.corner ? { transform: `rotate(${angle}rad) scaleX(1)` } : undefined}
                />
              </button>
            );
          })}

          {focus && (
            <div
              className="crop-editor-loupe"
              style={{
                left: loupeLeft,
                top: loupeTop,
                width: LOUPE_SIZE,
                height: LOUPE_SIZE,
                backgroundImage: `url(${src})`,
                backgroundSize: `${dw * LOUPE_ZOOM}px ${dh * LOUPE_ZOOM}px`,
                backgroundPosition: `${LOUPE_SIZE / 2 - (focus[0] - ox) * LOUPE_ZOOM}px ${LOUPE_SIZE / 2 - (focus[1] - oy) * LOUPE_ZOOM}px`,
              }}
            >
              <span className="crop-editor-loupe-h" />
              <span className="crop-editor-loupe-v" />
            </div>
          )}
        </>
      )}
    </div>
  );
}
