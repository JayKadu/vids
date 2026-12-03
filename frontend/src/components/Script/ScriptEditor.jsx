import { useState, useEffect, useRef } from "react";
import useEditorStore from "../../store/editorStore";
import { scriptsAPI } from "../../services/api";
import { toast, confirmDialog } from "../../store/toastStore";

const LANG_LABELS = { en: "English", hi: "हिंदी", mr: "मराठी" };
const AUTOSAVE_MS = 1200;
const WORDS_PER_SECOND = 2.3; // rough narration pace, used for the length estimate

const errText = (err) => err?.response?.data?.message || err?.message || "Unknown error";

export default function ScriptEditor() {
  const {
    getActiveSlide,
    slides,
    selectedLanguage,
    pendingScripts,
    setPendingScript,
    saveScript,
    flushPendingScript,
    upsertScript,
    setRightPanel,
    setVoiceAction,
    voiceoverStatus,
  } = useEditorStore();

  const [activeTab, setActiveTab] = useState(selectedLanguage);
  const [saveState, setSaveState] = useState("idle"); // idle | saving | saved | error
  const [translating, setTranslating] = useState(false);
  const [bulk, setBulk] = useState(null); // { done, total } while translating all slides
  // script ids edited this session after a voiceover already existed
  const [staleVoice, setStaleVoice] = useState({});
  const timers = useRef({});

  const activeSlide = getActiveSlide();

  useEffect(() => setActiveTab(selectedLanguage), [selectedLanguage]);

  // Flush any pending autosaves when the panel closes
  useEffect(
    () => () => {
      Object.values(timers.current).forEach(({ t, run }) => {
        clearTimeout(t);
        run();
      });
    },
    [],
  );

  if (!activeSlide) {
    return <div className="p-4 text-sm text-gray-400">No slide selected</div>;
  }

  const getScript = (lang, slide = activeSlide) =>
    slide.scripts?.find((s) => s.language === lang);

  const getText = (lang) => {
    const pending = pendingScripts[`${activeSlide.id}_${lang}`];
    return pending !== undefined ? pending : (getScript(lang)?.text ?? "");
  };

  const isDirty = (lang) => {
    const pending = pendingScripts[`${activeSlide.id}_${lang}`];
    return pending !== undefined && pending !== (getScript(lang)?.text ?? "");
  };

  const hasVoiceover = (script) =>
    !!script &&
    (voiceoverStatus[script.id]?.status === "ready" ||
      script.voiceovers?.some((v) => v.status === "ready"));

  async function doSave(slideId, lang, text) {
    if (!text.trim()) return;
    setSaveState("saving");
    try {
      const slide = useEditorStore.getState().slides.find((s) => s.id === slideId);
      const before = slide && getScript(lang, slide);
      const saved = await saveScript(slideId, lang, text);
      if (hasVoiceover(before) && before.text !== text) {
        setStaleVoice((m) => ({ ...m, [saved.id]: true }));
      }
      setSaveState("saved");
    } catch (err) {
      setSaveState("error");
      toast.error(errText(err), { title: "Couldn't save script" });
    }
  }

  function scheduleSave(slideId, lang, text) {
    const key = `${slideId}_${lang}`;
    clearTimeout(timers.current[key]?.t);
    const run = () => {
      delete timers.current[key];
      doSave(slideId, lang, text);
    };
    timers.current[key] = { t: setTimeout(run, AUTOSAVE_MS), run };
  }

  function handleChange(text) {
    setPendingScript(activeSlide.id, activeTab, text);
    setSaveState("idle");
    if (text.trim()) scheduleSave(activeSlide.id, activeTab, text);
  }

  function saveNow() {
    const key = `${activeSlide.id}_${activeTab}`;
    clearTimeout(timers.current[key]?.t);
    delete timers.current[key];
    if (isDirty(activeTab)) doSave(activeSlide.id, activeTab, getText(activeTab));
  }

  // Make sure the English script is saved; returns its id.
  async function ensureEnglishSaved(slide) {
    await flushPendingScript(slide.id, "en");
    const fresh = useEditorStore.getState().slides.find((s) => s.id === slide.id);
    return getScript("en", fresh)?.id;
  }

  async function translateSlide(slide, targetLang) {
    const enId = await ensureEnglishSaved(slide);
    if (!enId) throw new Error("This slide has no English script to translate from.");
    const res = await scriptsAPI.translate(enId, targetLang);
    const t = res.data.data; // the server already saved it
    upsertScript(slide.id, { id: t.id, language: targetLang, text: t.text });
    useEditorStore.getState().clearPendingScript(slide.id, targetLang);
    return t;
  }

  async function handleTranslate() {
    if (!getText("en").trim()) {
      toast.info("Write an English script first — it's the source for translation.");
      return;
    }
    if (getText(activeTab).trim()) {
      const ok = await confirmDialog({
        title: `Replace the ${LANG_LABELS[activeTab]} script?`,
        message: "The current text will be overwritten by a fresh translation.",
        confirmLabel: "Translate",
      });
      if (!ok) return;
    }
    setTranslating(true);
    try {
      await translateSlide(activeSlide, activeTab);
      toast.success("Translated and saved — give it a quick read.");
    } catch (err) {
      toast.error(errText(err), { title: "Translation failed" });
    } finally {
      setTranslating(false);
    }
  }

  async function handleTranslateAll() {
    const todo = slides.filter(
      (s) => getScript("en", s)?.text?.trim() && !getScript(activeTab, s)?.text?.trim(),
    );
    if (todo.length === 0) {
      toast.info(`Every slide with an English script already has a ${LANG_LABELS[activeTab]} script.`);
      return;
    }
    setBulk({ done: 0, total: todo.length });
    let failed = 0;
    for (let i = 0; i < todo.length; i++) {
      try {
        await translateSlide(todo[i], activeTab);
      } catch {
        failed++;
      }
      setBulk({ done: i + 1, total: todo.length });
    }
    setBulk(null);
    if (failed) toast.error(`${failed} of ${todo.length} slides couldn't be translated.`);
    else toast.success(`Translated ${todo.length} slide${todo.length > 1 ? "s" : ""} to ${LANG_LABELS[activeTab]}.`);
  }

  const text = getText(activeTab);
  const wordCount = text.split(/\s+/).filter(Boolean).length;
  const estSeconds = Math.round(wordCount / WORDS_PER_SECOND);
  const activeScript = getScript(activeTab);
  const showStale = activeScript && staleVoice[activeScript.id];
  const missingInLang = slides.filter(
    (s) => getScript("en", s)?.text?.trim() && !getScript(activeTab, s)?.text?.trim(),
  ).length;

  const saveLabel = {
    saving: "Saving…",
    saved: "All changes saved",
    error: "Not saved — retry",
    idle: isDirty(activeTab) ? "Unsaved changes" : activeScript ? "Saved" : "",
  }[saveState];

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Language tabs */}
      <div className="flex border-b border-gray-100 dark:border-gray-800 px-4 pt-3 gap-1">
        {["en", "hi", "mr"].map((lang) => (
          <button
            key={lang}
            onClick={() => setActiveTab(lang)}
            className={`px-3 py-2 text-xs rounded-t-md transition-all border-b-2 -mb-px flex items-center gap-1.5
              ${
                activeTab === lang
                  ? "border-blue-600 text-blue-600 dark:text-blue-400 font-semibold"
                  : "border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              }`}
          >
            {LANG_LABELS[lang]}
            {isDirty(lang) ? (
              <span className="w-1.5 h-1.5 bg-amber-400 rounded-full" title="Unsaved" />
            ) : getScript(lang)?.text ? (
              <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full" title="Has a script" />
            ) : null}
          </button>
        ))}
      </div>

      <div className="flex flex-col flex-1 overflow-y-auto p-4 gap-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-gray-700 dark:text-gray-300">
            Slide {activeSlide.slide_index + 1} · {LANG_LABELS[activeTab]}
          </p>
          <span
            className={`text-[11px] ${
              saveState === "error"
                ? "text-red-500"
                : saveState === "saving" || isDirty(activeTab)
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-emerald-600 dark:text-emerald-400"
            }`}
          >
            {saveState === "error" ? (
              <button onClick={saveNow} className="underline">{saveLabel}</button>
            ) : (
              saveLabel
            )}
          </span>
        </div>

        <textarea
          value={text}
          onChange={(e) => handleChange(e.target.value)}
          onBlur={saveNow}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
              e.preventDefault();
              saveNow();
            }
          }}
          dir="auto"
          rows={9}
          className="input leading-relaxed resize-y min-h-[10rem]"
          placeholder={
            activeTab === "en"
              ? "What should the narrator say on this slide?"
              : activeTab === "hi"
                ? "इस स्लाइड के लिए हिंदी स्क्रिप्ट यहाँ लिखें…"
                : "या स्लाइडसाठी मराठी स्क्रिप्ट येथे लिहा…"
          }
        />

        <div className="flex justify-between text-[11px] text-gray-400 dark:text-gray-500 -mt-1">
          <span>
            {wordCount} words{wordCount > 0 && ` · ≈ ${estSeconds}s of narration`}
          </span>
          <span className="hidden sm:inline">Autosaves · <span className="kbd !h-4 !min-w-0 !px-1 !text-[10px]">⌘S</span></span>
        </div>

        {showStale && (
          <div className="rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 p-3 text-xs text-amber-800 dark:text-amber-300">
            The voiceover for this slide still uses the old text.
            <button
              onClick={() => {
                setStaleVoice((m) => ({ ...m, [activeScript.id]: false }));
                setRightPanel("voice");
                setVoiceAction("current");
              }}
              className="block mt-1.5 font-semibold underline"
            >
              Regenerate voiceover →
            </button>
          </div>
        )}

        {/* Translation (Hindi / Marathi tabs) */}
        {activeTab !== "en" && (
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 p-3 space-y-2">
            <p className="text-xs font-medium text-gray-700 dark:text-gray-300">✨ Translate from English</p>
            <button
              onClick={handleTranslate}
              disabled={translating || !!bulk || !getText("en").trim()}
              className="btn-secondary w-full text-xs py-2"
            >
              {translating ? "Translating…" : "This slide"}
            </button>
            {slides.length > 1 && (
              <button
                onClick={handleTranslateAll}
                disabled={translating || !!bulk || missingInLang === 0}
                className="btn-secondary w-full text-xs py-2"
                title={missingInLang === 0 ? "Nothing left to translate" : ""}
              >
                {bulk
                  ? `Translating ${bulk.done}/${bulk.total}…`
                  : `All slides missing ${LANG_LABELS[activeTab]} (${missingInLang})`}
              </button>
            )}
            {bulk && (
              <div className="h-1.5 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-600 to-violet-600 transition-all"
                  style={{ width: `${(bulk.done / bulk.total) * 100}%` }}
                />
              </div>
            )}
            {!getText("en").trim() && (
              <p className="text-[11px] text-gray-400">Add an English script for this slide to enable translation.</p>
            )}
          </div>
        )}

        {/* Slide notes */}
        {activeSlide.notes && (
          <div className="rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-800 p-3">
            <div className="flex items-center justify-between mb-1.5">
              <p className="text-[11px] font-medium text-gray-500 dark:text-gray-400">Speaker notes from the PPTX</p>
              <button
                onClick={async () => {
                  if (text.trim()) {
                    const ok = await confirmDialog({
                      title: "Replace the script with the slide notes?",
                      confirmLabel: "Use notes",
                    });
                    if (!ok) return;
                  }
                  handleChange(activeSlide.notes);
                }}
                className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                Use as script
              </button>
            </div>
            <p className="text-xs text-gray-600 dark:text-gray-400 leading-relaxed whitespace-pre-line">{activeSlide.notes}</p>
          </div>
        )}
      </div>
    </div>
  );
}
