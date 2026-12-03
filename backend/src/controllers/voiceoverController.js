const { Script, Voiceover, Slide, Project, Video } = require("../models");
const {
  generateVoiceover,
  listVoices: listVoicesStatic,
} = require("../services/ttsService");
const { translateScript } = require("../services/scriptService");
const { renderVideo, RESOLUTIONS } = require("../services/videoService");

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
      return res
        .status(404)
        .json({ success: false, message: "Script not found" });

    // Mark any previous voiceovers for this script as superseded
    await Voiceover.update(
      { status: "error" },
      { where: { script_id: scriptId, status: "processing" } },
    );

    // Create voiceover record — store voiceId string in voice_name column
    const voiceover = await Voiceover.create({
      script_id: scriptId,
      voice_name: voiceId, // store voice string name
      speed,
      pitch,
      status: "processing",
    });

    // Generate async
    generateVoiceover({
      text: script.text,
      language: script.language,
      voiceId,
      speed,
      pitch,
      scriptId,
    })
      .then(async ({ audioUrl, durationSeconds }) => {
        await voiceover.update({
          audio_url: audioUrl,
          duration_seconds: durationSeconds,
          status: "ready",
        });
        await Slide.update(
          { duration_seconds: Math.ceil(durationSeconds) },
          { where: { id: script.slide_id } },
        );
      })
      .catch(async (err) => {
        console.error("TTS error:", err.message);
        await voiceover.update({ status: "error", error_message: err.message });
      });

    res.json({
      success: true,
      data: { voiceoverId: voiceover.id, status: "processing" },
    });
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

// Fetch all photo overlays for a set of slide ids, grouped by slide_id, in
// the descriptor shape videoService expects — ordered so they composite
// consistently (z_index, then creation order).
async function fetchOverlaysBySlideId(sequelize, slideIds) {
  const byId = {};
  if (slideIds.length === 0) return byId;

  const rows = await sequelize.query(
    `SELECT slide_id, image_url, x, y, width, height, opacity
     FROM slide_overlays
     WHERE slide_id IN (${slideIds.map(() => "?").join(",")})
     ORDER BY slide_id ASC, z_index ASC, id ASC`,
    { replacements: slideIds, type: sequelize.QueryTypes.SELECT },
  );

  for (const row of rows) {
    if (!byId[row.slide_id]) byId[row.slide_id] = [];
    byId[row.slide_id].push({
      path: row.image_url,
      x: row.x,
      y: row.y,
      width: row.width,
      height: row.height,
      opacity: row.opacity,
    });
  }
  return byId;
}

// ─── Video Generation ─────────────────────────────────────────────────────────

