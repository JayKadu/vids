import { create } from "zustand";
import api from "../services/api";

const DEFAULT_EXPORT = { transition: "fade", resolution: "16:9", captions: false };

function readJSON(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? { ...fallback, ...JSON.parse(v) } : fallback;
  } catch {
    return fallback;
  }
}
function readLang() {
  try {
    return localStorage.getItem("vidsync_lang") || "hi";
  } catch {
    return "hi";
  }
}

const useEditorStore = create((set, get) => ({
  project: null,
  slides: [],
  activeSlideIndex: 0,
  setProject: (p) => set({ project: p }),
  setSlides: (s) => set({ slides: s }),
  setActiveSlide: (i) => set({ activeSlideIndex: i }),
  getActiveSlide: () => {
    const { slides, activeSlideIndex } = get();
    return slides[activeSlideIndex] || null;
  },

  // Reset per-project state when opening a project, so nothing leaks between
  // projects (e.g. slide 7 selected in a 3-slide deck, stale unsaved scripts).
  projectId: null,
  resetForProject: (projectId) =>
    set({
      projectId,
      project: null,
      slides: [],
      activeSlideIndex: 0,
      pendingScripts: {},
      voiceoverStatus: {},
      // One-shot request for the Voice panel, e.g. "missing" = generate the
  // voiceovers that are still missing (set by the Generate video pre-check).
  voiceAction: null,
  setVoiceAction: (a) => set({ voiceAction: a }),

  videoJob: null,
      isPlaying: false,
      exportSettings: readJSON(`vidsync_export_${projectId}`, DEFAULT_EXPORT),
    }),

  // Export options shared by the top-bar "Generate video" button and the
  // Export tab; remembered per project.
  exportSettings: DEFAULT_EXPORT,
  setExportSettings: (patch) =>
    set((s) => {
      const next = { ...s.exportSettings, ...patch };
      try {
        localStorage.setItem(`vidsync_export_${s.projectId}`, JSON.stringify(next));
      } catch {}
      return { exportSettings: next };
    }),

  // Merge a saved script (with its server id) into the slides array.
  upsertScript: (slideId, script) =>
    set((s) => ({
      slides: s.slides.map((sl) => {
        if (sl.id !== slideId) return sl;
        const scripts = sl.scripts || [];
        const exists = scripts.some((x) => x.language === script.language);
        return {
          ...sl,
          scripts: exists
            ? scripts.map((x) =>
                x.language === script.language
                  ? { ...x, ...script, voiceovers: x.voiceovers || [] }
                  : x,
              )
            : [...scripts, { ...script, voiceovers: script.voiceovers || [] }],
        };
      }),
    })),

  // Save a script (create or update — POST /scripts upserts by slide+language)
  // and keep the store in sync. Returns the saved script.
  saveScript: async (slideId, language, text) => {
    const res = await api.post("/scripts", { slide_id: slideId, language, text });
    const saved = res.data.data;
    get().upsertScript(slideId, { id: saved.id, language, text: saved.text ?? text });
    const key = `${slideId}_${language}`;
    // Only clear the pending edit if the user hasn't typed more since.
    if (get().pendingScripts[key] === text) get().clearPendingScript(slideId, language);
    return saved;
  },

  // Save an unsaved edit for this slide+language, if there is one.
  flushPendingScript: async (slideId, language) => {
    const pending = get().pendingScripts[`${slideId}_${language}`];
    if (pending === undefined || !pending.trim()) return null;
    const saved = get().slides
      .find((sl) => sl.id === slideId)
      ?.scripts?.find((x) => x.language === language)?.text;
    if (saved === pending) {
      get().clearPendingScript(slideId, language);
      return null;
    }
    return get().saveScript(slideId, language, pending);
  },

  selectedLanguage: readLang(),
  selectedVoice: null,
  speed: 1.0,
  pitch: 0.0,
  setLanguage: (lang) => {
    try {
      localStorage.setItem("vidsync_lang", lang);
    } catch {}
    set({ selectedLanguage: lang, selectedVoice: null });
  },
  setVoice: (voice) => set({ selectedVoice: voice }),
  setSpeed: (speed) => set({ speed }),
  setPitch: (pitch) => set({ pitch }),

  pendingScripts: {},
  setPendingScript: (slideId, lang, text) =>
    set((s) => ({
      pendingScripts: { ...s.pendingScripts, [`${slideId}_${lang}`]: text },
    })),
  clearPendingScript: (slideId, lang) =>
    set((s) => {
      const n = { ...s.pendingScripts };
      delete n[`${slideId}_${lang}`];
      return { pendingScripts: n };
    }),
  getPendingScript: (slideId, lang) =>
    get().pendingScripts[`${slideId}_${lang}`],

  // Keyed by scriptId → { status, voiceoverId, audioUrl, durationSeconds }
  voiceoverStatus: {},
  setVoiceoverStatus: (scriptId, info) =>
    set((s) => ({
      voiceoverStatus: { ...s.voiceoverStatus, [scriptId]: info },
    })),

  videoJob: null,
  setVideoJob: (job) => set({ videoJob: job }),

  // Remember which side panel was open last (null = collapsed)
  rightPanel: (() => {
    try {
      const v = localStorage.getItem("vidsync_panel");
      return v === null ? "voice" : v || null;
    } catch {
      return "voice";
    }
  })(),
  isPlaying: false,
  setRightPanel: (p) => {
    try {
      localStorage.setItem("vidsync_panel", p || "");
    } catch {}
    set({ rightPanel: p });
  },
  setPlaying: (p) => set({ isPlaying: p }),
}));

export default useEditorStore;
