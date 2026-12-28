import { LOVE_LANGUAGES, type LoveLanguage, type TextDir } from "./languages";
import { ensureMosaicFonts } from "./fonts";

export const MOSAIC_W = 1800;
export const MOSAIC_H = 2400;
/** Very dark brown backdrop shared by the stage and both portrait looks. */
export const BACKDROP = "#120A05";
export const PAPER = BACKDROP;

export type ColourMode = "phrase" | "word";

/** "ivory" = warm sepia ramp on dark brown; "colour" = original photo colours. */
export type PortraitLook = "ivory" | "colour";

export interface MosaicSegment {
  text: string;
  /** colour in the selected look */
  color: string;
  /** the photo's original colour for this segment (for the touch reveal) */
  colour?: string;
  /** normally the left edge (ltr) or right edge (rtl) of this segment, rel. to cell x */
  dx: number;
  width: number;
}

export interface MosaicCell {
  sentenceId: number;
  row: number;
  x: number;
  y: number;
  w: number;
  width: number;
  h: number;
  text: string;
  lang: string;
  code: string;
  color: string;
  colour: string;
  fontSize: number;
  family: string;
  dir: TextDir;
  /** 0..1 — when this cell joins the animation */
  delay: number;
  /** scattered start offset (final-canvas px) for the forming animation */
  dx: number;
  dy: number;
  segments: MosaicSegment[];
}

export interface MosaicResult {
  /** finished portrait in the selected look */
  canvas: HTMLCanvasElement;
  /**
   * The same layout rendered in the photo's original colours.
   * In "colour" look this is the same canvas as `canvas`.
   */
  colourCanvas: HTMLCanvasElement;
  cells: MosaicCell[];
  width: number;
  height: number;
  look: PortraitLook;
  photoBlend: number;
  /** Cached layers so adjusting photoBlend is instantaneous without re-layout. */
  colourUnderlay?: HTMLCanvasElement;
  colourMasked?: HTMLCanvasElement;
  ivoryUnderlay?: HTMLCanvasElement;
  ivoryMasked?: HTMLCanvasElement;
}

export interface GenerateOptions {
  fontSize?: number;
  colourMode?: ColourMode;
  look?: PortraitLook;
  /** 0 = pure text on dark backdrop, 1 = strongest real-photo underlay behind the text. */
  photoBlend?: number;
  seed?: number;
  onProgress?: (message: string, fraction: number) => void;
}

export const DEFAULT_PHOTO_BLEND = 0.14;

/* ------------------------------------------------------------------ */
/* small helpers                                                       */
/* ------------------------------------------------------------------ */

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function fontString(size: number, family: string) {
  return `700 ${size}px "${family}", "Noto Sans", sans-serif`;
}

function drawableSize(src: CanvasImageSource) {
  const s = src as unknown as { width: number; height: number };
  return { width: s.width, height: s.height };
}

/** Draw `src` to cover (w,h) centred, the way CSS background-size:cover does. */
export function drawCover(
  ctx: CanvasRenderingContext2D,
  src: CanvasImageSource,
  w: number,
  h: number,
  dx = 0,
  dy = 0
) {
  const { width: sw, height: sh } = drawableSize(src);
  if (!sw || !sh) return;
  const scale = Math.max(w / sw, h / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.drawImage(src, dx + (w - dw) / 2, dy + (h - dh) / 2, dw, dh);
}

function nextFrame() {
  return new Promise<void>((r) => requestAnimationFrame(() => r()));
}

/* ------------------------------------------------------------------ */
/* photo loading (EXIF rotation fixed, size capped for low-end phones) */
/* ------------------------------------------------------------------ */

export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];

