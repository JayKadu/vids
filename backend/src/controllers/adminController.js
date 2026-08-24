const { User, Project, Slide, Video, Script, Voiceover } = require("../models");
const { Op } = require("sequelize");
const bcrypt = require("bcryptjs");

const PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>/?`~]).{8,}$/;
const EMAIL_REGEX = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;

// ── GET /api/admin/stats ───────────────────────────────────────────────────────
async function getStats(req, res) {
  try {
    const [totalUsers, totalProjects, totalVideos, adminCount] =
      await Promise.all([
        User.count(),
        Project.count(),
        Video.count({ where: { status: "ready" } }),
        User.count({ where: { role: "admin" } }),
      ]);
    res.json({
      success: true,
      data: {
        totalUsers,
        totalProjects,
        totalVideos,
        adminCount,
        customerCount: totalUsers - adminCount,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// ── GET /api/admin/users ───────────────────────────────────────────────────────
async function listUsers(req, res) {
  try {
    const { search = "", role = "", page = 1, limit = 20 } = req.query;
    const where = {};
    if (role) where.role = role;
    if (search)
      where[Op.or] = [
        { name: { [Op.like]: `%${search}%` } },
        { email: { [Op.like]: `%${search}%` } },
      ];

    const offset = (parseInt(page) - 1) * parseInt(limit);
    const { count, rows } = await User.findAndCountAll({
      where,
      attributes: ["id", "name", "email", "role", "avatar_url", "created_at"],
      order: [["created_at", "DESC"]],
      limit: parseInt(limit),
      offset,
    });

    // Attach project count per user
    const usersWithCounts = await Promise.all(
      rows.map(async (u) => {
        const projectCount = await Project.count({ where: { user_id: u.id } });
        return { ...u.toJSON(), projectCount };
      }),
    );

    res.json({
      success: true,
      data: usersWithCounts,
      total: count,
      page: parseInt(page),
      limit: parseInt(limit),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// ── GET /api/admin/users/:id ──────────────────────────────────────────────────
async function getUser(req, res) {
  try {
    const user = await User.findByPk(req.params.id, {
      attributes: ["id", "name", "email", "role", "avatar_url", "created_at"],
    });
    if (!user)
      return res
        .status(404)
        .json({ success: false, message: "User not found" });

    const projects = await Project.findAll({
      where: { user_id: user.id },
      order: [["created_at", "DESC"]],
    });

    res.json({ success: true, data: { ...user.toJSON(), projects } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// ── PUT /api/admin/users/:id/role ─────────────────────────────────────────────
async function updateUserRole(req, res) {
  try {
    const { role } = req.body;
    if (!["customer", "admin"].includes(role)) {
      return res
        .status(400)
        .json({ success: false, message: "Role must be customer or admin" });
    }
    // Prevent self-demotion
    if (parseInt(req.params.id) === req.user.id && role === "customer") {
      return res
        .status(400)
        .json({ success: false, message: "You cannot demote yourself." });
    }
    const user = await User.findByPk(req.params.id);
    if (!user)
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    await user.update({ role });
    res.json({ success: true, data: { id: user.id, role: user.role } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// ── DELETE /api/admin/users/:id ───────────────────────────────────────────────
async function deleteUser(req, res) {
  try {
    if (parseInt(req.params.id) === req.user.id) {
      return res.status(400).json({
        success: false,
        message: "You cannot delete your own account.",
      });
    }
    const user = await User.findByPk(req.params.id);
    if (!user)
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    await user.destroy();
    res.json({ success: true, message: "User deleted" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// ── POST /api/admin/users ─────────────────────────────────────────────────────
async function createUser(req, res) {
  try {
    const { name, email, password, role = "customer" } = req.body;
    if (!EMAIL_REGEX.test(email))
      return res
        .status(400)
        .json({ success: false, message: "Invalid email." });
    if (!PASSWORD_REGEX.test(password))
      return res
        .status(400)
        .json({ success: false, message: "Password too weak." });
    if (!["customer", "admin"].includes(role))
      return res.status(400).json({ success: false, message: "Invalid role." });

    const existing = await User.findOne({
      where: { email: email.toLowerCase() },
    });
    if (existing)
      return res
        .status(409)
        .json({ success: false, message: "Email already registered." });

    const password_hash = await bcrypt.hash(password, 12);
    const user = await User.create({
      name: name.trim(),
      email: email.toLowerCase(),
      password_hash,
      role,
    });
    res.status(201).json({
      success: true,
      data: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// ── GET /api/admin/projects ───────────────────────────────────────────────────
async function listProjects(req, res) {
  try {
    const { search = "", status = "", page = 1, limit = 20 } = req.query;
    const where = {};
    if (status) where.status = status;
    if (search) where.title = { [Op.like]: `%${search}%` };

    const offset = (parseInt(page) - 1) * parseInt(limit);
    const { count, rows } = await Project.findAndCountAll({
      where,
      include: [
        {
          model: User,
          as: "user",
          attributes: ["id", "name", "email", "role"],
        },
      ],
      order: [["created_at", "DESC"]],
      limit: parseInt(limit),
      offset,
    });

    res.json({
      success: true,
      data: rows,
      total: count,
      page: parseInt(page),
      limit: parseInt(limit),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

// ── DELETE /api/admin/projects/:id ────────────────────────────────────────────
async function deleteProject(req, res) {
  try {
    const project = await Project.findByPk(req.params.id);
    if (!project)
      return res.status(404).json({ success: false, message: "Not found" });
    await project.destroy();
    res.json({ success: true, message: "Project deleted" });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

module.exports = {
  getStats,
  listUsers,
  getUser,
  updateUserRole,
  deleteUser,
  createUser,
  listProjects,
  deleteProject,
};
