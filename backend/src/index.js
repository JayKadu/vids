const express = require("express");
const cors = require("cors");
const path = require("path");
const multer = require("multer");
const jwt = require("jsonwebtoken");
const { existsSync, mkdirSync } = require("fs");
const { randomUUID } = require("crypto");
require("dotenv").config();

// Throws (and stops the server) if JWT_SECRET is missing or a known default
const { JWT_SECRET } = require("./config/jwt");
const { securityHeaders, limiters } = require("./middleware/security");
const { ownsSlide, notFound, LANGUAGES } = require("./middleware/ownership");

const { testConnection } = require("./config/database");
const authCtrl = require("./controllers/authController");
const projectCtrl = require("./controllers/projectController");
const voCtrl = require("./controllers/voiceoverController");
const adminCtrl = require("./controllers/adminController");
const slideCtrl = require("./controllers/slideController");

const app = express();
app.disable("x-powered-by");
// Only enable when running behind a reverse proxy that sets X-Forwarded-For
// (otherwise clients could spoof their IP and dodge the rate limits).
if (process.env.TRUST_PROXY) app.set("trust proxy", process.env.TRUST_PROXY);
app.use(securityHeaders);
app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    credentials: true,
  }),
);
app.use(express.json({ limit: "1mb" }));

const UPLOADS = path.resolve("./uploads");
if (!existsSync(UPLOADS)) mkdirSync(UPLOADS, { recursive: true });
app.use("/uploads", express.static(UPLOADS));

const { getSessionTimeoutHours } = require("./services/settingsService");

async function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    return res
      .status(401)
      .json({ success: false, message: "No token provided" });
  }
  try {
    const decoded = jwt.verify(header.split(" ")[1], JWT_SECRET);
    req.user = decoded;

    // ── Session timeout check ──────────────────────────────────────────────
    // Check last_active from DB and compare with admin-configured timeout
    const { sequelize } = require("./config/database");
    const [userRow] = await sequelize.query(
      "SELECT id, last_active FROM users WHERE id = ? LIMIT 1",
      { replacements: [decoded.id], type: sequelize.QueryTypes.SELECT },
    );

    if (!userRow) {
      return res
        .status(401)
        .json({ success: false, message: "User not found." });
    }

    const now = new Date();

    if (userRow.last_active) {
      // Only check timeout if user has a recorded last_active
      const timeoutHours = await getSessionTimeoutHours();
      const lastActive = new Date(userRow.last_active);
      const diffHours = (now - lastActive) / (1000 * 60 * 60);

      if (diffHours > timeoutHours) {
        // Clear last_active so next login works cleanly
        await sequelize.query(
          "UPDATE users SET last_active = NULL WHERE id = ?",
          { replacements: [decoded.id] },
        );
        return res.status(401).json({
          success: false,
          message: "Session expired. Please log in again.",
          code: "SESSION_EXPIRED",
        });
      }
    }
    // If last_active is NULL → user just logged in, treat as active
    // Update last_active (throttled — only every 5 minutes to avoid DB hammering)
    const lastActive = userRow.last_active
      ? new Date(userRow.last_active)
      : null;
    if (!lastActive || now - lastActive > 5 * 60 * 1000) {
      await sequelize.query(
        "UPDATE users SET last_active = NOW() WHERE id = ?",
        { replacements: [decoded.id] },
      );
    }

    next();
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      return res.status(401).json({
        success: false,
        message: "Token expired. Please log in again.",
        code: "TOKEN_EXPIRED",
      });
    }
    res.status(401).json({ success: false, message: "Invalid token." });
  }
}

// ── Admin middleware ───────────────────────────────────────────────────────────
// Uses raw SQL to avoid Sequelize ENUM caching issues
async function requireAdmin(req, res, next) {
  try {
    const { sequelize } = require("./config/database");
    const [rows] = await sequelize.query(
      "SELECT id, role FROM users WHERE id = ? LIMIT 1",
      { replacements: [req.user.id], type: sequelize.QueryTypes.SELECT },
    );

    const role = rows?.role;
    console.log(`[requireAdmin] userId=${req.user.id} role=${role}`);

    if (!rows) {
      return res
        .status(401)
        .json({ success: false, message: "User not found." });
    }
    if (role !== "admin") {
      return res.status(403).json({
        success: false,
        message: `Admin access required. Your role: ${role}`,
      });
    }
    req.user.role = role;
    next();
  } catch (err) {
    console.error("[requireAdmin] error:", err.message);
    res.status(500).json({ success: false, message: err.message });
  }
}