export async function loadPhotoFile(file: File): Promise<HTMLCanvasElement> {
  if (!ACCEPTED_TYPES.includes(file.type)) {
    throw new Error("Please choose a JPG, PNG or WebP photo.");
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error("That photo is over 15 MB — please choose a smaller one.");
  }

  let source: CanvasImageSource | null = null;
  let sw = 0;
  let sh = 0;

  // createImageBitmap with imageOrientation honours EXIF rotation,
  // so a sideways phone selfie comes out the right way up.
  try {
    const bitmap = await createImageBitmap(file, {
      imageOrientation: "from-image",
    } as ImageBitmapOptions);
    source = bitmap;
    sw = bitmap.width;
    sh = bitmap.height;
  } catch {
    source = null;
  }

  if (!source) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Could not read that photo."));
        el.src = url;
      });
      source = img;
      sw = img.naturalWidth;
      sh = img.naturalHeight;
    } finally {
      // bitmap path keeps no object URL; the img path has decoded by now.
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
  if (!source || !sw || !sh) throw new Error("Could not read that photo.");

  const maxSide = 2000;
  const scale = Math.min(1, maxSide / Math.max(sw, sh));
  const w = Math.round(sw * scale);
  const h = Math.round(sh * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is not available on this device.");
  ctx.drawImage(source, 0, 0, w, h);
  return canvas;
}

/* ------------------------------------------------------------------ */
/* colour sampling                                                     */
/* ------------------------------------------------------------------ */

interface SampledImage {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

function buildSampledImage(source: CanvasImageSource): SampledImage {
  // Work at 1/3 resolution for fast cell colour metadata.
  const w = 600;
  const h = 800;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas is not available on this device.");
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);
  // Crisp high-contrast polish so brights pop and shadows stay deep.
  try {
    ctx.filter = "contrast(1.22) saturate(1.18) brightness(1.08)";
  } catch {
    /* older browsers simply skip the filter */
  }
  drawCover(ctx, source, w, h);
  try {
    ctx.filter = "none";
  } catch {
    /* noop */
  }
  const img = ctx.getImageData(0, 0, w, h);
  return { data: img.data, width: w, height: h };
}

/**
 * Full-resolution cover-cropped photo used to colour the text glyphs
 * pixel-by-pixel via `source-in`, so eyes, lips, hair strands and fabric
 * folds stay razor-sharp instead of smearing into flat phrase blocks.
 */
function buildFullResPhoto(source: CanvasImageSource): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = MOSAIC_W;
  canvas.height = MOSAIC_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available on this device.");
  ctx.fillStyle = BACKDROP;
  ctx.fillRect(0, 0, MOSAIC_W, MOSAIC_H);
  try {
    ctx.filter = "contrast(1.22) saturate(1.18) brightness(1.08)";
  } catch {
    /* older browsers simply skip the filter */
  }
  drawCover(ctx, source, MOSAIC_W, MOSAIC_H);
  try {
    ctx.filter = "none";
  } catch {
    /* noop */
  }
  return canvas;
}

