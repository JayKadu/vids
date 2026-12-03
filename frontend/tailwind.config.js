export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  darkMode: "class", // enable class-based dark mode
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Noto Sans Devanagari",
          "sans-serif",
        ],
      },
      colors: {
        // Custom semantic tokens so components use them
        surface: "var(--color-surface)",
        border: "var(--color-border)",
      },
      keyframes: {
        "fade-in": { from: { opacity: 0 }, to: { opacity: 1 } },
        "pop-in": {
          from: { opacity: 0, transform: "scale(.96) translateY(4px)" },
          to: { opacity: 1, transform: "scale(1) translateY(0)" },
        },
        "slide-up": {
          from: { opacity: 0, transform: "translateY(12px)" },
          to: { opacity: 1, transform: "translateY(0)" },
        },
        shimmer: { "100%": { transform: "translateX(100%)" } },
        indeterminate: {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(300%)" },
        },
        float: {
          "0%,100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-10px)" },
        },
      },
      animation: {
        "fade-in": "fade-in .15s ease-out",
        "pop-in": "pop-in .18s ease-out",
        "slide-up": "slide-up .22s ease-out",
        indeterminate: "indeterminate 1.3s ease-in-out infinite",
        float: "float 6s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
