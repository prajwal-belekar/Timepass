"use client";

import { useEffect, useRef, useState } from "react";
import Cropper from "./Cropper";
import MosaicStage from "./MosaicStage";
import SamplePortrait from "./SamplePortrait";
import {
  DEFAULT_PHOTO_BLEND,
  canvasToBlob,
  generateMosaic,
  loadPhotoFile,
  reblendMosaic,
  type MosaicResult,
  type PortraitLook,
} from "@/lib/mosaic";
import { ANIMATION_CAPTIONS, BRAND } from "@/lib/brand";

type Status = "idle" | "cropping" | "generating" | "preview";

function StageWordBackdrop({ source }: { source: HTMLCanvasElement | null }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !source) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = 1200;
    const h = 750;
    canvas.width = w;
    canvas.height = h;
    ctx.fillStyle = "#120A05";
    ctx.fillRect(0, 0, w, h);
    // Tile the dense word texture across the entire wide stage in dim warm sepia
    ctx.globalAlpha = 0.28;
    const tileW = 460;
    const tileH = Math.round(tileW * (source.height / Math.max(1, source.width)));
    for (let y = 0; y < h; y += tileH) {
      for (let x = -40; x < w; x += tileW) {
        ctx.drawImage(source, x, y, tileW, tileH);
      }
    }
    ctx.globalAlpha = 1;
    // Soft warm-espresso glaze so the centered portrait stands out clearly
    ctx.fillStyle = "rgba(18, 10, 5, 0.56)";
    ctx.fillRect(0, 0, w, h);
  }, [source]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full object-cover"
      style={{ filter: "sepia(0.5) contrast(1.15) brightness(0.75)" }}
    />
  );
}

/**
 * The studio: large rounded stage on the left, narrow control panel on
 * the right (stacked on mobile — panel first, then the stage).
 * Before upload the stage plays the sample animation; after upload it
 * plays the visitor's portrait and the panel carries the controls.
 * The photo is processed only in this browser — nothing is uploaded.
 */
