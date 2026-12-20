/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/app/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#2b0f3a", // aubergine
        // These are set in globals.css: bright on the website, quiet on the staff side.
        maize: "var(--maize)",
        tomato: "var(--tomato)",
        leaf: "var(--leaf)",
        pink: "var(--pink)",
        sky: "var(--sky)",
        mint: "var(--mint)",
        peach: "var(--peach)",
        // Staff side only.
        note: "#fdf2d3",
        pale: "#f1eff4",
        line: "#e2dfe8",
        accent: "#6a35b5",
        danger: "#b3261e",
      },
      fontFamily: {
        sans: ["var(--font-body)", "system-ui", "sans-serif"],
        fat: ["var(--font-fat)", "var(--font-body)", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
