"use client";

import dynamic from "next/dynamic";

const ParticleTextEffect = dynamic(() => import("@/components/ParticleTextEffect"), {
  ssr: false,
  loading: () => (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black"
      role="status"
      aria-label="Loading cinematic particles"
    >
      <p className="animate-pulse font-mono text-xs uppercase tracking-[0.35em] text-cyan-100/70">
        Loading particles…
      </p>
    </div>
  ),
});

export default function CinematicClient() {
  return <ParticleTextEffect initialText="I LOVE YOU" />;
}
