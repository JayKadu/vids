export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  darkMode: "class", // enable class-based dark mode
  theme: {
    extend: {
      colors: {
        // Custom semantic tokens so components use them
        surface: "var(--color-surface)",
        border: "var(--color-border)",
      },
    },
  },
  plugins: [],
};
