import { useEffect, useState, useRef } from "react";
import useEditorStore from "../../store/editorStore";
import api, { voiceoversAPI, scriptsAPI } from "../../services/api";
import { toast, confirmDialog } from "../../store/toastStore";

const LANGUAGES = [
  { code: "en", label: "English" },
  { code: "hi", label: "हिंदी" },
  { code: "mr", label: "मराठी" },
];
const LANG_LABELS = { en: "English", hi: "हिंदी", mr: "मराठी" };

const errText = (err) => err?.response?.data?.message || err?.message || "Unknown error";

function SectionLabel({ children, right }) {
  return (
    <div className="flex items-center justify-between mb-2">
      <p className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">{children}</p>
      {right}
    </div>
  );
}

const Spinner = () => (
  <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
);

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
    flushPendingScript,
    upsertScript,
    voiceAction,
    setVoiceAction,
  } = useEditorStore();

  const [voices, setVoices] = useState([]);
  const [voicesLoading, setVoicesLoading] = useState(true);
  const [generating, setGenerating] = useState(false); // current slide
  const [batch, setBatch] = useState(null); // { done, total, current, phase }
  const [previewing, setPreviewing] = useState(null);
  const previewAudioRef = useRef(null);
  const cancelRef = useRef(false);

  const activeSlide = getActiveSlide();
  const langLabel = LANG_LABELS[selectedLanguage];
  const busy = generating || !!batch;

  useEffect(() => {
    setVoicesLoading(true);
    api
      .get("/voices", { params: { language: selectedLanguage } })
      .then((r) => setVoices(r.data.data || []))
      .catch((err) => toast.error(errText(err), { title: "Couldn't load voices" }))
      .finally(() => setVoicesLoading(false));
  }, [selectedLanguage]);

  useEffect(() => {
    if (voices.length > 0 && !selectedVoice) setVoice(voices[0]);
  }, [voices, selectedVoice]);

  // Stop any preview when the panel closes
  useEffect(() => () => previewAudioRef.current?.pause(), []);

  // ── Helpers ───────────────────────────────────────────────────────────────
  const scriptOf = (slide, lang = selectedLanguage) =>
    slide?.scripts?.find((s) => s.language === lang);

  const hasVoice = (slide) => {
    const sc = scriptOf(slide);
    return (
      !!sc &&
      (voiceoverStatus[sc.id]?.status === "ready" ||
        sc.voiceovers?.some((v) => v.status === "ready"))
    );
  };

  const currentSlides = () => useEditorStore.getState().slides;

  // ── Voice preview ─────────────────────────────────────────────────────────
  async function handlePreview(e, voice) {
    e.stopPropagation();
    previewAudioRef.current?.pause();
    previewAudioRef.current = null;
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
      audio.onended = () => {
        setPreviewing(null);
        previewAudioRef.current = null;
      };
      await audio.play();
    } catch (err) {
      setPreviewing(null);
      toast.error(errText(err), { title: "Preview failed" });
    }
  }

  // ── Generate one slide ────────────────────────────────────────────────────
  async function generateForSlide(slideId) {
    // Save unsaved edits so the narration matches what's in the Script tab
    await flushPendingScript(slideId, selectedLanguage);
    const slide = currentSlides().find((s) => s.id === slideId);
    const script = scriptOf(slide);
    if (!script?.id || !script.text?.trim()) {
      throw new Error(`Slide ${slide.slide_index + 1} has no ${langLabel} script`);
    }

    setVoiceoverStatus(script.id, { status: "processing" });
    try {
      const res = await voiceoversAPI.generate({
        scriptId: script.id,
        voiceId: selectedVoice.voice_id,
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
    } catch (err) {
      setVoiceoverStatus(script.id, { status: "error", error: errText(err) });
      throw err;
    }
  }

  async function handleGenerateCurrent() {
    if (!activeSlide || !selectedVoice) return;
    const sc = scriptOf(activeSlide);
    const pending = useEditorStore.getState().pendingScripts[`${activeSlide.id}_${selectedLanguage}`];
    if (!sc?.text?.trim() && !pending?.trim()) {
      const canTranslate = selectedLanguage !== "en" && scriptOf(activeSlide, "en")?.text?.trim();
      if (canTranslate) {
        const ok = await confirmDialog({
          title: `No ${langLabel} script on this slide`,
          message: "Translate it from the English script, then generate the voiceover?",
          confirmLabel: "Translate & generate",
        });
        if (!ok) return;
        setGenerating(true);
        try {
          await translateSlide(activeSlide);
        } catch (err) {
          setGenerating(false);
          toast.error(errText(err), { title: "Translation failed" });
          return;
        }
      } else {
        toast.info(`Write a ${langLabel} script for this slide in the Script tab first.`);
        return;
      }
    }
    setGenerating(true);
    try {
      await generateForSlide(activeSlide.id);
      toast.success(`Voiceover ready for slide ${activeSlide.slide_index + 1}`);
      await window.__refreshEditorSlides?.();
    } catch (err) {
      toast.error(errText(err), { title: "Voiceover failed" });
    } finally {
      setGenerating(false);
    }
  }

  async function translateSlide(slide) {
    await flushPendingScript(slide.id, "en");
    const fresh = currentSlides().find((s) => s.id === slide.id);
    const en = scriptOf(fresh, "en");
    if (!en?.id) throw new Error("No English script to translate from");
    const res = await scriptsAPI.translate(en.id, selectedLanguage);
    const t = res.data.data;
    upsertScript(slide.id, { id: t.id, language: selectedLanguage, text: t.text });
  }

  // ── Generate many: "missing" (default) or "all" ───────────────────────────
  async function runBatch(mode = "missing") {
    if (!selectedVoice) return;
    const all = currentSlides();
    let targets = mode === "all" ? all : all.filter((s) => !hasVoice(s));
    if (targets.length === 0) {
      toast.success(`All slides already have a ${langLabel} voiceover.`);
      return;
    }

    // Slides with no script in this language
    const pendingMap = useEditorStore.getState().pendingScripts;
    const noScript = targets.filter(
      (s) => !scriptOf(s)?.text?.trim() && !pendingMap[`${s.id}_${selectedLanguage}`]?.trim(),
    );
    const translatable = noScript.filter((s) => selectedLanguage !== "en" && scriptOf(s, "en")?.text?.trim());
    let translateFirst = false;
    if (translatable.length > 0) {
      translateFirst = await confirmDialog({
        title: `${translatable.length} slide${translatable.length > 1 ? "s have" : " has"} no ${langLabel} script`,
        message: `Translate ${translatable.length > 1 ? "them" : "it"} from English first? Otherwise ${translatable.length > 1 ? "they'll" : "it'll"} be skipped.`,
        confirmLabel: "Translate & generate",
      });
    }
    const skipped = noScript.filter((s) => !translateFirst || !translatable.includes(s));
    targets = targets.filter((s) => !skipped.includes(s));
    if (targets.length === 0) {
      toast.info(`No slides have a ${langLabel} script yet — add some in the Script tab.`);
      return;
    }

    cancelRef.current = false;
    const failed = [];
    let done = 0;
    setBatch({ done: 0, total: targets.length, current: "" });
    try {
      for (const slide of targets) {
        if (cancelRef.current) break;
        const n = slide.slide_index + 1;
        try {
          if (translateFirst && translatable.includes(slide)) {
            setBatch({ done, total: targets.length, current: `Translating slide ${n}` });
            await translateSlide(slide);
          }
          setBatch({ done, total: targets.length, current: `Voicing slide ${n}` });
          await generateForSlide(slide.id);
        } catch {
          failed.push(n);
        }
        done++;
        setBatch({ done, total: targets.length, current: "" });
      }
      await window.__refreshEditorSlides?.();
    } finally {
      setBatch(null);
    }

    const ok = done - failed.length;
    if (cancelRef.current) toast.info(`Stopped after ${done} of ${targets.length} slides.`);
    else if (failed.length)
      toast.error(`Slides that failed: ${failed.join(", ")}. Try them again individually.`, {
        title: `${ok} of ${targets.length} voiceovers generated`,
      });
    else toast.success(`${ok} voiceover${ok === 1 ? "" : "s"} generated`);
    if (skipped.length)
      toast.info(`Skipped slide${skipped.length > 1 ? "s" : ""} ${skipped.map((s) => s.slide_index + 1).join(", ")} — no ${langLabel} script.`);
    cancelRef.current = false;
  }

  // Requests from elsewhere (Generate video pre-check, Script tab "Regenerate")
  useEffect(() => {
    if (!voiceAction || !selectedVoice || voicesLoading || busy) return;
    const action = voiceAction;
    setVoiceAction(null);
    if (action === "missing") runBatch("missing");
    else if (action === "current") handleGenerateCurrent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceAction, selectedVoice, voicesLoading]);

  const activeScript = scriptOf(activeSlide);
  const activeVo = activeScript ? voiceoverStatus[activeScript.id] : null;
  const activeReadyVo =
    activeVo?.status === "ready"
      ? activeVo
      : (() => {
          const v = activeScript?.voiceovers?.find((x) => x.status === "ready");
          return v ? { status: "ready", audioUrl: v.audio_url, durationSeconds: v.duration_seconds } : null;
        })();
  const readyCount = slides.filter(hasVoice).length;
  const missingCount = slides.length - readyCount;
  const isDefault = speed === 1 && pitch === 0;

  return (
    <div className="flex flex-col gap-5 p-4 h-full overflow-y-auto">
      {/* Progress summary */}
      {slides.length > 0 && (
        <div className="rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-800 p-3">
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="font-medium text-gray-700 dark:text-gray-300">{langLabel} voiceovers</span>
            <span className={readyCount === slides.length ? "text-emerald-600 dark:text-emerald-400 font-semibold" : "text-gray-500 dark:text-gray-400"}>
              {readyCount}/{slides.length}{readyCount === slides.length ? " ✓" : ""}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${readyCount === slides.length ? "bg-emerald-500" : "bg-gradient-to-r from-blue-600 to-violet-600"}`}
              style={{ width: `${(readyCount / slides.length) * 100}%` }}
            />
          </div>
        </div>
      )}

      {/* Language */}
      <div>
        <SectionLabel>Language</SectionLabel>
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-gray-100 dark:bg-gray-800">
          {LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              onClick={() => setLanguage(lang.code)}
              disabled={busy}
              className={`py-1.5 rounded-lg text-sm font-medium transition disabled:opacity-60
                ${
                  selectedLanguage === lang.code
                    ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm"
                    : "text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200"
                }`}
            >
              {lang.label}
            </button>
          ))}
        </div>
      </div>

      {/* Voice picker */}
      <div>
        <SectionLabel>Voice</SectionLabel>
        <div className="flex flex-col gap-2">
          {voicesLoading && voices.length === 0
            ? [0, 1].map((i) => <div key={i} className="h-[58px] rounded-xl skeleton" />)
            : voices.map((voice) => {
                const selected = selectedVoice?.id === voice.id;
                const isPrev = previewing === voice.voice_id;
                return (
                  <div
                    key={voice.id}
                    role="radio"
                    aria-checked={selected}
                    tabIndex={0}
                    onClick={() => setVoice(voice)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setVoice(voice);
                      }
                    }}
                    className={`flex items-center gap-3 p-2.5 rounded-xl border transition cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500
                      ${
                        selected
                          ? "border-blue-500 bg-blue-50 dark:bg-blue-900/20 shadow-sm"
                          : "border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600"
                      }`}
                  >
                    <div
                      className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-semibold shrink-0
                      ${voice.gender === "female" ? "bg-pink-100 text-pink-700 dark:bg-pink-900/40 dark:text-pink-300" : "bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300"}`}
                    >
                      {voice.name[0]}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-gray-900 dark:text-white">{voice.name}</p>
                      <p className="text-xs text-gray-500 dark:text-gray-400 capitalize">
                        {voice.gender}{voice.style ? ` · ${voice.style}` : ""}
                      </p>
                    </div>
                    <button
                      onClick={(e) => handlePreview(e, voice)}
                      title={isPrev ? "Stop preview" : "Hear a sample"}
                      aria-label={isPrev ? "Stop preview" : `Preview ${voice.name}`}
                      className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition
                        ${isPrev ? "bg-blue-600 text-white" : "bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600"}`}
                    >
                      {isPrev ? (
                        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="1.5" /></svg>
                      ) : (
                        <svg className="w-3 h-3 ml-0.5" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l12-7.5z" /></svg>
                      )}
                    </button>
                    {selected && (
                      <span className="w-4 h-4 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0">
                        <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={4}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                      </span>
                    )}
                  </div>
                );
              })}
        </div>
      </div>

      {/* Speed & pitch */}
      <div className="space-y-4">
        <div>
          <SectionLabel
            right={
              !isDefault && (
                <button
                  onClick={() => {
                    setSpeed(1);
                    setPitch(0);
                  }}
                  className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Reset
                </button>
              )
            }
          >
            Speed · {speed.toFixed(1)}×
          </SectionLabel>
          <input
            type="range"
            min="0.5"
            max="2.0"
            step="0.1"
            value={speed}
            onChange={(e) => setSpeed(parseFloat(e.target.value))}
            onDoubleClick={() => setSpeed(1)}
            className="w-full accent-blue-600"
            aria-label="Speaking speed"
          />
          <div className="flex justify-between text-[11px] text-gray-400 mt-0.5">
            <span>Slower</span>
            <span>Faster</span>
          </div>
        </div>
        <div>
          <SectionLabel>Pitch · {pitch > 0 ? "+" : ""}{pitch}</SectionLabel>
          <input
            type="range"
            min="-10"
            max="10"
            step="1"
            value={pitch}
            onChange={(e) => setPitch(parseInt(e.target.value))}
            onDoubleClick={() => setPitch(0)}
            className="w-full accent-blue-600"
            aria-label="Voice pitch"
          />
          <div className="flex justify-between text-[11px] text-gray-400 mt-0.5">
            <span>Lower</span>
            <span>Higher</span>
          </div>
        </div>
      </div>

      {/* This slide */}
      {activeSlide && (
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-gray-700 dark:text-gray-300">Slide {activeSlide.slide_index + 1}</p>
            {activeVo?.status === "processing" || activeVo?.status === "pending" ? (
              <span className="text-[11px] text-amber-600 dark:text-amber-400">
                {activeVo.status === "pending" ? "Queued…" : "Generating…"}
              </span>
            ) : activeVo?.status === "error" ? (
              <span className="text-[11px] text-red-500" title={activeVo.error}>Last attempt failed</span>
            ) : activeReadyVo ? (
              <span className="text-[11px] text-emerald-600 dark:text-emerald-400">
                ✓ Ready{activeReadyVo.durationSeconds ? ` · ${Number(activeReadyVo.durationSeconds).toFixed(1)}s` : ""}
              </span>
            ) : (
              <span className="text-[11px] text-gray-400">No voiceover yet</span>
            )}
          </div>
          {activeReadyVo?.audioUrl && <audio controls src={activeReadyVo.audioUrl} className="w-full h-8" />}
          <button
            onClick={handleGenerateCurrent}
            disabled={busy || !selectedVoice || !activeSlide}
            className="btn-secondary w-full"
          >
            {generating ? (
              <>
                <Spinner /> Generating…
              </>
            ) : activeReadyVo ? (
              "Regenerate this slide"
            ) : (
              "Generate this slide"
            )}
          </button>
        </div>
      )}

      {/* All slides */}
      {batch ? (
        <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20 p-3">
          <div className="flex justify-between text-xs text-blue-700 dark:text-blue-300 mb-1.5">
            <span>{batch.current || "Working…"}</span>
            <span className="tabular-nums">{batch.done}/{batch.total}</span>
          </div>
          <div className="h-1.5 rounded-full bg-blue-100 dark:bg-blue-950 overflow-hidden">
            <div
              className="h-full bg-blue-600 rounded-full transition-all duration-500"
              style={{ width: `${(batch.done / batch.total) * 100}%` }}
            />
          </div>
          <button
            onClick={() => (cancelRef.current = true)}
            className="text-xs text-blue-600 dark:text-blue-400 hover:text-red-500 mt-2 font-medium"
          >
            Stop after this slide
          </button>
        </div>
      ) : (
        <div className="space-y-1.5">
          <button
            onClick={() => runBatch(missingCount > 0 ? "missing" : "all")}
            disabled={busy || !selectedVoice || slides.length === 0}
            className="btn-primary w-full py-2.5"
          >
            {missingCount > 0
              ? `Generate ${missingCount === slides.length ? "all" : "missing"} voiceovers (${missingCount})`
              : "Regenerate all voiceovers"}
          </button>
          {missingCount > 0 && readyCount > 0 && (
            <button
              onClick={async () => {
                const ok = await confirmDialog({
                  title: `Regenerate all ${slides.length} ${langLabel} voiceovers?`,
                  message: "Existing narration will be replaced using the selected voice, speed and pitch.",
                  confirmLabel: "Regenerate all",
                });
                if (ok) runBatch("all");
              }}
              disabled={busy}
              className="w-full text-[11px] text-gray-500 dark:text-gray-400 hover:text-blue-600 dark:hover:text-blue-400"
            >
              or regenerate every slide
            </button>
          )}
        </div>
      )}
    </div>
  );
}
