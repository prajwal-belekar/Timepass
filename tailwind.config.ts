import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Midnight-frost studio palette for Snowflakes
        espresso: "#0F0D14",
        backdrop: "#15121C",
        panel: "#1C1826",
        panelEdge: "#352E47",
        paper: "#15121C",
        cream: "#FAF4EA",
        ink: "#17131E",
        cocoa: "#CCC2D6",
        brand: "#D4844E",
        branddark: "#B46432",
        leaf: "#9DBE7A",
        marigold: "#F0C878",
        peach: "#FFD0B0",
        rosewood: "#7E4B45",
      },
      fontFamily: {
        display: ['"Baloo 2"', '"Noto Sans Devanagari"', "system-ui", "sans-serif"],
        body: ['Hind', '"Noto Sans Devanagari"', '"Noto Sans"', "system-ui", "sans-serif"],
        serif: ['"Playfair Display"', "Georgia", '"Times New Roman"', "serif"],
      },
      boxShadow: {
        card: "0 18px 40px -18px rgba(0,0,0,.65)",
        lift: "0 10px 25px -12px rgba(0,0,0,.6)",
        stage: "0 30px 70px -25px rgba(0,0,0,.8), inset 0 0 0 1px rgba(255,243,220,.08)",
      },
    },
  },
  plugins: [],
};
export default config;
