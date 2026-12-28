import { uniqueFontFamilies } from "./languages";

/**
 * Load every Noto family the mosaic needs BEFORE drawing a single word.
 * Each family is requested with a real phrase in that script, otherwise
 * the browser may not download the subset that contains those glyphs.
 * Failures never block generation: the phone's built-in fallback font
 * is used for that script instead. A per-family timeout keeps a slow
 * network from hanging the maker on a low-cost Android phone.
 */

const TIMEOUT_MS = 6000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    p,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]).catch(() => null);
}

let loadedPromise: Promise<void> | null = null;

export function ensureMosaicFonts(
  onProgress?: (done: number, total: number) => void
): Promise<void> {
  if (loadedPromise) return loadedPromise;

  loadedPromise = (async () => {
    const families = uniqueFontFamilies();
    let done = 0;
    onProgress?.(0, families.length);

    // Small batches keep the radio busy but not overwhelmed.
    const batchSize = 6;
    for (let i = 0; i < families.length; i += batchSize) {
      const batch = families.slice(i, i + batchSize);
      await Promise.allSettled(
        batch.map(async ({ family, sample }) => {
          if (typeof document !== "undefined" && "fonts" in document) {
            await withTimeout(
              document.fonts.load(`600 20px "${family}"`, sample),
              TIMEOUT_MS
            );
          }
          done += 1;
          onProgress?.(done, families.length);
        })
      );
    }
    // One extra pass so first-use shaping (conjuncts, joining) is ready.
    if (typeof document !== "undefined" && "fonts" in document) {
      await withTimeout(document.fonts.ready, TIMEOUT_MS);
    }
  })();

  return loadedPromise;
}

/** Test hook / retry after a failed network: forget the cached load. */
export function resetFontCache() {
  loadedPromise = null;
}
