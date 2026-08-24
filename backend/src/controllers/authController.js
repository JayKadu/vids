const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { User } = require("../models");

const JWT_SECRET = process.env.JWT_SECRET || "change_this";
const JWT_EXPIRES = process.env.JWT_EXPIRES_IN || "7d";

const EMAIL_REGEX = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;
const PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>/?`~]).{8,}$/;

async function register(req, res) {
  try {
    const { name, email, password } = req.body;

    // Validate email
    if (!email || !EMAIL_REGEX.test(email)) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Please enter a valid email address.",
        });
    }

    // Validate password strength
    if (!password || !PASSWORD_REGEX.test(password)) {
      return res.status(400).json({
        success: false,
        message:
          "Password must be 8+ characters with at least 1 uppercase, 1 lowercase, 1 number, and 1 special character.",
      });
    }

    if (!name?.trim()) {
      return res
        .status(400)
        .json({ success: false, message: "Full name is required." });
    }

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
      role: "customer",
    });
    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, {
      expiresIn: JWT_EXPIRES,
    });

    res
      .status(201)
      .json({
        success: true,
        data: {
          token,
          user: { id: user.id, name: user.name, email: user.email },
        },
      });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function login(req, res) {
  try {
    const { email, password } = req.body;

    if (!email || !EMAIL_REGEX.test(email)) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Please enter a valid email address.",
        });
    }

    const user = await User.findOne({ where: { email: email.toLowerCase() } });
    if (!user)
      return res
        .status(401)
        .json({ success: false, message: "Invalid email or password." });

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid)
      return res
        .status(401)
        .json({ success: false, message: "Invalid email or password." });

    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, {
      expiresIn: JWT_EXPIRES,
    });

    // Set last_active on login so session tracking starts immediately
    await user.update({ last_active: new Date() });

    res.json({
      success: true,
      data: {
        token,
        user: { id: user.id, name: user.name, email: user.email },
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function me(req, res) {
  try {
    const user = await User.findByPk(req.user.id, {
      attributes: ["id", "name", "email", "role", "avatar_url", "created_at"],
    });
    res.json({ success: true, data: user });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function changePassword(req, res) {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res
        .status(400)
        .json({
          success: false,
          message: "Both current and new password are required.",
        });
    }

    if (!PASSWORD_REGEX.test(newPassword)) {
      return res.status(400).json({
        success: false,
        message:
          "New password must be 8+ characters with at least 1 uppercase, 1 lowercase, 1 number, and 1 special character.",
      });
    }

    const user = await User.findByPk(req.user.id);
    const valid = await bcrypt.compare(currentPassword, user.password_hash);
    if (!valid)
      return res
        .status(401)
        .json({ success: false, message: "Current password is incorrect." });

    const password_hash = await bcrypt.hash(newPassword, 12);
    await user.update({ password_hash });

    res.json({ success: true, message: "Password changed successfully." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

module.exports = { register, login, me, changePassword };
