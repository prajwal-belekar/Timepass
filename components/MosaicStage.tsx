"use client";

import { useEffect, useRef, useState } from "react";
import {
  BACKDROP,
  MOSAIC_H,
  MOSAIC_W,
  drawCell,
  drawCover,
  renderCellsToCanvas,
  type MosaicCell,
} from "@/lib/mosaic";
import { LOVE_LANGUAGES } from "@/lib/languages";
import { ANIMATION_CAPTIONS } from "@/lib/brand";

/* ------------------------------------------------------------------ */
/* Timeline (~15s). Everything heavy is pre-rendered to layers once;  */
/* a frame only composites those layers (drawImage bands / alpha      */
/* sweeps), never re-sets thousands of words.                         */
/*   0–3s     "I love you" types letter by letter, glowing serif      */
/*   3–4.5s   hold (cursor blinking)                                  */
/*   4.5–6s   other languages fade in around it (ivory/peach/gold)    */
/*   6–12s    they multiply & shrink into a dense wall — and colour   */
/*            arrives SIMULTANEOUSLY: each row crossfades warm→photo  */
/*            colours in the same motion it shrinks into place, with  */
/*            the blurred underlay fading in underneath               */
/*            — caption 1 (italics, top) for the first half, then     */
/*            caption 2 + "Touch and hold…" hint from 9s              */
/*   12–15s   finished portrait held (count + Replay); hovering a     */
/*            word with the mouse highlights it (glowing pill +       */
/*            enlarged bright copy + phrase/language chip)            */
/* ------------------------------------------------------------------ */


const TYPE_CURSOR_ONLY_MS = 380;
const TYPE_MS = 3000;
const HOLD1_END = 4500;
const FADE_END = 6000;
const FILL_END = 12000; // alignment + colouration together until here
const REVEAL_MS = 9000; // caption 2 + hint + colour-circle from here
const COMPLETE_MS = FILL_END;
const TOTAL_MS = 15000;
const HOLD_ZOOM = 2.5;
const TYPE_TEXT = "I love you";
const LAYER_W = 900;
const LAYER_H = 1200;
const WALL_PALETTE = ["#FFF3D6", "#FFC09A", "#E9B45B", "#F7D08A"] as const;

const MOSAIC_VERT = /* glsl */ `
attribute vec2 aPos;
varying vec2 vScreenUv;
void main() {
  vScreenUv = vec2((aPos.x + 1.0) * 0.5, (1.0 - aPos.y) * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const MOSAIC_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uSepiaTex;
uniform vec2 uTexSize;
uniform vec2 uSrcOffset;
uniform vec2 uSrcSize;
uniform float uTime;
uniform float uHoldAmount;
varying vec2 vScreenUv;

void main() {
  vec2 zoomedUv = uSrcOffset + vScreenUv * uSrcSize;
  vec2 pxCoord = zoomedUv * uTexSize;
  vec2 offset = vec2(
    sin(pxCoord.y * 0.015 + uTime * 0.8) * 1.0,
    sin(pxCoord.x * 0.02 + uTime * 1.2) * 1.5
  );
  vec2 sampleUv = clamp(zoomedUv + offset / uTexSize, 0.0, 1.0);
  vec4 sep = texture2D(uSepiaTex, sampleUv);

  // Smoothly fade the soft portrait edge vignette out while holding/zooming
  // and back in on release so there is zero frame snap.
  float edgeX = smoothstep(0.0, 0.28, vScreenUv.x) * smoothstep(1.0, 0.72, vScreenUv.x);
  float edgeY = smoothstep(0.0, 0.1, vScreenUv.y) * smoothstep(1.0, 0.9, vScreenUv.y);
  float edgeMask = mix(edgeX * edgeY, 1.0, uHoldAmount);
  vec3 col = mix(vec3(0.0706, 0.0392, 0.0196), sep.rgb, edgeMask);
  gl_FragColor = vec4(col, 1.0);
}
`;