// ── File upload ───────────────────────────────────────────────────────────────
// Uploaded files are served publicly from /uploads, so names must be
// unguessable: a random UUID plus the (lower-cased) original extension.
const randomName = (originalname) =>
  `${randomUUID()}${path.extname(originalname).toLowerCase().replace(/[^a-z0-9.]/g, "")}`;

const pptxStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = "./uploads/pptx";
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) =>
    cb(null, randomName(file.originalname)),
});
const uploadPptx = multer({
  storage: pptxStorage,
  fileFilter: (req, file, cb) => {
    if (path.extname(file.originalname).toLowerCase() !== ".pptx")
      return cb(new Error("Only .pptx files allowed"));
    cb(null, true);
  },
  limits: { fileSize: 100 * 1024 * 1024 },
});

const overlayStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = "./uploads/overlays";
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) =>
    cb(null, randomName(file.originalname)),
});
const uploadOverlay = multer({
  storage: overlayStorage,
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (![".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(ext))
      return cb(new Error("Only image files allowed (png, jpg, webp, gif)"));
    cb(null, true);
  },
  limits: { fileSize: 15 * 1024 * 1024 },
});

const musicStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = "./uploads/music";
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) =>
    cb(null, randomName(file.originalname)),
});
const uploadMusic = multer({
  storage: musicStorage,
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (![".mp3", ".wav", ".m4a", ".aac", ".ogg"].includes(ext))
      return cb(new Error("Only audio files allowed (mp3, wav, m4a, aac, ogg)"));
    cb(null, true);
  },
  limits: { fileSize: 25 * 1024 * 1024 },
});

// ── Auth routes ───────────────────────────────────────────────────────────────
app.post("/api/auth/register", limiters.register, authCtrl.register);
app.post(
  "/api/auth/login",
  limiters.loginPerIp,
  limiters.loginPerAccount,
  authCtrl.login,
);
app.get("/api/auth/me", authenticate, authCtrl.me);
app.put(
  "/api/auth/password",
  authenticate,
  limiters.passwordChange,
  authCtrl.changePassword,
);

// ── Project routes ────────────────────────────────────────────────────────────
app.get("/api/projects", authenticate, projectCtrl.listProjects);
app.post("/api/projects", authenticate, projectCtrl.createProject);
app.get("/api/projects/:id", authenticate, projectCtrl.getProject);
app.delete("/api/projects/:id", authenticate, projectCtrl.deleteProject);
app.post(
  "/api/projects/:id/upload",
  authenticate,
  uploadPptx.single("file"),
  projectCtrl.uploadPptx,
);

// Background music (one shared track per project, mixed under narration
// at render time for every language's video)
app.post(
  "/api/projects/:id/music",
  authenticate,
  uploadMusic.single("music"),
  projectCtrl.uploadMusic,
);
app.put("/api/projects/:id/music", authenticate, projectCtrl.updateMusic);
app.delete("/api/projects/:id/music", authenticate, projectCtrl.deleteMusic);

