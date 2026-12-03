import { useEffect, useState, useRef } from "react";
import { videosAPI, musicAPI } from "../services/api";
import TransitionPicker from "./TransitionPicker";
import ResolutionPicker from "./ResolutionPicker";
import { toast } from "../store/toastStore";
import useEditorStore from "../store/editorStore";

const LANGUAGES = [
  { code: "en", label: "English", flag: "🇬🇧", voice: "Neerja / Prabhat" },
  { code: "hi", label: "हिंदी", flag: "🇮🇳", voice: "Swara / Madhur" },
  { code: "mr", label: "मराठी", flag: "🇮🇳", voice: "Aarohi / Manohar" },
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
  const { exportSettings, setExportSettings } = useEditorStore();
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
          if (v.status === "processing") startPolling(v.language, v.id);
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
    (s) => s.status === "processing",
  );

  return (
    <div className="flex flex-col gap-5">
      {/* ── Resolution picker ─────────────────────────────────────────── */}
      <div className="bg-gray-50 dark:bg-gray-700/50 rounded-2xl p-4">
        <ResolutionPicker value={resolution} onChange={setResolution} />
      </div>

      {/* ── Transition picker ─────────────────────────────────────────── */}
      <div className="bg-gray-50 dark:bg-gray-700/50 rounded-2xl p-4">
        <TransitionPicker value={transition} onChange={setTransition} />
      </div>

      {/* ── Captions toggle ───────────────────────────────────────────── */}
      <label
        className="flex items-center justify-between gap-3 bg-gray-50 dark:bg-gray-700/50
          rounded-2xl p-4 cursor-pointer"
      >
        <div>
          <p className="text-sm font-medium text-gray-900 dark:text-white">
            Burn in captions
          </p>
          <p className="text-xs text-gray-400 dark:text-gray-500">
            Overlay each slide's script as on-screen captions
          </p>
        </div>
        <input
          type="checkbox"
          checked={captions}
          onChange={(e) => setCaptions(e.target.checked)}
          className="w-5 h-5 rounded accent-blue-600 flex-shrink-0"
        />
      </label>

      {/* ── Background music ──────────────────────────────────────────── */}
      <div className="bg-gray-50 dark:bg-gray-700/50 rounded-2xl p-4 space-y-3">
        <div>
          <p className="text-sm font-medium text-gray-900 dark:text-white">
            Background Music
          </p>
          <p className="text-xs text-gray-400 dark:text-gray-500">
            Mixed quietly under the narration in every language's video
          </p>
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
          <div className="space-y-2">
            <audio
              controls
              src={project.background_music_url}
              className="w-full h-9"
            />
            <div>
              <label className="text-xs text-gray-500 dark:text-gray-400 flex justify-between mb-1">
                <span>Volume</span>
                <span>{Math.round(musicVolume * 100)}%</span>
              </label>
              <input
                type="range"
                min="0"
                max="0.5"
                step="0.01"
                value={musicVolume}
                onChange={(e) =>
                  handleMusicVolumeChange(parseFloat(e.target.value))
                }
                className="w-full"
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => musicFileRef.current?.click()}
                disabled={musicUploading}
                className="flex-1 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-gray-600
                  text-gray-600 dark:text-gray-300 hover:bg-white dark:hover:bg-gray-700 disabled:opacity-50"
              >
                {musicUploading ? "Uploading…" : "Replace"}
              </button>
              <button
                onClick={handleRemoveMusic}
                className="flex-1 py-1.5 text-xs rounded-lg border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20"
              >
                Remove
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => musicFileRef.current?.click()}
            disabled={musicUploading}
            className="w-full py-2.5 text-xs font-medium rounded-lg border-2 border-dashed
              border-gray-300 dark:border-gray-600 text-gray-500 dark:text-gray-400
              hover:border-blue-400 hover:text-blue-600 dark:hover:text-blue-400 transition disabled:opacity-50"
          >
            {musicUploading ? "Uploading…" : "+ Add background music"}
          </button>
        )}
      </div>

      {/* ── Generate All button ───────────────────────────────────────── */}
      <button
        onClick={handleGenerateAll}
        disabled={generating || anyProcessing || !anyComplete}
        className="w-full py-3 px-4 rounded-2xl font-semibold text-sm transition-all
          flex flex-col items-center justify-center gap-1
          disabled:opacity-50 disabled:cursor-not-allowed
          bg-blue-600 hover:bg-blue-700 active:scale-95 text-white shadow-sm"
      >
        <span className="flex items-center gap-2">
          {generating || anyProcessing ? (
            <>
              <span className="animate-spin inline-block text-lg">⏳</span>{" "}
              Generating…
            </>
          ) : (
            <>
              <span className="text-lg">🚀</span> Generate All 3 Videos
            </>
          )}
        </span>
        <span className="text-xs font-normal opacity-80">
          EN + हिंदी + मराठी in one click
        </span>
      </button>

      {/* ── Language cards ────────────────────────────────────────────── */}
      <div className="flex flex-col gap-3">
        {readiness.map((lang) => {
          const vs = langStatus[lang.code];
          const cfg = STATUS_CONFIG[vs.status] || STATUS_CONFIG.idle;

          return (
            <div
              key={lang.code}
              className={`rounded-2xl border overflow-hidden transition-all
                ${
                  vs.status === "ready"
                    ? "border-green-200 dark:border-green-800"
                    : vs.status === "processing"
                      ? "border-blue-200 dark:border-blue-800"
                      : vs.status === "error"
                        ? "border-red-200 dark:border-red-800"
                        : "border-gray-200 dark:border-gray-700"
                } bg-white dark:bg-gray-800`}
            >
              {/* Card header */}
              <div className="flex items-center gap-3 px-4 py-3">
                <span className="text-2xl">{lang.flag}</span>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-gray-900 dark:text-white">
                      {lang.label}
                    </span>
                    {/* Voiceover readiness */}
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-medium
                      ${
                        lang.complete
                          ? "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400"
                          : "bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400"
                      }`}
                    >
                      {lang.ready}/{lang.total} voices
                    </span>
                    {/* Status */}
                    {vs.status !== "idle" && (
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full font-medium ${cfg.bg} ${cfg.color}`}
                      >
                        {cfg.label}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">
                    {lang.voice}
                  </p>
                </div>

                {/* Action buttons */}
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {vs.status === "ready" && vs.videoUrl && (
                    <a
                      href={vs.videoUrl}
                      download={`${lang.label}_video.mp4`}
                      className="flex items-center gap-1 px-2.5 py-1.5
                        bg-green-600 hover:bg-green-700 text-white text-xs font-medium
                        rounded-lg transition-colors"
                    >
                      ⬇ Download
                    </a>
                  )}
                  {vs.status === "ready" && lang.complete && (
                    <button
                      onClick={() => handleGenerateSingle(lang.code)}
                      disabled={anyProcessing}
                      title="Re-generate"
                      className="w-7 h-7 flex items-center justify-center rounded-lg
                        border border-gray-200 dark:border-gray-600
                        text-gray-400 hover:text-gray-600 dark:hover:text-gray-300
                        hover:bg-gray-50 dark:hover:bg-gray-700
                        disabled:opacity-40 transition-colors text-xs"
                    >
                      ↺
                    </button>
                  )}
                  {(vs.status === "idle" ||
                    vs.status === "error" ||
                    vs.status === "skipped") &&
                    lang.complete && (
                      <button
                        onClick={() => handleGenerateSingle(lang.code)}
                        disabled={anyProcessing}
                        className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium
                        border border-gray-200 dark:border-gray-600
                        text-gray-600 dark:text-gray-300
                        hover:bg-gray-50 dark:hover:bg-gray-700
                        rounded-lg disabled:opacity-40 transition-colors"
                      >
                        {vs.status === "error" ? "↺ Retry" : "▶ Generate"}
                      </button>
                    )}
                </div>
              </div>

              {/* Progress bar */}
              {vs.status === "processing" && (
                <div className="px-4 pb-3">
                  <div
                    className="flex justify-between text-xs mb-1
                    text-blue-600 dark:text-blue-400"
                  >
                    <span>Rendering…</span>
                    <span>{vs.progress || 0}%</span>
                  </div>
                  <div className="w-full bg-blue-100 dark:bg-blue-900/40 rounded-full h-1.5">
                    <div
                      className="bg-blue-500 h-1.5 rounded-full transition-all duration-500"
                      style={{ width: `${vs.progress || 0}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Video metadata when ready */}
              {vs.status === "ready" && (vs.duration || vs.fileSize) && (
                <div className="px-4 pb-3 flex items-center gap-3">
                  {vs.duration && (
                    <span className="text-xs text-gray-400 dark:text-gray-500 flex items-center gap-1">
                      🕐 {formatDuration(vs.duration)}
                    </span>
                  )}
                  {vs.fileSize && (
                    <span className="text-xs text-gray-400 dark:text-gray-500 flex items-center gap-1">
                      💾 {vs.fileSize} MB
                    </span>
                  )}
                </div>
              )}

              {/* Skipped / error reason */}
              {(vs.status === "skipped" || vs.status === "error") &&
                vs.reason && (
                  <div
                    className={`px-4 pb-3 text-xs
                  ${
                    vs.status === "error"
                      ? "text-red-500 dark:text-red-400"
                      : "text-yellow-600 dark:text-yellow-400"
                  }`}
                  >
                    {vs.reason}
                  </div>
                )}
            </div>
          );
        })}
      </div>

      {/* ── Warning if nothing ready ──────────────────────────────────── */}
      {!anyComplete && (
        <div
          className="rounded-xl border border-yellow-200 dark:border-yellow-800
          bg-yellow-50 dark:bg-yellow-900/20 p-3 flex items-start gap-2"
        >
          <span className="text-yellow-500 flex-shrink-0">⚠</span>
          <p className="text-xs text-yellow-700 dark:text-yellow-400 leading-relaxed">
            Generate voiceovers for at least one language first using the{" "}
            <strong>Voice</strong> tab, then export here.
          </p>
        </div>
      )}
    </div>
  );
}
