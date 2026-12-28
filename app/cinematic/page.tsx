import type { Metadata } from "next";
import CinematicClient from "./CinematicClient";

export const metadata: Metadata = {
  title: "Cinematic Particle Text — Snowflakes",
  description:
    "Thousands of glowing cyan particles flicker, glitch and converge to form readable text, then disintegrate into darkness.",
};

export default function CinematicPage() {
  return <CinematicClient />;
}
