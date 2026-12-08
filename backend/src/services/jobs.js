/**
 * jobs.js — the background work (TTS, video render, PPTX import), run through
 * jobQueue. Every job reads its inputs from its database row, so the same
 * function serves a fresh request and a restart recovery.
 */
const path = require("path");
const { Op } = require("sequelize");
const { sequelize } = require("../config/database");
const { Project, Slide, Script, Voiceover, Video } = require("../models");
const { enqueue } = require("./jobQueue");
const { generateVoiceover } = require("./ttsService");
const { renderVideo } = require("./videoService");
const { extractSlides, extractNotes, removeSlideDirs } = require("./pptxService");
const { generateScript } = require("./scriptService");

// ─── Voiceover (TTS) ──────────────────────────────────────────────────────────

async function runVoiceover(voiceoverId) {
  const vo = await Voiceover.findByPk(voiceoverId);
  if (!vo || vo.status === "ready") return;
  try {
    const script = await Script.findByPk(vo.script_id);
    if (!script) throw new Error("Script no longer exists");
    await vo.update({ status: "processing", error_message: null });
    const { audioUrl, durationSeconds } = await generateVoiceover({
      text: script.text,
      language: script.language,
      voiceId: vo.voice_name,
      speed: vo.speed,
      pitch: vo.pitch,
      scriptId: script.id,
    });
    await vo.update({ audio_url: audioUrl, duration_seconds: durationSeconds, status: "ready" });
    await Slide.update(
      { duration_seconds: Math.ceil(durationSeconds) },
      { where: { id: script.slide_id } },
    );
  } catch (err) {
    console.error(`[tts] voiceover ${voiceoverId}:`, err.message);
    await vo.update({ status: "error", error_message: err.message }).catch(() => {});
  }
}

function queueVoiceover(voiceoverId) {
  return enqueue("tts", voiceoverId, () => runVoiceover(voiceoverId));
}

// ─── Video render ─────────────────────────────────────────────────────────────

async function fetchOverlaysBySlideId(slideIds) {
  const byId = {};
  if (slideIds.length === 0) return byId;
  const rows = await sequelize.query(
    `SELECT slide_id, image_url, x, y, width, height, opacity
     FROM slide_overlays
     WHERE slide_id IN (${slideIds.map(() => "?").join(",")})
     ORDER BY slide_id ASC, z_index ASC, id ASC`,
    { replacements: slideIds, type: sequelize.QueryTypes.SELECT },
  );
  for (const r of rows) {
    (byId[r.slide_id] ||= []).push({
      path: r.image_url,
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      opacity: r.opacity,
    });
  }
  return byId;
}

/**
 * Slides (in order) with the newest ready voiceover for `language`.
 * Shared by the request handlers (to validate up front) and the render job.
 */
async function getRenderSlides(projectId, language) {
  const slides = await sequelize.query(
    `SELECT s.id, s.slide_index, s.image_url, s.duration_seconds,
            sc.text AS script_text,
            (SELECT v.audio_url FROM voiceovers v
              WHERE v.script_id = sc.id AND v.status = 'ready'
              ORDER BY v.id DESC LIMIT 1) AS audio_url,
            (SELECT v.duration_seconds FROM voiceovers v
              WHERE v.script_id = sc.id AND v.status = 'ready'
              ORDER BY v.id DESC LIMIT 1) AS audio_duration
     FROM slides s
     LEFT JOIN scripts sc ON sc.slide_id = s.id AND sc.language = ?
     WHERE s.project_id = ?
     ORDER BY s.slide_index ASC`,
    { replacements: [language, projectId], type: sequelize.QueryTypes.SELECT },
  );
  const missing = slides.filter((s) => !s.audio_url).map((s) => s.slide_index + 1);
  return { slides, missing };
}

