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
        // Dark-brown studio palette
        espresso: "#170D06",
        backdrop: "#1D1108",
        panel: "#2A1A0E",
        panelEdge: "#4A2E18",
        paper: "#1D1108",
        cream: "#FFF3DC",
        ink: "#221305",
        cocoa: "#D8B98F",
        brand: "#D97B3F",
        branddark: "#B85C26",
        leaf: "#9DBE7A",
        marigold: "#E9B45B",
        peach: "#FFC09A",
        rosewood: "#8A4B2F",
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