/** Downscaled copy for the subtle underlay behind the sharp 1800×2400 glyphs. */
function buildHalfLayer(full: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = MOSAIC_W / 2;
  canvas.height = MOSAIC_H / 2;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(full, 0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

/**
 * Average raw RGB of the photo under a final-canvas box (the sampled
 * image already has a contrast/saturation lift so faces read clearly).
 */
function averageRgb(
  sample: SampledImage,
  x: number,
  y: number,
  w: number,
  h: number
): [number, number, number] {
  const sx = sample.width / MOSAIC_W;
  const sy = sample.height / MOSAIC_H;
  const x0 = clamp(Math.floor(x * sx), 0, sample.width - 1);
  const y0 = clamp(Math.floor(y * sy), 0, sample.height - 1);
  const x1 = clamp(Math.ceil((x + w) * sx), x0 + 1, sample.width);
  const y1 = clamp(Math.ceil((y + h) * sy), y0 + 1, sample.height);

  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let yy = y0; yy < y1; yy += 1) {
    const row = yy * sample.width * 4;
    for (let xx = x0; xx < x1; xx += 1) {
      const i = row + xx * 4;
      r += sample.data[i];
      g += sample.data[i + 1];
      b += sample.data[i + 2];
      n += 1;
    }
  }
  if (!n) return [150, 105, 70];
  return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
}

function luminance([r, g, b]: [number, number, number]) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Original photo colour, faithfully preserved without crushing highlights or washing out shadows. */
function originalColour(rgb: [number, number, number]): string {
  let [r, g, b] = rgb;
  const lum = luminance(rgb);
  const sat = 1.08;
  r = clamp(Math.round(lum + (r - lum) * sat), 0, 255);
  g = clamp(Math.round(lum + (g - lum) * sat), 0, 255);
  b = clamp(Math.round(lum + (b - lum) * sat), 0, 255);
  return `rgb(${r},${g},${b})`;
}

/**
 * Warm ivory: a full-range sepia tone curve driven by photo luminance —
 * deep espresso shadows preserve eyes, hair and facial contours, mid-tones
 * glow warm bronze/gold, and bright areas stay luminous ivory.
 */
const SEPIA_STOPS: [number, [number, number, number]][] = [
  [0.0, [30, 18, 10]],
  [0.18, [72, 46, 26]],
  [0.38, [138, 98, 60]],
  [0.58, [198, 158, 108]],
  [0.78, [238, 214, 170]],
  [1.0, [255, 249, 235]],
];

function sepiaRgb(lum: number): [number, number, number] {
  const t = clamp((lum - 8) / 239, 0, 1);
  for (let i = 1; i < SEPIA_STOPS.length; i++) {
    const [p1, c1] = SEPIA_STOPS[i - 1];
    const [p2, c2] = SEPIA_STOPS[i];
    if (t <= p2) {
      const f = (t - p1) / Math.max(0.0001, p2 - p1);
      return [
        Math.round(c1[0] + (c2[0] - c1[0]) * f),
        Math.round(c1[1] + (c2[1] - c1[1]) * f),
        Math.round(c1[2] + (c2[2] - c1[2]) * f),
      ];
    }
  }
  return [255, 249, 235];
}

function sepiaColour(rgb: [number, number, number]): string {
  const [r, g, b] = sepiaRgb(luminance(rgb));
  return `rgb(${r},${g},${b})`;
}

/** Precompute a 256-entry luminance → sepia RGB lookup table for fast full-res mapping. */
const SEPIA_LUT: Uint8Array = (() => {
  const lut = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const [r, g, b] = sepiaRgb(i);
    lut[i * 3] = r;
    lut[i * 3 + 1] = g;
    lut[i * 3 + 2] = b;
  }
  return lut;
})();

function buildSepiaPhoto(colourPhoto: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = colourPhoto.width;
  canvas.height = colourPhoto.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return colourPhoto;
  ctx.drawImage(colourPhoto, 0, 0);
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = Math.min(255, Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]));
    const li = lum * 3;
    d[i] = SEPIA_LUT[li];
    d[i + 1] = SEPIA_LUT[li + 1];
    d[i + 2] = SEPIA_LUT[li + 2];
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Clip `photo` strictly inside the opaque strokes of `mask`. */
function maskPhotoToText(mask: HTMLCanvasElement, photo: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = MOSAIC_W;
  out.height = MOSAIC_H;
  const ctx = out.getContext("2d");
  if (!ctx) return out;
  ctx.drawImage(mask, 0, 0, MOSAIC_W, MOSAIC_H);
  ctx.globalCompositeOperation = "source-in";
  ctx.drawImage(photo, 0, 0, MOSAIC_W, MOSAIC_H);
  ctx.globalCompositeOperation = "source-over";
  return out;
}

/**
 * Composite the final portrait: dark backdrop + subtle real-photo underlay
 * (`photoBlend`) + 100%-sharp pixel-masked text strokes on top.
 */
function compositePortrait(
  underlay: HTMLCanvasElement,
  masked: HTMLCanvasElement,
  photoBlend: number
): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = MOSAIC_W;
  out.height = MOSAIC_H;
  const ctx = out.getContext("2d");
  if (!ctx) return out;
  ctx.fillStyle = BACKDROP;
  ctx.fillRect(0, 0, MOSAIC_W, MOSAIC_H);
  const blend = clamp(photoBlend, 0, 0.85);
  if (blend > 0.001) {
    ctx.globalAlpha = blend;
    ctx.drawImage(underlay, 0, 0, MOSAIC_W, MOSAIC_H);
    ctx.globalAlpha = 1;
  }
  ctx.drawImage(masked, 0, 0, MOSAIC_W, MOSAIC_H);
  return out;
}