export default function GeneratorApp() {
  const inputRef = useRef<HTMLInputElement>(null);
  const seedRef = useRef(987654321);

  const [status, setStatus] = useState<Status>("idle");
  const [source, setSource] = useState<HTMLCanvasElement | null>(null);
  const [crop, setCrop] = useState<HTMLCanvasElement | null>(null);
  const [result, setResult] = useState<MosaicResult | null>(null);
  const [look, setLook] = useState<PortraitLook>("ivory");
  const [photoBlend, setPhotoBlend] = useState<number>(DEFAULT_PHOTO_BLEND);
  const [endingCaption, setEndingCaption] = useState<string>(ANIMATION_CAPTIONS.caption2);
  const [progress, setProgress] = useState({ message: "", fraction: 0 });
  const [error, setError] = useState<string | null>(null);
  const [replayKey, setReplayKey] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [updatingLook, setUpdatingLook] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const resetAll = () => {
    setStatus("idle");
    setSource(null);
    setCrop(null);
    setResult(null);
    setError(null);
    setUpdatingLook(false);
    if (inputRef.current) inputRef.current.value = "";
  };

  const chooseAnother = () => {
    resetAll();
    setTimeout(() => inputRef.current?.click(), 60);
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const canvas = await loadPhotoFile(file);
      setSource(canvas);
      setStatus("cropping");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open that photo.");
    }
  };

  const runGeneration = async (
    cropped: HTMLCanvasElement,
    lookMode: PortraitLook,
    seed: number
  ) => {
    setStatus("generating");
    setProgress({ message: "Loading 60 languages…", fraction: 0.02 });
    try {
      const made = await generateMosaic(cropped, {
        look: lookMode,
        photoBlend,
        seed,
        onProgress: (message, fraction) => setProgress({ message, fraction }),
      });
      setResult(made);
      setStatus("preview");
      setReplayKey((k) => k + 1);
    } catch (err) {
      setStatus("idle");
      setError(
        err instanceof Error ? err.message : "Something went wrong making the portrait."
      );
    }
  };

  const handleCropConfirm = (cropped: HTMLCanvasElement) => {
    setCrop(cropped);
    const seed = Math.floor(Math.random() * 2 ** 31);
    seedRef.current = seed;
    void runGeneration(cropped, look, seed);
  };

  /** Same layout (same seed), new colour treatment — then it replays. */
  const changeLook = async (next: PortraitLook) => {
    if (next === look || !crop || updatingLook) return;
    const previous = look;
    setLook(next);
    setUpdatingLook(true);
    setError(null);
    try {
      const made = await generateMosaic(crop, {
        look: next,
        photoBlend,
        seed: seedRef.current,
        onProgress: (message, fraction) => setProgress({ message, fraction }),
      });
      setResult(made);
      setReplayKey((k) => k + 1);
    } catch {
      setLook(previous);
      setError("Couldn't switch the look — please try again.");
    } finally {
      setUpdatingLook(false);
    }
  };

  const downloadImage = async () => {
    if (!result || downloading) return;
    setDownloading(true);
    setError(null);
    try {
      const blob = await canvasToBlob(result.canvas, "image/webp", 0.92);
      const ext = blob.type.includes("png") ? "png" : "webp";
      const slug = BRAND.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "portrait";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${slug}-portrait.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch {
      setError("The download couldn't be prepared on this device. Please try again.");
    } finally {
      setDownloading(false);
    }
  };

  const stageFrame = (
    <div className="relative mx-auto w-full">
      {/* Wide dark studio stage filled edge-to-edge with dim warm word texture */}
      <div className="relative flex min-h-[340px] w-full items-center justify-center overflow-hidden rounded-[1.25rem] bg-[#120A05] shadow-[0_36px_90px_-24px_rgba(0,0,0,0.92)] ring-1 ring-white/10 sm:min-h-[500px] sm:rounded-[1.4rem] lg:min-h-[calc(100vh-140px)]">
        {/* Full-bleed dimmed word-wall texture matching the screenshot */}
        <StageWordBackdrop source={status === "preview" && result ? result.canvas : null} />
        {/* Edge vignette over the whole wide frame */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 56% 78% at 50% 50%, rgba(255,243,220,0.03) 0%, rgba(18,10,5,0.45) 68%, #0E0703 100%)",
          }}
        />
        <div className="relative mx-auto w-full max-w-[480px] lg:max-w-[min(580px,calc((100vh-135px)*0.75))]">
          {status === "preview" && result ? (
            <MosaicStage
              cells={result.cells}
              artwork={result.canvas}
              colourArtwork={result.colourCanvas}
              photo={result.colourUnderlay ?? null}
              endingCaption={endingCaption}
              replayKey={replayKey}
            />
          ) : status === "generating" ? (
            <div className="flex aspect-[3/4] w-full items-center justify-center rounded-[1.2rem] bg-[#120A05] px-6 text-center">
              <div>
                <div
                  className="mx-auto h-11 w-11 animate-spin rounded-full border-4 border-white/15 border-t-marigold"
                  aria-hidden="true"
                />
                <p className="mt-3 font-display text-lg font-bold text-cream" role="status">
                  {progress.message || "Weaving your portrait…"}
                </p>
              </div>
            </div>
          ) : (
            <SamplePortrait />
          )}
        </div>
      </div>
    </div>
  );

  const changePhotoBlend = (next: number) => {
    setPhotoBlend(next);
    setResult((prev) => (prev ? reblendMosaic(prev, next) : prev));
  };

  const lookSwitch = (
    <fieldset className="mt-4">
      <legend className="sr-only">Portrait look</legend>
      <div className="grid grid-cols-2 gap-1 rounded-full border border-white/15 bg-backdrop p-1">
        {(
          [
            { value: "ivory", label: "Warm ivory" },
            { value: "colour", label: "Full colour" },
          ] as { value: PortraitLook; label: string }[]
        ).map((opt) => (
          <button
            key={opt.value}
            type="button"
            aria-pressed={look === opt.value}
            disabled={updatingLook}
            onClick={() => void changeLook(opt.value)}
            className={`rounded-full px-3 py-2.5 text-sm font-bold transition duration-200 ease-out active:scale-[0.98] disabled:opacity-60 ${
              look === opt.value ? "bg-cream text-ink shadow-sm" : "text-cocoa hover:text-cream"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
      {updatingLook && (
        <p className="mt-2 text-xs font-semibold text-marigold" role="status">
          {progress.message || "Recolouring the words…"}
        </p>
      )}
    </fieldset>
  );

  return (
    <section id="studio" className="mx-auto w-full max-w-[1440px] overflow-x-clip px-3 pb-8 pt-3 sm:px-5 sm:pb-10 sm:pt-4 lg:pt-6">
      <input
        id="photo-input"
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />

      {status === "cropping" && source ? (
        <Cropper source={source} onConfirm={handleCropConfirm} onCancel={resetAll} />
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="order-2 lg:order-1">{stageFrame}</div>

          <aside className="order-1 lg:order-2">
            {error && (
              <div
                role="alert"
                className="stage-pop-in mb-4 rounded-2xl border border-red-400/40 bg-red-950/60 px-4 py-3 text-sm font-semibold text-red-100"
              >
                {error}
              </div>
            )}

            {status === "preview" && result ? (
              <div key="preview-panel" className="stage-fade-in rounded-[1.6rem] border border-white/10 bg-panel p-5 shadow-card sm:p-6">
                <label htmlFor="ending-caption" className="block text-sm font-bold text-cream">
                  Words at the end
                </label>
                <input
                  id="ending-caption"
                  type="text"
                  value={endingCaption}
                  maxLength={90}
                  onChange={(e) => setEndingCaption(e.target.value)}
                  placeholder={ANIMATION_CAPTIONS.caption2}
                  className="mt-2 w-full rounded-xl border border-white/15 bg-backdrop px-4 py-3 text-sm font-medium text-cream outline-none transition placeholder:text-cocoa/60 focus:border-marigold"
                />

                {lookSwitch}

                <div className="mt-5">
                  <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-cocoa">
                    <label htmlFor="photo-blend">Photo likeness</label>
                    <span className="text-marigold">{Math.round(photoBlend * 100)}%</span>
                  </div>
                  <input
                    id="photo-blend"
                    type="range"
                    min={0}
                    max={0.75}
                    step={0.05}
                    value={photoBlend}
                    onChange={(e) => changePhotoBlend(Number(e.target.value))}
                    className="mt-2 w-full accent-[#E9B45B]"
                  />
                  <div className="mt-1 flex justify-between text-[11px] font-semibold text-cocoa/80">
                    <span>Pure text</span>
                    <span>Real photo</span>
                  </div>
                </div>

                <div className="mt-6 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => void downloadImage()}
                    disabled={downloading || updatingLook}
                    className="w-full rounded-full bg-[#F5C58A] px-4 py-3.5 text-base font-bold text-ink shadow-lift transition duration-150 ease-out hover:bg-[#FAD29F] disabled:opacity-60 active:scale-[0.98]"
                  >
                    {downloading ? "Preparing download…" : "Download image"}
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setReplayKey((k) => k + 1)}
                      className="rounded-full border border-white/20 px-3 py-2.5 text-sm font-bold text-cream transition duration-150 hover:bg-white/10 active:scale-[0.98]"
                    >
                      Play again
                    </button>
                    <button
                      type="button"
                      onClick={chooseAnother}
                      className="rounded-full border border-white/20 px-3 py-2.5 text-sm font-bold text-cream transition duration-150 hover:bg-white/10 active:scale-[0.98]"
                    >
                      Choose another photo
                    </button>
                  </div>
                </div>

                <p className="mt-4 text-xs leading-relaxed text-cocoa/85">
                  {result.cells.length.toLocaleString("en-IN")} phrases woven right
                  in your browser — no watermark, your photo stays on your device.
                </p>
              </div>
            ) : status === "generating" ? (
              <div key="generating-panel" className="stage-fade-in rounded-[1.6rem] border border-white/10 bg-panel p-5 shadow-card sm:p-6">
                <h2 className="font-display text-2xl font-extrabold text-cream">
                  Weaving your portrait…
                </h2>
                <p className="mt-2 text-sm font-semibold text-cocoa" role="status">
                  {progress.message}
                </p>
                <div className="mt-4 h-3 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-marigold transition-[width] duration-500 ease-out"
                    style={{ width: `${Math.round(progress.fraction * 100)}%` }}
                  />
                </div>
                <p className="mt-3 text-xs leading-relaxed text-cocoa/90">
                  The first portrait on a device also loads the 60 language
                  fonts — later ones are faster. Everything happens right here
                  in your browser.
                </p>
              </div>
            ) : (
              <div
                key="idle-panel"
                className={`stage-fade-in rounded-[1.6rem] border border-white/10 bg-panel p-5 shadow-card transition-all duration-300 ease-out sm:p-6 ${
                  dragging ? "scale-[1.01] ring-2 ring-marigold" : ""
                }`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  void handleFile(e.dataTransfer.files?.[0]);
                }}
              >
                <h1 className="mt-0.5 font-display text-[1.65rem] font-extrabold leading-[1.12] text-cream sm:mt-1 sm:text-[2.05rem]">
                  Turn their photo into “I love you”
                </h1>
                <p className="mt-2.5 text-[0.92rem] leading-relaxed text-cocoa sm:mt-3 sm:text-[0.96rem]">
                  Thousands of them, in 60 languages, until they become the
                  person you love. It&apos;s free with any photo, woven right
                  in your browser.
                </p>

                <label
                  htmlFor="photo-input"
                  className="mt-6 block cursor-pointer rounded-full bg-[#F5C58A] px-7 py-3.5 text-center text-base font-bold text-ink shadow-lift transition duration-150 ease-out hover:bg-[#FAD29F] active:scale-[0.98]"
                >
                  Choose a photo
                </label>
              </div>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}
