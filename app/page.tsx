import GeneratorApp from "@/components/GeneratorApp";
import { LOVE_LANGUAGES } from "@/lib/languages";

export default function HomePage() {
  return (
    <>
      <GeneratorApp />

      <section
        className="mx-auto w-full max-w-[1440px] px-3 pb-12 sm:px-5"
        aria-label="Some of the sixty languages woven into every portrait"
      >
        <div
          className="overflow-hidden rounded-full border border-white/10 bg-panel/60 py-3"
          aria-hidden="true"
        >
          <div className="marquee-track flex w-max items-center gap-6 whitespace-nowrap px-3 text-[15px] text-cocoa">
            {[...LOVE_LANGUAGES, ...LOVE_LANGUAGES].map((lang, i) => (
              <span
                key={`${lang.code}-${i}`}
                className="flex items-center gap-6"
                style={{ fontFamily: `"${lang.family}", "Noto Sans", sans-serif` }}
                dir={lang.dir}
              >
                {lang.text}
                <span className="text-marigold" aria-hidden="true">
                  ♥
                </span>
              </span>
            ))}
          </div>
        </div>
        <p className="mt-3 text-center text-xs text-cocoa/80">
          Every portrait mixes all 60 languages — touch and hold any portrait to
          read the words up close.
        </p>
      </section>
    </>
  );
}