const hashId = (n: number) => {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Quintic smootherstep: zero velocity & acceleration at both ends. */
const smooth = (t: number) => {
  const x = clamp(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
};

const uiStageFor = (ms: number): 1 | 2 | 3 => (ms < FADE_END ? 1 : ms < REVEAL_MS ? 2 : 3);

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function serifFont(size: number) {
  return `600 ${size}px "Playfair Display", Georgia, "Times New Roman", serif`;
}

function seededRand(seedStart: number) {
  let s = seedStart >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ------------------------------ view ------------------------------- */

interface ViewState {
  zoom: number;
  cx: number;
  cy: number;
}

function clampView(v: ViewState): ViewState {
  const zoom = Math.max(1, v.zoom);
  const half = 0.5 / zoom;
  return { zoom, cx: clamp(v.cx, half, 1 - half), cy: clamp(v.cy, half, 1 - half) };
}

interface RowBand {
  y: number;
  h: number;
}


/* ------------------------ pre-rendered layers ---------------------- */

/** The dense wall: every phrase in a warm ivory/peach/gold colour. */
function buildWarmWall(cells: MosaicCell[]): { canvas: HTMLCanvasElement; bands: RowBand[] } {
  const canvas = document.createElement("canvas");
  canvas.width = LAYER_W;
  canvas.height = LAYER_H;
  const ctx = canvas.getContext("2d");

  const bandMap = new Map<number, number>();
  for (const cell of cells) bandMap.set(cell.y, Math.max(bandMap.get(cell.y) ?? 0, cell.h));
  const bands: RowBand[] = [...bandMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([y, h]) => ({ y, h }));

  if (ctx) {
    const rand = seededRand(20260214);
    ctx.scale(LAYER_W / MOSAIC_W, LAYER_H / MOSAIC_H);
    for (const cell of cells) {
      const r = rand();
      const color = r < 0.42 ? WALL_PALETTE[0] : r < 0.72 ? WALL_PALETTE[1] : r < 0.9 ? WALL_PALETTE[2] : WALL_PALETTE[3];
      const warm = {
        ...cell,
        color,
        segments: cell.segments.map((s) => ({ ...s, color })),
      };
      drawCell(ctx, warm, cell.x, cell.y, 1);
    }
  }
  return { canvas, bands };
}

const HALO_CODES = [
  "hi", "mr", "ta", "te", "bn", "ml", "kn", "gu", "pa", "ur",
  "ar", "fa", "zh", "ja", "ko", "tr", "es", "fr", "de", "it",
  "pt", "ru", "th", "vi", "id", "sw", "am", "zu",
] as const;

const LANG_BY_CODE = new Map(LOVE_LANGUAGES.map((l) => [l.code, l]));

/** Medium phrases scattered in a ring around the centre (stage 4.5–9s). */
function buildHaloLayer(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = LAYER_W;
  canvas.height = LAYER_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.scale(LAYER_W / MOSAIC_W, LAYER_H / MOSAIC_H);
  const rand = seededRand(987654);
  const cx = MOSAIC_W / 2;
  const cy = MOSAIC_H / 2;

  HALO_CODES.forEach((code, i) => {
    const lang = LANG_BY_CODE.get(code);
    if (!lang) return;
    let fontSize = 92 - (i % 3) * 11;
    if (lang.family.includes("Nastaliq")) fontSize *= 1.35;
    const fontFor = (s: number) => `600 ${s}px "${lang.family}", "Noto Sans", sans-serif`;
    ctx.font = fontFor(fontSize);
    (ctx as CanvasRenderingContext2D & { direction: string }).direction = lang.dir;
    let textW = ctx.measureText(lang.text).width;
    if (textW > 440) {
      fontSize *= 440 / textW;
      ctx.font = fontFor(fontSize);
      textW = ctx.measureText(lang.text).width;
    }

    const angle = i * 2.399963;
    const ring = i % 3;
    const rx = 610 + ring * 180 + rand() * 90;
    const ry = 650 + ring * 210 + rand() * 90;
    let x = cx + Math.cos(angle) * rx;
    let y = cy + Math.sin(angle) * ry;
    if (Math.abs(y - cy) < 260) y = cy + (Math.sin(angle) >= 0 ? 270 : -270);
    x = clamp(x, textW / 2 + 24, MOSAIC_W - textW / 2 - 24);
    y = clamp(y, 90, MOSAIC_H - 90);

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rand() - 0.5) * 0.1);
    (ctx as CanvasRenderingContext2D & { direction: string }).direction = lang.dir;
    ctx.font = fontFor(fontSize);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = WALL_PALETTE[i % WALL_PALETTE.length];
    ctx.fillText(lang.text, 0, 0);
    ctx.restore();
  });

  return canvas;
}

/**
 * Soft, dim copy of the finished art that fades in under the words.
 * Built by downscaling tiny and upscaling with smoothing — visually a
 * blur, with none of the jank of a full-size canvas filter pass.
 */
function buildUnderlay(source: CanvasImageSource): HTMLCanvasElement {
  const tiny = document.createElement("canvas");
  tiny.width = 225;
  tiny.height = 300;
  const tinyCtx = tiny.getContext("2d");
  if (tinyCtx) drawCover(tinyCtx, source, tiny.width, tiny.height);

  const canvas = document.createElement("canvas");
  canvas.width = LAYER_W;
  canvas.height = LAYER_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  ctx.fillStyle = BACKDROP;
  ctx.fillRect(0, 0, LAYER_W, LAYER_H);
  ctx.globalAlpha = 0.9;
  ctx.drawImage(tiny, 0, 0, LAYER_W, LAYER_H);
  ctx.globalAlpha = 1;
  ctx.fillStyle = "rgba(29,17,8,0.38)";
  ctx.fillRect(0, 0, LAYER_W, LAYER_H);
  return canvas;
}

function sourceSize(src: CanvasImageSource) {
  const s = src as unknown as { width: number; height: number };
  return { width: s.width || MOSAIC_W, height: s.height || MOSAIC_H };
}

/** The cell at a final-canvas point (exact box, else nearest centre). */
function findCellAt(cells: MosaicCell[], px: number, py: number): MosaicCell | null {
  for (const c of cells) {
    if (px >= c.x && px < c.x + c.w && py >= c.y && py < c.y + c.h) return c;
  }
  let best: MosaicCell | null = null;
  let bestD = Infinity;
  for (const c of cells) {
    const dx = px - (c.x + c.w / 2);
    const dy = py - (c.y + c.h / 2);
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}

/* ------------------------------------------------------------------ */

interface Props {
  cells: MosaicCell[];
  /** finished portrait in the selected look */
  artwork: HTMLCanvasElement | HTMLImageElement | null;
  /** same layout in the photo's original colours (touch reveal circle) */
  colourArtwork?: CanvasImageSource | null;
  /** original photo (no text) used for the brightened spotlight backdrop */
  photo?: CanvasImageSource | null;
  autoPlay?: boolean;
  /** increment to replay the animation */
  replayKey?: number;
  /** ending caption (stage 3+); defaults to the brand caption2 */
  endingCaption?: string;
  label?: string;
}

interface LabelInfo {
  x: number; // ratios 0..1
  y: number;
  text: string;
}

/**
 * The stage. Pre-rendered layers: warm wall, halo ring, blurred
 * underlay, finished artwork (+ its full-colour twin). Frames only
 * composite those layers. Press-and-hold smoothly zooms to ~3× toward
 * the pointer, reveals the original colours in a soft-edged masked
 * circle around the pointer, labels the language under the pointer,
 * follows the pointer, and eases back out on release — while blocking
 * page scroll and the long-press menu. The word under the pointer is
 * highlighted in every mode — mouse hover, a finger tap (it then stays
 * highlighted for a few seconds), and while dragging/holding: a glowing
 * pill with an enlarged bright copy of the phrase in place, plus (when
 * not holding) a chip naming the phrase and its language.
 * Zooming: press-and-hold (~3x), mouse wheel toward the cursor
 * (1-3x), a plain click toggles a persistent 3x zoom on that word,
 * double-click likewise, or the on-stage + / - buttons.
 */
export default function MosaicStage({
  cells,
  artwork,
  colourArtwork = null,
  photo = null,
  autoPlay = true,
  replayKey = 0,
  endingCaption,
  label = "Portrait made of I love you phrases in 60 languages. Touch and hold the photo to zoom in.",
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const glCanvasRef = useRef<HTMLCanvasElement>(null);
  const holdCanvasRef = useRef<HTMLCanvasElement>(null);

  const [size, setSize] = useState({ w: 360, h: 480 });
  const [stageUi, setStageUi] = useState<1 | 2 | 3>(1);
  const [isFinal, setIsFinal] = useState(false);
  const [internalReplay, setInternalReplay] = useState(0);
  const [holding, setHolding] = useState(false);
  const [labelInfo, setLabelInfo] = useState<LabelInfo | null>(null);
  const [hoverInfo, setHoverInfo] = useState<LabelInfo | null>(null);
  const [wheelZoomUi, setWheelZoomUi] = useState(1);

  const cellsRef = useRef(cells);
  cellsRef.current = cells;
  const artworkRef = useRef(artwork);
  artworkRef.current = artwork;
  const colourArtworkRef = useRef(colourArtwork);
  colourArtworkRef.current = colourArtwork;
  const photoRef = useRef(photo);
  photoRef.current = photo;
  const sizeRef = useRef(size);
  sizeRef.current = size;

  const wallRef = useRef<HTMLCanvasElement | null>(null);
  const haloRef = useRef<HTMLCanvasElement | null>(null);
  const bandsRef = useRef<RowBand[]>([]);
  const underlayRef = useRef<HTMLCanvasElement | null>(null);
  const fallbackRef = useRef<HTMLCanvasElement | null>(null);
  const colourMaskRef = useRef<HTMLCanvasElement | null>(null);
  const photoBlurRef = useRef<{ src: CanvasImageSource; canvas: HTMLCanvasElement } | null>(null);
  const typedCacheRef = useRef<{
    canvas: HTMLCanvasElement;
    fontSize: number;
    fullW: number;
    startX: number;
    charEdges: number[];
    padX: number;
    padY: number;
  } | null>(null);
  const setupInfoRef = useRef<{ srcX: number; srcY: number; scale: number } | null>(null);
  const typedMaskRef = useRef<HTMLCanvasElement | null>(null);
  const bloomMaskRef = useRef<HTMLCanvasElement | null>(null);
  const colourAlphaRef = useRef(0);
  const waveTimeRef = useRef(0);
  const pointerRatioRef = useRef<{ x: number; y: number } | null>(null);
  const pointerCurRef = useRef<{ x: number; y: number }>({ x: 0.5, y: 0.5 });
  const glStateRef = useRef<{
    gl: WebGLRenderingContext;
    program: WebGLProgram;
    sepiaTex: WebGLTexture;
    colourTex: WebGLTexture;
    hasSepia: boolean;
    hasColour: boolean;
    uSepiaTex: WebGLUniformLocation | null;
    uColourTex: WebGLUniformLocation | null;
    uTexSize: WebGLUniformLocation | null;
    uScreenSize: WebGLUniformLocation | null;
    uSrcOffset: WebGLUniformLocation | null;
    uSrcSize: WebGLUniformLocation | null;
    uPointer: WebGLUniformLocation | null;
    uHoldAmount: WebGLUniformLocation | null;
    uTime: WebGLUniformLocation | null;
    uHasColour: WebGLUniformLocation | null;
  } | null>(null);

  const startRef = useRef<number | null>(null);
  const progressRef = useRef(0);
  const stageRef = useRef<1 | 2 | 3>(1);
  const finalRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const lastTickRef = useRef(0);
  const holdingIdRef = useRef<number | null>(null);
  const hoverRef = useRef<MosaicCell | null>(null);
  const downInfoRef = useRef<{ pointerId: number; time: number; x: number; y: number } | null>(null);
  const hoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const viewCurRef = useRef<ViewState>({ zoom: 1, cx: 0.5, cy: 0.5 });
  const viewTarRef = useRef<ViewState>({ zoom: 1, cx: 0.5, cy: 0.5 });
  const viewVelRef = useRef<{ logZoom: number; cx: number; cy: number; colour: number }>({
    logZoom: 0,
    cx: 0,
    cy: 0,
    colour: 0,
  });
  /** Wheel/button/double-click zoom, kept across press-and-hold. */
  const wheelViewRef = useRef<ViewState>({ zoom: 1, cx: 0.5, cy: 0.5 });

  const ensureFinalSource = (): CanvasImageSource | null => {
    if (artworkRef.current) return artworkRef.current;
    if (!fallbackRef.current && cellsRef.current.length) {
      fallbackRef.current = renderCellsToCanvas(cellsRef.current);
    }
    return fallbackRef.current;
  };

  /* ---- canvas setup with the current zoom view --------------------- */
  const setup = () => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    const { w } = sizeRef.current;
    if (w < 10) return null;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.round(w * dpr);
    const ch = Math.round(w * (MOSAIC_H / MOSAIC_W) * dpr);
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    const view = clampView(viewCurRef.current);
    const srcW = MOSAIC_W / view.zoom;
    const srcH = MOSAIC_H / view.zoom;
    const srcX = clamp(view.cx * MOSAIC_W - srcW / 2, 0, MOSAIC_W - srcW);
    const srcY = clamp(view.cy * MOSAIC_H - srcH / 2, 0, MOSAIC_H - srcH);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = BACKDROP;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const k = canvas.width / MOSAIC_W;
    const scale = k * view.zoom;
    ctx.setTransform(scale, 0, 0, scale, -srcX * scale, -srcY * scale);
    setupInfoRef.current = { srcX, srcY, scale };
    return ctx;
  };

  const drawBand = (
    ctx: CanvasRenderingContext2D,
    layer: CanvasImageSource,
    layerW: number,
    layerH: number,
    band: RowBand,
    alpha: number,
    scale = 1
  ) => {
    const sy = (band.y / MOSAIC_H) * layerH;
    const sh = (band.h / MOSAIC_H) * layerH;
    const dh = band.h * scale;
    ctx.globalAlpha = alpha;
    ctx.drawImage(
      layer,
      0, sy, layerW, sh,
      -(MOSAIC_W * (scale - 1)) / 2, band.y - (dh - band.h) / 2, MOSAIC_W * scale, dh
    );
    ctx.globalAlpha = 1;
  };

  const drawHalo = (ctx: CanvasRenderingContext2D, alpha: number, scale: number) => {
    const halo = haloRef.current;
    if (!halo || alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.translate(MOSAIC_W / 2, MOSAIC_H / 2);
    ctx.scale(scale, scale);
    ctx.translate(-MOSAIC_W / 2, -MOSAIC_H / 2);
    ctx.drawImage(halo, 0, 0, MOSAIC_W, MOSAIC_H);
    ctx.restore();
  };

  /** Pre-render the glowing serif "I love you" once so frames skip shadowBlur. */
  const ensureTypedCache = (ctx: CanvasRenderingContext2D) => {
    if (typedCacheRef.current) return typedCacheRef.current;
    let fontSize = 208;
    ctx.save();
    ctx.font = serifFont(fontSize);
    let fullW = ctx.measureText(TYPE_TEXT).width;
    if (fullW > 1460) {
      fontSize *= 1460 / fullW;
      ctx.font = serifFont(fontSize);
      fullW = ctx.measureText(TYPE_TEXT).width;
    }
    const charEdges: number[] = [0];
    for (let i = 1; i <= TYPE_TEXT.length; i++) {
      charEdges.push(ctx.measureText(TYPE_TEXT.slice(0, i)).width);
    }
    ctx.restore();

    const startX = (MOSAIC_W - fullW) / 2;
    const padX = 80;
    const padY = 80;
    const cv = document.createElement("canvas");
    cv.width = Math.ceil(fullW + padX * 2);
    cv.height = Math.ceil(fontSize * 1.45 + padY * 2);
    const tctx = cv.getContext("2d");
    if (tctx) {
      tctx.font = serifFont(fontSize);
      tctx.shadowColor = "rgba(255,240,200,0.9)";
      tctx.shadowBlur = 36;
      tctx.fillStyle = "#FFF6DE";
      tctx.textAlign = "left";
      tctx.textBaseline = "middle";
      tctx.fillText(TYPE_TEXT, padX, cv.height / 2);
    }

    const cache = { canvas: cv, fontSize, fullW, startX, charEdges, padX, padY };
    typedCacheRef.current = cache;
    return cache;
  };

  /**
   * The big serif "I love you" with cached glow + smooth feathered sweep.
   * `reveal` (0..1) glides continuously behind the glowing cursor bar with
   * a soft feathered edge — zero harsh per-letter popping or clipped glow.
   */
  const drawTyped = (
    ctx: CanvasRenderingContext2D,
    reveal: number,
    cursorAlpha: number,
    alpha = 1
  ) => {
    const cache = ensureTypedCache(ctx);
    const { canvas: cv, fontSize, fullW, startX, padX } = cache;
    const cy = MOSAIC_H / 2;
    const dy = cy - cv.height / 2;
    const clampedReveal = clamp(reveal, 0, 1);

    ctx.save();
    const t = waveTimeRef.current;
    const reduced = prefersReducedMotion();
    let imgToDraw: CanvasImageSource | null = null;

    if (clampedReveal >= 0.999) {
      imgToDraw = cv;
    } else if (clampedReveal > 0.001) {
      if (!typedMaskRef.current) typedMaskRef.current = document.createElement("canvas");
      const mask = typedMaskRef.current;
      if (mask.width !== cv.width || mask.height !== cv.height) {
        mask.width = cv.width;
        mask.height = cv.height;
      }
      const mctx = mask.getContext("2d");
      if (mctx) {
        const edgeX = padX + clampedReveal * fullW;
        const feather = 68;
        mctx.setTransform(1, 0, 0, 1, 0, 0);
        mctx.globalCompositeOperation = "source-over";
        mctx.clearRect(0, 0, mask.width, mask.height);
        mctx.drawImage(cv, 0, 0);
        mctx.globalCompositeOperation = "destination-in";
        const g = mctx.createLinearGradient(edgeX - feather, 0, edgeX + 18, 0);
        g.addColorStop(0, "rgba(0,0,0,1)");
        g.addColorStop(0.55, "rgba(0,0,0,0.82)");
        g.addColorStop(1, "rgba(0,0,0,0)");
        mctx.fillStyle = g;
        mctx.fillRect(0, 0, mask.width, mask.height);
        mctx.globalCompositeOperation = "source-over";
        imgToDraw = mask;
      }
    }

    if (imgToDraw) {
      ctx.globalAlpha = alpha;
      if (reduced) {
        ctx.drawImage(imgToDraw, startX - padX, dy);
      } else {
        // Gentle silk-like vertical & horizontal wave across the "I love you" letters
        const cols = 36;
        const colW = cv.width / cols;
        for (let i = 0; i < cols; i++) {
          const norm = (i + 0.5) / cols;
          const wy = Math.sin(t * 2.2 + norm * Math.PI * 2.6) * 14;
          const wx = Math.cos(t * 1.6 + norm * Math.PI * 2.0) * 3.5;
          const sx = i * colW;
          ctx.drawImage(
            imgToDraw,
            sx, 0, colW + 1, cv.height,
            startX - padX + sx + wx, dy + wy, colW + 1.4, cv.height
          );
        }
      }
    }

    if (cursorAlpha > 0.01) {
      const cursorX = startX + clampedReveal * fullW + fontSize * 0.05;
      const barW = Math.max(7, fontSize * 0.055);
      const barH = fontSize * 0.86;
      const a = alpha * clamp(cursorAlpha, 0, 1);

      // Soft warm glow halo behind the cursor bar (no expensive shadowBlur).
      const glow = ctx.createRadialGradient(
        cursorX + barW / 2, cy, 0,
        cursorX + barW / 2, cy, barH * 0.62
      );
      glow.addColorStop(0, `rgba(255,236,190,${(0.55 * a).toFixed(3)})`);
      glow.addColorStop(0.45, `rgba(233,180,91,${(0.18 * a).toFixed(3)})`);
      glow.addColorStop(1, "rgba(233,180,91,0)");
      ctx.globalAlpha = 1;
      ctx.fillStyle = glow;
      ctx.fillRect(
        cursorX - barH * 0.65,
        cy - barH * 0.65,
        barH * 1.3 + barW,
        barH * 1.3
      );

      ctx.globalAlpha = a;
      ctx.fillStyle = "#FFF6DE";
      ctx.fillRect(cursorX, cy - barH / 2, barW, barH);
    }
    ctx.restore();
  };

  /** Shared wavy portrait renderer so the mosaic & colour spotlight stay locked. */
  const drawWavedMosaic = (ctx: CanvasRenderingContext2D, src: CanvasImageSource) => {
    if (prefersReducedMotion()) {
      ctx.drawImage(src, 0, 0, MOSAIC_W, MOSAIC_H);
      return;
    }
    const { width: sw, height: sh } = sourceSize(src);
    const t = waveTimeRef.current;
    const view = clampView(viewCurRef.current);
    // Keep wave gentle when zoomed in so words stay easy to read
    const zoomAtten = 1 / Math.max(1, 1 + (view.zoom - 1) * 0.45);
    const strips = 56;
    const destH = MOSAIC_H / strips;
    const srcStripH = sh / strips;
    const amp = MOSAIC_W * 0.0085 * zoomAtten;
    const breath = 1 + 0.006 * Math.sin(t * 1.05) * zoomAtten;

    ctx.save();
    ctx.translate(MOSAIC_W / 2, MOSAIC_H / 2);
    ctx.scale(breath, breath);
    ctx.translate(-MOSAIC_W / 2, -MOSAIC_H / 2);
    for (let i = 0; i < strips; i++) {
      const normY = (i + 0.5) / strips;
      const env = Math.sin(normY * Math.PI);
      const dx =
        (Math.sin(t * 1.55 + normY * Math.PI * 2.5) +
          0.4 * Math.sin(t * 1.05 - normY * Math.PI * 3.8)) *
        amp *
        env;
      const dyOff = Math.cos(t * 1.2 + normY * Math.PI * 2.0) * amp * 0.25 * env;
      const dy = i * destH + dyOff;
      ctx.drawImage(
        src,
        0, i * srcStripH, sw, srcStripH + 1,
        dx, dy, MOSAIC_W, destH + 1.4
      );
    }
    ctx.restore();
  };

  /**
   * Draw the finished portrait and its words with a smooth flowing wave,
   * plus a subtle warm candlelight sheen drifting across the surface.
   */
  const drawFinalInto = (ctx: CanvasRenderingContext2D) => {
    const src = ensureFinalSource() ?? wallRef.current;
    if (!src) return;
    drawWavedMosaic(ctx, src);

    if (prefersReducedMotion()) return;
    const view = clampView(viewCurRef.current);
    const ambientMix = Math.max(
      0,
      1 - colourAlphaRef.current * 0.9 - clamp((view.zoom - 1) * 0.6, 0, 1)
    );
    if (ambientMix <= 0.02) return;

    const t = waveTimeRef.current;
    const lx = MOSAIC_W * (0.5 + 0.18 * Math.sin(t * 0.42));
    const ly = MOSAIC_H * (0.48 + 0.14 * Math.cos(t * 0.31));
    const sheen = ctx.createRadialGradient(lx, ly, 0, lx, ly, MOSAIC_W * 0.62);
    sheen.addColorStop(0, `rgba(255, 238, 198, ${(0.095 * ambientMix).toFixed(3)})`);
    sheen.addColorStop(0.55, `rgba(233, 180, 91, ${(0.03 * ambientMix).toFixed(3)})`);
    sheen.addColorStop(1, "rgba(233, 180, 91, 0)");

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, MOSAIC_W, MOSAIC_H);
    ctx.restore();
  };

  /* ---- one frame ----------------------------------------------------- */
  const drawFrame = (elapsed: number) => {
    const ctx = setup();
    if (!ctx) return;

    if (elapsed < TYPE_MS) {
      if (elapsed < TYPE_CURSOR_ONLY_MS) {
        const pulse = 0.68 + 0.32 * Math.sin(elapsed * 0.0075);
        drawTyped(ctx, 0, pulse, 1);
        return;
      }
      const raw = (elapsed - TYPE_CURSOR_ONLY_MS) / (TYPE_MS - TYPE_CURSOR_ONLY_MS);
      const reveal = smooth(raw);
      const blink =
        reveal < 0.985
          ? 0.9 + 0.1 * Math.sin(elapsed * 0.01)
          : 0.5 + 0.5 * Math.cos((elapsed / 600) * Math.PI * 2);
      drawTyped(ctx, reveal, blink, 1);
      return;
    }

    if (elapsed < HOLD1_END) {
      const blink = 0.5 + 0.5 * Math.cos((elapsed / 640) * Math.PI * 2);
      drawTyped(ctx, 1, blink);
      return;
    }

    if (elapsed < FADE_END) {
      const p = (elapsed - HOLD1_END) / (FADE_END - HOLD1_END);
      const ep = smooth(p);
      drawHalo(ctx, ep, 1.07 - 0.07 * ep);
      ctx.save();
      ctx.translate(MOSAIC_W / 2, MOSAIC_H / 2);
      const s = 1 - 0.14 * ep;
      ctx.scale(s, s);
      ctx.translate(-MOSAIC_W / 2, -MOSAIC_H / 2);
      drawTyped(ctx, 1, 0);
      ctx.restore();
      return;
    }

    if (elapsed < FILL_END) {
      const p = (elapsed - FADE_END) / (FILL_END - FADE_END);
      const ep = smooth(p);
      // Blurred underlay blooms in radially underneath from the center.
      const under = underlayRef.current;
      if (under) {
        ctx.globalAlpha = 0.36 * smooth(p / 0.55);
        ctx.drawImage(under, 0, 0, MOSAIC_W, MOSAIC_H);
        ctx.globalAlpha = 1;
      }
      // Halo phrases drift gently inward & fade out.
      drawHalo(ctx, 1 - smooth(p / 0.42), 1 - 0.42 * smooth(p / 0.42));

      // Dense warm word wall blooms outward from the vertical center
      // (where "I love you" sits) toward the top and bottom edges.
      const wall = wallRef.current;
      const bands = bandsRef.current;
      const src = artworkRef.current ?? fallbackRef.current;
      if (wall && bands.length) {
        for (let i = 0; i < bands.length; i++) {
          const band = bands[i];
          const bandCenterY = band.y + band.h / 2;
          const normDist = Math.abs(bandCenterY - MOSAIC_H / 2) / (MOSAIC_H / 2);
          const local = clamp((p - normDist * 0.5) / 0.45, 0, 1);
          if (local <= 0) continue;
          const eased = smooth(local);
          const scale = 1 + (1 - eased) * 0.14;
          drawBand(ctx, wall, LAYER_W, LAYER_H, band, eased * 0.92, scale);
        }
      }

      // Finished portrait emerges radially OUTWARD from the exact center
      // where "I love you" is — soft glowing circular bloom expanding
      // until it fills the whole frame.
      if (src) {
        if (!bloomMaskRef.current) bloomMaskRef.current = document.createElement("canvas");
        const mask = bloomMaskRef.current;
        if (mask.width !== LAYER_W || mask.height !== LAYER_H) {
          mask.width = LAYER_W;
          mask.height = LAYER_H;
        }
        const mctx = mask.getContext("2d");
        if (mctx) {
          const cx = LAYER_W / 2;
          const cy = LAYER_H / 2;
          const maxR = Math.hypot(cx, cy) * 1.18;
          const innerR = Math.max(0.01, maxR * Math.pow(ep, 1.15) * 0.92);
          const outerR = Math.max(innerR + 40, maxR * smooth(Math.min(1, p * 1.18)));

          mctx.setTransform(1, 0, 0, 1, 0, 0);
          mctx.globalCompositeOperation = "source-over";
          mctx.clearRect(0, 0, LAYER_W, LAYER_H);
          mctx.drawImage(src, 0, 0, LAYER_W, LAYER_H);
          mctx.globalCompositeOperation = "destination-in";
          const g = mctx.createRadialGradient(cx, cy, innerR * 0.18, cx, cy, outerR);
          g.addColorStop(0, "rgba(0,0,0,1)");
          g.addColorStop(0.55, `rgba(0,0,0,${smooth(Math.min(1, p * 1.35)).toFixed(3)})`);
          g.addColorStop(1, "rgba(0,0,0,0)");
          mctx.fillStyle = g;
          mctx.fillRect(0, 0, LAYER_W, LAYER_H);
          mctx.globalCompositeOperation = "source-over";

          ctx.save();
          ctx.globalAlpha = smooth(Math.min(1, p * 1.4));
          ctx.drawImage(mask, 0, 0, MOSAIC_W, MOSAIC_H);
          ctx.restore();
        }
      }

      // Soft warm birth-glow at the center as "I love you" transforms into the face.
      const glowFade = Math.sin(Math.min(1, p / 0.72) * Math.PI);
      if (glowFade > 0.01) {
        const g = ctx.createRadialGradient(
          MOSAIC_W / 2, MOSAIC_H / 2, 0,
          MOSAIC_W / 2, MOSAIC_H / 2, MOSAIC_W * (0.28 + ep * 0.32)
        );
        g.addColorStop(0, `rgba(255,240,205,${(0.32 * glowFade).toFixed(3)})`);
        g.addColorStop(0.5, `rgba(233,180,91,${(0.12 * glowFade).toFixed(3)})`);
        g.addColorStop(1, "rgba(233,180,91,0)");
        ctx.save();
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, MOSAIC_W, MOSAIC_H);
        ctx.restore();
      }

      // Central "I love you" softly shrinks and dissolves right into the emerging portrait.
      const fade = clamp(1 - p / 0.38, 0, 1);
      if (fade > 0) {
        ctx.save();
        ctx.translate(MOSAIC_W / 2, MOSAIC_H / 2);
        const s = 0.86 - 0.52 * smooth(p / 0.6);
        ctx.scale(s, s);
        ctx.translate(-MOSAIC_W / 2, -MOSAIC_H / 2);
        drawTyped(ctx, 1, 0, smooth(fade));
        ctx.restore();
      }
      return;
    }

    drawFinalInto(ctx);
  };

  /**
   * While holding (from REVEAL_MS on): reveal the photo's
   * original colours inside a soft-edged circle around the pointer.
   * The colour layer is masked once per frame on a scratch canvas with
   * a radial-gradient alpha — no per-pixel work on the main canvas.
   */
  const drawColourCircle = (alpha = 1) => {
    if (alpha <= 0.005) return;
    const canvas = canvasRef.current;
    const info = setupInfoRef.current;
    const original = colourArtworkRef.current;
    if (!canvas || !info || !original) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (!colourMaskRef.current) colourMaskRef.current = document.createElement("canvas");
    const mask = colourMaskRef.current;
    if (mask.width !== canvas.width || mask.height !== canvas.height) {
      mask.width = canvas.width;
      mask.height = canvas.height;
    }
    const mctx = mask.getContext("2d");
    if (!mctx) return;

    const pr = pointerRatioRef.current;
    const px = pr ? pr.x * canvas.width : ((clampView(viewCurRef.current).cx * MOSAIC_W - info.srcX) * info.scale);
    const py = pr ? pr.y * canvas.height : ((clampView(viewCurRef.current).cy * MOSAIC_H - info.srcY) * info.scale);
    const radius = canvas.width * 0.38;

    mctx.setTransform(1, 0, 0, 1, 0, 0);
    mctx.globalCompositeOperation = "source-over";
    mctx.clearRect(0, 0, mask.width, mask.height);
    mctx.setTransform(info.scale, 0, 0, info.scale, -info.srcX * info.scale, -info.srcY * info.scale);
    drawWavedMosaic(mctx, original);

    mctx.setTransform(1, 0, 0, 1, 0, 0);
    mctx.globalCompositeOperation = "destination-in";
    const grad = mctx.createRadialGradient(px, py, 0, px, py, radius);
    grad.addColorStop(0, "rgba(0,0,0,1)");
    grad.addColorStop(0.35, "rgba(0,0,0,0.95)");
    grad.addColorStop(0.72, "rgba(0,0,0,0.45)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    mctx.fillStyle = grad;
    mctx.fillRect(0, 0, mask.width, mask.height);
    mctx.globalCompositeOperation = "source-over";

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.filter = "brightness(1.08) saturate(1.22)";
    ctx.drawImage(mask, 0, 0);
    ctx.filter = "none";
    ctx.restore();
  };

  /**
   * Mouse hover on the finished portrait: the word under the cursor is
   * highlighted in place — a dark glowing pill with a marigold ring,
   * and an enlarged bright-ivory copy of the same phrase drawn over
   * its own cell (scaled about the cell centre, so every script —
   * including RTL — stays exactly where it belongs).
   */
  const drawHoverHighlight = (ctx: CanvasRenderingContext2D) => {
    const cell = hoverRef.current;
    if (!cell || progressRef.current < COMPLETE_MS) return;
    const SCALE = sizeRef.current.w < 430 ? 4.4 : 3.7;
    const cx = cell.x + cell.w / 2;
    const cy = cell.y + cell.h / 2;
    const bw = cell.w * SCALE + 30;
    const bh = cell.h * SCALE + 18;
    const bx = clamp(cx - bw / 2, 2, Math.max(2, MOSAIC_W - bw - 2));
    const by = clamp(cy - bh / 2, 2, Math.max(2, MOSAIC_H - bh - 2));
    const r = Math.min(bh / 2, 28);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(bx + r, by);
    ctx.lineTo(bx + bw - r, by);
    ctx.arcTo(bx + bw, by, bx + bw, by + bh, r);
    ctx.lineTo(bx + bw, by + bh - r);
    ctx.arcTo(bx + bw, by + bh, bx + bw - r, by + bh, r);
    ctx.lineTo(bx + r, by + bh);
    ctx.arcTo(bx, by + bh, bx, by + bh - r, r);
    ctx.lineTo(bx, by + r);
    ctx.arcTo(bx, by, bx + r, by, r);
    ctx.closePath();
    ctx.shadowColor = "rgba(233,180,91,0.9)";
    ctx.shadowBlur = 22;
    ctx.fillStyle = "rgba(23,13,6,0.92)";
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#E9B45B";
    ctx.stroke();
    ctx.translate(cx, cy);
    ctx.scale(SCALE, SCALE);
    ctx.translate(-cx, -cy);
    ctx.shadowColor = "rgba(255,205,120,0.95)";
    ctx.shadowBlur = 10;
    const highlighted: MosaicCell = {
      ...cell,
      segments: cell.segments.map((seg) => ({ ...seg, color: "#FFF3DC" })),
    };
    drawCell(ctx, highlighted, cell.x, cell.y, 1);
    ctx.restore();
  };

  const drawGlShader = (): boolean => {
    const state = glStateRef.current;
    const glCanvas = glCanvasRef.current;
    if (!state || !glCanvas || !state.hasSepia) return false;
    const { w, h } = sizeRef.current;
    if (w < 10) return false;
    const displayH = h > 10 ? h : w * (MOSAIC_H / MOSAIC_W);
    const targetScale = Math.max(2.5, window.devicePixelRatio || 1);
    const gw = Math.round(w * targetScale);
    const gh = Math.round(w * (MOSAIC_H / MOSAIC_W) * targetScale);
    if (glCanvas.width !== gw || glCanvas.height !== gh) {
      glCanvas.width = gw;
      glCanvas.height = gh;
    }

    const { gl } = state;
    gl.viewport(0, 0, gw, gh);
    gl.useProgram(state.program);

    const view = clampView(viewCurRef.current);
    const srcW = 1 / view.zoom;
    const srcH = 1 / view.zoom;
    const srcX = clamp(view.cx - srcW / 2, 0, 1 - srcW);
    const srcY = clamp(view.cy - srcH / 2, 0, 1 - srcH);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, state.sepiaTex);
    gl.uniform1i(state.uSepiaTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, state.hasColour ? state.colourTex : state.sepiaTex);
    gl.uniform1i(state.uColourTex, 1);

    gl.uniform2f(state.uTexSize, MOSAIC_W, MOSAIC_H);
    gl.uniform2f(state.uScreenSize, w, displayH);
    gl.uniform2f(state.uSrcOffset, srcX, srcY);
    gl.uniform2f(state.uSrcSize, srcW, srcH);
    gl.uniform2f(state.uPointer, pointerCurRef.current.x, pointerCurRef.current.y);
    gl.uniform1f(state.uHoldAmount, clamp(colourAlphaRef.current, 0, 1));
    gl.uniform1f(state.uTime, prefersReducedMotion() ? 0 : waveTimeRef.current);
    gl.uniform1f(state.uHasColour, state.hasColour ? 1 : 0);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return true;
  };

  /**
   * While holding: draw only the sentences near the pointer individually
   * so each moves as one unit with seeded phase, speed, amplitude, and
   * alternating row direction — both sepia & colour layers at the same offset.
   */
  const drawHoldSentences = () => {
    const holdCanvas = holdCanvasRef.current;
    if (!holdCanvas) return;
    const { w, h } = sizeRef.current;
    if (w < 10) return;
    const targetScale = Math.max(2.5, window.devicePixelRatio || 1);
    const hw = Math.round(w * targetScale);
    const hh = Math.round(w * (MOSAIC_H / MOSAIC_W) * targetScale);
    if (holdCanvas.width !== hw || holdCanvas.height !== hh) {
      holdCanvas.width = hw;
      holdCanvas.height = hh;
    }
    const ctx = holdCanvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, hw, hh);

    const holdAmount = clamp(colourAlphaRef.current, 0, 1);
    if (holdAmount <= 0.005 || progressRef.current < COMPLETE_MS) return;

    const displayH = h > 10 ? h : w * (MOSAIC_H / MOSAIC_W);
    const view = clampView(viewCurRef.current);
    const srcW = MOSAIC_W / view.zoom;
    const srcH = MOSAIC_H / view.zoom;
    const srcX = clamp(view.cx * MOSAIC_W - srcW / 2, 0, MOSAIC_W - srcW);
    const srcY = clamp(view.cy * MOSAIC_H - srcH / 2, 0, MOSAIC_H - srcH);
    const screenScale = (w / MOSAIC_W) * view.zoom;
    const canvasScale = (hw / MOSAIC_W) * view.zoom;

    const pxScreen = pointerCurRef.current.x * w;
    const pyScreen = pointerCurRef.current.y * displayH;
    const radius = Math.max(w * 0.18, 76);
    const maxDist = radius * 1.18;
    const t = prefersReducedMotion() ? 0 : waveTimeRef.current;

    // 1. Draw the matching region of the pre-blurred/brightened photo (no per-frame
    //    CPU blur filter, so zoom-in & zoom-out stay locked at 60+ fps).
    const photoSrc = photoRef.current ?? colourArtworkRef.current ?? artworkRef.current;
    if (photoSrc) {
      if (!photoBlurRef.current || photoBlurRef.current.src !== photoSrc) {
        const blurred = document.createElement("canvas");
        blurred.width = MOSAIC_W / 2;
        blurred.height = MOSAIC_H / 2;
        const bctx = blurred.getContext("2d");
        if (bctx) {
          bctx.filter = "blur(4px) brightness(1.12) saturate(1.08)";
          bctx.drawImage(photoSrc, 0, 0, blurred.width, blurred.height);
          bctx.filter = "none";
        }
        photoBlurRef.current = { src: photoSrc, canvas: blurred };
      }

      if (!colourMaskRef.current) colourMaskRef.current = document.createElement("canvas");
      const mask = colourMaskRef.current;
      if (mask.width !== hw || mask.height !== hh) {
        mask.width = hw;
        mask.height = hh;
      }
      const mctx = mask.getContext("2d");
      if (mctx) {
        mctx.setTransform(1, 0, 0, 1, 0, 0);
        mctx.globalCompositeOperation = "source-over";
        mctx.clearRect(0, 0, hw, hh);
        mctx.setTransform(canvasScale, 0, 0, canvasScale, -srcX * canvasScale, -srcY * canvasScale);
        mctx.drawImage(photoBlurRef.current.canvas, 0, 0, MOSAIC_W, MOSAIC_H);

        const pxCanvas = pointerCurRef.current.x * hw;
        const pyCanvas = pointerCurRef.current.y * hh;
        const radiusCanvas = Math.max(hw * 0.18, (76 / w) * hw);
        mctx.setTransform(1, 0, 0, 1, 0, 0);
        mctx.globalCompositeOperation = "destination-in";
        const grad = mctx.createRadialGradient(
          pxCanvas,
          pyCanvas,
          0,
          pxCanvas,
          pyCanvas,
          radiusCanvas
        );
        grad.addColorStop(0, "rgba(0,0,0,1)");
        grad.addColorStop(0.65, "rgba(0,0,0,1)");
        grad.addColorStop(1, "rgba(0,0,0,0)");
        mctx.fillStyle = grad;
        mctx.fillRect(0, 0, hw, hh);
        mctx.globalCompositeOperation = "source-over";

        ctx.globalAlpha = holdAmount;
        ctx.drawImage(mask, 0, 0);
        ctx.globalAlpha = 1;
      }
    }

    // 2. Draw the moving sentences on top with a fast 1px dark shadow (no shadowBlur).
    ctx.save();
    ctx.setTransform(canvasScale, 0, 0, canvasScale, -srcX * canvasScale, -srcY * canvasScale);
    ctx.textBaseline = "alphabetic";

    const cellsList = cellsRef.current;
    for (let i = 0; i < cellsList.length; i++) {
      const cell = cellsList[i];
      const cellCx = cell.x + cell.w / 2;
      const cellCy = cell.y + cell.h / 2;
      const sx = (cellCx - srcX) * screenScale;
      const sy = (cellCy - srcY) * screenScale;
      const d = Math.hypot(sx - pxScreen, sy - pyScreen);
      if (d > maxDist) continue;

      const falloff = 1 - smoothstep(0, radius, d);
      const id = cell.sentenceId ?? i;
      const phase = hashId(id * 1.13 + 0.5) * Math.PI * 2;
      const speed = 0.6 + hashId(id * 2.37 + 1.1) * 1.2;
      const amplitude = 3.0 + hashId(id * 3.71 + 2.3) * 5.0;
      const rowParity =
        (cell.row ?? Math.round(cell.y / Math.max(1, cell.h))) % 2 === 0 ? 1 : -1;
      const dirX = hashId(id * 4.91 + 3.7) < 0.78 ? rowParity : -rowParity;

      const ox =
        (dirX * Math.sin(t * speed + phase) * amplitude * falloff * holdAmount) /
        screenScale;
      const oy =
        (Math.cos(t * speed * 0.8 + phase) * 1.5 * falloff * holdAmount) /
        screenScale;

      const edgeFade = 1 - smoothstep(radius * 0.65, radius * 1.05, d);
      const unitAlpha = holdAmount * edgeFade;
      if (unitAlpha <= 0.005) continue;

      const glow = smoothstep(radius, radius * 0.11, d);
      const drawX = cell.x + ox;
      const baseline = cell.y + oy + cell.h * 0.78;

      ctx.font = `700 ${cell.fontSize}px "${cell.family}", "Noto Sans", sans-serif`;
      (ctx as CanvasRenderingContext2D & { direction: string }).direction = cell.dir;
      ctx.textAlign = cell.dir === "rtl" ? "right" : "left";

      // Thin crisp dark shadow (10x faster than canvas shadowBlur)
      ctx.globalAlpha = unitAlpha * 0.72;
      ctx.fillStyle = "#120A05";
      for (const seg of cell.segments) {
        ctx.fillText(seg.text, drawX + seg.dx, baseline + 1.2);
      }

      // Sepia version at (ox, oy)
      const sepiaAlpha = unitAlpha * (1 - glow);
      if (sepiaAlpha > 0.01) {
        ctx.globalAlpha = sepiaAlpha;
        for (const seg of cell.segments) {
          ctx.fillStyle = seg.color;
          ctx.fillText(seg.text, drawX + seg.dx, baseline);
        }
      }

      // Brightened colour version at the exact same (ox, oy)
      const colourAlpha = unitAlpha * glow;
      if (colourAlpha > 0.01) {
        ctx.globalAlpha = colourAlpha;
        for (const seg of cell.segments) {
          ctx.fillStyle = seg.colour ?? cell.colour ?? seg.color;
          ctx.fillText(seg.text, drawX + seg.dx, baseline);
        }
      }
    }
    ctx.restore();
  };

  const drawCurrent = () => {
    if (progressRef.current >= COMPLETE_MS && drawGlShader()) {
      drawHoldSentences();
      return;
    }
    drawHoldSentences();
    if (progressRef.current >= TOTAL_MS) {
      const ctx = setup();
      if (ctx) drawFinalInto(ctx);
    } else {
      drawFrame(progressRef.current);
    }
    if (colourAlphaRef.current > 0.005 && progressRef.current >= REVEAL_MS) {
      drawColourCircle(colourAlphaRef.current);
    }
  };

  /* ---- view (press-and-hold zoom) ------------------------------------ */
  const viewSettled = () => {
    const a = viewCurRef.current;
    const b = viewTarRef.current;
    const v = viewVelRef.current;
    const targetColour =
      holdingIdRef.current != null && progressRef.current >= REVEAL_MS ? 1 : 0;
    const pt = pointerRatioRef.current;
    const ptSettled =
      !pt ||
      (Math.abs(pointerCurRef.current.x - pt.x) < 0.0008 &&
        Math.abs(pointerCurRef.current.y - pt.y) < 0.0008);
    return (
      ptSettled &&
      Math.abs(a.zoom - b.zoom) < 0.0008 &&
      Math.abs(a.cx - b.cx) < 0.0008 &&
      Math.abs(a.cy - b.cy) < 0.0008 &&
      Math.abs(colourAlphaRef.current - targetColour) < 0.006 &&
      Math.abs(v.logZoom) < 0.002 &&
      Math.abs(v.cx) < 0.002 &&
      Math.abs(v.cy) < 0.002 &&
      Math.abs(v.colour) < 0.002
    );
  };

  /**
   * Critically damped spring step (C¹ continuous — no sudden velocity jump
   * when transitioning from zoom-in to zoom-out or vice versa).
   */
  const springStep = (cur: number, tar: number, vel: number, omega: number, dt: number): [number, number] => {
    const diff = cur - tar;
    const exp = Math.exp(-omega * dt);
    const temp = (vel + omega * diff) * dt;
    const nextVel = (vel - omega * temp) * exp;
    const nextCur = tar + (diff + temp) * exp;
    return [nextCur, nextVel];
  };

  const updateView = (dtMs: number) => {
    if (dtMs <= 0) return;
    const dtSec = Math.min(dtMs, 50) / 1000;
    const targetColour =
      holdingIdRef.current != null && progressRef.current >= REVEAL_MS ? 1 : 0;
    const pt = pointerRatioRef.current;
    if (prefersReducedMotion()) {
      viewCurRef.current = clampView(viewTarRef.current);
      colourAlphaRef.current = targetColour;
      viewVelRef.current = { logZoom: 0, cx: 0, cy: 0, colour: 0 };
      if (pt) pointerCurRef.current = { x: pt.x, y: pt.y };
      return;
    }

    const cur = viewCurRef.current;
    const tar = viewTarRef.current;
    const vel = viewVelRef.current;

    // Responsive pan & spotlight on touch; smooth ease back on release.
    const isHolding = holdingIdRef.current != null && progressRef.current >= REVEAL_MS;
    const omegaZoom = isHolding ? 9.5 : 6.5;
    const omegaPan = isHolding ? 15.0 : 7.5;
    const omegaColour = isHolding ? 12.0 : 7.0;

    const [nextLogZoom, nextZoomVel] = springStep(
      Math.log(Math.max(1, cur.zoom)),
      Math.log(Math.max(1, tar.zoom)),
      vel.logZoom,
      omegaZoom,
      dtSec
    );
    const [nextCx, nextCxVel] = springStep(cur.cx, tar.cx, vel.cx, omegaPan, dtSec);
    const [nextCy, nextCyVel] = springStep(cur.cy, tar.cy, vel.cy, omegaPan, dtSec);
    const [nextCol, nextColVel] = springStep(
      colourAlphaRef.current,
      targetColour,
      vel.colour,
      omegaColour,
      dtSec
    );

    vel.logZoom = nextZoomVel;
    vel.cx = nextCxVel;
    vel.cy = nextCyVel;
    vel.colour = nextColVel;

    cur.zoom = Math.exp(nextLogZoom);
    cur.cx = nextCx;
    cur.cy = nextCy;
    colourAlphaRef.current = clamp(nextCol, 0, 1);

    if (pt) {
      pointerCurRef.current.x = pt.x;
      pointerCurRef.current.y = pt.y;
    }
    viewCurRef.current = clampView(cur);
    if (viewSettled()) {
      viewCurRef.current = clampView(viewTarRef.current);
      colourAlphaRef.current = targetColour;
      viewVelRef.current = { logZoom: 0, cx: 0, cy: 0, colour: 0 };
      if (pt) pointerCurRef.current = { x: pt.x, y: pt.y };
    }
  };

  /* ---- rAF loop (plays timeline, zoom easing, and gentle wave) ------- */
  const tick = (now: number) => {
    rafRef.current = null;
    const dt = now - lastTickRef.current;
    lastTickRef.current = now;
    waveTimeRef.current += Math.min(Math.max(dt, 0), 50) / 1000;

    if (startRef.current != null) {
      // Accumulate capped frame dt: a long layer-building task pauses
      // the show briefly rather than skipping whole beats.
      progressRef.current = clamp(
        progressRef.current + Math.min(Math.max(dt, 0), 100),
        0,
        TOTAL_MS
      );
    }
    updateView(dt);
    drawCurrent();

    const st = uiStageFor(progressRef.current);
    if (st !== stageRef.current) {
      stageRef.current = st;
      setStageUi(st);
    }
    const fin = progressRef.current >= COMPLETE_MS;
    if (fin !== finalRef.current) {
      finalRef.current = fin;
      setIsFinal(fin);
    }

    const holding = holdingIdRef.current != null && progressRef.current >= REVEAL_MS;
    const playing = startRef.current != null && progressRef.current < TOTAL_MS;
    const ambientWave = fin && !prefersReducedMotion();
    if (playing || !viewSettled() || ambientWave || holding) {
      rafRef.current = requestAnimationFrame(tick);
    } else {
      startRef.current = null;
    }
  };

  const requestLoop = () => {
    if (rafRef.current == null) {
      lastTickRef.current = performance.now();
      rafRef.current = requestAnimationFrame(tick);
    }
  };

  const stopLoop = () => {
    if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    startRef.current = null;
  };

  /* ---- measure wrapper ---------------------------------------------- */
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 10) setSize({ w: rect.width, h: rect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (rafRef.current == null) drawCurrent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size]);

  /* ---- WebGL per-pixel shimmer & spotlight shader -------------------- */
  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    if (!glCanvas) return;
    const gl = glCanvas.getContext("webgl", { alpha: false, antialias: false });
    if (!gl) return;

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        gl.deleteShader(s);
        return null;
      }
      return s;
    };
    const vs = compile(gl.VERTEX_SHADER, MOSAIC_VERT);
    const fs = compile(gl.FRAGMENT_SHADER, MOSAIC_FRAG);
    if (!vs || !fs) return;
    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return;
    }

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const makeTex = () => {
      const tex = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return tex;
    };

    const sepiaTex = makeTex();
    const colourTex = makeTex();

    glStateRef.current = {
      gl,
      program,
      sepiaTex,
      colourTex,
      hasSepia: false,
      hasColour: false,
      uSepiaTex: gl.getUniformLocation(program, "uSepiaTex"),
      uColourTex: gl.getUniformLocation(program, "uColourTex"),
      uTexSize: gl.getUniformLocation(program, "uTexSize"),
      uScreenSize: gl.getUniformLocation(program, "uScreenSize"),
      uSrcOffset: gl.getUniformLocation(program, "uSrcOffset"),
      uSrcSize: gl.getUniformLocation(program, "uSrcSize"),
      uPointer: gl.getUniformLocation(program, "uPointer"),
      uHoldAmount: gl.getUniformLocation(program, "uHoldAmount"),
      uTime: gl.getUniformLocation(program, "uTime"),
      uHasColour: gl.getUniformLocation(program, "uHasColour"),
    };

    return () => {
      glStateRef.current = null;
      gl.deleteTexture(sepiaTex);
      gl.deleteTexture(colourTex);
      gl.deleteBuffer(buf);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  useEffect(() => {
    const state = glStateRef.current;
    const src = ensureFinalSource();
    if (!state || !src) return;
    const { gl } = state;
    gl.bindTexture(gl.TEXTURE_2D, state.sepiaTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src as TexImageSource);
    state.hasSepia = true;
    if (rafRef.current == null) drawCurrent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artwork, cells]);

  useEffect(() => {
    const state = glStateRef.current;
    if (!state) return;
    if (!colourArtwork) {
      state.hasColour = false;
      return;
    }
    const { gl } = state;
    gl.bindTexture(gl.TEXTURE_2D, state.colourTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, colourArtwork as TexImageSource);
    state.hasColour = true;
    if (rafRef.current == null) drawCurrent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colourArtwork]);

  useEffect(() => {
    return () => {
      if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
    };
  }, []);

  /* ---- build pre-rendered layers staggered across frames -------------- */
  useEffect(() => {
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const schedule = (fn: () => void, delayMs: number) => {
      timers.push(
        setTimeout(() => {
          if (!cancelled) fn();
        }, delayMs)
      );
    };

    schedule(() => {
      haloRef.current = buildHaloLayer();
      schedule(() => {
        const built = buildWarmWall(cellsRef.current);
        wallRef.current = built.canvas;
        bandsRef.current = built.bands;
        schedule(() => {
          const src = ensureFinalSource();
          if (src) underlayRef.current = buildUnderlay(src);
          if (rafRef.current == null) drawCurrent();
        }, 60);
      }, 60);
    }, 180);

    return () => {
      cancelled = true;
      for (const t of timers) clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cells]);

  useEffect(() => {
    if (!artwork) return;
    underlayRef.current = buildUnderlay(artwork);
    drawCurrent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artwork]);

  useEffect(() => {
    drawCurrent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colourArtwork]);

  /* ---- timeline driver ------------------------------------------------ */
  useEffect(() => {
    viewCurRef.current = { zoom: 1, cx: 0.5, cy: 0.5 };
    viewTarRef.current = { zoom: 1, cx: 0.5, cy: 0.5 };
    viewVelRef.current = { logZoom: 0, cx: 0, cy: 0, colour: 0 };
    wheelViewRef.current = { zoom: 1, cx: 0.5, cy: 0.5 };
    setWheelZoomUi(1);
    holdingIdRef.current = null;
    hoverRef.current = null;
    downInfoRef.current = null;
    colourAlphaRef.current = 0;
    pointerRatioRef.current = null;
    pointerCurRef.current = { x: 0.5, y: 0.5 };
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
      hoverTimeoutRef.current = null;
    }
    setHolding(false);
    setLabelInfo(null);
    setHoverInfo(null);
    progressRef.current = 0;
    stageRef.current = 1;
    finalRef.current = false;
    setStageUi(1);
    setIsFinal(false);

    if (!autoPlay || prefersReducedMotion()) {
      progressRef.current = TOTAL_MS;
      stageRef.current = 3;
      finalRef.current = true;
      setStageUi(3);
      setIsFinal(true);
      startRef.current = null;
      drawCurrent();
      return;
    }

    startRef.current = performance.now();
    requestLoop();
    return () => stopLoop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cells, replayKey, internalReplay, autoPlay]);

  /* ---- press-and-hold 3× zoom + colour circle + language label -------- */
  const focusFromEvent = (e: React.PointerEvent<HTMLDivElement>): ViewState => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return { zoom: HOLD_ZOOM, cx: 0.5, cy: 0.5 };
    const xRatio = (e.clientX - rect.left) / rect.width;
    const yRatio = (e.clientY - rect.top) / rect.height;
    // Touch: centre the zoom a little above the fingertip so the words
    // being read aren't hidden under it. Mouse: exactly at the pointer.
    const yOffset = e.pointerType === "mouse" ? 0 : Math.min(72, rect.height * 0.16) / rect.height;
    const half = 0.5 / HOLD_ZOOM;
    return {
      zoom: HOLD_ZOOM,
      cx: clamp(xRatio, half, 1 - half),
      cy: clamp(yRatio - yOffset, half, 1 - half),
    };
  };

  const updateLabel = (focus: ViewState) => {
    const cell = findCellAt(cellsRef.current, focus.cx * MOSAIC_W, focus.cy * MOSAIC_H);
    setLabelInfo(cell ? { x: focus.cx, y: focus.cy, text: cell.lang } : null);
  };

  /* ---- mouse hover highlight ------------------------------------------ */
  const setHoverCell = (cell: MosaicCell | null) => {
    if (cell && hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
      hoverTimeoutRef.current = null;
    }
    if (hoverRef.current === cell) return;
    hoverRef.current = cell;
    setHoverInfo(
      cell
        ? {
            x: clamp((cell.x + cell.w / 2) / MOSAIC_W, 0, 1),
            y: clamp((cell.y + cell.h / 2) / MOSAIC_H, 0, 1),
            text: `${cell.text} \u2022 ${cell.lang}`,
          }
        : null
    );
    // While the animation/zoom loop is running it redraws every frame
    // (highlight included); only draw right away when it has stopped.
    if (rafRef.current == null) drawCurrent();
  };

  const updateHoverFromEvent = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const xRatio = (e.clientX - rect.left) / rect.width;
    const yRatio = (e.clientY - rect.top) / rect.height;
    // Pointer position in final-canvas coordinates, honouring the
    // current view (plain hover is at zoom 1, but stay correct anyway).
    const view = clampView(viewCurRef.current);
    const srcW = MOSAIC_W / view.zoom;
    const srcH = MOSAIC_H / view.zoom;
    const srcX = clamp(view.cx * MOSAIC_W - srcW / 2, 0, MOSAIC_W - srcW);
    const srcY = clamp(view.cy * MOSAIC_H - srcH / 2, 0, MOSAIC_H - srcH);
    setHoverCell(
      findCellAt(cellsRef.current, srcX + xRatio * srcW, srcY + yRatio * srcH)
    );
  };

  const applyTargetView = () => {
    if (prefersReducedMotion()) {
      viewCurRef.current = clampView(viewTarRef.current);
      drawCurrent();
    } else {
      requestLoop();
    }
  };

  /* ---- zoom in: wheel / double-click / buttons (1x-3x) ----------------- */
  const setWheelView = (v: ViewState) => {
    if (holdingIdRef.current != null) return; // press-and-hold owns the view
    const c = clampView(v);
    wheelViewRef.current = c;
    viewTarRef.current = c;
    setWheelZoomUi(c.zoom);
    if (prefersReducedMotion()) {
      viewCurRef.current = c;
      drawCurrent();
    } else {
      requestLoop();
    }
  };

  /** Zoom to `zoom` keeping the mosaic point under (xRatio,yRatio) put. */
  const zoomAtPoint = (xRatio: number, yRatio: number, zoom: number) => {
    const base = wheelViewRef.current;
    const srcW = MOSAIC_W / base.zoom;
    const srcH = MOSAIC_H / base.zoom;
    const srcX = clamp(base.cx * MOSAIC_W - srcW / 2, 0, MOSAIC_W - srcW);
    const srcY = clamp(base.cy * MOSAIC_H - srcH / 2, 0, MOSAIC_H - srcH);
    const mx = srcX + xRatio * srcW;
    const my = srcY + yRatio * srcH;
    setWheelView({
      zoom,
      cx: mx / MOSAIC_W - (xRatio - 0.5) / zoom,
      cy: my / MOSAIC_H - (yRatio - 0.5) / zoom,
    });
  };

  // Native non-passive wheel: zoom toward the cursor, but let the page
  // scroll when already at 1x scrolling out (or 3x scrolling in).
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (holdingIdRef.current != null) return;
      const base = wheelViewRef.current;
      const goingIn = e.deltaY < 0;
      if ((goingIn && base.zoom >= 3) || (!goingIn && base.zoom <= 1)) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width) return;
      e.preventDefault();
      const zoom = clamp(base.zoom * Math.exp(-e.deltaY * 0.0012), 1, 3);
      zoomAtPoint((e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height, zoom);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
    // zoomAtPoint/setWheelView act only through refs + stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updatePointerEffect = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const xRatio = clamp((e.clientX - rect.left) / rect.width, 0, 1);
    const yOffset = e.pointerType === "mouse" ? 0 : Math.min(72, rect.height * 0.16) / rect.height;
    const yRatio = clamp((e.clientY - rect.top) / rect.height - yOffset, 0, 1);
    pointerRatioRef.current = { x: xRatio, y: yRatio };
    pointerCurRef.current = { x: xRatio, y: yRatio };

    const view = clampView(viewCurRef.current);
    const srcW = MOSAIC_W / view.zoom;
    const srcH = MOSAIC_H / view.zoom;
    const srcX = clamp(view.cx * MOSAIC_W - srcW / 2, 0, MOSAIC_W - srcW);
    const srcY = clamp(view.cy * MOSAIC_H - srcH / 2, 0, MOSAIC_H - srcH);
    const cell = findCellAt(cellsRef.current, srcX + xRatio * srcW, srcY + yRatio * srcH);
    setLabelInfo(cell ? { x: xRatio, y: yRatio, text: `${cell.text} • ${cell.lang}` } : null);
  };

  const endHold = (pointerId: number, e?: React.PointerEvent<HTMLDivElement>) => {
    if (holdingIdRef.current !== pointerId) return;
    const down = downInfoRef.current;
    downInfoRef.current = null;
    holdingIdRef.current = null;
    setHolding(false);
    setLabelInfo(null);
    viewTarRef.current = clampView(wheelViewRef.current);
    applyTargetView();
    if (!e) {
      setHoverCell(null);
      return;
    }
    if (e.pointerType === "mouse" || e.pointerType === "pen") {
      setHoverCell(null);
      // A plain click (quick, no drag) toggles a persistent 3x zoom
      // centred on the clicked word; clicking again resets to 1x.
      const quickClick =
        !!down &&
        performance.now() - down.time < 300 &&
        Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6;
      if (quickClick) {
        const rect = wrapRef.current?.getBoundingClientRect();
        if (rect && rect.width > 0) {
          if (wheelViewRef.current.zoom > 1.15) {
            setWheelView({ zoom: 1, cx: 0.5, cy: 0.5 });
          } else {
            zoomAtPoint(
              (e.clientX - rect.left) / rect.width,
              (e.clientY - rect.top) / rect.height,
              3
            );
          }
        }
      }
      return;
    }
    // Touch/pen lift: a quick tap (no drag) leaves the tapped word
    // highlighted for a few seconds; a longer hold/drag just ends.
    const quickTap =
      !!down &&
      performance.now() - down.time < 400 &&
      Math.hypot(e.clientX - down.x, e.clientY - down.y) < 24;
    if (quickTap) {
      updateHoverFromEvent(e);
      if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
      hoverTimeoutRef.current = setTimeout(() => {
        hoverTimeoutRef.current = null;
        setHoverCell(null);
      }, 2600);
    } else {
      setHoverCell(null);
    }
  };

  const caption2 = endingCaption !== undefined ? endingCaption : ANIMATION_CAPTIONS.caption2;

  return (
    <div
      ref={wrapRef}
      role="img"
      aria-label={label}
      className="relative aspect-[3/4] w-full touch-none select-none overflow-hidden bg-transparent [-webkit-touch-callout:none]"
      style={{ cursor: hoverInfo && isFinal ? "pointer" : undefined }}
      onPointerDown={(e) => {
        if (e.button !== undefined && e.button !== 0) return;
        try {
          wrapRef.current?.setPointerCapture?.(e.pointerId);
        } catch {
          /* pointer already released */
        }
        holdingIdRef.current = e.pointerId;
        downInfoRef.current = {
          pointerId: e.pointerId,
          time: performance.now(),
          x: e.clientX,
          y: e.clientY,
        };
        setHolding(true);
        updatePointerEffect(e);
        if (pointerRatioRef.current) {
          pointerCurRef.current = { ...pointerRatioRef.current };
        }
        const focus = focusFromEvent(e);
        viewTarRef.current = focus;
        applyTargetView();
      }}
      onPointerMove={(e) => {
        if (holdingIdRef.current === e.pointerId) {
          updatePointerEffect(e);
          const focus = focusFromEvent(e);
          viewTarRef.current = focus;
          applyTargetView();
          return;
        }
        // Only highlight/label words while touching and holding.
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse" || e.pointerType === "pen") {
          setHoverCell(null);
        }
      }}
      onPointerUp={(e) => endHold(e.pointerId, e)}
      onPointerCancel={(e) => endHold(e.pointerId, e)}
      onLostPointerCapture={(e) => endHold(e.pointerId, e)}
      onContextMenu={(e) => e.preventDefault()}
      onDoubleClick={(e) => {
        if ((e.target as Element).closest?.("button")) return;
        const rect = wrapRef.current?.getBoundingClientRect();
        if (!rect || rect.width === 0) return;
        if (wheelViewRef.current.zoom > 1.15) {
          setWheelView({ zoom: 1, cx: 0.5, cy: 0.5 });
        } else {
          zoomAtPoint(
            (e.clientX - rect.left) / rect.width,
            (e.clientY - rect.top) / rect.height,
            3
          );
        }
      }}
    >
      <canvas
        ref={canvasRef}
        className={`absolute inset-0 h-full w-full ${
          isFinal && glStateRef.current?.hasSepia ? "pointer-events-none opacity-0" : "opacity-100"
        }`}
        style={
          holding
            ? undefined
            : {
                maskImage:
                  "linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.88) 14%, #000 28%, #000 72%, rgba(0,0,0,0.88) 86%, transparent 100%), linear-gradient(180deg, transparent 0%, #000 10%, #000 90%, transparent 100%)",
                WebkitMaskImage:
                  "linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.88) 14%, #000 28%, #000 72%, rgba(0,0,0,0.88) 86%, transparent 100%), linear-gradient(180deg, transparent 0%, #000 10%, #000 90%, transparent 100%)",
                maskComposite: "intersect",
                WebkitMaskComposite: "source-in",
              }
        }
        aria-hidden="true"
      />
      <canvas
        ref={glCanvasRef}
        className={`absolute inset-0 h-full w-full ${
          isFinal ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        aria-hidden="true"
      />
      <canvas
        ref={holdCanvasRef}
        className={`pointer-events-none absolute inset-0 h-full w-full ${
          isFinal ? "opacity-100" : "opacity-0"
        }`}
        aria-hidden="true"
      />

      {/* Very soft edge glaze so the bright portrait melts into the wide word-wall */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ease-out ${
          holding ? "opacity-0" : "opacity-100"
        }`}
        style={{
          background:
            "radial-gradient(ellipse 64% 80% at 50% 50%, transparent 56%, rgba(18,10,5,0.48) 88%, rgba(18,10,5,0.72) 100%)",
        }}
      />

      {/* Top floating italic serif captions (crossfaded cleanly; fade away on hold) */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-5 z-20 px-6 text-center transition-all duration-700 ease-out sm:top-6 ${
          stageUi === 2 && !holding ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0"
        }`}
        aria-hidden="true"
      >
        <p
          className="whitespace-pre-line font-serif text-[clamp(1.1rem,3.6vw,1.65rem)] italic leading-snug tracking-[0.01em] text-cream"
          style={{ textShadow: "0 2px 18px rgba(0,0,0,0.85), 0 0 32px rgba(29,17,8,0.75)" }}
        >
          {ANIMATION_CAPTIONS.caption1}
        </p>
      </div>
      <div
        className={`pointer-events-none absolute inset-x-0 top-5 z-20 px-6 text-center transition-all duration-500 ease-out sm:top-6 ${
          stageUi === 3 && !holding ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0"
        }`}
        aria-hidden="true"
      >
        <p
          className="whitespace-pre-line font-serif text-[clamp(1.15rem,3.8vw,1.7rem)] italic leading-snug tracking-[0.01em] text-cream"
          style={{ textShadow: "0 2px 18px rgba(0,0,0,0.85), 0 0 32px rgba(29,17,8,0.75)" }}
        >
          {caption2}
        </p>
      </div>

      {stageUi === 3 && !holding && (
        <div
          className="stage-fade-in pointer-events-none absolute bottom-3.5 left-1/2 z-20 max-w-[94%] -translate-x-1/2 whitespace-nowrap rounded-full bg-black/60 px-3.5 py-1.5 text-[11px] font-semibold text-cream ring-1 ring-white/15 backdrop-blur-sm transition-opacity duration-300"
          role="status"
        >
          Touch and hold the photo
        </div>
      )}

      {holding && labelInfo && (
        <div
          className="stage-pop-in pointer-events-none absolute z-30 max-w-[min(280px,82vw)] -translate-x-1/2 rounded-full bg-black/75 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-white shadow-lift ring-1 ring-white/35 backdrop-blur-sm transition-[left,top] duration-75 ease-out sm:px-4 sm:text-[13px]"
          style={{
            left: `clamp(88px, ${labelInfo.x * 100}%, calc(100% - 88px))`,
            top: `${labelInfo.y * 100}%`,
            transform:
              labelInfo.y * size.h < 90
                ? "translate(-50%, 110%)"
                : "translate(-50%, -185%)",
          }}
          aria-hidden="true"
        >
          <span dir="auto" className="block truncate">
            {labelInfo.text}
          </span>
        </div>
      )}

      {!holding && wheelZoomUi > 1.01 && (
        <div
          className="stage-pop-in pointer-events-none absolute left-3 top-3 z-20 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-bold tracking-wide text-cream ring-1 ring-white/15"
          aria-hidden="true"
        >
          {wheelZoomUi.toFixed(1)}×
        </div>
      )}

      {isFinal && !holding && (
        <button
          type="button"
          aria-label="Replay animation"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setInternalReplay((k) => k + 1)}
          className="stage-pop-in absolute right-3 top-3 z-30 rounded-full bg-cream/90 px-3.5 py-2 text-xs font-bold text-ink shadow-lift backdrop-blur transition duration-150 ease-out hover:bg-cream active:scale-[0.97]"
        >
          ↻ Replay
        </button>
      )}
    </div>
  );
}