/**
 * Instantly re-blend an existing mosaic with a new `photoBlend` value
 * without re-laying out text or re-masking the photo.
 */
export function reblendMosaic(result: MosaicResult, photoBlend: number): MosaicResult {
  const blend = clamp(photoBlend, 0, 0.85);
  if (!result.colourUnderlay || !result.colourMasked) {
    return { ...result, photoBlend: blend };
  }
  const colourCanvas = compositePortrait(result.colourUnderlay, result.colourMasked, blend);
  const canvas =
    result.look === "ivory" && result.ivoryUnderlay && result.ivoryMasked
      ? compositePortrait(result.ivoryUnderlay, result.ivoryMasked, blend)
      : colourCanvas;
  return { ...result, canvas, colourCanvas, photoBlend: blend };
}

function displayColour(rgb: [number, number, number], look: PortraitLook): string {
  return look === "ivory" ? sepiaColour(rgb) : originalColour(rgb);
}

/* ------------------------------------------------------------------ */
/* drawing one cell                                                    */
/* ------------------------------------------------------------------ */

export function drawCell(
  ctx: CanvasRenderingContext2D,
  cell: MosaicCell,
  originX: number,
  originY: number,
  alpha = 1
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = fontString(cell.fontSize, cell.family);
  (ctx as CanvasRenderingContext2D & { direction: string }).direction = cell.dir;
  ctx.textBaseline = "alphabetic";
  const baseline = originY + cell.h * 0.72;
  for (const seg of cell.segments) {
    ctx.fillStyle = seg.color;
    ctx.textAlign = cell.dir === "rtl" ? "right" : "left";
    ctx.fillText(seg.text, originX + seg.dx, baseline);
  }
  ctx.restore();
}

/* ------------------------------------------------------------------ */
/* the generator                                                       */
/* ------------------------------------------------------------------ */