async function runVideo(videoId) {
  const video = await Video.findByPk(videoId);
  if (!video || video.status === "ready") return;
  try {
    const project = await Project.findByPk(video.project_id);
    if (!project) throw new Error("Project no longer exists");
    const { slides, missing } = await getRenderSlides(video.project_id, video.language);
    if (slides.length === 0) throw new Error("This project has no slides.");
    if (missing.length) throw new Error(`Slides ${missing.join(", ")} are missing voiceovers.`);

    await video.update({ status: "processing", progress: 0, error_message: null });
    const overlays = await fetchOverlaysBySlideId(slides.map((s) => s.id));
    const { videoUrl, fileSizeMb, durationSeconds } = await renderVideo({
      projectId: video.project_id,
      language: video.language,
      transition: video.transition,
      resolution: video.resolution,
      captions: !!video.captions,
      musicPath: project.background_music_url,
      musicVolume: project.background_music_volume,
      slides: slides.map((s) => ({
        imagePath: s.image_url,
        audioPath: s.audio_url,
        durationSeconds: parseFloat(s.audio_duration || s.duration_seconds || 5),
        overlays: overlays[s.id] || [],
        captionText: s.script_text,
      })),
      onProgress: (pct) => Video.update({ progress: pct }, { where: { id: video.id } }),
    });
    await video.update({
      video_url: videoUrl,
      file_size_mb: fileSizeMb,
      duration_seconds: durationSeconds,
      status: "ready",
      progress: 100,
    });
    await Project.update({ status: "ready" }, { where: { id: video.project_id } });
  } catch (err) {
    console.error(`[render] video ${videoId}:`, err.message);
    await video.update({ status: "error", error_message: err.message }).catch(() => {});
  }
}

function queueVideo(videoId) {
  return enqueue("render", videoId, () => runVideo(videoId));
}

// ─── PPTX import ──────────────────────────────────────────────────────────────

function pptxLocalPath(pptxUrl) {
  return path.resolve("./uploads/pptx", path.basename(new URL(pptxUrl).pathname));
}

async function runImport(projectId) {
  const project = await Project.findByPk(projectId);
  if (!project || project.status !== "processing" || !project.pptx_url) return;
  try {
    const file = pptxLocalPath(project.pptx_url);
    // Re-runs (restart recovery, or uploading a new deck) start from a clean
    // slate — scripts, voiceovers and overlays cascade with the slides.
    await Slide.destroy({ where: { project_id: projectId } });

    const slideData = await extractSlides(file, projectId);
    const notes = await extractNotes(file);
    const hasKey =
      process.env.ANTHROPIC_API_KEY &&
      process.env.ANTHROPIC_API_KEY !== "your_anthropic_api_key";

    for (const s of slideData) {
      const slide = await Slide.create({
        project_id: projectId,
        slide_index: s.index,
        image_url: s.imageUrl,
        duration_seconds: 5,
        notes: notes[s.index] || "",
      });
      let text = notes[s.index] || `This is slide ${s.index + 1}.`;
      if (hasKey) {
        try {
          text = await generateScript({
            notes: notes[s.index] || "",
            slideTitle: `Slide ${s.index + 1}`,
            slideIndex: s.index,
            totalSlides: slideData.length,
            language: "en",
            targetSeconds: 30,
          });
        } catch (e) {
          console.warn("Auto-script generation failed:", e.message);
        }
      }
      await Script.create({ slide_id: slide.id, language: "en", text, is_auto_generated: true });
    }

    await project.update({
      status: "draft",
      total_slides: slideData.length,
      thumbnail_url: slideData[0]?.imageUrl || null,
    });
    // Previous upload's images are no longer referenced
    if (slideData[0]) await removeSlideDirs(projectId, slideData[0].imageUrl);
  } catch (err) {
    console.error(`[import] project ${projectId}:`, err.message);
    await project.update({ status: "error" }).catch(() => {});
  }
}

function queueImport(projectId) {
  return enqueue("import", projectId, () => runImport(projectId));
}

// ─── Restart recovery ─────────────────────────────────────────────────────────

async function recoverJobs() {
  const unfinished = { status: { [Op.in]: ["pending", "processing"] } };
  const [vos, videos, projects] = await Promise.all([
    Voiceover.findAll({ where: unfinished, attributes: ["id"], order: [["id", "ASC"]] }),
    Video.findAll({ where: unfinished, attributes: ["id"], order: [["id", "ASC"]] }),
    Project.findAll({ where: { status: "processing" }, attributes: ["id", "pptx_url"] }),
  ]);
  for (const v of vos) queueVoiceover(v.id);
  for (const v of videos) queueVideo(v.id);
  let imports = 0;
  for (const p of projects) {
    if (p.pptx_url) {
      queueImport(p.id);
      imports++;
    } else {
      await Project.update({ status: "draft" }, { where: { id: p.id } });
    }
  }
  const total = vos.length + videos.length + imports;
  if (total)
    console.log(
      `♻️  Resumed ${vos.length} voiceover(s), ${videos.length} video(s), ${imports} import(s) left over from the last run`,
    );
}

module.exports = {
  queueVoiceover,
  queueVideo,
  queueImport,
  getRenderSlides,
  recoverJobs,
};
