/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        obsidian: "#0E0E0E",
        charcoal: "#2A2622",
        taupe: "#655A4F",
        ivory: "#F8F4EE",
        cream: "#F0E9DD",
        beige: "#E2D5C2",
        sand: "#CBB89D",
        // "dark" is the only gold with enough contrast for text on ivory.
        gold: { DEFAULT: "#B89552", soft: "#D0B47C", dark: "#7D5F26" },
        clay: "#9A3B2B",
        moss: "#4A5B3C",
      },
      fontFamily: {
        serif: ['"Bodoni Moda Variable"', '"Bodoni 72"', "Didot", "Georgia", "serif"],
        sans: ['"Hanken Grotesk Variable"', "system-ui", "-apple-system", '"Segoe UI"', "sans-serif"],
      },
      boxShadow: { atelier: "0 24px 60px -24px rgba(14, 14, 14, 0.28)" },
      maxWidth: { page: "88rem" },
    },
  },
  plugins: [],
};