// ── Slide routes ──────────────────────────────────────────────────────────────
app.get("/api/slides/:id", authenticate, async (req, res) => {
  try {
    const { Slide } = require("./models");
    if (!(await ownsSlide(req.params.id, req.user.id)))
      return notFound(res, "Slide not found");
    const slide = await Slide.findByPk(req.params.id, {
      include: [
        {
          association: "scripts",
          include: [
            { association: "voiceovers", order: [["created_at", "DESC"]] },
          ],
        },
        { association: "overlays" },
      ],
    });
    if (!slide)
      return res
        .status(404)
        .json({ success: false, message: "Slide not found" });
    res.json({ success: true, data: slide });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── Slide photo overlay routes ─────────────────────────────────────────────────
// A slide can have any number of photo overlays; each is created under the
// slide, then addressed directly by its own id for updates/deletes.
app.post(
  "/api/slides/:id/overlays",
  authenticate,
  uploadOverlay.single("file"),
  slideCtrl.createOverlay,
);
app.put("/api/overlays/:id", authenticate, slideCtrl.updateOverlay);
app.delete("/api/overlays/:id", authenticate, slideCtrl.deleteOverlay);

// ── Script routes ─────────────────────────────────────────────────────────────
app.post("/api/scripts", authenticate, async (req, res) => {
  try {
    const { Script } = require("./models");
    const { slide_id, language, text } = req.body;
    if (!slide_id || !language || !text?.trim())
      return res.status(400).json({
        success: false,
        message: "slide_id, language and text are required",
      });
    if (!LANGUAGES.includes(language))
      return res
        .status(400)
        .json({ success: false, message: "Unsupported language" });
    if (!(await ownsSlide(slide_id, req.user.id)))
      return notFound(res, "Slide not found");
    const [script, created] = await Script.findOrCreate({
      where: { slide_id, language },
      defaults: { text, is_auto_generated: false },
    });
    if (!created) await script.update({ text, is_auto_generated: false });
    res.status(created ? 201 : 200).json({ success: true, data: script });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});
app.put("/api/scripts/:id", authenticate, voCtrl.updateScript);
app.post(
  "/api/scripts/:id/translate",
  authenticate,
  voCtrl.translateScriptHandler,
);

// ── Voice routes ──────────────────────────────────────────────────────────────
app.get("/api/voices", authenticate, voCtrl.listVoicesHandler);
app.post("/api/voices/preview", authenticate, voCtrl.previewVoice);

// ── Voiceover routes ──────────────────────────────────────────────────────────
app.post(
  "/api/voiceovers/generate",
  authenticate,
  voCtrl.generateVoiceoverHandler,
);
app.get("/api/voiceovers/:id/status", authenticate, voCtrl.getVoiceoverStatus);

// ── Video routes ──────────────────────────────────────────────────────────────
app.post("/api/videos/generate", authenticate, voCtrl.generateVideoHandler);
app.post(
  "/api/videos/generate-all",
  authenticate,
  voCtrl.generateAllVideosHandler,
);
app.get(
  "/api/videos/project/:projectId",
  authenticate,
  voCtrl.getProjectVideos,
);
app.get("/api/videos/:id/status", authenticate, voCtrl.getVideoStatus);

// ── Admin routes ──────────────────────────────────────────────────────────────
app.get("/api/admin/stats", authenticate, requireAdmin, adminCtrl.getStats);
app.get("/api/admin/users", authenticate, requireAdmin, adminCtrl.listUsers);
app.post("/api/admin/users", authenticate, requireAdmin, adminCtrl.createUser);
app.get("/api/admin/users/:id", authenticate, requireAdmin, adminCtrl.getUser);
app.put(
  "/api/admin/users/:id/role",
  authenticate,
  requireAdmin,
  adminCtrl.updateUserRole,
);
app.delete(
  "/api/admin/users/:id",
  authenticate,
  requireAdmin,
  adminCtrl.deleteUser,
);
app.get(
  "/api/admin/projects",
  authenticate,
  requireAdmin,
  adminCtrl.listProjects,
);
app.delete(
  "/api/admin/projects/:id",
  authenticate,
  requireAdmin,
  adminCtrl.deleteProject,
);

// Force logout all users by clearing last_active (they'll fail session check on next request)
app.post(
  "/api/admin/force-logout-all",
  authenticate,
  requireAdmin,
  async (req, res) => {
    try {
      const { sequelize } = require("./config/database");
      await sequelize.query(
        "UPDATE users SET last_active = NULL WHERE role != ?",
        { replacements: ["admin"] },
      );
      res.json({ success: true, message: "All non-admin sessions cleared" });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  },
);

// ── Settings routes (admin only) ─────────────────────────────────────────────
const { getAllSettings, setSetting } = require("./services/settingsService");

app.get("/api/admin/settings", authenticate, requireAdmin, async (req, res) => {
  try {
    const settings = await getAllSettings();
    res.json({ success: true, data: settings });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put(
  "/api/admin/settings/:key",
  authenticate,
  requireAdmin,
  async (req, res) => {
    try {
      const { value } = req.body;
      if (value === undefined || value === "") {
        return res
          .status(400)
          .json({ success: false, message: "Value is required" });
      }
      // Validate session_timeout_hours
      if (req.params.key === "session_timeout_hours") {
        const hours = parseInt(value);
        if (isNaN(hours) || hours < 1 || hours > 8760) {
          return res
            .status(400)
            .json({
              success: false,
              message: "Session timeout must be between 1 and 8760 hours",
            });
        }
      }
      await setSetting(req.params.key, value);
      res.json({ success: true, message: "Setting updated" });
    } catch (err) {
      res.status(500).json({ success: false, message: err.message });
    }
  },
);

// Public endpoint — lets frontend know the current session timeout (no auth needed)
app.get("/api/settings/session-timeout", async (req, res) => {
  try {
    const { getSessionTimeoutHours } = require("./services/settingsService");
    const hours = await getSessionTimeoutHours();
    res.json({ success: true, data: { session_timeout_hours: hours } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ── Health ────────────────────────────────────────────────────────────────────
app.get("/health", (req, res) =>
  res.json({ status: "ok", ts: new Date().toISOString() }),
);

// ── Start ─────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 5001;
async function start() {
  await testConnection();
  app.listen(PORT, () => console.log(`🚀 Backend → http://localhost:${PORT}`));
  // Pick up voiceovers / renders / imports interrupted by the last shutdown
  require("./services/jobs")
    .recoverJobs()
    .catch((err) => console.error("Job recovery failed:", err.message));
}
start();
