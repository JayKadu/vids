import { useEffect, useState, useRef } from "react";
import { videosAPI, musicAPI } from "../services/api";
import TransitionPicker from "./TransitionPicker";
import ResolutionPicker from "./ResolutionPicker";
import { toast } from "../store/toastStore";
import useEditorStore from "../store/editorStore";

const LANGUAGES = [
  { code: "en", label: "English", short: "EN" },
  { code: "hi", label: "हिंदी", short: "हि" },
  { code: "mr", label: "मराठी", short: "म" },
];

const STATUS_CONFIG = {
  idle: {
    color: "text-gray-400 dark:text-gray-500",
    bg: "bg-gray-100 dark:bg-gray-700",
    label: "Not started",
  },
  skipped: {
    color: "text-yellow-600 dark:text-yellow-400",
    bg: "bg-yellow-100 dark:bg-yellow-900/30",
    label: "Skipped",
  },
  pending: {
    color: "text-blue-600 dark:text-blue-400",
    bg: "bg-blue-100 dark:bg-blue-900/30",
    label: "Queued…",
  },
  processing: {
    color: "text-blue-600 dark:text-blue-400",
    bg: "bg-blue-100 dark:bg-blue-900/30",
    label: "Rendering…",
  },
  ready: {
    color: "text-green-600 dark:text-green-400",
    bg: "bg-green-100 dark:bg-green-900/30",
    label: "Ready ✓",
  },
  error: {
    color: "text-red-600 dark:text-red-400",
    bg: "bg-red-100 dark:bg-red-900/30",
    label: "Failed",
  },
};