export async function generateMosaic(
  source: CanvasImageSource,
  options: GenerateOptions = {}
): Promise<MosaicResult> {
  const baseFontSize = options.fontSize ?? 11;
  const colourMode = options.colourMode ?? "phrase";
  const look: PortraitLook = options.look ?? "ivory";
  const photoBlend = clamp(options.photoBlend ?? DEFAULT_PHOTO_BLEND, 0, 0.85);
  const rng = mulberry32(options.seed ?? 987654321);
  const onProgress = options.onProgress;

  onProgress?.("Loading 60 languages…", 0.02);
  await ensureMosaicFonts((done, total) =>
    onProgress?.("Loading 60 languages…", 0.02 + (done / Math.max(1, total)) * 0.2)
  );

  onProgress?.("Reading every detail in your photo…", 0.24);
  const sampled = buildSampledImage(source);
  const fullPhoto = buildFullResPhoto(source);
  await nextFrame();

  // Transparent white-text mask drawn once; the full-res photo is then
  // clipped into every single glyph stroke so no facial detail is lost.
  const maskCanvas = document.createElement("canvas");
  maskCanvas.width = MOSAIC_W;
  maskCanvas.height = MOSAIC_H;
  const ctx = maskCanvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available on this device.");
  ctx.fillStyle = "#FFFFFF";
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineJoin = "round";

  // Shuffled deck of the 60 languages, reshuffled as it empties —
  // keeps the mix even across the whole portrait.
  let deck: LoveLanguage[] = [];
  const drawLanguage = (): LoveLanguage => {
    if (deck.length === 0) {
      deck = [...LOVE_LANGUAGES];
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
    }
    return deck.pop() as LoveLanguage;
  };

  // Tight, brick-like high-density packing (~218 rows, ~5,000+ phrases)
  // so every tiny word carries crisp facial detail without blurry gaps.
  const rowH = Math.round(baseFontSize * 1.04);
  const cells: MosaicCell[] = [];
  const totalRows = Math.ceil(MOSAIC_H / rowH);
  const maxPhraseW = 96;
  const gapPad = 2;

  for (let row = 0; row < totalRows; row++) {
    const y = row * rowH;
    let x = -Math.floor(rng() * 24);
    const baseline = y + rowH * 0.8;

    while (x < MOSAIC_W) {
      const lang = drawLanguage();
      const avail = MOSAIC_W - x;
      if (avail < 36) break;

      // Nastaliq glyphs render small, so Urdu gets a bigger nominal size.
      let size =
        baseFontSize *
        (lang.family.includes("Nastaliq") ? 1.48 : 1) *
        (0.965 + rng() * 0.07);

      ctx.font = fontString(size, lang.family);
      (ctx as CanvasRenderingContext2D & { direction: string }).direction = lang.dir;
      let fullW = ctx.measureText(lang.text).width;

      // Too long for the space left? Shrink (within reason) to fit.
      const fitW = Math.min(maxPhraseW, avail - 4);
      if (fullW > fitW) {
        size = Math.max(8.5, size * (fitW / fullW));
        ctx.font = fontString(size, lang.family);
        fullW = ctx.measureText(lang.text).width;
      }
      // Very short phrases (e.g. 我爱你) grow a little so rows stay even.
      if (fullW > 0 && fullW < 44) {
        const grow = Math.min(1.16, 48 / fullW);
        size *= grow;
        ctx.font = fontString(size, lang.family);
        fullW = ctx.measureText(lang.text).width;
      }
      if (fullW > avail - 2) {
        size = Math.max(8, size * ((avail - 4) / fullW));
        ctx.font = fontString(size, lang.family);
        fullW = ctx.measureText(lang.text).width;
      }

      const cellW = Math.min(avail, Math.ceil(fullW + gapPad + rng() * 2));
      const words = colourMode === "word" ? lang.text.split(/\s+/).filter(Boolean) : [lang.text];
      const colourAt = (cx: number, cw: number) => {
        const rgb = averageRgb(sampled, cx, y, Math.max(8, cw), rowH);
        return { main: displayColour(rgb, look), orig: originalColour(rgb) };
      };

      const segments: MosaicSegment[] = [];
      if (lang.dir === "rtl") {
        const widths = words.map((w) => {
          ctx.font = fontString(size, lang.family);
          return ctx.measureText(w).width;
        });
        const spaceW = ctx.measureText(" ").width || size * 0.3;
        let anchor = cellW - 1; // right edge for the first (logical) word
        words.forEach((word, i) => {
          const w = widths[i];
          const c = colourAt(x + anchor - w, w);
          segments.push({
            text: word,
            color: c.main,
            colour: c.orig,
            dx: anchor,
            width: w,
          });
          anchor -= w + spaceW;
        });
      } else {
        let pen = 1;
        const spaceW = ctx.measureText(" ").width || size * 0.3;
        words.forEach((word) => {
          ctx.font = fontString(size, lang.family);
          const w = ctx.measureText(word).width;
          const c = colourAt(x + pen, w);
          segments.push({
            text: word,
            color: c.main,
            colour: c.orig,
            dx: pen,
            width: w,
          });
          pen += w + spaceW;
        });
      }

      const cell: MosaicCell = {
        sentenceId: cells.length,
        row,
        x,
        y,
        w: cellW,
        width: cellW,
        h: rowH,
        text: lang.text,
        lang: lang.name,
        code: lang.code,
        color: segments[0]?.color ?? "#8a5a3b",
        colour: segments[0]?.colour ?? segments[0]?.color ?? "#FFE8C8",
        fontSize: size,
        family: lang.family,
        dir: lang.dir,
        delay: clamp((y / MOSAIC_H) * 0.55 + (Math.max(0, x) / MOSAIC_W) * 0.2 + rng() * 0.25, 0, 1),
        dx: (rng() - 0.5) * 110,
        dy: (rng() - 0.5) * 84,
        segments,
      };
      cells.push(cell);

      // Draw bold, crisp white glyph mask so the photo's highlights and
      // colours shine cleanly through every tiny word-brick.
      ctx.font = fontString(size, lang.family);
      (ctx as CanvasRenderingContext2D & { direction: string }).direction = lang.dir;
      ctx.textBaseline = "alphabetic";
      ctx.textAlign = lang.dir === "rtl" ? "right" : "left";
      ctx.lineWidth = Math.max(0.55, size * 0.085);
      for (const seg of segments) {
        ctx.strokeText(seg.text, x + seg.dx, baseline);
        ctx.fillText(seg.text, x + seg.dx, baseline);
      }

      x += cellW + 1;
    }

    if (row % 16 === 0) {
      onProgress?.("Writing your portrait…", 0.28 + (row / totalRows) * 0.56);
      await nextFrame(); // keep the loading message painting on cheap phones
    }
  }

  onProgress?.("Matching photo details…", 0.88);
  await nextFrame();

  const colourMasked = maskPhotoToText(maskCanvas, fullPhoto);
  const colourUnderlay = buildHalfLayer(fullPhoto);
  const colourCanvas = compositePortrait(colourUnderlay, colourMasked, photoBlend);

  let canvas = colourCanvas;
  let ivoryUnderlay: HTMLCanvasElement | undefined;
  let ivoryMasked: HTMLCanvasElement | undefined;
  if (look === "ivory") {
    const sepiaPhoto = buildSepiaPhoto(fullPhoto);
    ivoryMasked = maskPhotoToText(maskCanvas, sepiaPhoto);
    ivoryUnderlay = buildHalfLayer(sepiaPhoto);
    canvas = compositePortrait(ivoryUnderlay, ivoryMasked, photoBlend);
  }

  onProgress?.("Finishing touches…", 1);
  return {
    canvas,
    colourCanvas,
    cells,
    width: MOSAIC_W,
    height: MOSAIC_H,
    look,
    photoBlend,
    colourUnderlay,
    colourMasked,
    ivoryUnderlay,
    ivoryMasked,
  };
}

