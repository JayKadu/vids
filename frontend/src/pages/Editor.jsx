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
import ThemeToggle from "../components/ThemeToggle";
import { toast, confirmDialog } from "../store/toastStore";

const LANG_LABELS = { en: "English", hi: "हिंदी", mr: "मराठी" };

// Stroke icons (24×24). Each entry is a list of path "d" strings.
const ICON_PATHS = {
  voice: ["M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3z", "M19 11a7 7 0 01-14 0M12 18v3"],
  text: ["M4 6h16M4 12h16M4 18h10"],
  slides: ["M3 5a1 1 0 011-1h16a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1z", "M8 20h8M12 16v4"],
  photo: ["M4 5h16a1 1 0 011 1v12a1 1 0 01-1 1H4a1 1 0 01-1-1V6a1 1 0 011-1z", "M3 16l5-5 4 4 3-3 6 6", "M15.5 9.5h.01"],
  export: ["M12 15V3M7 8l5-5 5 5", "M5 15v4a1 1 0 001 1h12a1 1 0 001-1v-4"],
  back: ["M15 18l-6-6 6-6"],
  chevL: ["M15 18l-6-6 6-6"],
  chevR: ["M9 6l6 6-6 6"],
  minus: ["M5 12h14"],
  plus: ["M12 5v14M5 12h14"],
  fit: ["M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4"],
  upload: ["M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M12 4v12m0-12l-4 4m4-4l4 4"],
  swap: ["M7 7h11l-3-3M17 17H6l3 3"],
};

