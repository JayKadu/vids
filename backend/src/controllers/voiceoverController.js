const { Script, Voiceover, Slide, Project, Video } = require("../models");
const {
  generateVoiceover,
  listVoices: listVoicesStatic,
} = require("../services/ttsService");
const { translateScript } = require("../services/scriptService");
const { RESOLUTIONS } = require("../services/videoService");
const {
  queueVoiceover,
  queueVideo,
  getRenderSlides,
} = require("../services/jobs");

// ─── Scripts ──────────────────────────────────────────────────────────────────

async function updateScript(req, res) {
  try {
    const { text, language } = req.body;
    const script = await Script.findByPk(req.params.id);
    if (!script)
      return res.status(404).json({ success: false, message: "Not found" });
    await script.update({ text, language, is_auto_generated: false });
    res.json({ success: true, data: script });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function translateScriptHandler(req, res) {
  try {
    const { targetLang } = req.body;
    const sourceScript = await Script.findByPk(req.params.id);
    if (!sourceScript)
      return res.status(404).json({ success: false, message: "Not found" });
    const translatedText = await translateScript({
      englishText: sourceScript.text,
      targetLang,
    });
    const [targetScript] = await Script.findOrCreate({
      where: { slide_id: sourceScript.slide_id, language: targetLang },
      defaults: { text: translatedText, is_auto_generated: true },
    });
    await targetScript.update({ text: translatedText });
    res.json({ success: true, data: targetScript });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// ─── Voices ───────────────────────────────────────────────────────────────────

async function listVoicesHandler(req, res) {
  try {
    res.json({ success: true, data: listVoicesStatic(req.query.language) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

/**
 * POST /api/voiceovers/preview
 * Generate a short preview clip for a voice and return the audio URL.
 * Body: { voiceId: 'hi-IN-SwaraNeural', language: 'hi' }
 */
async function previewVoice(req, res) {
  try {
    const { voiceId, language } = req.body;
    const previewTexts = {
      en: "Hello! This is a preview of the selected voice.",
      hi: "नमस्ते! यह चयनित आवाज़ का पूर्वावलोकन है।",
      mr: "नमस्कार! हे निवडलेल्या आवाजाचे पूर्वावलोकन आहे।",
    };
    const text = previewTexts[language] || previewTexts.en;
    const result = await generateVoiceover({
      text,
      language,
      voiceId,
      speed: 1.0,
      pitch: 0,
      scriptId: `preview_${Date.now()}`,
    });
    res.json({ success: true, data: { audioUrl: result.audioUrl } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// ─── Voiceovers ───────────────────────────────────────────────────────────────

/**
 * POST /api/voiceovers/generate
 * Body: { scriptId, voiceId (string like 'hi-IN-SwaraNeural'), speed, pitch }
 *
 * voice_id in DB stores the string voice name directly (we changed the column type).
 * We use a separate `voice_name` TEXT column to avoid integer FK issues.
 */
async function generateVoiceoverHandler(req, res) {
  try {
    const { scriptId, voiceId, speed = 1.0, pitch = 0.0 } = req.body;
    const script = await Script.findByPk(scriptId);
    if (!script)
      return res.status(404).json({ success: false, message: "Script not found" });

    // A newer request supersedes any unfinished one for the same script
    await Voiceover.update(
      { status: "error", error_message: "Superseded by a newer request" },
      { where: { script_id: scriptId, status: ["pending", "processing"] } },
    );

    const voiceover = await Voiceover.create({
      script_id: scriptId,
      voice_name: voiceId,
      speed,
      pitch,
      status: "pending",
    });
    queueVoiceover(voiceover.id);

    res.json({ success: true, data: { voiceoverId: voiceover.id, status: "pending" } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function getVoiceoverStatus(req, res) {
  try {
    const vo = await Voiceover.findByPk(req.params.id);
    if (!vo)
      return res.status(404).json({ success: false, message: "Not found" });
    res.json({ success: true, data: vo });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// ─── Video Generation ─────────────────────────────────────────────────────────

function validateResolution(resolution, res) {
  if (RESOLUTIONS[resolution]) return true;
  res.status(400).json({
    success: false,
    message: `Invalid resolution. Choose one of: ${Object.keys(RESOLUTIONS).join(", ")}`,
  });
  return false;
}

async function generateVideoHandler(req, res) {
  try {
    const { projectId, language, transition = "none", resolution = "16:9", captions = false } = req.body;
    if (!validateResolution(resolution, res)) return;

    const project = await Project.findOne({ where: { id: projectId, user_id: req.user.id } });
    if (!project)
      return res.status(404).json({ success: false, message: "Project not found" });

    // Validate up front so the user gets a clear answer immediately
    const { slides, missing } = await getRenderSlides(projectId, language);
    if (slides.length === 0)
      return res.status(400).json({ success: false, message: "No slides found for this project." });
    if (missing.length > 0)
      return res.status(400).json({
        success: false,
        message: `${missing.length} slide(s) are missing voiceovers: slides ${missing.join(", ")}`,
      });

    const video = await Video.create({
      project_id: projectId,
      language,
      transition,
      resolution,
      captions: !!captions,
      status: "pending",
      progress: 0,
    });
    queueVideo(video.id);

    res.json({ success: true, data: { videoId: video.id, status: "pending" } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function getVideoStatus(req, res) {
  try {
    const video = await Video.findByPk(req.params.id);
    if (!video)
      return res.status(404).json({ success: false, message: "Not found" });
    res.json({ success: true, data: video });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// ── POST /api/videos/generate-all ─────────────────────────────────────────────
async function generateAllVideosHandler(req, res) {
  try {
    const { projectId, transition = "none", resolution = "16:9", captions = false } = req.body;
    if (!validateResolution(resolution, res)) return;

    const project = await Project.findOne({ where: { id: projectId, user_id: req.user.id } });
    if (!project)
      return res.status(404).json({ success: false, message: "Project not found" });

    const results = {};
    for (const lang of ["en", "hi", "mr"]) {
      const { slides, missing } = await getRenderSlides(projectId, lang);
      const ready = slides.length - missing.length;
      if (ready === 0) {
        results[lang] = { status: "skipped", reason: "No voiceovers ready" };
        continue;
      }
      if (missing.length > 0) {
        results[lang] = {
          status: "skipped",
          reason: `Only ${ready}/${slides.length} slides have voiceovers`,
        };
        continue;
      }
      const video = await Video.create({
        project_id: projectId,
        language: lang,
        transition,
        resolution,
        captions: !!captions,
        status: "pending",
        progress: 0,
      });
      queueVideo(video.id);
      // Reported as "processing" so existing clients keep polling it
      results[lang] = { status: "processing", videoId: video.id };
    }

    res.json({ success: true, data: results });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// ── GET /api/videos/project/:projectId ────────────────────────────────────────
// Returns all videos for a project (all languages)
async function getProjectVideos(req, res) {
  try {
    const videos = await Video.findAll({
      where: { project_id: req.params.projectId },
      order: [["created_at", "DESC"]],
    });
    res.json({ success: true, data: videos });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// Re-export including new handlers
module.exports = {
  updateScript,
  translateScriptHandler,
  listVoicesHandler,
  previewVoice,
  generateVoiceoverHandler,
  getVoiceoverStatus,
  generateVideoHandler,
  getVideoStatus,
  generateAllVideosHandler,
  getProjectVideos,
};
