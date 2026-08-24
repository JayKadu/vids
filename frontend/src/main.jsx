import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";

// Apply saved theme immediately before React hydrates — prevents white flash in dark mode
const savedTheme = localStorage.getItem("vidsync_theme") || "light";
const savedPref = localStorage.getItem("vidsync_theme_pref") || savedTheme;
const resolvedTheme =
  savedPref === "system"
    ? window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light"
    : savedTheme;

document.documentElement.classList.add(resolvedTheme);

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
