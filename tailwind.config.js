/** @type {import('tailwindcss').Config} */
const v = (name) => `rgb(var(--c-${name}) / <alpha-value>)`;
module.exports = {
  content: ["./src/app/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Every colour comes from globals.css: dark on screen, white on paper and in print.
        ink: v("ink"), // the text
        surface: v("surface"), // cards and fields
        canvas: v("canvas"), // the page behind the cards
        deep: v("deep"), // menus, header and footer
        brand: v("brand"), // the main button: a white pill
        onbrand: v("onbrand"), // text on the main button
        pale: v("pale"),
        line: v("line"),
        note: v("note"),
        accent: v("accent"),
        danger: v("danger"),
        leaf: v("leaf"),
        maize: "var(--maize)",
        tomato: "var(--tomato)",
        pink: "var(--pink)",
        sky: "var(--sky)",
        mint: "var(--mint)",
        peach: "var(--peach)",
      },
      fontFamily: {
        sans: ["-apple-system", "BlinkMacSystemFont", "\"SF Pro Text\"", "var(--font-body)", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
