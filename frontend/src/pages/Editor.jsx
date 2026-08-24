import {
  useEffect,
  useLayoutEffect,
  useState,
  useRef,
  useCallback,
} from "react";
import { useParams, useNavigate } from "react-router-dom";
import useEditorStore from "../store/editorStore";
import { projectsAPI, videosAPI, slidesAPI } from "../services/api";
import VoicePanel from "../components/Voice/VoicePanel";
import BulkExport from "./BulkExport";
import ScriptEditor from "../components/Script/ScriptEditor";
import Waveform from "../components/Waveform";

const LANG_LABELS = { en: "English", hi: "हिंदी", mr: "मराठी" };

const RIGHT_PANEL_TABS = [
  { id: "voice", icon: "🎙", label: "Voice" },
  { id: "text", icon: "📝", label: "Script" },
  { id: "slides", icon: "🗂", label: "Slides" },
  { id: "photo", icon: "🖼", label: "Photo" },
  { id: "export", icon: "🚀", label: "Export" },
];

export default function EditorPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const {
    project,
    setProject,
    slides,
    setSlides,
    activeSlideIndex,
    setActiveSlide,
    rightPanel,
    setRightPanel,
    selectedLanguage,
    voiceoverStatus,
    videoJob,
    setVideoJob,
    isPlaying,
    setPlaying,
  } = useEditorStore();

  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [overlayUploading, setOverlayUploading] = useState(false);

  // Audio playback refs
  const audioRef = useRef(null); // current Audio object
  const playingFromRef = useRef(0); // slide index playback started from
  const isPlayingRef = useRef(false); // mirror of isPlaying for use inside callbacks

  // Photo overlay: drag/resize refs
  const previewImgRef = useRef(null);
  const previewContainerRef = useRef(null);
  const overlayFileInputRef = useRef(null);
  const overlayDragValueRef = useRef(null); // latest {x,y,width,height} while dragging
  const [overlayDrag, setOverlayDrag] = useState(null);
  const [slideRect, setSlideRect] = useState(null); // on-screen rect of rendered slide image
  const [selectedOverlayId, setSelectedOverlayId] = useState(null); // which overlay shows border/handles

  // Timeline: zoom + playhead
  const [zoomPercent, setZoomPercent] = useState(100);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const BASE_PX_PER_SEC = 30;
  const pxPerSecond = BASE_PX_PER_SEC * (zoomPercent / 100);

  // Keep ref in sync with state
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  // ── Load project ──────────────────────────────────────────────────────────
  const loadProject = useCallback(
    () =>
      projectsAPI.get(id).then((r) => {
        setProject(r.data.data);
        setSlides(r.data.data.slides || []);
      }),
    [id],
  );

  useEffect(() => {
    loadProject().finally(() => setLoading(false));
  }, [loadProject]);

  useEffect(() => {
    window.__refreshEditorSlides = loadProject;
    return () => {
      delete window.__refreshEditorSlides;
    };
  }, [loadProject]);

  // ── Photo overlay: helpers ───────────────────────────────────────────────
  // A slide can have any number of photo overlays (slides[i].overlays), each
  // independently positioned/sized/opacity-adjusted.
  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  function activeOverlays() {
    return slides[activeSlideIndex]?.overlays || [];
  }

  function updateOverlayInSlide(overlayId, patch) {
    setSlides(
      slides.map((s, i) =>
        i === activeSlideIndex
          ? {
              ...s,
              overlays: (s.overlays || []).map((o) =>
                o.id === overlayId ? { ...o, ...patch } : o,
              ),
            }
          : s,
      ),
    );
  }

  async function handleUploadPhoto(file) {
    const slide = slides[activeSlideIndex];
    if (!slide || !file) return;
    setOverlayUploading(true);
    try {
      const res = await slidesAPI.createOverlay(slide.id, file);
      const newOverlay = res.data.data;
      setSlides(
        slides.map((s, i) =>
          i === activeSlideIndex
            ? { ...s, overlays: [...(s.overlays || []), newOverlay] }
            : s,
        ),
      );
      setSelectedOverlayId(newOverlay.id);
    } catch (err) {
      alert(
        "Failed to upload photo: " + (err.response?.data?.message || err.message),
      );
    } finally {
      setOverlayUploading(false);
    }
  }

  async function handleRemovePhoto(overlayId) {
    try {
      await slidesAPI.deleteOverlay(overlayId);
      setSlides(
        slides.map((s, i) =>
          i === activeSlideIndex
            ? { ...s, overlays: (s.overlays || []).filter((o) => o.id !== overlayId) }
            : s,
        ),
      );
      setSelectedOverlayId((cur) => (cur === overlayId ? null : cur));
    } catch (err) {
      alert(
        "Failed to remove photo: " + (err.response?.data?.message || err.message),
      );
    }
  }

  async function saveOverlayGeometry(overlayId, geometry) {
    try {
      await slidesAPI.updateOverlay(overlayId, geometry);
    } catch (err) {
      console.error("Failed to save photo position:", err.message);
    }
  }

  function handleOpacityChange(overlayId, opacity) {
    updateOverlayInSlide(overlayId, { opacity });
    clearTimeout(handleOpacityChange._t);
    handleOpacityChange._t = setTimeout(
      () => saveOverlayGeometry(overlayId, { opacity }),
      300,
    );
  }

  // Returns the on-screen rect of the rendered slide image, relative to the
  // preview container (so we can position the overlay box absolutely inside it).
  function getSlideRectInContainer() {
    const img = previewImgRef.current;
    const container = previewContainerRef.current;
    if (!img || !container) return null;
    const imgRect = img.getBoundingClientRect();
    const contRect = container.getBoundingClientRect();
    return {
      left: imgRect.left - contRect.left,
      top: imgRect.top - contRect.top,
      width: imgRect.width,
      height: imgRect.height,
    };
  }

  function handleOverlayPointerDown(e, mode, overlay) {
    e.stopPropagation();
    e.preventDefault();
    const rect = getSlideRectInContainer();
    if (!rect) return;
    setSelectedOverlayId(overlay.id);
    setOverlayDrag({
      mode, // 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
      overlayId: overlay.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      rectWidth: rect.width,
      rectHeight: rect.height,
      orig: {
        x: overlay.x,
        y: overlay.y,
        width: overlay.width,
        height: overlay.height,
      },
    });
  }

  // Deselect the photo overlay (hide handles) whenever the active slide changes
  useEffect(() => {
    setSelectedOverlayId(null);
  }, [activeSlideIndex]);

  // Recompute the rendered slide image's on-screen box whenever the active
  // slide changes or the window resizes, so the overlay box can be lined up.
  useLayoutEffect(() => {
    function recompute() {
      setSlideRect(getSlideRectInContainer());
    }
    recompute();
    window.addEventListener("resize", recompute);
    return () => window.removeEventListener("resize", recompute);
  }, [activeSlideIndex, slides[activeSlideIndex]?.image_url]);

  useEffect(() => {
    if (!overlayDrag) return;

    const MIN_SIZE = 0.04;

    function onMove(e) {
      const dxFrac = (e.clientX - overlayDrag.startClientX) / overlayDrag.rectWidth;
      const dyFrac = (e.clientY - overlayDrag.startClientY) / overlayDrag.rectHeight;
      const { orig, mode } = overlayDrag;

      let next;
      if (mode === "move") {
        next = {
          x: clamp(orig.x + dxFrac, 0, 1 - orig.width),
          y: clamp(orig.y + dyFrac, 0, 1 - orig.height),
          width: orig.width,
          height: orig.height,
        };
      } else {
        next = { ...orig };

        if (mode.includes("e")) {
          next.width = clamp(orig.width + dxFrac, MIN_SIZE, 1 - orig.x);
        }
        if (mode.includes("w")) {
          const newX = clamp(orig.x + dxFrac, 0, orig.x + orig.width - MIN_SIZE);
          next.width = orig.x + orig.width - newX;
          next.x = newX;
        }
        if (mode.includes("s")) {
          next.height = clamp(orig.height + dyFrac, MIN_SIZE, 1 - orig.y);
        }
        if (mode.includes("n")) {
          const newY = clamp(orig.y + dyFrac, 0, orig.y + orig.height - MIN_SIZE);
          next.height = orig.y + orig.height - newY;
          next.y = newY;
        }
      }

      overlayDragValueRef.current = next;
      updateOverlayInSlide(overlayDrag.overlayId, {
        x: next.x,
        y: next.y,
        width: next.width,
        height: next.height,
      });
    }

    function onUp() {
      const { overlayId, orig } = overlayDrag;
      const value = overlayDragValueRef.current;
      setOverlayDrag(null);
      overlayDragValueRef.current = null;
      // Skip the save if this was just a click-to-select with no actual movement
      const changed =
        value &&
        (value.x !== orig.x ||
          value.y !== orig.y ||
          value.width !== orig.width ||
          value.height !== orig.height);
      if (changed) saveOverlayGeometry(overlayId, value);
    }

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlayDrag]);

  // ── Helpers ───────────────────────────────────────────────────────────────
  function getAudioUrl(slide) {
    if (!slide) return null;
    const script = slide.scripts?.find((s) => s.language === selectedLanguage);
    if (!script) return null;
    const fromStore = voiceoverStatus[script.id];
    if (fromStore?.status === "ready" && fromStore.audioUrl)
      return fromStore.audioUrl;
    return (
      script.voiceovers?.find((v) => v.status === "ready")?.audio_url || null
    );
  }

  function getSlideDuration(slide) {
    if (!slide) return 5;
    const script = slide.scripts?.find((s) => s.language === selectedLanguage);
    if (script) {
      const fromStore = voiceoverStatus[script.id];
      if (fromStore?.durationSeconds) return fromStore.durationSeconds;
      const vo = script.voiceovers?.find((v) => v.status === "ready");
      if (vo?.duration_seconds) return vo.duration_seconds;
    }
    return slide.duration_seconds || 5;
  }

  function getTotalDurationSeconds() {
    return slides.reduce((sum, s) => sum + getSlideDuration(s), 0);
  }

  function getTotalDuration() {
    const total = getTotalDurationSeconds();
    const mins = Math.floor(total / 60);
    const secs = Math.round(total % 60);
    return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
  }

  // mm:ss.d — e.g. 88.4 -> "01:28.4"
  function formatClock(totalSeconds) {
    const s = Math.max(0, totalSeconds || 0);
    const m = Math.floor(s / 60);
    const rem = (s % 60).toFixed(1).padStart(4, "0");
    return `${String(m).padStart(2, "0")}:${rem}`;
  }

  // Seconds of every slide before this index — used to place clips/playhead
  // along the timeline's shared pixel scale.
  function cumulativeSecondsBefore(index) {
    let acc = 0;
    for (let j = 0; j < index; j++) acc += getSlideDuration(slides[j]);
    return acc;
  }

  function clipWidthPx(slide) {
    return Math.max(28, getSlideDuration(slide) * pxPerSecond);
  }

  function narrationLabel(slide) {
    const script = slide.scripts?.find((s) => s.language === selectedLanguage);
    const text = script?.text?.trim();
    if (!text) return "No script";
    const words = text.split(/\s+/);
    const snippet = words.slice(0, 4).join(" ");
    return `${snippet}${words.length > 4 ? "…" : ""} - Narrator`;
  }

  // ── Stop all playback ─────────────────────────────────────────────────────
  function stopPlayback() {
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.ontimeupdate = null;
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlaying(false);
    isPlayingRef.current = false;
    setCurrentTimeSec(0);
  }

  // ── Play from a given slide index continuously ────────────────────────────
  function playFromSlide(startIndex) {
    // Build ordered list of slides that have audio, starting from startIndex
    const queue = [];
    for (let i = startIndex; i < slides.length; i++) {
      const url = getAudioUrl(slides[i]);
      if (url) queue.push({ index: i, url });
    }

    if (queue.length === 0) {
      alert(
        'No voiceovers found from this slide.\nGenerate voiceovers first using "Generate All Slides" in the Voice tab.',
      );
      return;
    }

    playingFromRef.current = startIndex;
    setPlaying(true);
    isPlayingRef.current = true;

    let queueIndex = 0;

    function playNext() {
      // Check if user stopped
      if (!isPlayingRef.current) return;

      if (queueIndex >= queue.length) {
        // Reached the end
        stopPlayback();
        return;
      }

      const { index, url } = queue[queueIndex];
      setActiveSlide(index);

      const audio = new Audio(url);
      audioRef.current = audio;
      const baseSec = cumulativeSecondsBefore(index);

      audio.ontimeupdate = () => {
        setCurrentTimeSec(baseSec + audio.currentTime);
      };

      audio.onended = () => {
        queueIndex++;
        playNext();
      };

      audio.onerror = () => {
        // Skip broken audio and continue
        queueIndex++;
        playNext();
      };

      audio.play().catch(() => {
        queueIndex++;
        playNext();
      });
    }

    // Stop any existing audio first
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.pause();
      audioRef.current = null;
    }

    playNext();
  }

  // ── Play / Pause button handler ───────────────────────────────────────────
  function handlePlayPause() {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    playFromSlide(activeSlideIndex);
  }

  // Stop audio when language changes
  useEffect(() => {
    stopPlayback();
  }, [selectedLanguage]);

  // ── Video generation ──────────────────────────────────────────────────────
  async function handleGenerateVideo() {
    setGenerating(true);
    try {
      const res = await videosAPI.generate({
        projectId: id,
        language: selectedLanguage,
      });
      const { videoId } = res.data.data;
      setVideoJob({ videoId, status: "processing", progress: 0 });
      await videosAPI.waitForReady(videoId, (video) =>
        setVideoJob({
          videoId,
          status: video.status,
          progress: video.progress,
          videoUrl: video.video_url,
        }),
      );
    } catch (err) {
      alert(
        "Video generation failed: " +
          (err.response?.data?.message || err.message),
      );
      setVideoJob(null);
    } finally {
      setGenerating(false);
    }
  }

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-white dark:bg-gray-900">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-gray-500 dark:text-gray-400">Loading project…</p>
        </div>
      </div>
    );
  }

  const hasAudioOnActive = !!getAudioUrl(slides[activeSlideIndex]);

  return (
    <div className="h-screen flex bg-gray-100 dark:bg-gray-900 overflow-hidden font-sans">
      {/* ── Center ───────────────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top bar */}
        <div className="h-12 bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 flex items-center px-4 gap-3">
          <button
            onClick={() => {
              stopPlayback();
              navigate("/");
            }}
            className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 text-lg"
          >
            ←
          </button>
          <div className="min-w-0">
            <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
              {project?.title}
            </p>
            <p className="text-xs text-gray-400">
              {slides.length} slides · {getTotalDuration()}
            </p>
          </div>

          <div className="flex-1" />

          <button
            onClick={handleGenerateVideo}
            disabled={generating}
            className="px-4 py-1.5 bg-blue-600 text-white text-sm rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 transition flex items-center gap-2"
          >
            {generating ? "⏳ Generating…" : "▶ Generate Video"}
          </button>
        </div>

        {/* Slide preview */}
        <div
          ref={previewContainerRef}
          onMouseDown={() => setSelectedOverlayId(null)}
          className="flex-1 bg-gray-900 flex items-center justify-center relative overflow-hidden"
        >
          {slides[activeSlideIndex]?.image_url ? (
            <img
              ref={previewImgRef}
              src={slides[activeSlideIndex].image_url}
              alt={`Slide ${activeSlideIndex + 1}`}
              className="max-w-full max-h-full object-contain shadow-2xl"
              onLoad={() => setSlideRect(getSlideRectInContainer())}
            />
          ) : (
            <div className="w-96 h-56 bg-gray-700 rounded-lg flex items-center justify-center text-gray-400">
              Slide {activeSlideIndex + 1}
            </div>
          )}

          {/* Photo overlays — click one to select, then drag to move or drag a handle to resize */}
          {slideRect &&
            activeOverlays().map((overlay) => {
              const isSelected = selectedOverlayId === overlay.id;
              return (
                <div
                  key={overlay.id}
                  onMouseDown={(e) => handleOverlayPointerDown(e, "move", overlay)}
                  className={`absolute cursor-move
                    ${isSelected ? "border-2 border-dashed border-blue-400" : "border-2 border-transparent hover:border-blue-400/50"}`}
                  style={{
                    left: slideRect.left + overlay.x * slideRect.width,
                    top: slideRect.top + overlay.y * slideRect.height,
                    width: overlay.width * slideRect.width,
                    height: overlay.height * slideRect.height,
                  }}
                >
                  <img
                    src={overlay.image_url}
                    alt="Photo overlay"
                    draggable={false}
                    className="w-full h-full pointer-events-none select-none"
                    style={{ opacity: overlay.opacity ?? 1 }}
                  />

                  {isSelected && (
                    <>
                      {/* Remove button — floats clear above the box so it doesn't
                          collide with the NE resize handle */}
                      <button
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={() => handleRemovePhoto(overlay.id)}
                        title="Remove photo"
                        className="absolute -top-8 -right-1 w-6 h-6 rounded-full bg-red-500 text-white text-sm leading-6 shadow hover:bg-red-600 transition"
                      >
                        ×
                      </button>

                      {/* Resize handles — 4 corners + 4 edges */}
                      {[
                        { mode: "nw", cls: "-top-1.5 -left-1.5 cursor-nwse-resize" },
                        { mode: "n", cls: "-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize" },
                        { mode: "ne", cls: "-top-1.5 -right-1.5 cursor-nesw-resize" },
                        { mode: "e", cls: "top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize" },
                        { mode: "se", cls: "-bottom-1.5 -right-1.5 cursor-nwse-resize" },
                        { mode: "s", cls: "-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize" },
                        { mode: "sw", cls: "-bottom-1.5 -left-1.5 cursor-nesw-resize" },
                        { mode: "w", cls: "top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize" },
                      ].map((h) => (
                        <div
                          key={h.mode}
                          onMouseDown={(e) => handleOverlayPointerDown(e, h.mode, overlay)}
                          className={`absolute w-3 h-3 bg-blue-400 border border-white rounded-sm ${h.cls}`}
                        />
                      ))}
                    </>
                  )}
                </div>
              );
            })}

          {/* Badges */}
          <div className="absolute top-3 left-3 bg-black/50 text-white text-xs px-2.5 py-1 rounded-full">
            {activeSlideIndex + 1} / {slides.length}
          </div>
          <div className="absolute top-3 right-3 bg-blue-600/90 text-white text-xs px-2.5 py-1 rounded-full">
            {LANG_LABELS[selectedLanguage]}
          </div>

          {/* "Now Playing" overlay when playing */}
          {isPlaying && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-blue-600/80 text-white text-xs px-3 py-1 rounded-full flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 bg-white rounded-full animate-pulse inline-block" />
              Playing slide {activeSlideIndex + 1}…
            </div>
          )}

          {/* Playback controls */}
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-3 bg-black/60 rounded-full px-5 py-2.5">
            {/* Prev */}
            <button
              onClick={() => {
                stopPlayback();
                setActiveSlide(Math.max(0, activeSlideIndex - 1));
              }}
              className="text-white hover:text-gray-300 text-lg disabled:opacity-40"
              disabled={activeSlideIndex === 0}
            >
              ⏮
            </button>

            {/* Play / Pause — always visible, plays from current slide */}
            <button
              onClick={handlePlayPause}
              title={
                isPlaying
                  ? "Stop"
                  : hasAudioOnActive
                    ? "Play all from here"
                    : "No voiceover on this slide"
              }
              className={`w-12 h-12 rounded-full flex items-center justify-center transition-all text-white text-xl shadow-lg
                ${
                  isPlaying
                    ? "bg-red-500 hover:bg-red-600"
                    : hasAudioOnActive
                      ? "bg-blue-600 hover:bg-blue-700"
                      : "bg-gray-600 opacity-60 cursor-not-allowed"
                }`}
            >
              {isPlaying ? "⏹" : "▶"}
            </button>

            {/* Next */}
            <button
              onClick={() => {
                stopPlayback();
                setActiveSlide(
                  Math.min(slides.length - 1, activeSlideIndex + 1),
                );
              }}
              className="text-white hover:text-gray-300 text-lg disabled:opacity-40"
              disabled={activeSlideIndex === slides.length - 1}
            >
              ⏭
            </button>

            {/* Duration */}
            <span className="text-white text-xs font-mono ml-1 min-w-10">
              {(() => {
                const d = getSlideDuration(slides[activeSlideIndex]);
                return `${typeof d === "number" ? d.toFixed(1) : d}s`;
              })()}
            </span>

            {hasAudioOnActive && (
              <span className="text-green-400 text-sm">🎙</span>
            )}
          </div>
        </div>

        {/* Timeline */}
        <div className="flex-shrink-0 bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 flex flex-col">
          {/* Toolbar: play/pause + clock, zoom */}
          <div className="h-10 flex items-center justify-between px-4 border-b border-gray-100 dark:border-gray-700">
            <div className="flex items-center gap-2.5">
              <button
                onClick={handlePlayPause}
                title={isPlaying ? "Stop" : "Play"}
                className={`w-7 h-7 rounded-full flex items-center justify-center text-white text-xs transition
                  ${isPlaying ? "bg-red-500 hover:bg-red-600" : "bg-blue-600 hover:bg-blue-700"}`}
              >
                {isPlaying ? "⏹" : "▶"}
              </button>
              <span className="text-xs font-mono">
                <span
                  className={
                    isPlaying
                      ? "text-blue-600 dark:text-blue-400 font-semibold"
                      : "text-gray-500 dark:text-gray-400"
                  }
                >
                  {formatClock(currentTimeSec)}
                </span>
                <span className="text-gray-400 dark:text-gray-500">
                  {" "}
                  / {formatClock(getTotalDurationSeconds())}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-gray-400 dark:text-gray-500 text-xs">🔍</span>
              <input
                type="range"
                min="25"
                max="200"
                step="5"
                value={zoomPercent}
                onChange={(e) => setZoomPercent(parseInt(e.target.value))}
                className="w-24"
              />
              <span className="text-xs text-gray-500 dark:text-gray-400 w-9 text-right">
                {zoomPercent}%
              </span>
            </div>
          </div>

          {/* Multi-track area */}
          <div className="overflow-x-auto">
            <div
              className="relative"
              style={{ width: Math.max(1, slides.reduce((sum, s) => sum + clipWidthPx(s), 0)) }}
            >
              {/* Playhead */}
              {isPlaying && (
                <div
                  className="absolute top-0 bottom-0 w-px bg-blue-500 z-10 pointer-events-none"
                  style={{ left: currentTimeSec * pxPerSecond }}
                />
              )}

              {/* Video track */}
              <div className="flex h-28">
                {slides.map((slide, i) => {
                  const script = slide.scripts?.find(
                    (s) => s.language === selectedLanguage,
                  );
                  const hasVoice =
                    script?.voiceovers?.some((v) => v.status === "ready") ||
                    voiceoverStatus[script?.id]?.status === "ready";
                  const isActive = i === activeSlideIndex;
                  const w = clipWidthPx(slide);

                  return (
                    <div key={slide.id} className="relative flex-shrink-0" style={{ width: w }}>
                      <button
                        onClick={() => {
                          stopPlayback();
                          setActiveSlide(i);
                        }}
                        className={`w-full h-full border-2 overflow-hidden relative
                          ${
                            isActive
                              ? isPlaying
                                ? "border-red-400"
                                : "border-blue-500"
                              : "border-transparent hover:border-gray-300 dark:hover:border-gray-600"
                          }`}
                      >
                        {slide.image_url ? (
                          <img
                            src={slide.image_url}
                            alt={`Slide ${i + 1}`}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full bg-gray-800 flex items-center justify-center text-gray-500 text-xs">
                            S{i + 1}
                          </div>
                        )}
                        <span className="absolute bottom-0.5 left-1 text-[10px] text-white bg-black/50 px-1 rounded-sm leading-tight">
                          S{i + 1} · {getSlideDuration(slide).toFixed?.(1) ?? getSlideDuration(slide)}s
                        </span>
                        {hasVoice && (
                          <span className="absolute top-1 right-1 w-1.5 h-1.5 bg-green-400 rounded-full" />
                        )}
                        {isPlaying && isActive && (
                          <span className="absolute top-1 left-1 w-1.5 h-1.5 bg-blue-400 rounded-full animate-pulse" />
                        )}
                      </button>

                      {/* Transition divider — visual only; the actual transition is
                          set once for the whole video in the Export tab */}
                      {i < slides.length - 1 && (
                        <button
                          onClick={() => setRightPanel("export")}
                          title="Transition — set in the Export tab"
                          className="absolute top-1/2 -right-3 -translate-y-1/2 z-10 w-6 h-6 rounded-full
                            bg-gray-700 dark:bg-gray-600 text-white text-[10px] flex items-center justify-center
                            border-2 border-white dark:border-gray-800 hover:bg-gray-600 dark:hover:bg-gray-500 transition"
                        >
                          ⇄
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Narration track */}
              <div className="flex h-16 border-t border-gray-100 dark:border-gray-700">
                {slides.map((slide, i) => {
                  const audioUrl = getAudioUrl(slide);
                  const w = clipWidthPx(slide);
                  const isActive = i === activeSlideIndex;

                  return (
                    <button
                      key={slide.id}
                      onClick={() => {
                        stopPlayback();
                        setActiveSlide(i);
                      }}
                      className={`relative flex-shrink-0 flex items-center border-r border-white dark:border-gray-800 overflow-hidden
                        ${
                          audioUrl
                            ? "bg-blue-100 dark:bg-blue-900/40"
                            : "bg-gray-100 dark:bg-gray-900"
                        }
                        ${isActive ? "ring-2 ring-inset ring-blue-400" : ""}`}
                      style={{ width: w }}
                      title={narrationLabel(slide)}
                    >
                      {audioUrl && (
                        <div className="absolute inset-0 flex items-center px-2 opacity-60">
                          <Waveform
                            src={audioUrl}
                            width={Math.max(1, w - 16)}
                            height={48}
                            color="#2563eb"
                          />
                        </div>
                      )}
                      <div className="relative z-10 flex items-center gap-1 px-2 min-w-0">
                        <span className="text-[10px] flex-shrink-0">🎙</span>
                        <span
                          className={`text-[10px] font-medium truncate ${
                            audioUrl
                              ? "text-blue-900 dark:text-blue-100"
                              : "text-gray-400"
                          }`}
                        >
                          {audioUrl ? narrationLabel(slide) : "No voiceover"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Right panel: flyout content (left) + vertical icon rail (right) ── */}
      {rightPanel && (
        <div className="w-72 bg-white dark:bg-gray-800 border-l border-gray-200 dark:border-gray-700 flex flex-col flex-shrink-0">
        <div className="flex-1 overflow-hidden relative">
          {rightPanel === "voice" && (
            <div className="absolute inset-0 overflow-y-auto">
              <VoicePanel />
            </div>
          )}
          {rightPanel === "export" && (
            <div className="absolute inset-0 overflow-y-auto">
              <div className="p-4 pb-6">
                <BulkExport
                  projectId={id}
                  slides={slides}
                  voiceoverStatus={voiceoverStatus}
                />
              </div>
            </div>
          )}
          {rightPanel === "text" && (
            <div className="absolute inset-0 overflow-hidden flex flex-col">
              <ScriptEditor />
            </div>
          )}
          {rightPanel === "photo" && (
            <div className="absolute inset-0 overflow-y-auto p-4 space-y-4">
              <div>
                <p className="text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Photos — Slide {activeSlideIndex + 1}
                </p>
                <p className="text-xs text-gray-400">
                  Add one or more photos on top of this slide. Click a photo
                  (below or on the slide) to select it, then drag to move it
                  or drag a handle to resize. They're baked into the final
                  video.
                </p>
              </div>

              <input
                ref={overlayFileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUploadPhoto(file);
                  e.target.value = "";
                }}
              />

              <button
                onClick={() => overlayFileInputRef.current?.click()}
                disabled={overlayUploading}
                className="w-full px-3 py-2.5 text-xs font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {overlayUploading ? "Uploading…" : "+ Add a photo"}
              </button>

              {activeOverlays().length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-2">
                  No photos added to this slide yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {activeOverlays().map((overlay, idx) => {
                    const isSelected = selectedOverlayId === overlay.id;
                    return (
                      <div
                        key={overlay.id}
                        onClick={() => setSelectedOverlayId(overlay.id)}
                        className={`rounded-lg border p-2.5 space-y-2 cursor-pointer transition
                          ${isSelected ? "border-blue-400 bg-blue-50 dark:bg-blue-900/20" : "border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700"}`}
                      >
                        <div className="flex items-center gap-2">
                          <div className="w-20 h-20 rounded overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900 flex-shrink-0 flex items-center justify-center">
                            <img
                              src={overlay.image_url}
                              alt="Overlay preview"
                              className="max-w-full max-h-full object-contain"
                            />
                          </div>
                          <p className="text-xs font-medium text-gray-600 dark:text-gray-300 flex-1">
                            Photo {idx + 1}
                          </p>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemovePhoto(overlay.id);
                            }}
                            className="text-xs text-red-500 hover:text-red-400 px-1.5"
                          >
                            Remove
                          </button>
                        </div>

                        <div onClick={(e) => e.stopPropagation()}>
                          <label className="text-xs text-gray-500 dark:text-gray-400 flex justify-between mb-1">
                            <span>Opacity</span>
                            <span>{Math.round((overlay.opacity ?? 1) * 100)}%</span>
                          </label>
                          <input
                            type="range"
                            min="0"
                            max="1"
                            step="0.01"
                            value={overlay.opacity ?? 1}
                            onChange={(e) =>
                              handleOpacityChange(overlay.id, parseFloat(e.target.value))
                            }
                            className="w-full"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {rightPanel === "slides" && (
            <div className="absolute inset-0 overflow-y-auto p-3 space-y-2">
              {slides.map((slide, i) => {
                const script = slide.scripts?.find(
                  (s) => s.language === selectedLanguage,
                );
                const hasScript = !!script;
                const hasVoice =
                  script?.voiceovers?.some((v) => v.status === "ready") ||
                  voiceoverStatus[script?.id]?.status === "ready";
                const dur = getSlideDuration(slide);
                return (
                  <button
                    key={slide.id}
                    onClick={() => {
                      stopPlayback();
                      setActiveSlide(i);
                      setRightPanel("voice");
                    }}
                    className={`w-full flex items-center gap-2 p-2 rounded-lg text-left border transition
                      ${i === activeSlideIndex ? "border-blue-400 bg-blue-50 dark:bg-blue-900/20" : "border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700"}`}
                  >
                    <div className="w-14 h-9 bg-gray-800 dark:bg-gray-900 rounded overflow-hidden flex-shrink-0">
                      {slide.image_url && (
                        <img
                          src={slide.image_url}
                          className="w-full h-full object-cover"
                          alt=""
                        />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-gray-800 dark:text-gray-200">
                        Slide {i + 1}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {typeof dur === "number"
                          ? `${dur.toFixed(1)}s`
                          : `${dur}s`}
                      </p>
                      <div className="flex gap-1 mt-0.5 flex-wrap">
                        <span
                          className={`text-xs px-1.5 rounded-sm ${hasScript ? "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400" : "bg-gray-100 text-gray-400 dark:bg-gray-700 dark:text-gray-500"}`}
                        >
                          {hasScript ? "✓ script" : "no script"}
                        </span>
                        <span
                          className={`text-xs px-1.5 rounded-sm ${hasVoice ? "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400" : "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400"}`}
                        >
                          {hasVoice ? "✓ voice" : "no voice"}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        </div>
      )}

      {/* Vertical icon rail */}
      <div className="w-16 bg-white dark:bg-gray-800 border-l border-gray-200 dark:border-gray-700 flex flex-col items-center gap-1 py-2 flex-shrink-0 overflow-y-auto">
        {RIGHT_PANEL_TABS.map((tab) => {
          const isActive = rightPanel === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setRightPanel(isActive ? null : tab.id)}
              className={`w-14 flex flex-col items-center gap-1 py-2.5 rounded-lg transition-colors
                ${
                  isActive
                    ? "bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400"
                    : "text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700"
                }`}
            >
              <span className="text-lg leading-none">{tab.icon}</span>
              <span className="text-[10px] font-medium leading-none">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
