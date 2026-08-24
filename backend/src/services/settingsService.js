const { sequelize } = require("../config/database");

// Simple in-memory cache so we don't hit DB on every request
let cache = {};
let cacheExpiry = 0;
const CACHE_TTL = 60_000; // 1 minute

async function getSetting(key, defaultValue = null) {
  const now = Date.now();
  if (now > cacheExpiry) {
    const rows = await sequelize.query("SELECT key_name, value FROM settings", {
      type: sequelize.QueryTypes.SELECT,
    });
    cache = {};
    for (const row of rows) cache[row.key_name] = row.value;
    cacheExpiry = now + CACHE_TTL;
  }
  return cache[key] ?? defaultValue;
}

async function setSetting(key, value) {
  await sequelize.query(
    `INSERT INTO settings (key_name, value)
     VALUES (?, ?)
     ON DUPLICATE KEY UPDATE value = ?`,
    { replacements: [key, String(value), String(value)] },
  );
  // Invalidate cache
  cache = {};
  cacheExpiry = 0;
}

async function getAllSettings() {
  const rows = await sequelize.query(
    "SELECT key_name, value, description, updated_at FROM settings ORDER BY key_name",
    { type: sequelize.QueryTypes.SELECT },
  );
  return rows;
}

async function getSessionTimeoutHours() {
  const val = await getSetting("session_timeout_hours", "24");
  return parseInt(val) || 24;
}

module.exports = {
  getSetting,
  setSetting,
  getAllSettings,
  getSessionTimeoutHours,
};
