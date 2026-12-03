import axios from "axios";
import { clearSession } from "./session";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:5001/api",
  headers: { "Content-Type": "application/json" },
});

// Attach JWT on every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Handle 401 — redirect to login, show reason if session expired.
// Login/register 401s are just "wrong password" — let the form show them.
api.interceptors.response.use(
  (res) => res,
  (err) => {
    const isAuthCall = /\/auth\/(login|register)$/.test(err.config?.url || "");
    if (err.response?.status === 401 && !isAuthCall) {
      const code = err.response?.data?.code;
      localStorage.removeItem("token");
      clearSession();
      if (code === "SESSION_EXPIRED") {
        sessionStorage.setItem(
          "logout_reason",
          "Your session has expired. Please log in again.",
        );
      }
      window.location.href = "/login";
    }
    return Promise.reject(err);
  },
);

// ─── Auth ──────────────────────────────────────────────────────────────────────
export const authAPI = {
  register: (d) => api.post("/auth/register", d),
  login: (d) => api.post("/auth/login", d),
  me: () => api.get("/auth/me"),
};

// ─── Projects ─────────────────────────────────────────────────────────────────
export const projectsAPI = {
  list: () => api.get("/projects"),
  get: (id) => api.get(`/projects/${id}`),
  create: (d) => api.post("/projects", d),
  delete: (id) => api.delete(`/projects/${id}`),
  uploadPptx: (projectId, file, onProgress) => {
    const form = new FormData();
    form.append("file", file);
    return api.post(`/projects/${projectId}/upload`, form, {
      headers: { "Content-Type": "multipart/form-data" },
      onUploadProgress: (e) =>
        onProgress && onProgress(Math.round((e.loaded / e.total) * 100)),
    });
  },
};

// ─── Background music (one shared track per project) ──────────────────────────
export const musicAPI = {
  upload: (projectId, file, volume) => {
    const form = new FormData();
    form.append("music", file);
    if (volume !== undefined) form.append("volume", volume);
    return api.post(`/projects/${projectId}/music`, form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },
  updateVolume: (projectId, volume) =>
    api.put(`/projects/${projectId}/music`, { volume }),
  remove: (projectId) => api.delete(`/projects/${projectId}/music`),
};

// ─── Slides ───────────────────────────────────────────────────────────────────
export const slidesAPI = {
  // A slide can have any number of photo overlays.
  createOverlay: (slideId, file) => {
    const form = new FormData();
    form.append("file", file);
    return api.post(`/slides/${slideId}/overlays`, form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
  },
  updateOverlay: (overlayId, d) => api.put(`/overlays/${overlayId}`, d),
  deleteOverlay: (overlayId) => api.delete(`/overlays/${overlayId}`),
};

// ─── Scripts ──────────────────────────────────────────────────────────────────
export const scriptsAPI = {
  update: (id, d) => api.put(`/scripts/${id}`, d),
  translate: (id, targetLang) =>
    api.post(`/scripts/${id}/translate`, { targetLang }),
};

// ─── Voices ───────────────────────────────────────────────────────────────────
export const voicesAPI = {
  list: (lang) => api.get("/voices", { params: { language: lang } }),
  preview: (d) => api.post("/voices/preview", d),
};

// ─── Voiceovers ───────────────────────────────────────────────────────────────
export const voiceoversAPI = {
  generate: (d) => api.post("/voiceovers/generate", d),
  status: (id) => api.get(`/voiceovers/${id}/status`),

  waitForReady: (id, onUpdate, intervalMs = 2000) =>
    new Promise((resolve, reject) => {
      const poll = setInterval(async () => {
        try {
          const { data } = await api.get(`/voiceovers/${id}/status`);
          onUpdate && onUpdate(data.data);
          if (data.data.status === "ready") {
            clearInterval(poll);
            resolve(data.data);
          } else if (data.data.status === "error") {
            clearInterval(poll);
            reject(new Error(data.data.error_message));
          }
        } catch (err) {
          clearInterval(poll);
          reject(err);
        }
      }, intervalMs);
    }),
};

// ─── Videos ───────────────────────────────────────────────────────────────────
export const videosAPI = {
  // Single language video
  generate: (d) => api.post("/videos/generate", d),

  // All 3 languages at once
  generateAll: (
    projectId,
    transition = "fade",
    resolution = "16:9",
    captions = false,
  ) =>
    api.post("/videos/generate-all", {
      projectId,
      transition,
      resolution,
      captions,
    }),

  // Get all videos for a project (all languages)
  project: (projectId) => api.get(`/videos/project/${projectId}`),

  // Poll status of one video
  status: (id) => api.get(`/videos/${id}/status`),

  waitForReady: (id, onUpdate, intervalMs = 3000) =>
    new Promise((resolve, reject) => {
      const poll = setInterval(async () => {
        try {
          const { data } = await api.get(`/videos/${id}/status`);
          onUpdate && onUpdate(data.data);
          if (data.data.status === "ready") {
            clearInterval(poll);
            resolve(data.data);
          } else if (data.data.status === "error") {
            clearInterval(poll);
            reject(new Error(data.data.error_message));
          }
        } catch (err) {
          clearInterval(poll);
          reject(err);
        }
      }, intervalMs);
    }),
};

export default api;