/** Re-render stored cells (gift page fallback / poster). */
export function renderCellsToCanvas(
  cells: MosaicCell[],
  width = MOSAIC_W,
  height = MOSAIC_H
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available on this device.");
  ctx.fillStyle = BACKDROP;
  ctx.fillRect(0, 0, width, height);
  for (const cell of cells) drawCell(ctx, cell, cell.x, cell.y, 1);
  return canvas;
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  type = "image/webp",
  quality = 0.9
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not prepare the image."))),
      type,
      quality
    );
  });
}

/* ------------------------------------------------------------------ */
/* compact storage form for paid gifts                                 */
/* ------------------------------------------------------------------ */

export interface StoredCell {
  x: number; y: number; w: number; h: number;
  fs: number; f: string; dir: TextDir; code: string;
  d: number; dx: number; dy: number;
  segs: [string, string, number, string?][];
}

export function serialiseCells(cells: MosaicCell[]): StoredCell[] {
  return cells.map((c) => ({
    x: Math.round(c.x), y: Math.round(c.y), w: Math.round(c.w), h: Math.round(c.h),
    fs: Math.round(c.fontSize * 10) / 10, f: c.family, dir: c.dir, code: c.code,
    d: Math.round(c.delay * 1000) / 1000,
    dx: Math.round(c.dx), dy: Math.round(c.dy),
    segs: c.segments.map(
      (s) => [s.text, s.color, Math.round(s.dx), s.colour ?? s.color] as [string, string, number, string]
    ),
  }));
}

export function deserialiseCells(stored: StoredCell[]): MosaicCell[] {
  const byCode = new Map(LOVE_LANGUAGES.map((l) => [l.code, l]));
  return stored.map((c, idx) => {
    const lang = byCode.get(c.code);
    const segments: MosaicSegment[] = c.segs.map(([text, color, dx, colour]) => ({
      text, color, colour, dx, width: 0,
    }));
    return {
      sentenceId: idx,
      row: Math.round(c.y / Math.max(1, c.h)),
      x: c.x, y: c.y, w: c.w, width: c.w, h: c.h,
      text: lang?.text ?? segments.map((s) => s.text).join(" "),
      lang: lang?.name ?? c.code,
      code: c.code,
      color: segments[0]?.color ?? "#8a5a3b",
      colour: segments[0]?.colour ?? segments[0]?.color ?? "#FFE8C8",
      fontSize: c.fs, family: c.f, dir: c.dir,
      delay: c.d, dx: c.dx, dy: c.dy, segments,
    };
  });
}

