import type { Metadata } from "next";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: `Privacy — ${BRAND.name}`,
  description: "Your photo is processed only in your browser. Nothing is uploaded, ever.",
};

export default function PrivacyPage() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-10">
      <h1 className="font-display text-3xl font-extrabold text-cream">Privacy, in plain words</h1>
      <p className="mt-2 text-sm text-cocoa">
        Last updated: December 2026 • Questions? Write to {BRAND.supportEmail}
      </p>

      <div className="mt-8 space-y-7 text-[0.98rem] leading-relaxed text-cocoa">
        <section>
          <h2 className="font-display text-xl font-bold text-cream">Your photo never leaves your device</h2>
          <p className="mt-2">
            Everything — reading the photo, fixing its rotation, cropping,
            weaving the words and animating the portrait — happens locally in
            your browser with Canvas 2D. We have no uploads, no accounts and
            no servers storing your images, because the portrait is made
            entirely on your phone or computer.
          </p>
        </section>

        <section>
          <h2 className="font-display text-xl font-bold text-cream">Downloads are made locally too</h2>
          <p className="mt-2">
            When you tap “Download image”, the portrait file is generated from
            the canvas already in your browser tab and saved straight to your
            device. Closing the tab discards the working portrait; nothing is
            kept anywhere else.
          </p>
        </section>

        <section>
          <h2 className="font-display text-xl font-bold text-cream">Fonts</h2>
          <p className="mt-2">
            To draw all 60 languages correctly, your browser downloads Noto
            font files from Google Fonts, as most websites do. Font files are
            requested by your browser directly — your photo is never sent to
            Google or anywhere else.
          </p>
        </section>

        <section>
          <h2 className="font-display text-xl font-bold text-cream">No tracking extras</h2>
          <p className="mt-2">
            {BRAND.name} has no sign-up, no advertising profiles and nothing to
            buy. There is simply nothing here that needs your personal data.
          </p>
        </section>

        <section>
          <h2 className="font-display text-xl font-bold text-cream">Children</h2>
          <p className="mt-2">
            Please don&apos;t upload photos of children unless you are their
            parent or guardian. Since photos never leave your device, the
            finished portrait is yours to keep and share as you wish.
          </p>
        </section>
      </div>
    </div>
  );
}