async function generateVideoHandler(req, res) {
  try {
    const {
      projectId,
      language,
      transition = "none",
      resolution = "16:9",
      captions = false,
    } = req.body;
    if (!RESOLUTIONS[resolution]) {
      return res.status(400).json({
        success: false,
        message: `Invalid resolution. Choose one of: ${Object.keys(RESOLUTIONS).join(", ")}`,
      });
    }

    // Use raw SQL to get slides + voiceovers in correct order
    // This avoids Sequelize association ordering bugs
    const { sequelize } = require("../config/database");

    // Verify project belongs to user
    const [projectRow] = await sequelize.query(
      `SELECT id, status, background_music_url, background_music_volume
       FROM projects WHERE id = ? AND user_id = ? LIMIT 1`,
      {
        replacements: [projectId, req.user.id],
        type: sequelize.QueryTypes.SELECT,
      },
    );
    if (!projectRow)
      return res
        .status(404)
        .json({ success: false, message: "Project not found" });

    // Get slides ordered correctly
    const slides = await sequelize.query(
      `SELECT s.id, s.slide_index, s.image_url, s.duration_seconds,
              sc.id as script_id, sc.text as script_text,
              v.id as voiceover_id, v.audio_url, v.duration_seconds as audio_duration
       FROM slides s
       LEFT JOIN scripts sc ON sc.slide_id = s.id AND sc.language = ?
       LEFT JOIN voiceovers v ON v.script_id = sc.id AND v.status = 'ready'
       WHERE s.project_id = ?
       ORDER BY s.slide_index ASC`,
      {
        replacements: [language, projectId],
        type: sequelize.QueryTypes.SELECT,
      },
    );

    const overlaysBySlideId = await fetchOverlaysBySlideId(
      sequelize,
      slides.map((s) => s.id),
    );

    console.log(
      `[generateVideo] Found ${slides.length} slides for project ${projectId} lang=${language}`,
    );
    slides.forEach((s) =>
      console.log(
        `  slide_index=${s.slide_index} has_audio=${!!s.audio_url} audio=${s.audio_url?.split("/").pop()}`,
      ),
    );

    // Check all slides have voiceovers
    const missing = slides.filter((s) => !s.audio_url);
    if (slides.length === 0) {
      return res
        .status(400)
        .json({ success: false, message: "No slides found for this project." });
    }
    if (missing.length > 0) {
      return res.status(400).json({
        success: false,
        message: `${missing.length} slide(s) are missing voiceovers: slides ${missing.map((s) => s.slide_index + 1).join(", ")}`,
      });
    }

    const video = await Video.create({
      project_id: projectId,
      language,
      transition,
      resolution,
      captions: !!captions,
      status: "processing",
      progress: 0,
    });

    // Build render data — use audio duration if available, else slide duration
    const slideRenderData = slides.map((s) => ({
      imagePath: s.image_url,
      audioPath: s.audio_url,
      durationSeconds: s.audio_duration || s.duration_seconds || 5,
      overlays: overlaysBySlideId[s.id] || [],
      captionText: s.script_text,
    }));

    // Kick off async render
    renderVideo({
      projectId,
      language,
      transition,
      resolution,
      captions: !!captions,
      musicPath: projectRow.background_music_url,
      musicVolume: projectRow.background_music_volume,
      slides: slideRenderData,
      onProgress: async (pct) => {
        await Video.update({ progress: pct }, { where: { id: video.id } });
      },
    })
      .then(async ({ videoUrl, fileSizeMb, durationSeconds }) => {
        await video.update({
          video_url: videoUrl,
          file_size_mb: fileSizeMb,
          duration_seconds: durationSeconds,
          status: "ready",
          progress: 100,
        });
        await sequelize.query("UPDATE projects SET status = ? WHERE id = ?", {
          replacements: ["ready", projectId],
        });
      })
      .catch(async (err) => {
        console.error("Video render error:", err.message);
        await video.update({ status: "error", error_message: err.message });
      });

    res.json({
      success: true,
      data: { videoId: video.id, status: "processing" },
    });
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
    const {
      projectId,
      transition = "none",
      resolution = "16:9",
      captions = false,
    } = req.body;
    if (!RESOLUTIONS[resolution]) {
      return res.status(400).json({
        success: false,
        message: `Invalid resolution. Choose one of: ${Object.keys(RESOLUTIONS).join(", ")}`,
      });
    }
    const LANGUAGES = ["en", "hi", "mr"];
    const { sequelize } = require("../config/database");

    // Verify project ownership
    const [projectRow] = await sequelize.query(
      `SELECT id, background_music_url, background_music_volume
       FROM projects WHERE id = ? AND user_id = ? LIMIT 1`,
      {
        replacements: [projectId, req.user.id],
        type: sequelize.QueryTypes.SELECT,
      },
    );
    if (!projectRow)
      return res
        .status(404)
        .json({ success: false, message: "Project not found" });

    // Get total slide count
    const [countRow] = await sequelize.query(
      "SELECT COUNT(*) as total FROM slides WHERE project_id = ?",
      { replacements: [projectId], type: sequelize.QueryTypes.SELECT },
    );
    const totalSlides = parseInt(countRow.total);

    const results = {};

    for (const lang of LANGUAGES) {
      // Get slides with ready voiceovers for this language in correct order
      const slides = await sequelize.query(
        `SELECT s.id, s.slide_index, s.image_url, s.duration_seconds,
                sc.text as script_text,
                v.audio_url, v.duration_seconds as audio_duration
         FROM slides s
         LEFT JOIN scripts sc ON sc.slide_id = s.id AND sc.language = ?
         LEFT JOIN voiceovers v ON v.script_id = sc.id AND v.status = 'ready'
         WHERE s.project_id = ?
         ORDER BY s.slide_index ASC`,
        { replacements: [lang, projectId], type: sequelize.QueryTypes.SELECT },
      );

      const readySlides = slides.filter((s) => s.audio_url);
      const overlaysBySlideId = await fetchOverlaysBySlideId(
        sequelize,
        readySlides.map((s) => s.id),
      );

      if (readySlides.length === 0) {
        results[lang] = { status: "skipped", reason: "No voiceovers ready" };
        continue;
      }

      if (readySlides.length !== totalSlides) {
        results[lang] = {
          status: "skipped",
          reason: `Only ${readySlides.length}/${totalSlides} slides have voiceovers`,
        };
        continue;
      }

      const video = await Video.create({
        project_id: projectId,
        language: lang,
        transition,
        resolution,
        captions: !!captions,
        status: "processing",
        progress: 0,
      });

      results[lang] = { status: "processing", videoId: video.id };

      const slideRenderData = readySlides.map((s) => ({
        imagePath: s.image_url,
        audioPath: s.audio_url,
        durationSeconds: parseFloat(
          s.audio_duration || s.duration_seconds || 5,
        ),
        overlays: overlaysBySlideId[s.id] || [],
        captionText: s.script_text,
      }));

      console.log(`[generateAll] ${lang}: ${readySlides.length} slides`);
      slideRenderData.forEach((s, i) =>
        console.log(
          `  [${i}] image=${s.imagePath?.split("/").pop()} audio=${s.audioPath?.split("/").pop()} dur=${s.durationSeconds}s`,
        ),
      );

      // Fire-and-forget
      (async () => {
        try {
          const { videoUrl, fileSizeMb, durationSeconds } = await renderVideo({
            projectId,
            language: lang,
            transition,
            resolution,
            captions: !!captions,
            musicPath: projectRow.background_music_url,
            musicVolume: projectRow.background_music_volume,
            slides: slideRenderData,
            onProgress: async (pct) => {
              await Video.update(
                { progress: pct },
                { where: { id: video.id } },
              );
            },
          });
          await video.update({
            video_url: videoUrl,
            file_size_mb: fileSizeMb,
            duration_seconds: durationSeconds,
            status: "ready",
            progress: 100,
          });
          await sequelize.query("UPDATE projects SET status = ? WHERE id = ?", {
            replacements: ["ready", projectId],
          });
        } catch (err) {
          console.error(`[generateAll] Error [${lang}]:`, err.message);
          await video.update({ status: "error", error_message: err.message });
        }
      })();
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
