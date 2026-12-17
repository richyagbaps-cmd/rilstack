/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/app/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#2b0f3a", // aubergine
        maize: "#ffc21a",
        tomato: "#ff5a36",
        leaf: "#2fbf6b",
        pink: "#ff9ed2",
        sky: "#7dd3ff",
        mint: "#b9f2cf",
        peach: "#ffd2c2",
      },
      fontFamily: {
        sans: ["var(--font-body)", "system-ui", "sans-serif"],
        fat: ["var(--font-fat)", "var(--font-body)", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