function formatDuration(secs) {
  if (!secs) return "";
  const m = Math.floor(secs / 60);
  const s = Math.round(secs % 60);
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export default function BulkExport({ projectId, project, slides, voiceoverStatus }) {
  const [langStatus, setLangStatus] = useState({
    en: { status: "idle" },
    hi: { status: "idle" },
    mr: { status: "idle" },
  });
  const [generating, setGenerating] = useState(false);
  // Shared with the top-bar "Generate video" button and remembered per project
  const { exportSettings, setExportSettings, setLanguage, setRightPanel, setVoiceAction } =
    useEditorStore();
  const { transition, resolution, captions } = exportSettings;
  const setTransition = (v) => setExportSettings({ transition: v });
  const setResolution = (v) => setExportSettings({ resolution: v });
  const setCaptions = (v) =>
    setExportSettings({ captions: typeof v === "function" ? v(captions) : v });
  const [musicUploading, setMusicUploading] = useState(false);
  const [musicVolume, setMusicVolume] = useState(
    project?.background_music_volume ?? 0.15,
  );
  const musicFileRef = useRef();
  const pollRefs = useRef({});

  useEffect(() => {
    setMusicVolume(project?.background_music_volume ?? 0.15);
  }, [project?.background_music_volume]);

  async function refreshProject() {
    if (window.__refreshEditorSlides) await window.__refreshEditorSlides();
  }

  async function handleUploadMusic(file) {
    setMusicUploading(true);
    try {
      await musicAPI.upload(projectId, file, musicVolume);
      await refreshProject();
    } catch (err) {
      toast.error(
        "Failed to upload music: " +
          (err.response?.data?.message || err.message),
      );
    } finally {
      setMusicUploading(false);
    }
  }

  function handleMusicVolumeChange(v) {
    setMusicVolume(v);
    clearTimeout(handleMusicVolumeChange._t);
    handleMusicVolumeChange._t = setTimeout(async () => {
      try {
        await musicAPI.updateVolume(projectId, v);
      } catch (err) {
        console.error("Failed to save music volume:", err.message);
      }
    }, 400);
  }

  async function handleRemoveMusic() {
    try {
      await musicAPI.remove(projectId);
      await refreshProject();
    } catch (err) {
      toast.error(
        "Failed to remove music: " +
          (err.response?.data?.message || err.message),
      );
    }
  }

  // Load existing videos on mount
  useEffect(() => {
    if (!projectId) return;
    videosAPI
      .project(projectId)
      .then((res) => {
        const videos = res.data.data;
        const updated = {
          en: { status: "idle" },
          hi: { status: "idle" },
          mr: { status: "idle" },
        };
        for (const v of videos) {
          if (!updated[v.language]) continue;
          updated[v.language] = {
            status: v.status,
            videoId: v.id,
            videoUrl: v.video_url,
            progress: v.progress || 0,
            fileSize: v.file_size_mb,
            duration: v.duration_seconds,
            reason: v.error_message,
          };
          // Resume polling if still processing
          if (v.status === "processing" || v.status === "pending")
            startPolling(v.language, v.id);
        }
        setLangStatus(updated);
      })
      .catch(() => {});
  }, [projectId]);

  function startPolling(lang, videoId) {
    if (pollRefs.current[lang]) clearInterval(pollRefs.current[lang]);
    pollRefs.current[lang] = setInterval(async () => {
      try {
        const res = await videosAPI.status(videoId);
        const v = res.data.data;
        setLangStatus((prev) => ({
          ...prev,
          [lang]: {
            ...prev[lang],
            status: v.status,
            progress: v.progress || 0,
            videoUrl: v.video_url,
            fileSize: v.file_size_mb,
            duration: v.duration_seconds,
            reason: v.error_message,
          },
        }));
        if (v.status === "ready" || v.status === "error") {
          clearInterval(pollRefs.current[lang]);
          delete pollRefs.current[lang];
        }
      } catch {
        clearInterval(pollRefs.current[lang]);
      }
    }, 2500);
  }

  useEffect(
    () => () => {
      Object.values(pollRefs.current).forEach(clearInterval);
    },
    [],
  );

  // Which languages have complete voiceovers
  function getReadiness() {
    return LANGUAGES.map((lang) => {
      const total = slides.length;
      const ready = slides.filter((slide) => {
        const script = slide.scripts?.find((s) => s.language === lang.code);
        const fromStore = script ? voiceoverStatus[script.id] : null;
        return (
          fromStore?.status === "ready" ||
          script?.voiceovers?.some((v) => v.status === "ready")
        );
      }).length;
      return { ...lang, ready, total, complete: ready === total && total > 0 };
    });
  }

  async function handleGenerateAll() {
    setGenerating(true);
    try {
      const res = await videosAPI.generateAll(
        projectId,
        transition,
        resolution,
        captions,
      );
      const results = res.data.data;
      setLangStatus((prev) => {
        const updated = { ...prev };
        for (const [lang, result] of Object.entries(results)) {
          if (result.status === "processing") {
            updated[lang] = {
              status: "processing",
              videoId: result.videoId,
              progress: 0,
            };
            startPolling(lang, result.videoId);
          } else if (result.status === "skipped") {
            updated[lang] = { status: "skipped", reason: result.reason };
          }
        }
        return updated;
      });
    } catch (err) {
      toast.error(
        "Bulk export failed: " + (err.response?.data?.message || err.message),
      );
    } finally {
      setGenerating(false);
    }
  }

  async function handleGenerateSingle(langCode) {
    setLangStatus((prev) => ({
      ...prev,
      [langCode]: { status: "processing", progress: 0 },
    }));
    try {
      const res = await videosAPI.generate({
        projectId,
        language: langCode,
        transition,
        resolution,
        captions,
      });
      const videoId = res.data.data.videoId;
      setLangStatus((prev) => ({
        ...prev,
        [langCode]: { status: "processing", videoId, progress: 0 },
      }));
      startPolling(langCode, videoId);
    } catch (err) {
      setLangStatus((prev) => ({
        ...prev,
        [langCode]: {
          status: "error",
          reason: err.response?.data?.message || err.message,
        },
      }));
    }
  }

  const readiness = getReadiness();
  const anyComplete = readiness.some((r) => r.complete);
  const anyProcessing = Object.values(langStatus).some(
    (s) => s.status === "processing" || s.status === "pending",
  );

  const completeCount = readiness.filter((r) => r.complete).length;
  const busy = generating || anyProcessing;

  function addVoiceovers(code) {
    setLanguage(code);
    setRightPanel("voice");
    setVoiceAction("missing");
  }

  const section = "rounded-xl border border-gray-200 dark:border-gray-800 p-3";
  const label = "text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider";

  return (
    <div className="flex flex-col gap-4">
      {/* ── Settings ─────────────────────────────────────────────────── */}
      <div className={section}>
        <ResolutionPicker value={resolution} onChange={setResolution} />
      </div>

      <div className={section}>
        <TransitionPicker value={transition} onChange={setTransition} />
      </div>

      <label className={`${section} flex items-center justify-between gap-3 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/50 transition`}>
        <div>
          <p className="text-sm font-medium text-gray-900 dark:text-white">Captions</p>
          <p className="text-xs text-gray-500 dark:text-gray-400">Show each slide's script on screen</p>
        </div>
        <input
          type="checkbox"
          checked={captions}
          onChange={(e) => setCaptions(e.target.checked)}
          className="sr-only peer"
        />
        <span
          aria-hidden="true"
          className="relative w-10 h-6 shrink-0 rounded-full bg-gray-300 dark:bg-gray-600 transition peer-checked:bg-blue-600 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500
            after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-4"
        />
      </label>

      <div className={`${section} space-y-3`}>
        <div>
          <p className={label}>Background music</p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Plays quietly under the narration in every language.</p>
        </div>
        <input
          ref={musicFileRef}
          type="file"
          accept="audio/mpeg,audio/wav,audio/mp4,audio/aac,audio/ogg,.mp3,.wav,.m4a,.aac,.ogg"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleUploadMusic(file);
            e.target.value = "";
          }}
        />
        {project?.background_music_url ? (
          <div className="space-y-3">
            <audio controls src={project.background_music_url} className="w-full h-9" />
            <div>
              <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400 mb-1">
                <span>Volume</span>
                <span className="tabular-nums">{Math.round(musicVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="0.5"
                step="0.01"
                value={musicVolume}
                onChange={(e) => handleMusicVolumeChange(parseFloat(e.target.value))}
                className="w-full accent-blue-600"
                aria-label="Music volume"
              />
            </div>
            <div className="flex gap-2">
              <button onClick={() => musicFileRef.current?.click()} disabled={musicUploading} className="btn-secondary flex-1 text-xs py-1.5">
                {musicUploading ? "Uploading…" : "Replace"}
              </button>
              <button
                onClick={handleRemoveMusic}
                className="btn flex-1 text-xs py-1.5 border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
              >
                Remove
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => musicFileRef.current?.click()}
            disabled={musicUploading}
            className="w-full py-3 text-xs font-medium rounded-lg border-2 border-dashed border-gray-300 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 transition disabled:opacity-50"
          >
            {musicUploading ? "Uploading…" : "+ Add music (MP3, WAV, M4A)"}
          </button>
        )}
      </div>

      {/* ── Export ───────────────────────────────────────────────────── */}
      <div className="pt-1">
        <p className={`${label} mb-2`}>Export</p>
        <div className="flex flex-col gap-2">
          {readiness.map((lang) => {
            const vs = langStatus[lang.code];
            const cfg = STATUS_CONFIG[vs.status] || STATUS_CONFIG.idle;
            const rendering = vs.status === "processing" || vs.status === "pending";
            return (
              <div
                key={lang.code}
                className={`rounded-xl border p-3 transition ${
                  vs.status === "ready"
                    ? "border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-900/10"
                    : vs.status === "error"
                      ? "border-red-200 dark:border-red-900"
                      : rendering
                        ? "border-blue-200 dark:border-blue-900"
                        : "border-gray-200 dark:border-gray-800"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 shrink-0 rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 text-xs font-bold flex items-center justify-center">
                    {lang.short}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-semibold text-gray-900 dark:text-white">{lang.label}</span>
                      {vs.status !== "idle" && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${cfg.bg} ${cfg.color}`}>{cfg.label}</span>
                      )}
                    </div>
                    <p className={`text-xs ${lang.complete ? "text-gray-500 dark:text-gray-400" : "text-amber-600 dark:text-amber-400"}`}>
                      {lang.ready}/{lang.total} voiceovers
                      {vs.status === "ready" && vs.duration ? ` · ${formatDuration(vs.duration)}` : ""}
                      {vs.status === "ready" && vs.fileSize ? ` · ${vs.fileSize} MB` : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!lang.complete ? (
                      <button
                        onClick={() => addVoiceovers(lang.code)}
                        className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Add voiceovers →
                      </button>
                    ) : vs.status === "ready" && vs.videoUrl ? (
                      <>
                        <button
                          onClick={() => handleGenerateSingle(lang.code)}
                          disabled={busy}
                          title="Render again with the current settings"
                          aria-label={`Re-render ${lang.label}`}
                          className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h5M20 20v-5h-5M5.5 15a7 7 0 0012.4 2.5M18.5 9A7 7 0 006.1 6.5" /></svg>
                        </button>
                        <a
                          href={vs.videoUrl}
                          download={`${lang.code}_video.mp4`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-primary text-xs px-3 py-1.5"
                        >
                          Download
                        </a>
                      </>
                    ) : !rendering ? (
                      <button onClick={() => handleGenerateSingle(lang.code)} disabled={busy} className="btn-secondary text-xs px-3 py-1.5">
                        {vs.status === "error" ? "Retry" : "Render"}
                      </button>
                    ) : null}
                  </div>
                </div>

                {rendering && (
                  <div className="mt-3">
                    <div className="flex justify-between text-[11px] text-blue-600 dark:text-blue-400 mb-1">
                      <span>{vs.status === "pending" ? "Waiting for the renderer…" : "Rendering…"}</span>
                      <span className="tabular-nums">{vs.progress || 0}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-blue-100 dark:bg-blue-950 overflow-hidden">
                      <div className="h-full bg-blue-600 rounded-full transition-all duration-500" style={{ width: `${vs.progress || 0}%` }} />
                    </div>
                  </div>
                )}

                {(vs.status === "skipped" || vs.status === "error") && vs.reason && (
                  <p className={`mt-2 text-xs ${vs.status === "error" ? "text-red-600 dark:text-red-400" : "text-amber-600 dark:text-amber-400"}`}>
                    {vs.reason}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <button
          onClick={handleGenerateAll}
          disabled={busy || completeCount === 0}
          className="btn-primary w-full py-2.5 mt-3"
        >
          {busy ? (
            <>
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              Rendering…
            </>
          ) : completeCount === 0 ? (
            "No language is ready yet"
          ) : (
            `Render ${completeCount === 3 ? "all 3 languages" : `${completeCount} ready language${completeCount > 1 ? "s" : ""}`}`
          )}
        </button>
        {completeCount === 0 && (
          <p className="mt-2 text-xs text-center text-gray-500 dark:text-gray-400">
            A language is ready once every slide has a voiceover.
          </p>
        )}
      </div>
    </div>
  );
}
