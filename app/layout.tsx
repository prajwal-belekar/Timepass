import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { BRAND } from "@/lib/brand";

const FONT_URL =
  "https://fonts.googleapis.com/css2?family=Baloo+2:wght@600;700;800&family=Hind:wght@400;500;600;700&family=Playfair+Display:ital,wght@0,600;0,700;1,500;1,600&family=Noto+Naskh+Arabic:wght@500;600&family=Noto+Nastaliq+Urdu:wght@500;600&family=Noto+Sans:wght@400;600;700&family=Noto+Sans+Armenian:wght@500;600&family=Noto+Sans+Bengali:wght@500;600&family=Noto+Sans+Devanagari:wght@500;600;700&family=Noto+Sans+Ethiopic:wght@500;600&family=Noto+Sans+Georgian:wght@500;600&family=Noto+Sans+Gujarati:wght@500;600&family=Noto+Sans+Gurmukhi:wght@500;600&family=Noto+Sans+Hebrew:wght@500;600&family=Noto+Sans+JP:wght@500;600&family=Noto+Sans+KR:wght@500;600&family=Noto+Sans+Kannada:wght@500;600&family=Noto+Sans+Malayalam:wght@500;600&family=Noto+Sans+Oriya:wght@500;600&family=Noto+Sans+SC:wght@500;600&family=Noto+Sans+Sinhala:wght@500;600&family=Noto+Sans+Tamil:wght@500;600&family=Noto+Sans+Telugu:wght@500;600&family=Noto+Sans+Thai:wght@500;600&display=swap";

export const metadata: Metadata = {
  metadataBase: process.env.NEXT_PUBLIC_SITE_URL
    ? new URL(process.env.NEXT_PUBLIC_SITE_URL)
    : undefined,
  title: `${BRAND.name} — Your photo in “I love you”, 60 languages`,
  description:
    "Turn a photo into a glowing portrait made of thousands of “I love you”s in 60 languages. Free, private — your photo never leaves your device.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#170D06",
};

function HeartMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6 text-marigold" fill="currentColor" aria-hidden="true">
      <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
    </svg>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href={FONT_URL} />
      </head>
      <body className="min-h-screen bg-espresso font-body text-cream antialiased">
        <header className="sticky top-0 z-40 border-b border-white/10 bg-espresso/90 backdrop-blur transition-colors duration-300">
          <div className="mx-auto flex max-w-[1440px] items-center justify-between px-3 py-2.5 sm:px-6 sm:py-3">
            <Link href="/" className="flex items-center gap-1.5 transition-opacity duration-200 hover:opacity-90 active:scale-[0.98]" aria-label={`${BRAND.name} home`}>
              <HeartMark />
              <span className="font-display text-[1.2rem] font-extrabold leading-none tracking-tight text-cream sm:text-[1.35rem]">
                {BRAND.name}
              </span>
            </Link>
            <nav className="flex items-center gap-0.5 text-xs font-bold text-cocoa sm:gap-1 sm:text-sm" aria-label="Main">
              <Link href="/#studio" className="rounded-full px-2.5 py-1.5 transition duration-200 ease-out hover:bg-white/10 hover:text-cream active:scale-[0.97] sm:px-3">
                Studio
              </Link>
              <Link href="/cinematic" className="rounded-full px-2.5 py-1.5 transition duration-200 ease-out hover:bg-white/10 hover:text-cream active:scale-[0.97] sm:px-3">
                Cinematic
              </Link>
              <Link href="/privacy" className="rounded-full px-2.5 py-1.5 transition duration-200 ease-out hover:bg-white/10 hover:text-cream active:scale-[0.97] sm:px-3">
                Privacy
              </Link>
            </nav>
          </div>
        </header>

        <main className="page-enter">{children}</main>

        <footer className="border-t border-white/10">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-cocoa sm:px-6">
            <p>
              <span className="font-display font-bold text-cream">{BRAND.name}</span>{" "}
              {BRAND.tagline} — photos are processed only in your browser.
            </p>
            <nav className="flex gap-4 font-semibold" aria-label="Footer">
              <Link href="/privacy" className="underline-offset-4 transition-colors duration-200 hover:text-cream hover:underline">
                Privacy
              </Link>
              <span className="text-cocoa/60">© {new Date().getFullYear()} {BRAND.name}</span>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}
