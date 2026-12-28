"use client";

import { useEffect, useRef, useState } from "react";
import MosaicStage from "./MosaicStage";
import {
  generateMosaic,
  loadSamplePortrait,
  type MosaicResult,
} from "@/lib/mosaic";

/**
 * The sample animation playing on the stage before upload. It is woven
 * from the built-in illustration in lib/mosaic.ts (loadSamplePortrait)
 * so the stage is alive before any real photo is supplied. Swap that
 * one function for your own photo and this upgrades itself.
 */
export default function SamplePortrait() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const startedRef = useRef(false);
  const [result, setResult] = useState<MosaicResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wanted, setWanted] = useState(false);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setWanted(true);
          io.disconnect();
        }
      },
      { rootMargin: "320px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!wanted || startedRef.current) return;
    startedRef.current = true;
    (async () => {
      try {
        const source = await loadSamplePortrait();
        const made = await generateMosaic(source, {
          look: "ivory",
          seed: 424242,
        });
        setResult(made);
      } catch (err) {
        startedRef.current = false;
        setError(
          err instanceof Error ? err.message : "The sample portrait could not be made."
        );
      }
    })();
  }, [wanted]);

  return (
    <div ref={wrapRef} className="relative w-full">
      {result ? (
        <MosaicStage
          cells={result.cells}
          artwork={result.canvas}
          colourArtwork={result.colourCanvas}
          photo={result.colourUnderlay ?? null}
          label="Sample portrait made of I love you phrases in 60 languages. Touch and hold to zoom in."
        />
      ) : (
        <div className="flex aspect-[3/4] w-full items-center justify-center rounded-[1.4rem] border border-white/10 bg-backdrop px-6 text-center">
          <div>
            <div
              className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-white/15 border-t-marigold"
              aria-hidden="true"
            />
            <p className="mt-3 font-display text-lg font-bold text-cream">
              {error ? "Sample hiccup" : "Weaving the sample…"}
            </p>
            <p className="mt-1 text-sm text-cocoa">
              {error ?? "Thousands of tiny “I love you”s, on their way."}
            </p>
            {error && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  startedRef.current = false;
                  setWanted(false);
                  setTimeout(() => setWanted(true), 50);
                }}
                className="mt-3 rounded-full bg-brand px-4 py-2 text-sm font-bold text-white"
              >
                Try again
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
