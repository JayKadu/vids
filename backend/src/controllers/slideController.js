const path = require("path");
const { unlink } = require("fs/promises");
const sharp = require("sharp");
const { Slide, SlideOverlay, Project } = require("../models");
const { CANVAS_W, CANVAS_H } = require("../services/videoService");

const BASE_URL = process.env.BASE_URL || "http://localhost:5001";
const CANVAS_ASPECT = CANVAS_W / CANVAS_H;

function clamp(n, min, max) {
  n = parseFloat(n);
  if (Number.isNaN(n)) return min;
  return Math.min(max, Math.max(min, n));
}

async function findOwnedSlide(slideId, userId) {
  const slide = await Slide.findByPk(slideId);
  if (!slide) return null;
  const project = await Project.findOne({
    where: { id: slide.project_id, user_id: userId },
  });
  if (!project) return null;
  return slide;
}

async function findOwnedOverlay(overlayId, userId) {
  const overlay = await SlideOverlay.findByPk(overlayId);
  if (!overlay) return null;
  const slide = await findOwnedSlide(overlay.slide_id, userId);
  if (!slide) return null;
  return overlay;
}

function urlToLocalPath(url) {
  return path.join("./uploads/overlays", path.basename(new URL(url).pathname));
}

// Default overlay box: as large as possible on the slide with the photo's
// own aspect ratio preserved exactly (no letterbox/pillarbox gap), centered.
// The user can then drag/resize it from there.
async function defaultOverlayGeometry(imagePath) {
  try {
    const { width, height } = await sharp(imagePath).metadata();
    const imgAspect = width / height;

    let widthFrac, heightFrac;
    if (imgAspect >= CANVAS_ASPECT) {
      widthFrac = 1;
      heightFrac = CANVAS_ASPECT / imgAspect;
    } else {
      heightFrac = 1;
      widthFrac = imgAspect / CANVAS_ASPECT;
    }

    return {
      x: (1 - widthFrac) / 2,
      y: (1 - heightFrac) / 2,
      width: widthFrac,
      height: heightFrac,
    };
  } catch (err) {
    return { x: 0.1, y: 0.1, width: 0.25, height: 0.25 };
  }
}

// POST /api/slides/:id/overlays — add a new photo overlay to a slide
// (a slide can have any number of these, each adjusted independently)
async function createOverlay(req, res) {
  try {
    const slide = await findOwnedSlide(req.params.id, req.user.id);
    if (!slide)
      return res.status(404).json({ success: false, message: "Not found" });
    if (!req.file)
      return res
        .status(400)
        .json({ success: false, message: "No file uploaded" });

    const geometry = await defaultOverlayGeometry(req.file.path);
    const count = await SlideOverlay.count({ where: { slide_id: slide.id } });

    const overlay = await SlideOverlay.create({
      slide_id: slide.id,
      image_url: `${BASE_URL}/uploads/overlays/${req.file.filename}`,
      ...geometry,
      opacity: 1.0,
      z_index: count,
    });

    res.status(201).json({ success: true, data: overlay });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// PUT /api/overlays/:id — adjust position/size/opacity of one overlay
async function updateOverlay(req, res) {
  try {
    const overlay = await findOwnedOverlay(req.params.id, req.user.id);
    if (!overlay)
      return res.status(404).json({ success: false, message: "Not found" });

    const { x, y, width, height, opacity } = req.body;
    const update = {};
    if (x !== undefined) update.x = clamp(x, 0, 1);
    if (y !== undefined) update.y = clamp(y, 0, 1);
    if (width !== undefined) update.width = clamp(width, 0.02, 1);
    if (height !== undefined) update.height = clamp(height, 0.02, 1);
    if (opacity !== undefined) update.opacity = clamp(opacity, 0, 1);

    await overlay.update(update);
    res.json({ success: true, data: overlay });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// DELETE /api/overlays/:id — remove one photo overlay
async function deleteOverlay(req, res) {
  try {
    const overlay = await findOwnedOverlay(req.params.id, req.user.id);
    if (!overlay)
      return res.status(404).json({ success: false, message: "Not found" });

    const imageUrl = overlay.image_url;
    await overlay.destroy();
    await unlink(urlToLocalPath(imageUrl)).catch(() => {});

    res.json({ success: true, message: "Deleted" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

module.exports = { createOverlay, updateOverlay, deleteOverlay };
