import { useState, useEffect } from "react";
import useEditorStore from "../../store/editorStore";
import { scriptsAPI } from "../../services/api";
import api from "../../services/api";
import { toast } from "../../store/toastStore";

const LANG_LABELS = { en: "English", hi: "हिंदी", mr: "मराठी" };

export default function ScriptEditor() {
  const {
    getActiveSlide,
    slides,
    setSlides,
    selectedLanguage,
    pendingScripts,
    setPendingScript,
    clearPendingScript,
  } = useEditorStore();

  const [activeTab, setActiveTab] = useState(selectedLanguage);
  const [saving, setSaving] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [savedTab, setSavedTab] = useState(null); // which tab just saved

  const activeSlide = getActiveSlide();

  useEffect(() => setActiveTab(selectedLanguage), [selectedLanguage]);

  if (!activeSlide) {
    return <div className="p-4 text-sm text-gray-400">No slide selected</div>;
  }

  // Get the saved script object for a language
  const getScript = (lang) =>
    activeSlide.scripts?.find((s) => s.language === lang);

  // Get display text: pending edit takes priority, then saved DB value
  const getText = (lang) => {
    const key = `${activeSlide.id}_${lang}`;
    const pending = pendingScripts[key];
    if (pending !== undefined) return pending;
    return getScript(lang)?.text ?? "";
  };

  // Has the user made unsaved changes?
  const isDirty = (lang) => {
    const key = `${activeSlide.id}_${lang}`;
    const pending = pendingScripts[key];
    if (pending === undefined) return false;
    const saved = getScript(lang)?.text ?? "";
    return pending !== saved;
  };

  // ── Save script ───────────────────────────────────────────────────────────
  async function handleSave() {
    const text = getText(activeTab);
    if (!text.trim()) {
      toast.info("Script text cannot be empty.");
      return;
    }

    setSaving(true);
    try {
      const existingScript = getScript(activeTab);

      if (existingScript) {
        // Update existing script
        await scriptsAPI.update(existingScript.id, { text });
      } else {
        // Create new script for this language
        await api.post("/scripts", {
          slide_id: activeSlide.id,
          language: activeTab,
          text,
        });
      }

      // Clear the pending edit — but keep the text visible by
      // updating the slides array in the store directly
      const updatedSlides = slides.map((slide) => {
        if (slide.id !== activeSlide.id) return slide;
        const existingScripts = slide.scripts || [];
        const alreadyExists = existingScripts.find(
          (s) => s.language === activeTab,
        );
        const updatedScripts = alreadyExists
          ? existingScripts.map((s) =>
              s.language === activeTab ? { ...s, text } : s,
            )
          : [...existingScripts, { language: activeTab, text, voiceovers: [] }];
        return { ...slide, scripts: updatedScripts };
      });
      setSlides(updatedSlides);

      // Now safe to clear pending since the store has the updated text
      clearPendingScript(activeSlide.id, activeTab);

      setSavedTab(activeTab);
      setTimeout(() => setSavedTab(null), 2000);
    } catch (err) {
      toast.error("Save failed: " + (err.response?.data?.message || err.message));
    } finally {
      setSaving(false);
    }
  }

  // ── Auto-translate from English ───────────────────────────────────────────
  async function handleTranslate(targetLang) {
    const enScript = getScript("en");
    const enText = getText("en");

    if (!enText.trim()) {
      toast.info("Please write and save an English script first.");
      return;
    }

    setTranslating(true);
    try {
      // If no saved EN script yet, save it first
      if (!enScript) {
        await api.post("/scripts", {
          slide_id: activeSlide.id,
          language: "en",
          text: enText,
        });
      }

      // Use the saved EN script id or fetch it
      const freshSlide = await api
        .get(`/slides/${activeSlide.id}`)
        .catch(() => null);
      const savedEn =
        freshSlide?.data?.data?.scripts?.find((s) => s.language === "en") ||
        enScript;

      if (!savedEn?.id) {
        toast.info("Please save the English script first before translating.");
        return;
      }

      const res = await scriptsAPI.translate(savedEn.id, targetLang);
      const translated = res.data.data.text;

      // Put translation into pending so user can review/edit before saving
      setPendingScript(activeSlide.id, targetLang, translated);
      setActiveTab(targetLang);
    } catch (err) {
      toast.error(
        "Translation failed: " + (err.response?.data?.message || err.message),
      );
    } finally {
      setTranslating(false);
    }
  }

  const wordCount = getText(activeTab).split(/\s+/).filter(Boolean).length;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Language tabs */}
      <div className="flex border-b border-gray-100 dark:border-gray-700 px-4 pt-3 gap-1">
        {["en", "hi", "mr"].map((lang) => (
          <button
            key={lang}
            onClick={() => setActiveTab(lang)}
            className={`px-3 py-1.5 text-xs rounded-t-md transition-all border-b-2 -mb-px
              ${
                activeTab === lang
                  ? "border-blue-600 text-blue-600 dark:text-blue-400 font-medium"
                  : "border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
              }`}
          >
            {LANG_LABELS[lang]}
            {isDirty(lang) && (
              <span className="ml-1 w-1.5 h-1.5 bg-orange-400 rounded-full inline-block align-middle" />
            )}
            {getScript(lang) && !isDirty(lang) && (
              <span className="ml-1 text-green-500 text-xs">✓</span>
            )}
          </button>
        ))}
      </div>

      <div className="flex flex-col flex-1 overflow-hidden p-4 gap-3">
        {/* Textarea */}
        <div className="flex-1 flex flex-col">
          <div className="flex items-center justify-between mb-1.5">
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Slide {activeSlide.slide_index + 1} — {LANG_LABELS[activeTab]}
            </p>
            <span className="text-xs text-gray-400">{wordCount} words</span>
          </div>

          <textarea
            value={getText(activeTab)}
            onChange={(e) =>
              setPendingScript(activeSlide.id, activeTab, e.target.value)
            }
            dir="auto"
            className={`flex-1 w-full p-3 text-sm border rounded-lg resize-none
              text-gray-900 dark:text-white
              focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent
              leading-relaxed transition-colors
              ${isDirty(activeTab) ? "border-orange-300 dark:border-orange-700 bg-orange-50/30 dark:bg-orange-900/10" : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"}`}
            placeholder={
              activeTab === "en"
                ? "Enter English voiceover script for this slide…"
                : activeTab === "hi"
                  ? "इस स्लाइड के लिए हिंदी स्क्रिप्ट यहाँ लिखें…"
                  : "या स्लाइडसाठी मराठी स्क्रिप्ट येथे लिहा…"
            }
          />
        </div>

        {/* Translate button — only for HI and MR */}
        {activeTab !== "en" && (
          <button
            onClick={() => handleTranslate(activeTab)}
            disabled={translating || !getText("en").trim()}
            className="flex items-center justify-center gap-2 w-full py-2 text-xs
              border border-gray-200 dark:border-gray-700 rounded-lg text-gray-600 dark:text-gray-300
              hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
          >
            {translating ? (
              <>
                <span className="animate-spin inline-block">⏳</span>{" "}
                Translating…
              </>
            ) : (
              <>✨ Auto-translate from English</>
            )}
          </button>
        )}

        {/* Save button */}
        <button
          onClick={handleSave}
          disabled={saving || !isDirty(activeTab)}
          className={`w-full py-2.5 rounded-lg font-medium text-sm transition-colors
            flex items-center justify-center gap-2
            ${
              savedTab === activeTab
                ? "bg-green-600 text-white"
                : isDirty(activeTab)
                  ? "bg-blue-600 text-white hover:bg-blue-700"
                  : "bg-gray-100 dark:bg-gray-700 text-gray-400 dark:text-gray-500 cursor-not-allowed"
            }`}
        >
          {saving
            ? "💾 Saving…"
            : savedTab === activeTab
              ? "✓ Saved!"
              : isDirty(activeTab)
                ? "💾 Save Script"
                : "💾 No Changes"}
        </button>

        {/* Slide notes */}
        {activeSlide.notes && (
          <div>
            <p className="text-xs text-gray-400 mb-1">Original slide notes:</p>
            <p className="text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-900 rounded p-2 border border-gray-100 dark:border-gray-700 leading-relaxed">
              {activeSlide.notes}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
