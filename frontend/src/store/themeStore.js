import { create } from "zustand";

const saved = localStorage.getItem("vidsync_theme") || "light";

const useThemeStore = create((set) => ({
  theme: saved,
  setTheme: (theme) => {
    localStorage.setItem("vidsync_theme", theme);
    document.documentElement.classList.remove("light", "dark");
    document.documentElement.classList.add(theme);
    set({ theme });
  },
}));

// Apply on load
document.documentElement.classList.add(saved);

export default useThemeStore;
