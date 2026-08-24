import { create } from "zustand";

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

  selectedLanguage: "hi",
  selectedVoice: null,
  speed: 1.0,
  pitch: 0.0,
  setLanguage: (lang) => set({ selectedLanguage: lang, selectedVoice: null }),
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

  rightPanel: "voice",
  isPlaying: false,
  setRightPanel: (p) => set({ rightPanel: p }),
  setPlaying: (p) => set({ isPlaying: p }),
}));

export default useEditorStore;
