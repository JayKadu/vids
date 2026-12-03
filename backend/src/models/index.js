const { DataTypes } = require("sequelize");
const { sequelize } = require("../config/database");

const TIMESTAMPS = { timestamps: true, underscored: true };
const NO_TIMESTAMPS = { timestamps: false };

const User = sequelize.define(
  "User",
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(100), allowNull: false },
    email: { type: DataTypes.STRING(150), allowNull: false, unique: true },
    password_hash: { type: DataTypes.STRING(255), allowNull: false },
    avatar_url: { type: DataTypes.STRING(500) },
    role: {
      type: DataTypes.ENUM("customer", "admin"),
      defaultValue: "customer",
    },
    last_active: { type: DataTypes.DATE },
  },
  { tableName: "users", ...TIMESTAMPS },
);

const Project = sequelize.define(
  "Project",
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    user_id: { type: DataTypes.INTEGER, allowNull: false },
    title: { type: DataTypes.STRING(200), allowNull: false },
    description: { type: DataTypes.TEXT },
    pptx_url: { type: DataTypes.STRING(500) },
    thumbnail_url: { type: DataTypes.STRING(500) },
    total_slides: { type: DataTypes.INTEGER, defaultValue: 0 },
    total_duration: { type: DataTypes.INTEGER, defaultValue: 0 },
    status: {
      type: DataTypes.ENUM("draft", "processing", "ready", "error"),
      defaultValue: "draft",
    },
    background_music_url: { type: DataTypes.STRING(500) },
    background_music_volume: { type: DataTypes.FLOAT, defaultValue: 0.15 },
  },
  { tableName: "projects", ...TIMESTAMPS },
);

const Slide = sequelize.define(
  "Slide",
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    project_id: { type: DataTypes.INTEGER, allowNull: false },
    slide_index: { type: DataTypes.INTEGER, allowNull: false },
    image_url: { type: DataTypes.STRING(500) },
    duration_seconds: { type: DataTypes.INTEGER, defaultValue: 5 },
    notes: { type: DataTypes.TEXT },
  },
  { tableName: "slides", ...NO_TIMESTAMPS },
);

const SlideOverlay = sequelize.define(
  "SlideOverlay",
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    slide_id: { type: DataTypes.INTEGER, allowNull: false },
    image_url: { type: DataTypes.STRING(500), allowNull: false },
    x: { type: DataTypes.FLOAT, defaultValue: 0.1 },
    y: { type: DataTypes.FLOAT, defaultValue: 0.1 },
    width: { type: DataTypes.FLOAT, defaultValue: 0.25 },
    height: { type: DataTypes.FLOAT, defaultValue: 0.25 },
    opacity: { type: DataTypes.FLOAT, defaultValue: 1.0 },
    z_index: { type: DataTypes.INTEGER, defaultValue: 0 },
  },
  { tableName: "slide_overlays", ...TIMESTAMPS },
);

const Script = sequelize.define(
  "Script",
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    slide_id: { type: DataTypes.INTEGER, allowNull: false },
    language: {
      type: DataTypes.ENUM("en", "hi", "mr"),
      allowNull: false,
      defaultValue: "en",
    },
    text: { type: DataTypes.TEXT, allowNull: false },
    is_auto_generated: { type: DataTypes.BOOLEAN, defaultValue: true },
  },
  { tableName: "scripts", ...TIMESTAMPS },
);

const Voice = sequelize.define(
  "Voice",
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    name: { type: DataTypes.STRING(100), allowNull: false },
    voice_id: { type: DataTypes.STRING(150), allowNull: false },
    language: { type: DataTypes.ENUM("en", "hi", "mr"), allowNull: false },
    gender: { type: DataTypes.ENUM("male", "female"), allowNull: false },
    style: { type: DataTypes.STRING(50) },
    is_active: { type: DataTypes.BOOLEAN, defaultValue: true },
  },
  { tableName: "voices", ...NO_TIMESTAMPS },
);

const Voiceover = sequelize.define(
  "Voiceover",
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    script_id: { type: DataTypes.INTEGER, allowNull: false },
    voice_id: { type: DataTypes.INTEGER, allowNull: true }, // nullable now
    voice_name: { type: DataTypes.STRING(150), allowNull: true }, // e.g. 'hi-IN-SwaraNeural'
    audio_url: { type: DataTypes.STRING(500) },
    duration_seconds: { type: DataTypes.FLOAT },
    speed: { type: DataTypes.FLOAT, defaultValue: 1.0 },
    pitch: { type: DataTypes.FLOAT, defaultValue: 0.0 },
    status: {
      type: DataTypes.ENUM("pending", "processing", "ready", "error"),
      defaultValue: "pending",
    },
    error_message: { type: DataTypes.TEXT },
  },
  { tableName: "voiceovers", ...TIMESTAMPS },
);

const Video = sequelize.define(
  "Video",
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    project_id: { type: DataTypes.INTEGER, allowNull: false },
    language: { type: DataTypes.ENUM("en", "hi", "mr"), allowNull: false },
    transition: { type: DataTypes.STRING(20), defaultValue: "fade" },
    resolution: { type: DataTypes.STRING(10), defaultValue: "16:9" },
    captions: { type: DataTypes.BOOLEAN, defaultValue: false },
    video_url: { type: DataTypes.STRING(500) },
    file_size_mb: { type: DataTypes.FLOAT },
    duration_seconds: { type: DataTypes.FLOAT },
    status: {
      type: DataTypes.ENUM("pending", "processing", "ready", "error"),
      defaultValue: "pending",
    },
    error_message: { type: DataTypes.TEXT },
    progress: { type: DataTypes.INTEGER, defaultValue: 0 },
  },
  { tableName: "videos", ...TIMESTAMPS },
);

const Setting = sequelize.define(
  "Setting",
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    key_name: { type: DataTypes.STRING(100), allowNull: false, unique: true },
    value: { type: DataTypes.TEXT, allowNull: false },
    description: { type: DataTypes.TEXT },
  },
  { tableName: "settings", timestamps: false },
);

User.hasMany(Project, { foreignKey: "user_id", as: "projects" });
Project.belongsTo(User, { foreignKey: "user_id", as: "user" });
Project.hasMany(Slide, { foreignKey: "project_id", as: "slides" });
Slide.belongsTo(Project, { foreignKey: "project_id", as: "project" });
Slide.hasMany(SlideOverlay, { foreignKey: "slide_id", as: "overlays" });
SlideOverlay.belongsTo(Slide, { foreignKey: "slide_id", as: "slide" });
Slide.hasMany(Script, { foreignKey: "slide_id", as: "scripts" });
Script.belongsTo(Slide, { foreignKey: "slide_id", as: "slide" });
Script.hasMany(Voiceover, { foreignKey: "script_id", as: "voiceovers" });
Voiceover.belongsTo(Script, { foreignKey: "script_id", as: "script" });
Project.hasMany(Video, { foreignKey: "project_id", as: "videos" });
Video.belongsTo(Project, { foreignKey: "project_id", as: "project" });

module.exports = {
  User,
  Project,
  Slide,
  SlideOverlay,
  Script,
  Voice,
  Voiceover,
  Video,
  Setting,
  sequelize,
};
