const path = require("path");
const { unlink } = require("fs/promises");
const { removeSlideDirs } = require("../services/pptxService");
const { Project, Slide } = require("../models");
const { queueImport } = require("../services/jobs");

const BASE_URL = process.env.BASE_URL || "http://localhost:5001";

async function listProjects(req, res) {
  try {
    const projects = await Project.findAll({
      where: { user_id: req.user.id },
      order: [["created_at", "DESC"]],
    });
    res.json({ success: true, data: projects });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function getProject(req, res) {
  try {
    const project = await Project.findOne({
      where: { id: req.params.id, user_id: req.user.id },
      include: [
        {
          association: "slides",
          include: [
            {
              association: "scripts",
              include: [
                {
                  association: "voiceovers",
                  order: [["created_at", "DESC"]],
                },
              ],
            },
            { association: "overlays" },
          ],
        },
        {
          association: "videos",
        },
      ],
      order: [[{ model: Slide, as: "slides" }, "slide_index", "ASC"]],
    });
    if (!project)
      return res.status(404).json({ success: false, message: "Not found" });
    res.json({ success: true, data: project });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function createProject(req, res) {
  try {
    const { title, description } = req.body;
    const project = await Project.create({
      user_id: req.user.id,
      title,
      description,
    });
    res.status(201).json({ success: true, data: project });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function uploadPptx(req, res) {
  try {
    const project = await Project.findOne({
      where: { id: req.params.id, user_id: req.user.id },
    });
    if (!project)
      return res.status(404).json({ success: false, message: "Not found" });
    if (!req.file)
      return res
        .status(400)
        .json({ success: false, message: "No file uploaded" });

    // Conversion (LibreOffice → PNG, notes, AI scripts) can take minutes for
    // big decks, so it runs as a background job. Clients poll the project
    // until its status leaves "processing" ("draft" = done, "error" = failed).
    await project.update({
      status: "processing",
      pptx_url: `${BASE_URL}/uploads/pptx/${req.file.filename}`,
    });
    queueImport(project.id);

    res.status(202).json({
      success: true,
      message: "Upload received — converting slides",
      data: { project_id: project.id, status: "processing" },
    });
  } catch (err) {
    console.error("Upload error:", err);
    await Project.update(
      { status: "error" },
      { where: { id: req.params.id, user_id: req.user.id } },
    ).catch(() => {});
    res.status(500).json({ success: false, message: err.message });
  }
}

async function uploadMusic(req, res) {
  try {
    const project = await Project.findOne({
      where: { id: req.params.id, user_id: req.user.id },
    });
    if (!project)
      return res.status(404).json({ success: false, message: "Not found" });
    if (!req.file)
      return res
        .status(400)
        .json({ success: false, message: "No file uploaded" });

    const oldUrl = project.background_music_url;
    const volume =
      req.body.volume !== undefined
        ? Math.min(1, Math.max(0, parseFloat(req.body.volume)))
        : project.background_music_volume;

    await project.update({
      background_music_url: `${BASE_URL}/uploads/music/${req.file.filename}`,
      background_music_volume: volume,
    });

    if (oldUrl) {
      const oldPath = path.join(
        "./uploads/music",
        path.basename(new URL(oldUrl).pathname),
      );
      await unlink(oldPath).catch(() => {});
    }

    res.json({ success: true, data: project });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// PUT /api/projects/:id/music — adjust volume without re-uploading
async function updateMusic(req, res) {
  try {
    const project = await Project.findOne({
      where: { id: req.params.id, user_id: req.user.id },
    });
    if (!project)
      return res.status(404).json({ success: false, message: "Not found" });
    if (req.body.volume === undefined)
      return res
        .status(400)
        .json({ success: false, message: "volume is required" });

    const volume = Math.min(1, Math.max(0, parseFloat(req.body.volume)));
    await project.update({ background_music_volume: volume });
    res.json({ success: true, data: project });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// DELETE /api/projects/:id/music — remove the background track
async function deleteMusic(req, res) {
  try {
    const project = await Project.findOne({
      where: { id: req.params.id, user_id: req.user.id },
    });
    if (!project)
      return res.status(404).json({ success: false, message: "Not found" });

    const oldUrl = project.background_music_url;
    await project.update({
      background_music_url: null,
      background_music_volume: 0.15,
    });

    if (oldUrl) {
      const oldPath = path.join(
        "./uploads/music",
        path.basename(new URL(oldUrl).pathname),
      );
      await unlink(oldPath).catch(() => {});
    }

    res.json({ success: true, data: project });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function deleteProject(req, res) {
  try {
    const project = await Project.findOne({
      where: { id: req.params.id, user_id: req.user.id },
    });
    if (!project)
      return res.status(404).json({ success: false, message: "Not found" });
    const projectId = project.id;
    await project.destroy();
    // Slide images live at public URLs — don't leave them behind
    removeSlideDirs(projectId).catch(() => {});
    res.json({ success: true, message: "Deleted" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

module.exports = {
  listProjects,
  getProject,
  createProject,
  uploadPptx,
  uploadMusic,
  updateMusic,
  deleteMusic,
  deleteProject,
};
