import { useEffect, useState, useRef } from "react";
import useEditorStore from "../../store/editorStore";
import { voiceoversAPI } from "../../services/api";
import api from "../../services/api";
import { toast } from "../../store/toastStore";

const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिंदी" },
  { code: "mr", label: "मराठी" },
];

export default function VoicePanel() {
  const {
    selectedLanguage,
    setLanguage,
    selectedVoice,
    setVoice,
    speed,
    setSpeed,
    pitch,
    setPitch,
    getActiveSlide,
    slides,
    voiceoverStatus,
    setVoiceoverStatus,
  } = useEditorStore();

  const [voices, setVoices] = useState([]);
  const [generating, setGenerating] = useState(false); // current slide
  const [generatingAll, setGeneratingAll] = useState(false); // all slides
  const [allProgress, setAllProgress] = useState({
    done: 0,
    total: 0,
    current: "",
  });
  const [previewing, setPreviewing] = useState(null);
  const previewAudioRef = useRef(null);
  const cancelAllRef = useRef(false);

  const activeSlide = getActiveSlide();

  useEffect(() => {
    api
      .get("/voices", { params: { language: selectedLanguage } })
      .then((r) => setVoices(r.data.data));
  }, [selectedLanguage]);

  useEffect(() => {
    if (voices.length > 0 && !selectedVoice) setVoice(voices[0]);
  }, [voices]);

  // ── Voice preview ─────────────────────────────────────────────────────────
  async function handlePreview(e, voice) {
    e.stopPropagation();
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    if (previewing === voice.voice_id) {
      setPreviewing(null);
      return;
    }
    setPreviewing(voice.voice_id);
    try {
      const res = await api.post("/voices/preview", {
        voiceId: voice.voice_id,
        language: voice.language,
      });
      const audio = new Audio(res.data.data.audioUrl);
      previewAudioRef.current = audio;
      audio.play();
      audio.onended = () => {
        setPreviewing(null);
        previewAudioRef.current = null;
      };
    } catch {
      setPreviewing(null);
    }
  }

  // ── Generate voiceover for a single slide ─────────────────────────────────
  async function generateForSlide(slide, voiceObj) {
    const script = slide.scripts?.find((s) => s.language === selectedLanguage);
    if (!script || !script.text?.trim()) return null;

    setVoiceoverStatus(script.id, { status: "processing" });

    const res = await voiceoversAPI.generate({
      scriptId: script.id,
      voiceId: voiceObj.voice_id,
      speed,
      pitch,
    });
    const { voiceoverId } = res.data.data;

    const result = await voiceoversAPI.waitForReady(voiceoverId, (vo) =>
      setVoiceoverStatus(script.id, {
        status: vo.status,
        voiceoverId,
        audioUrl: vo.audio_url,
        durationSeconds: vo.duration_seconds,
      }),
    );

    setVoiceoverStatus(script.id, {
      status: "ready",
      voiceoverId,
      audioUrl: result.audio_url,
      durationSeconds: result.duration_seconds,
    });

    return result;
  }

  // ── Generate for current slide only ───────────────────────────────────────
  async function handleGenerateCurrent() {
    if (!activeSlide || !selectedVoice) return;
    const script = activeSlide.scripts?.find(
      (s) => s.language === selectedLanguage,
    );
    if (!script) {
      toast.info(
        `No ${selectedLanguage} script for this slide.\nGo to the Script tab and add one first.`,
      );
      return;
    }
    setGenerating(true);
    try {
      await generateForSlide(activeSlide, selectedVoice);
      if (window.__refreshEditorSlides) await window.__refreshEditorSlides();
    } catch (err) {
      toast.error("Voiceover failed: " + err.message);
    } finally {
      setGenerating(false);
    }
  }

  // ── Generate for ALL slides ────────────────────────────────────────────────
  async function handleGenerateAll() {
    if (!selectedVoice || !slides.length) return;

    // Only process slides that have a script in the selected language
    const slidesWithScript = slides.filter((s) =>
      s.scripts?.find(
        (sc) => sc.language === selectedLanguage && sc.text?.trim(),
      ),
    );

    if (slidesWithScript.length === 0) {
      toast.info(
        `No slides have a ${selectedLanguage} script yet.\nAdd scripts in the Script tab first.`,
      );
      return;
    }

    cancelAllRef.current = false;
    setGeneratingAll(true);
    setAllProgress({ done: 0, total: slidesWithScript.length, current: "" });

    try {
      for (let i = 0; i < slidesWithScript.length; i++) {
        if (cancelAllRef.current) break;

        const slide = slidesWithScript[i];
        setAllProgress({
          done: i,
          total: slidesWithScript.length,
          current: `Slide ${slide.slide_index + 1}`,
        });

        try {
          await generateForSlide(slide, selectedVoice);
        } catch (err) {
          console.warn(`Slide ${slide.slide_index + 1} failed:`, err.message);
          // Continue with remaining slides even if one fails
        }
      }

      setAllProgress((p) => ({
        ...p,
        done: slidesWithScript.length,
        current: "Done!",
      }));
      if (window.__refreshEditorSlides) await window.__refreshEditorSlides();
    } finally {
      setGeneratingAll(false);
      cancelAllRef.current = false;
    }
  }

  const activeScript = activeSlide?.scripts?.find(
    (s) => s.language === selectedLanguage,
  );
  const activeVoStatus = activeScript ? voiceoverStatus[activeScript.id] : null;

  // Count how many slides already have voiceovers ready
  const readyCount = slides.filter((s) => {
    const sc = s.scripts?.find((x) => x.language === selectedLanguage);
    return (
      sc &&
      (voiceoverStatus[sc.id]?.status === "ready" ||
        sc.voiceovers?.some((v) => v.status === "ready"))
    );
  }).length;

  return (
    <div className="flex flex-col gap-4 p-4 h-full overflow-y-auto">
      {/* Language */}
      <div>
        <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-2">
          Language
        </p>
        <div className="flex gap-2 flex-wrap">
          {LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              onClick={() => setLanguage(lang.code)}
              className={`px-3 py-1.5 rounded-full text-sm border transition-all
                ${
                  selectedLanguage === lang.code
                    ? "bg-blue-600 text-white border-blue-600"
                    : "bg-gray-50 dark:bg-gray-700 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-600 hover:border-gray-400 dark:hover:border-gray-500"
                }`}
            >
              {lang.label}
            </button>
          ))}
        </div>
      </div>

      {/* Voice picker */}
      <div>
        <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-2">
          Voice
        </p>
        <div className="flex flex-col gap-2">
          {voices.map((voice) => (
            <div
              key={voice.id}
              role="button"
              tabIndex={0}
              onClick={() => setVoice(voice)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setVoice(voice);
                }
              }}
              className={`flex items-center gap-3 p-2.5 rounded-lg border text-left transition-all cursor-pointer
                ${
                  selectedVoice?.id === voice.id
                    ? "border-blue-500 bg-blue-50 dark:bg-blue-900/20"
                    : "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700"
                }`}
            >
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium flex-shrink-0
                ${voice.gender === "female" ? "bg-pink-100 text-pink-700 dark:bg-pink-900/40 dark:text-pink-400" : "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400"}`}
              >
                {voice.name[0]}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 dark:text-white">
                  {voice.name}
                </p>
                <p className="text-xs text-gray-500 dark:text-gray-400 capitalize">
                  {voice.gender} · {voice.style}
                </p>
              </div>
              <button
                onClick={(e) => handlePreview(e, voice)}
                title="Preview voice"
                className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 transition-all border
                  ${
                    previewing === voice.voice_id
                      ? "bg-blue-600 border-blue-600 text-white"
                      : "bg-gray-100 dark:bg-gray-700 border-gray-200 dark:border-gray-600 text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-600"
                  }`}
              >
                {previewing === voice.voice_id ? "⏹" : "▶"}
              </button>
            </div>
          ))}
        </div>
        {previewing && (
          <p className="text-xs text-blue-500 dark:text-blue-400 mt-2 text-center animate-pulse">
            🔊 Playing preview…
          </p>
        )}
      </div>

      {/* Speed */}
      <div>
        <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-2">
          Speed — {speed.toFixed(1)}×
        </p>
        <input
          type="range"
          min="0.5"
          max="2.0"
          step="0.1"
          value={speed}
          onChange={(e) => setSpeed(parseFloat(e.target.value))}
          className="w-full"
        />
        <div className="flex justify-between text-xs text-gray-400 mt-1">
          <span>Slow</span>
          <span>Normal</span>
          <span>Fast</span>
        </div>
      </div>

      {/* Pitch */}
      <div>
        <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-2">
          Pitch — {pitch >= 0 ? "+" : ""}
          {pitch}st
        </p>
        <input
          type="range"
          min="-10"
          max="10"
          step="1"
          value={pitch}
          onChange={(e) => setPitch(parseInt(e.target.value))}
          className="w-full"
        />
        <div className="flex justify-between text-xs text-gray-400 mt-1">
          <span>Lower</span>
          <span>Normal</span>
          <span>Higher</span>
        </div>
      </div>

      {/* Current slide status */}
      {activeVoStatus && (
        <div
          className={`rounded-lg p-3 text-sm border
          ${
            activeVoStatus.status === "ready"
              ? "bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-400 border-green-200 dark:border-green-800"
              : activeVoStatus.status === "processing"
                ? "bg-yellow-50 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400 border-yellow-200 dark:border-yellow-800"
                : "bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 border-red-200 dark:border-red-800"
          }`}
        >
          {activeVoStatus.status === "ready" && (
            <>
              ✓ Voiceover ready
              {activeVoStatus.durationSeconds && (
                <span className="ml-2 text-xs opacity-70">
                  ({activeVoStatus.durationSeconds.toFixed(1)}s)
                </span>
              )}
            </>
          )}
          {activeVoStatus.status === "processing" && "⏳ Generating…"}
          {activeVoStatus.status === "error" && "✗ Generation failed"}
          {activeVoStatus.status === "ready" && activeVoStatus.audioUrl && (
            <audio
              controls
              src={activeVoStatus.audioUrl}
              className="w-full mt-2 h-8"
            />
          )}
        </div>
      )}

      {/* Progress bar when generating all */}
      {generatingAll && (
        <div className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/30 p-3">
          <div className="flex justify-between text-xs text-blue-700 dark:text-blue-400 mb-1.5">
            <span>⏳ Generating slide {allProgress.current}…</span>
            <span>
              {allProgress.done}/{allProgress.total}
            </span>
          </div>
          <div className="w-full bg-blue-100 dark:bg-blue-950 rounded-full h-1.5">
            <div
              className="bg-blue-600 h-1.5 rounded-full transition-all duration-500"
              style={{
                width: `${allProgress.total ? (allProgress.done / allProgress.total) * 100 : 0}%`,
              }}
            />
          </div>
          <button
            onClick={() => {
              cancelAllRef.current = true;
            }}
            className="text-xs text-blue-500 dark:text-blue-400 hover:text-red-500 mt-2 underline"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Overall progress badge */}
      {!generatingAll && slides.length > 0 && (
        <p className="text-xs text-center text-gray-400">
          {readyCount}/{slides.length} slides have voiceovers
          {readyCount === slides.length && slides.length > 0 && " ✓"}
        </p>
      )}

      {/* Buttons */}
      <div className="flex flex-col gap-2">
        {/* Generate current slide */}
        <button
          onClick={handleGenerateCurrent}
          disabled={
            generating || generatingAll || !selectedVoice || !activeSlide
          }
          className="w-full py-2.5 bg-white dark:bg-gray-800 text-blue-600 dark:text-blue-400 border border-blue-300 dark:border-blue-700 rounded-lg font-medium text-sm
            hover:bg-blue-50 dark:hover:bg-blue-900/20 disabled:opacity-50 transition flex items-center justify-center gap-2"
        >
          {generating ? (
            <>
              <span className="animate-spin inline-block">⏳</span> Generating…
            </>
          ) : (
            <>🎙 Generate for This Slide</>
          )}
        </button>

        {/* Generate all slides */}
        <button
          onClick={handleGenerateAll}
          disabled={generating || generatingAll || !selectedVoice}
          className="w-full py-2.5 bg-blue-600 text-white rounded-lg font-medium text-sm
            hover:bg-blue-700 disabled:opacity-50 transition flex items-center justify-center gap-2"
        >
          {generatingAll ? (
            <>
              <span className="animate-spin inline-block">⏳</span> Generating
              All ({allProgress.done}/{allProgress.total})…
            </>
          ) : (
            <>🎙 Generate All Slides</>
          )}
        </button>
      </div>
    </div>
  );
}