function Icon({ name, className = "w-4 h-4", strokeWidth = 2 }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICON_PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

// Solid transport icons
const PlayIcon = ({ className = "w-4 h-4" }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" /></svg>
);
const StopIcon = ({ className = "w-4 h-4" }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1.5" /></svg>
);
const PrevIcon = ({ className = "w-4 h-4" }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h2v14H6zM20 5v14L9 12z" /></svg>
);
const NextIcon = ({ className = "w-4 h-4" }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16 5h2v14h-2zM4 5v14l11-7z" /></svg>
);

const RIGHT_PANEL_TABS = [
  { id: "voice", label: "Voice" },
  { id: "text", label: "Script" },
  { id: "slides", label: "Slides" },
  { id: "photo", label: "Photo" },
  { id: "export", label: "Export" },
];

// Pick a ruler tick spacing so labels stay ≥ ~70px apart.
function rulerStep(pxPerSecond) {
  for (const step of [1, 2, 5, 10, 15, 30, 60, 120, 300, 600]) {
    if (step * pxPerSecond >= 70) return step;
  }
  return 600;
}

const TIMELINE_PAD = 12; // px of padding on each side of the timeline tracks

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
  // At 100% zoom the timeline fills the available width (so short projects
  // don't leave a big empty area); long projects fall back to 30px/s + scroll.
  const timelineScrollRef = useRef(null);
  const [timelineWidth, setTimelineWidth] = useState(0);
  const totalSecForFit =
    slides.reduce((sum, sl) => sum + getSlideDuration(sl), 0) || 1;
  const fitPxPerSec =
    timelineWidth > 0
      ? (timelineWidth - TIMELINE_PAD * 2) / totalSecForFit
      : BASE_PX_PER_SEC;
  const basePxPerSec = Math.min(400, Math.max(BASE_PX_PER_SEC, fitPxPerSec));
  const pxPerSecond = basePxPerSec * (zoomPercent / 100);

  // Empty-project upload (project created without a .pptx)
  const emptyPptxRef = useRef(null);
  const [pptxUploadPct, setPptxUploadPct] = useState(null); // null = idle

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
    useEditorStore.getState().resetForProject(id);
    setLoading(true);
    loadProject()
      .catch((err) => {
        toast.error(
          err.response?.status === 404
            ? "That project doesn't exist or was deleted."
            : "Couldn't load the project: " + (err.response?.data?.message || err.message),
        );
        navigate("/");
      })
      .finally(() => setLoading(false));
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
      toast.error(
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
      toast.error(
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
    // The preview also changes size when the side panel opens/closes —
    // without this, photo overlays drift off the slide.
    const ro =
      typeof ResizeObserver !== "undefined" && previewContainerRef.current
        ? new ResizeObserver(recompute)
        : null;
    if (ro) ro.observe(previewContainerRef.current);
    return () => {
      window.removeEventListener("resize", recompute);
      ro?.disconnect();
    };
  }, [activeSlideIndex, slides[activeSlideIndex]?.image_url, loading, rightPanel]);

  // Track the timeline's visible width so 100% zoom = "fit to width".
  useEffect(() => {
    const el = timelineScrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => setTimelineWidth(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [loading, slides.length > 0]);

  // PPTX conversion runs in the background — poll until it finishes
  const importStatus = project?.status;
  useEffect(() => {
    if (importStatus !== "processing") return;
    const t = setInterval(async () => {
      try {
        const r = await projectsAPI.get(id);
        const p = r.data.data;
        if (p.status !== "processing") {
          setProject(p);
          setSlides(p.slides || []);
          if (p.status === "error") toast.error("We couldn't convert that deck. Check that it opens in PowerPoint, then try again.", { title: "Import failed" });
          else toast.success(`${p.slides?.length || 0} slides imported`);
        }
      } catch {
        /* keep polling */
      }
    }, 3000);
    return () => clearInterval(t);
  }, [importStatus, id]);

  async function handleEditorPptxUpload(file) {
    if (!file) return;
    if (!/\.pptx$/i.test(file.name)) {
      toast.error("Please choose a PowerPoint .pptx file.");
      return;
    }
    setPptxUploadPct(0);
    try {
      await projectsAPI.uploadPptx(id, file, (pct) => setPptxUploadPct(pct));
      await loadProject(); // status is now "processing" → the poller takes over
    } catch (err) {
      toast.error(
        "Upload failed: " + (err.response?.data?.message || err.message),
      );
    } finally {
      setPptxUploadPct(null);
    }
  }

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

  // Given an absolute timeline position, find which slide it falls in and
  // the offset (seconds) into that slide's own audio.
  function findSlideAndOffsetForTime(targetSec) {
    let acc = 0;
    for (let i = 0; i < slides.length; i++) {
      const dur = getSlideDuration(slides[i]);
      if (targetSec < acc + dur || i === slides.length - 1) {
        return { index: i, offset: Math.max(0, targetSec - acc) };
      }
      acc += dur;
    }
    return { index: 0, offset: 0 };
  }

  // Move the playhead/preview to whatever timeline position clientX maps to
  // (trackEl must be the full-width timeline wrapper, so its rect already
  // accounts for horizontal scroll).
  function seekFromClientX(clientX, trackEl) {
    const rect = trackEl.getBoundingClientRect();
    const xWithin = clientX - rect.left;
    const targetSec = Math.max(
      0,
      Math.min(getTotalDurationSeconds(), xWithin / pxPerSecond),
    );
    const { index, offset } = findSlideAndOffsetForTime(targetSec);
    setCurrentTimeSec(targetSec);
    setActiveSlide(index);
    return { index, offset, targetSec };
  }

  // Click or drag the scrubber ruler to seek. If playback was running, it
  // pauses for the drag and resumes from the new position on release.
  function handleScrubStart(e) {
    e.preventDefault();
    const trackEl = e.currentTarget;
    const wasPlaying = isPlayingRef.current;
    if (wasPlaying) stopPlayback();
    seekFromClientX(e.clientX, trackEl);

    function onMove(ev) {
      seekFromClientX(ev.clientX, trackEl);
    }
    function onUp(ev) {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      const { index, offset } = seekFromClientX(ev.clientX, trackEl);
      if (wasPlaying) playFromSlide(index, offset);
    }
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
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
  // startOffsetSec: seconds into startIndex's own audio to begin at (used by
  // the timeline scrubber — resuming playback from a seeked position).
  function playFromSlide(startIndex, startOffsetSec = 0) {
    // Build ordered list of slides that have audio, starting from startIndex
    const queue = [];
    for (let i = startIndex; i < slides.length; i++) {
      const url = getAudioUrl(slides[i]);
      if (url) queue.push({ index: i, url });
    }

    if (queue.length === 0) {
      toast.info(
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
      const isFirst = queueIndex === 0;
      setActiveSlide(index);

      const audio = new Audio(url);
      audioRef.current = audio;
      const baseSec = cumulativeSecondsBefore(index);

      if (isFirst && startOffsetSec > 0) {
        audio.addEventListener(
          "loadedmetadata",
          () => {
            audio.currentTime = Math.min(
              startOffsetSec,
              audio.duration || startOffsetSec,
            );
          },
          { once: true },
        );
      }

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

  // ── Keyboard shortcuts ────────────────────────────────────────────────────
  //   Space → play/stop · ←/→ → previous/next slide · Home/End → first/last
  // Ignored while typing in inputs/textareas so script editing is unaffected.
  const shortcutRef = useRef(null);
  shortcutRef.current = (e) => {
    const t = e.target;
    if (
      t.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(t.tagName) ||
      e.metaKey || e.ctrlKey || e.altKey
    ) {
      // Allow Space on buttons to keep native "click" behaviour
      return;
    }
    const goTo = (i) => {
      if (i < 0 || i >= slides.length || i === activeSlideIndex) return;
      stopPlayback();
      setActiveSlide(i);
    };
    switch (e.key) {
      case " ":
        e.preventDefault();
        handlePlayPause();
        break;
      case "ArrowLeft":
        e.preventDefault();
        goTo(activeSlideIndex - 1);
        break;
      case "ArrowRight":
        e.preventDefault();
        goTo(activeSlideIndex + 1);
        break;
      case "Home":
        e.preventDefault();
        goTo(0);
        break;
      case "End":
        e.preventDefault();
        goTo(slides.length - 1);
        break;
      default:
    }
  };
  useEffect(() => {
    const onKey = (e) => shortcutRef.current?.(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Stop audio when language changes
  useEffect(() => {
    stopPlayback();
  }, [selectedLanguage]);

  // ── Video generation ──────────────────────────────────────────────────────
  const [readyVideo, setReadyVideo] = useState(null); // { url, language, sizeMb, duration }

  async function handleGenerateVideo() {
    const store = useEditorStore.getState();
    const langLabel = LANG_LABELS[selectedLanguage];

    // Save any unsaved script edits first so the render matches what's on screen
    try {
      await Promise.all(
        slides.map((sl) => store.flushPendingScript(sl.id, selectedLanguage)),
      );
    } catch (err) {
      toast.error("Couldn't save your script edits: " + (err.response?.data?.message || err.message));
      return;
    }

    // Pre-check: every slide needs a voiceover in this language
    const missing = slides
      .map((sl, i) => ({ sl, i }))
      .filter(({ sl }) => !getAudioUrl(sl));
    if (missing.length > 0) {
      const list = missing.map(({ i }) => i + 1).join(", ");
      const ok = await confirmDialog({
        title: `${missing.length} slide${missing.length > 1 ? "s" : ""} still need a ${langLabel} voiceover`,
        message: `Slide${missing.length > 1 ? "s" : ""} ${list} ${missing.length > 1 ? "have" : "has"} no narration yet. Generate the missing voiceovers now? You can render the video once they're done.`,
        confirmLabel: "Generate missing voiceovers",
      });
      if (ok) {
        setRightPanel("voice");
        store.setVoiceAction("missing");
      }
      return;
    }

    const { transition, resolution, captions } = store.exportSettings;
    setGenerating(true);
    try {
      const res = await videosAPI.generate({
        projectId: id,
        language: selectedLanguage,
        transition,
        resolution,
        captions,
      });
      const { videoId } = res.data.data;
      setVideoJob({ videoId, status: "processing", progress: 0 });
      const video = await videosAPI.waitForReady(videoId, (v) =>
        setVideoJob({
          videoId,
          status: v.status,
          progress: v.progress,
          videoUrl: v.video_url,
        }),
      );
      setVideoJob({ videoId, status: "ready", progress: 100, videoUrl: video.video_url });
      setReadyVideo({
        url: video.video_url,
        language: selectedLanguage,
        sizeMb: video.file_size_mb,
        duration: video.duration_seconds,
      });
      toast.success(`Your ${langLabel} video is ready`);
    } catch (err) {
      toast.error(err.response?.data?.message || err.message, {
        title: "Video generation failed",
      });
      setVideoJob(null);
    } finally {
      setGenerating(false);
    }
  }

  // Warn before closing the tab while a render or unsaved edit is in flight
  useEffect(() => {
    function onBeforeUnload(e) {
      const pending = useEditorStore.getState().pendingScripts;
      if (generating || Object.keys(pending).length > 0) {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [generating]);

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

  const voicedCount = slides.filter((sl) => !!getAudioUrl(sl)).length;
  const totalTimelineWidth = slides.reduce((sum, sl) => sum + clipWidthPx(sl), 0);
  const tickStep = rulerStep(pxPerSecond);
  const totalSeconds = getTotalDurationSeconds();
  const activeDuration = getSlideDuration(slides[activeSlideIndex]);
  const goToSlide = (i) => {
    if (i < 0 || i >= slides.length) return;
    stopPlayback();
    setActiveSlide(i);
  };

  return (
    <div className="h-screen flex bg-gray-100 dark:bg-gray-950 overflow-hidden font-sans">
      {/* ── Center ───────────────────────────────────────────────────────── */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Top bar */}
        <header className="h-14 shrink-0 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 flex items-center px-3 gap-3">
          <button
            onClick={() => {
              stopPlayback();
              navigate("/");
            }}
            title="Back to projects"
            aria-label="Back to projects"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-white transition"
          >
            <Icon name="back" className="w-5 h-5" />
          </button>
          <div className="w-px h-6 bg-gray-200 dark:bg-gray-700" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-900 dark:text-white truncate max-w-[16rem] sm:max-w-md" title={project?.title}>
              {project?.title}
            </p>
            <div className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
              <span>{slides.length} slides</span>
              <span className="text-gray-300 dark:text-gray-600">•</span>
              <span>{getTotalDuration()}</span>
              {slides.length > 0 && (
                <>
                  <span className="text-gray-300 dark:text-gray-600">•</span>
                  <span
                    className={`inline-flex items-center gap-1 ${voicedCount === slides.length ? "text-emerald-600 dark:text-emerald-400" : ""}`}
                    title={`${voicedCount} of ${slides.length} slides have a ${LANG_LABELS[selectedLanguage]} voiceover`}
                  >
                    <Icon name="voice" className="w-3 h-3" />
                    {voicedCount}/{slides.length} voiced
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex-1" />

          <div
            className="hidden xl:flex items-center gap-1.5 text-[11px] text-gray-400 dark:text-gray-500"
            title="Keyboard shortcuts"
          >
            <span className="kbd">Space</span> play
            <span className="kbd ml-2">←</span>
            <span className="kbd">→</span> slides
          </div>

          <ThemeToggle compact />

          <button
            onClick={handleGenerateVideo}
            disabled={generating || slides.length === 0}
            className="btn-primary"
            title={slides.length === 0 ? "Upload slides first" : `Render the ${LANG_LABELS[selectedLanguage]} video`}
          >
            {generating ? (
              <>
                <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                {typeof videoJob?.progress === "number" ? `Rendering ${videoJob.progress}%` : "Rendering…"}
              </>
            ) : (
              <>
                <PlayIcon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Generate video</span>
                <span className="sm:hidden">Render</span>
              </>
            )}
          </button>
        </header>

        {/* Slide stage */}
        <div
          ref={previewContainerRef}
          onMouseDown={() => setSelectedOverlayId(null)}
          className="group flex-1 min-h-0 flex items-center justify-center relative overflow-hidden p-6 lg:p-10 bg-gray-100 dark:bg-gray-950"
          style={{
            backgroundImage:
              "radial-gradient(circle, rgba(128,128,128,.18) 1px, transparent 1px)",
            backgroundSize: "22px 22px",
          }}
        >
          {slides.length === 0 && importStatus === "processing" ? (
            <div className="card max-w-md w-full p-8 text-center shadow-xl">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-blue-600 to-violet-600 text-white flex items-center justify-center shadow-lg shadow-blue-600/30">
                <span className="w-6 h-6 border-[3px] border-white/40 border-t-white rounded-full animate-spin" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-gray-900 dark:text-white">Converting your slides…</h2>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                We're turning each slide into an image and drafting narration from your speaker notes. Big decks can take a few minutes — you can leave this page and come back.
              </p>
              <div className="mt-6 h-2 rounded-full bg-gray-100 dark:bg-gray-700 overflow-hidden">
                <div className="h-full w-1/3 rounded-full bg-gradient-to-r from-blue-600 to-violet-600 animate-indeterminate" />
              </div>
            </div>
          ) : slides.length === 0 ? (
            <div className="card max-w-md w-full p-8 text-center shadow-xl">
              {importStatus === "error" && (
                <p className="mb-5 text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2">
                  The last upload couldn't be converted. Make sure it's a valid .pptx that opens in PowerPoint, then try again.
                </p>
              )}
              <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-blue-600 to-violet-600 text-white flex items-center justify-center shadow-lg shadow-blue-600/30">
                <Icon name="upload" className="w-6 h-6" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-gray-900 dark:text-white">Add your slides</h2>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                Upload a PowerPoint (.pptx) to turn each slide into a scene. Speaker notes become your script.
              </p>
              <input
                ref={emptyPptxRef}
                type="file"
                accept=".pptx"
                className="hidden"
                onChange={(e) => {
                  handleEditorPptxUpload(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              {pptxUploadPct === null ? (
                <button onClick={() => emptyPptxRef.current?.click()} className="btn-primary mt-6 px-6">
                  Choose .pptx file
                </button>
              ) : (
                <div className="mt-6">
                  <p className="text-xs text-gray-500 dark:text-gray-400 mb-1.5">
                    {pptxUploadPct < 100 ? `Uploading… ${pptxUploadPct}%` : "Converting slides — hang tight…"}
                  </p>
                  <div className="h-2 rounded-full bg-gray-100 dark:bg-gray-700 overflow-hidden">
                    {pptxUploadPct < 100 ? (
                      <div className="h-full bg-gradient-to-r from-blue-600 to-violet-600 transition-all" style={{ width: `${pptxUploadPct}%` }} />
                    ) : (
                      <div className="h-full w-1/3 rounded-full bg-gradient-to-r from-blue-600 to-violet-600 animate-indeterminate" />
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : slides[activeSlideIndex]?.image_url ? (
            <img
              ref={previewImgRef}
              src={slides[activeSlideIndex].image_url}
              alt={`Slide ${activeSlideIndex + 1}`}
              draggable={false}
              className="max-w-full max-h-full object-contain rounded-lg bg-white shadow-2xl shadow-black/25 ring-1 ring-black/5 dark:ring-white/10 select-none"
              onLoad={() => setSlideRect(getSlideRectInContainer())}
            />
          ) : (
            <div className="w-full max-w-2xl aspect-video bg-gray-200 dark:bg-gray-800 rounded-lg flex items-center justify-center text-gray-400">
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

          {/* Hover prev/next arrows on the stage edges */}
          {slides.length > 1 && (
            <>
              <button
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => goToSlide(activeSlideIndex - 1)}
                disabled={activeSlideIndex === 0}
                title="Previous slide (←)"
                aria-label="Previous slide"
                className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 dark:bg-gray-800/90 text-gray-700 dark:text-gray-200 shadow-lg flex items-center justify-center opacity-0 group-hover:opacity-100 disabled:!opacity-0 hover:scale-105 transition"
              >
                <Icon name="chevL" className="w-5 h-5" />
              </button>
              <button
                onMouseDown={(e) => e.stopPropagation()}
                onClick={() => goToSlide(activeSlideIndex + 1)}
                disabled={activeSlideIndex === slides.length - 1}
                title="Next slide (→)"
                aria-label="Next slide"
                className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 dark:bg-gray-800/90 text-gray-700 dark:text-gray-200 shadow-lg flex items-center justify-center opacity-0 group-hover:opacity-100 disabled:!opacity-0 hover:scale-105 transition"
              >
                <Icon name="chevR" className="w-5 h-5" />
              </button>
            </>
          )}

          {/* "Now playing" chip */}
          {isPlaying && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 bg-blue-600 text-white text-xs font-medium px-3 py-1 rounded-full shadow-lg flex items-center gap-1.5 animate-pop-in">
              <span className="w-1.5 h-1.5 bg-white rounded-full animate-pulse inline-block" />
              Playing slide {activeSlideIndex + 1}
            </div>
          )}
        </div>

        {/* Timeline */}
        {slides.length > 0 && (
        <div className="shrink-0 bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-800 flex flex-col">
          {/* Transport bar */}
          <div className="h-14 flex items-center gap-4 px-4 border-b border-gray-100 dark:border-gray-800">
            <div className="flex items-center gap-1">
              <button
                onClick={() => goToSlide(activeSlideIndex - 1)}
                disabled={activeSlideIndex === 0}
                title="Previous slide (←)"
                aria-label="Previous slide"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 disabled:hover:bg-transparent transition"
              >
                <PrevIcon />
              </button>
              <button
                onClick={handlePlayPause}
                title={
                  isPlaying
                    ? "Stop (Space)"
                    : hasAudioOnActive
                      ? "Play all from here (Space)"
                      : "No voiceover on this slide yet"
                }
                aria-label={isPlaying ? "Stop" : "Play"}
                className={`w-10 h-10 rounded-full flex items-center justify-center text-white shadow-md transition active:scale-95
                  ${
                    isPlaying
                      ? "bg-red-500 hover:bg-red-600 shadow-red-500/30"
                      : hasAudioOnActive
                        ? "bg-gradient-to-br from-blue-600 to-violet-600 hover:brightness-110 shadow-blue-600/30"
                        : "bg-gray-400 dark:bg-gray-700 cursor-not-allowed shadow-none"
                  }`}
              >
                {isPlaying ? <StopIcon /> : <PlayIcon className="w-4 h-4 ml-0.5" />}
              </button>
              <button
                onClick={() => goToSlide(activeSlideIndex + 1)}
                disabled={activeSlideIndex === slides.length - 1}
                title="Next slide (→)"
                aria-label="Next slide"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-30 disabled:hover:bg-transparent transition"
              >
                <NextIcon />
              </button>
            </div>

            <div className="font-mono text-sm tabular-nums">
              <span className={isPlaying ? "text-blue-600 dark:text-blue-400 font-semibold" : "text-gray-800 dark:text-gray-200"}>
                {formatClock(currentTimeSec)}
              </span>
              <span className="text-gray-400 dark:text-gray-500"> / {formatClock(totalSeconds)}</span>
            </div>

            <div className="hidden md:flex items-center gap-2 text-xs">
              <span className="px-2 py-1 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 font-medium">
                Slide {activeSlideIndex + 1} of {slides.length}
              </span>
              <span className="px-2 py-1 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 tabular-nums">
                {typeof activeDuration === "number" ? activeDuration.toFixed(1) : activeDuration}s
              </span>
              <button
                onClick={() => setRightPanel("voice")}
                title="Change language in the Voice panel"
                className="px-2 py-1 rounded-md bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-medium hover:bg-blue-100 dark:hover:bg-blue-900/50 transition"
              >
                {LANG_LABELS[selectedLanguage]}
              </button>
              {!hasAudioOnActive && (
                <button
                  onClick={() => setRightPanel("voice")}
                  className="px-2 py-1 rounded-md bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 font-medium hover:bg-amber-100 dark:hover:bg-amber-900/50 transition"
                >
                  + Add voiceover
                </button>
              )}
            </div>

            <div className="flex-1" />

            {/* Zoom */}
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setZoomPercent((z) => Math.max(25, z - 25))}
                title="Zoom out"
                aria-label="Zoom out"
                className="w-7 h-7 rounded-md flex items-center justify-center text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 dark:text-gray-400"
              >
                <Icon name="minus" className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                min="25"
                max="300"
                step="5"
                value={zoomPercent}
                onChange={(e) => setZoomPercent(parseInt(e.target.value))}
                aria-label="Timeline zoom"
                className="w-24 accent-blue-600 hidden sm:block"
              />
              <button
                onClick={() => setZoomPercent((z) => Math.min(300, z + 25))}
                title="Zoom in"
                aria-label="Zoom in"
                className="w-7 h-7 rounded-md flex items-center justify-center text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 dark:text-gray-400"
              >
                <Icon name="plus" className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setZoomPercent(100)}
                title="Fit timeline to width"
                className={`h-7 px-2 rounded-md text-xs font-medium flex items-center gap-1 transition ${
                  zoomPercent === 100
                    ? "text-gray-400 dark:text-gray-500"
                    : "text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/30"
                }`}
              >
                <Icon name="fit" className="w-3.5 h-3.5" />
                Fit
              </button>
            </div>
          </div>

          {/* Tracks: fixed labels on the left, scrollable lanes on the right */}
          <div className="flex">
            <div className="w-20 shrink-0 border-r border-gray-100 dark:border-gray-800 text-[11px] font-medium text-gray-500 dark:text-gray-400 select-none">
              <div className="h-7" />
              <div className="h-24 flex items-center gap-1.5 px-3">
                <Icon name="slides" className="w-3.5 h-3.5" /> Slides
              </div>
              <div className="h-14 flex items-center gap-1.5 px-3">
                <Icon name="voice" className="w-3.5 h-3.5" /> Voice
              </div>
              <div className="h-2" />
            </div>

            <div ref={timelineScrollRef} className="flex-1 min-w-0 overflow-x-auto">
              <div style={{ width: totalTimelineWidth + TIMELINE_PAD * 2, paddingLeft: TIMELINE_PAD, paddingRight: TIMELINE_PAD }}>
                <div className="relative" style={{ width: Math.max(1, totalTimelineWidth) }}>
                  {/* Playhead */}
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-blue-500 z-20 pointer-events-none rounded-full"
                    style={{ left: currentTimeSec * pxPerSecond - 1 }}
                  >
                    <div className="absolute -top-0 -left-[5px] w-3 h-3 bg-blue-500 rounded-sm rotate-45 -translate-y-1/2" />
                  </div>

                  {/* Ruler — click or drag anywhere to seek */}
                  <div
                    onMouseDown={handleScrubStart}
                    title="Click or drag to seek"
                    className="relative h-7 cursor-pointer select-none"
                  >
                    {Array.from({ length: Math.floor(totalSeconds / tickStep) + 1 }).map((_, k) => {
                      const sec = k * tickStep;
                      return (
                        <div key={k} className="absolute bottom-0 h-full" style={{ left: sec * pxPerSecond }}>
                          <div className="absolute bottom-0 w-px h-2 bg-gray-300 dark:bg-gray-700" />
                          <span className="absolute top-1 left-1 text-[10px] font-mono text-gray-400 dark:text-gray-500 whitespace-nowrap">
                            {sec >= 60 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}` : `${sec}s`}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Video track */}
                  <div className="flex h-24">
                    {slides.map((slide, i) => {
                      const script = slide.scripts?.find(
                        (sc) => sc.language === selectedLanguage,
                      );
                      const hasVoice =
                        script?.voiceovers?.some((v) => v.status === "ready") ||
                        voiceoverStatus[script?.id]?.status === "ready";
                      const isActive = i === activeSlideIndex;
                      const w = clipWidthPx(slide);

                      return (
                        <div key={slide.id} className="relative flex-shrink-0 px-0.5 py-1" style={{ width: w }}>
                          <button
                            onClick={() => goToSlide(i)}
                            title={`Slide ${i + 1}`}
                            className={`w-full h-full rounded-lg overflow-hidden relative bg-gray-200 dark:bg-gray-800 transition
                              ${
                                isActive
                                  ? isPlaying
                                    ? "ring-2 ring-red-400 ring-offset-1 ring-offset-white dark:ring-offset-gray-900"
                                    : "ring-2 ring-blue-500 ring-offset-1 ring-offset-white dark:ring-offset-gray-900"
                                  : "ring-1 ring-black/5 dark:ring-white/10 opacity-80 hover:opacity-100"
                              }`}
                          >
                            {slide.image_url ? (
                              // Film-strip: the thumbnail repeats across longer clips
                              // instead of being cropped into a zoomed sliver.
                              <div
                                className="w-full h-full bg-white"
                                style={{
                                  backgroundImage: `url("${slide.image_url}")`,
                                  backgroundRepeat: "repeat-x",
                                  backgroundSize: "auto 100%",
                                  backgroundPosition: "left center",
                                }}
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-gray-500 text-xs">
                                S{i + 1}
                              </div>
                            )}
                            <span className="absolute bottom-1 left-1 text-[10px] font-medium text-white bg-black/60 backdrop-blur px-1.5 py-0.5 rounded leading-none">
                              {i + 1} · {getSlideDuration(slide).toFixed?.(1) ?? getSlideDuration(slide)}s
                            </span>
                            {hasVoice && (
                              <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow" title="Has voiceover">
                                <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={4}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                              </span>
                            )}
                          </button>

                          {/* Transition marker — the actual transition is set once
                              for the whole video in the Export tab */}
                          {i < slides.length - 1 && (
                            <button
                              onClick={() => setRightPanel("export")}
                              title="Transition — set in the Export tab"
                              aria-label="Edit transition"
                              className="absolute top-1/2 -right-2.5 -translate-y-1/2 z-10 w-5 h-5 rounded-full
                                bg-white dark:bg-gray-700 text-gray-500 dark:text-gray-300 shadow ring-1 ring-black/10 dark:ring-white/10
                                flex items-center justify-center hover:text-blue-600 hover:scale-110 transition"
                            >
                              <Icon name="swap" className="w-3 h-3" strokeWidth={2.5} />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Narration track */}
                  <div className="flex h-14">
                    {slides.map((slide, i) => {
                      const audioUrl = getAudioUrl(slide);
                      const w = clipWidthPx(slide);
                      const isActive = i === activeSlideIndex;

                      return (
                        <div key={slide.id} className="flex-shrink-0 px-0.5 py-1" style={{ width: w }}>
                          <button
                            onClick={() => {
                              goToSlide(i);
                              if (!audioUrl) setRightPanel("voice");
                            }}
                            className={`relative w-full h-full rounded-lg flex items-center overflow-hidden transition
                              ${
                                audioUrl
                                  ? "bg-blue-100 dark:bg-blue-900/40 hover:bg-blue-200/70 dark:hover:bg-blue-900/60"
                                  : "border border-dashed border-gray-300 dark:border-gray-700 text-gray-400 hover:border-blue-400 hover:text-blue-500"
                              }
                              ${isActive ? "ring-2 ring-blue-400" : ""}`}
                            title={audioUrl ? narrationLabel(slide) : "No voiceover — click to add one"}
                          >
                            {audioUrl && (
                              <div className="absolute inset-0 flex items-center px-2 opacity-70">
                                <Waveform
                                  src={audioUrl}
                                  width={Math.max(1, w - 20)}
                                  height={40}
                                  color="#3b82f6"
                                />
                              </div>
                            )}
                            <div className="relative z-10 flex items-center justify-center gap-1 px-2 min-w-0 w-full">
                              {audioUrl ? (
                                <span className="text-[10px] font-medium truncate text-blue-900 dark:text-blue-100 bg-white/60 dark:bg-gray-900/50 px-1 rounded">
                                  {narrationLabel(slide).replace(/ - Narrator$/, "")}
                                </span>
                              ) : (
                                <>
                                  <Icon name="plus" className="w-3 h-3 shrink-0" />
                                  {w > 80 && <span className="text-[11px] font-medium truncate">Add voice</span>}
                                </>
                              )}
                            </div>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <div className="h-2" />
                </div>
              </div>
            </div>
          </div>
        </div>
        )}
      </div>

      {/* ── Right panel: flyout content (left) + vertical icon rail (right) ── */}
      {rightPanel && (
        <div className="w-80 bg-white dark:bg-gray-900 border-l border-gray-200 dark:border-gray-800 flex flex-col flex-shrink-0 animate-fade-in">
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
                  project={project}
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
      <nav aria-label="Editor tools" className="w-[72px] bg-white dark:bg-gray-900 border-l border-gray-200 dark:border-gray-800 flex flex-col items-center gap-1 py-3 flex-shrink-0 overflow-y-auto">
        {RIGHT_PANEL_TABS.map((tab) => {
          const isActive = rightPanel === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setRightPanel(isActive ? null : tab.id)}
              aria-pressed={isActive}
              title={isActive ? `Hide ${tab.label} panel` : `${tab.label} panel`}
              className={`relative w-14 flex flex-col items-center gap-1.5 py-2.5 rounded-xl transition-colors
                ${
                  isActive
                    ? "bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400"
                    : "text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-800 dark:hover:text-gray-200"
                }`}
            >
              {isActive && (
                <span className="absolute -left-2 top-1/2 -translate-y-1/2 w-1 h-6 rounded-r-full bg-blue-600" />
              )}
              <Icon name={tab.id} className="w-5 h-5" />
              <span className="text-[10px] font-semibold leading-none">
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>

      {readyVideo && (
        <div
          className="fixed inset-0 z-50 bg-gray-950/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onMouseDown={() => setReadyVideo(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onMouseDown={(e) => e.stopPropagation()}
            className="card w-full max-w-2xl shadow-2xl overflow-hidden animate-pop-in"
          >
            <video src={readyVideo.url} controls autoPlay className="w-full max-h-[60vh] bg-black" />
            <div className="p-5 flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-gray-900 dark:text-white">🎉 Your video is ready</p>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {LANG_LABELS[readyVideo.language]}
                  {readyVideo.duration ? ` · ${Math.round(readyVideo.duration)}s` : ""}
                  {readyVideo.sizeMb ? ` · ${Number(readyVideo.sizeMb).toFixed(1)} MB` : ""}
                </p>
              </div>
              <button className="btn-secondary" onClick={() => { setReadyVideo(null); setRightPanel("export"); }}>
                Other languages
              </button>
              <a
                className="btn-primary"
                href={readyVideo.url}
                download={`${(project?.title || "video").replace(/[^\w\- ]+/g, "")}_${readyVideo.language}.mp4`}
              >
                <Icon name="export" className="w-4 h-4 rotate-180" />
                Download MP4
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