/* ------------------------------------------------------------------ */
/* built-in sample portrait (original illustration, drawn in code)     */
/* Replace sampleSvgString() with artwork from your own supplied      */
/* photo when you have one ready — everything downstream stays same.  */
/* ------------------------------------------------------------------ */

function sampleSvgString(): string {
  return `
<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200" viewBox="0 0 900 1200">
  <rect width="900" height="1200" fill="#E9B44C"/>
  <circle cx="450" cy="430" r="330" fill="#C2410C"/>
  <circle cx="450" cy="430" r="262" fill="#F3D08A"/>
  <rect y="930" width="900" height="270" fill="#7C2D3E"/>
  <path d="M450 120 C300 120 215 250 215 400 C215 470 235 520 250 560 C200 640 170 760 165 900 L190 1200 L710 1200 L735 900 C730 760 700 640 650 560 C665 520 685 470 685 400 C685 250 600 120 450 120 Z" fill="#221610"/>
  <ellipse cx="450" cy="440" rx="168" ry="205" fill="#B97747"/>
  <path d="M450 250 C360 250 292 330 290 430 C289 480 300 520 312 550 C330 470 380 400 450 398 C520 400 570 470 588 550 C600 520 611 480 610 430 C608 330 540 250 450 250 Z" fill="#221610"/>
  <rect x="415" y="600" width="70" height="90" rx="28" fill="#A8663B"/>
  <path d="M165 1200 C185 960 290 800 450 800 C610 800 715 960 735 1200 Z" fill="#1D6B5A"/>
  <path d="M380 830 Q450 900 520 830 L500 790 Q450 835 400 790 Z" fill="#F2B133"/>
  <circle cx="450" cy="880" r="17" fill="#C2410C"/>
  <ellipse cx="388" cy="455" rx="17" ry="24" fill="#221610"/>
  <ellipse cx="512" cy="455" rx="17" ry="24" fill="#221610"/>
  <path d="M355 415 Q388 398 420 414" stroke="#221610" stroke-width="11" fill="none" stroke-linecap="round"/>
  <path d="M480 414 Q512 398 545 415" stroke="#221610" stroke-width="11" fill="none" stroke-linecap="round"/>
  <path d="M400 535 Q450 580 500 535" stroke="#7C2D3E" stroke-width="13" fill="none" stroke-linecap="round"/>
  <circle cx="345" cy="515" r="24" fill="#E8836B" opacity="0.75"/>
  <circle cx="555" cy="515" r="24" fill="#E8836B" opacity="0.75"/>
  <circle cx="450" cy="395" r="11" fill="#B91C1C"/>
  <circle cx="278" cy="530" r="15" fill="#F2B133"/>
  <circle cx="622" cy="530" r="15" fill="#F2B133"/>
  <path d="M70 180 q38 -44 84 -12 M786 240 q40 -34 78 -6" stroke="#FFF3DF" stroke-width="12" fill="none" stroke-linecap="round"/>
  <circle cx="150" cy="300" r="12" fill="#FFF3DF"/>
  <circle cx="770" cy="360" r="12" fill="#FFF3DF"/>
  <circle cx="120" cy="740" r="13" fill="#FFF3DF"/>
  <circle cx="790" cy="700" r="13" fill="#FFF3DF"/>
</svg>`;
}

export async function loadSamplePortrait(): Promise<HTMLCanvasElement> {
  const svg = sampleSvgString();
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Sample could not be loaded."));
      el.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = 1080;
    canvas.height = 1440;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available on this device.");
    drawCover(ctx, img, canvas.width, canvas.height);
    return canvas;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
