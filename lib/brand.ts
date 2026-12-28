/**
 * Change your brand here only — header, footer, captions and the
 * download filename all read from this one file.
 */
export const BRAND = {
  name: "Snowflakes",
  tagline: "तुमसे प्यार है — in 60 languages",
  supportEmail: "hello@snowflakes.in",
} as const;

/**
 * Captions shown during the portrait animation.
 * `caption1` appears at the top (italics) while the wall of words
 * builds; `caption2` is the ending caption that takes over as the
 * person emerges — visitors can edit it in the control panel, and
 * whatever they type is what gets downloaded/shown.
 */
export const ANIMATION_CAPTIONS = {
  caption1: "I love you, in every\nlanguage I could find",
  caption2: "until it became you",
} as const;
