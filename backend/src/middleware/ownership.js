/**
 * Ownership checks: every record is reached through its project, and a
 * project belongs to exactly one user. Each helper returns the record only if
 * `userId` owns it, otherwise null — callers answer 404 (not 403) so other
 * users' IDs can't even be confirmed to exist.
 */
const { sequelize } = require("../config/database");

async function one(sql, replacements) {
  const rows = await sequelize.query(sql, {
    replacements,
    type: sequelize.QueryTypes.SELECT,
  });
  return rows[0] || null;
}

const ownsProject = (projectId, userId) =>
  one("SELECT id FROM projects WHERE id = ? AND user_id = ? LIMIT 1", [projectId, userId]);

const ownsSlide = (slideId, userId) =>
  one(
    `SELECT s.id, s.project_id FROM slides s
     JOIN projects p ON p.id = s.project_id
     WHERE s.id = ? AND p.user_id = ? LIMIT 1`,
    [slideId, userId],
  );

const ownsScript = (scriptId, userId) =>
  one(
    `SELECT sc.id, sc.slide_id, sc.language FROM scripts sc
     JOIN slides s ON s.id = sc.slide_id
     JOIN projects p ON p.id = s.project_id
     WHERE sc.id = ? AND p.user_id = ? LIMIT 1`,
    [scriptId, userId],
  );

const ownsVoiceover = (voiceoverId, userId) =>
  one(
    `SELECT v.id FROM voiceovers v
     JOIN scripts sc ON sc.id = v.script_id
     JOIN slides s ON s.id = sc.slide_id
     JOIN projects p ON p.id = s.project_id
     WHERE v.id = ? AND p.user_id = ? LIMIT 1`,
    [voiceoverId, userId],
  );

const ownsVideo = (videoId, userId) =>
  one(
    `SELECT v.id FROM videos v
     JOIN projects p ON p.id = v.project_id
     WHERE v.id = ? AND p.user_id = ? LIMIT 1`,
    [videoId, userId],
  );

const notFound = (res, what = "Not found") =>
  res.status(404).json({ success: false, message: what });

const LANGUAGES = ["en", "hi", "mr"];

module.exports = {
  ownsProject,
  ownsSlide,
  ownsScript,
  ownsVoiceover,
  ownsVideo,
  notFound,
  LANGUAGES,
};
