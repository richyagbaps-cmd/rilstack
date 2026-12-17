/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/app/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: { ink: "#14263d", maize: "#f5b81c", leaf: "#2e6b45", clay: "#b8431f" },
      fontFamily: {
        sans: ["var(--font-body)", "system-ui", "sans-serif"],
        slab: ["var(--font-slab)", "Georgia", "serif"],
      },
    },
  },
  plugins: [],
};
