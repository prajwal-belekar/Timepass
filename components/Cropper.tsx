"use client";

import { useEffect, useRef, useState } from "react";

const VIEW_W = 720;
const VIEW_H = 960;

interface Transform {
  scale: number;
  tx: number;
  ty: number;
}

interface Props {
  source: HTMLCanvasElement;
  onConfirm: (cropped: HTMLCanvasElement) => void;
  onCancel: () => void;
}

/**
 * Portrait (3:4) crop screen: the crop box sits in the large stage area
 * on the left, title/zoom/buttons in the narrow panel on the right
 * (stacked below on mobile). One-finger drag, pinch or slider to zoom.
 * The exported crop is 1080×1440, plenty for the 1800×2400 mosaic.
 */
export default function Cropper({ source, onConfirm, onCancel }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [transform, setTransform] = useState<Transform | null>(null);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<number | null>(null);

  const coverScale = Math.max(VIEW_W / source.width, VIEW_H / source.height);
  const minScale = coverScale;
  const maxScale = coverScale * 4;

  const clampTransform = (t: Transform): Transform => {
    const w = source.width * t.scale;
    const h = source.height * t.scale;
    return {
      scale: t.scale,
      tx: Math.min(0, Math.max(VIEW_W - w, t.tx)),
      ty: Math.min(0, Math.max(VIEW_H - h, t.ty)),
    };
  };

  const reset = () => {
    const scale = coverScale;
    setTransform(
      clampTransform({
        scale,
        tx: (VIEW_W - source.width * scale) / 2,
        ty: (VIEW_H - source.height * scale) / 2,
      })
    );
  };

  useEffect(() => {
    reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !transform) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#1D1108";
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.drawImage(
      source,
      transform.tx,
      transform.ty,
      source.width * transform.scale,
      source.height * transform.scale
    );
  }, [source, transform]);

  const toViewCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * VIEW_W,
      y: ((e.clientY - rect.top) / rect.height) * VIEW_H,
    };
  };

  const setScaleAnchored = (nextScale: number, ax: number, ay: number) => {
    setTransform((prev) => {
      if (!prev) return prev;
      const scale = Math.min(maxScale, Math.max(minScale, nextScale));
      const ratio = scale / prev.scale;
      return clampTransform({
        scale,
        tx: ax - (ax - prev.tx) * ratio,
        ty: ay - (ay - prev.ty) * ratio,
      });
    });
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pointers = pointersRef.current;
    if (!pointers.has(e.pointerId)) return;
    const pos = toViewCoords(e);

    if (pointers.size === 1) {
      const prev = pointers.get(e.pointerId) as { x: number; y: number };
      pointers.set(e.pointerId, pos);
      const dx = pos.x - prev.x;
      const dy = pos.y - prev.y;
      setTransform((p) => (p ? clampTransform({ ...p, tx: p.tx + dx, ty: p.ty + dy }) : p));
    } else if (pointers.size === 2) {
      pointers.set(e.pointerId, pos);
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchRef.current && dist > 0) {
        const ratio = dist / pinchRef.current;
        pinchRef.current = dist;
        setTransform((p) => {
          if (!p) return p;
          const scale = Math.min(maxScale, Math.max(minScale, p.scale * ratio));
          const r = scale / p.scale;
          const ax = (a.x + b.x) / 2;
          const ay = (a.y + b.y) / 2;
          return clampTransform({ scale, tx: ax - (ax - p.tx) * r, ty: ay - (ay - p.ty) * r });
        });
      }
    }
  };

  const confirm = () => {
    if (!transform) return;
    const out = document.createElement("canvas");
    out.width = 1080;
    out.height = 1440;
    const ctx = out.getContext("2d");
    if (!ctx) return;
    const k = out.width / VIEW_W;
    ctx.fillStyle = "#1D1108";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(
      source,
      transform.tx * k,
      transform.ty * k,
      source.width * transform.scale * k,
      source.height * transform.scale * k
    );
    onConfirm(out);
  };

  return (
    <div className="stage-fade-in grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="order-1">
        <div className="relative mx-auto w-full max-w-[430px] lg:max-w-[calc((100vh-165px)*0.75)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-2 rounded-[2rem] bg-[radial-gradient(closest-side,rgba(217,123,63,0.28),rgba(233,180,91,0.11)_55%,transparent_75%)] blur-2xl sm:-inset-5"
          />
          <div className="relative overflow-hidden rounded-[1.3rem] shadow-[0_36px_90px_-24px_rgba(0,0,0,0.9)] ring-1 ring-white/10">
            <canvas
              ref={canvasRef}
              width={VIEW_W}
              height={VIEW_H}
              className="block aspect-[3/4] w-full touch-none"
              aria-label="Crop your photo to portrait 3 by 4. Drag to move, pinch to zoom."
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                pointersRef.current.set(e.pointerId, toViewCoords(e));
                if (pointersRef.current.size === 2) {
                  const [a, b] = [...pointersRef.current.values()];
                  pinchRef.current = Math.hypot(a.x - b.x, a.y - b.y);
                }
              }}
              onPointerMove={handleMove}
              onPointerUp={(e) => {
                pointersRef.current.delete(e.pointerId);
                if (pointersRef.current.size < 2) pinchRef.current = null;
              }}
              onPointerCancel={(e) => {
                pointersRef.current.delete(e.pointerId);
                pinchRef.current = null;
              }}
            />
            <div className="pointer-events-none absolute inset-0" aria-hidden="true">
              <div className="absolute inset-y-0 left-1/3 w-px bg-white/25" />
              <div className="absolute inset-y-0 left-2/3 w-px bg-white/25" />
              <div className="absolute inset-x-0 top-1/3 h-px bg-white/25" />
              <div className="absolute inset-x-0 top-2/3 h-px bg-white/25" />
            </div>
          </div>
        </div>
      </div>

      <aside className="order-2 rounded-[1.6rem] border border-white/10 bg-panel p-5 shadow-card sm:p-6">
        <h2 className="font-display text-2xl font-extrabold text-cream">Crop your photo</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-cocoa">
          Drag to line up the faces, then zoom a little — close-up photos turn
          into the clearest word-portraits.
        </p>

        <label className="mt-5 block text-xs font-bold uppercase tracking-wide text-cocoa">
          Zoom
          <input
            type="range"
            min={minScale}
            max={maxScale}
            step={minScale / 100}
            value={transform?.scale ?? minScale}
            onChange={(e) => setScaleAnchored(Number(e.target.value), VIEW_W / 2, VIEW_H / 2)}
            className="mt-2 w-full accent-[#E9B45B]"
            aria-label="Zoom photo"
          />
        </label>

        <div className="mt-6 space-y-2">
          <button
            type="button"
            onClick={confirm}
            className="w-full rounded-full bg-brand px-4 py-3.5 text-base font-bold text-white shadow-lift transition duration-200 ease-out hover:brightness-110 active:scale-[0.98]"
          >
            Use this photo
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="w-full rounded-full border border-white/20 bg-transparent px-4 py-3 text-sm font-bold text-cream transition duration-200 ease-out hover:bg-white/10 active:scale-[0.98]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={reset}
            className="w-full py-1 text-xs font-bold text-cocoa underline underline-offset-4 transition-colors duration-200 hover:text-cream"
          >
            Reset crop
          </button>
        </div>
      </aside>
    </div>
  );
}
