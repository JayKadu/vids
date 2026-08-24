#!/bin/bash
# Run this from inside your vidsync folder:
#   cd /Users/jaykadu/projects/files/vidsync
#   bash create-structure.sh

set -e
echo "Creating VidSync folder structure..."

# ─── Create all directories ───────────────────────────────────────────────────
mkdir -p backend/src/config
mkdir -p backend/src/controllers
mkdir -p backend/src/models
mkdir -p backend/src/services
mkdir -p frontend/src/components/Voice
mkdir -p frontend/src/components/Script
mkdir -p frontend/src/pages
mkdir -p frontend/src/services
mkdir -p frontend/src/store
mkdir -p database

echo "✔ Directories created"

# ═══════════════════════════════════════════════════════════════════════════════
# DATABASE
# ═══════════════════════════════════════════════════════════════════════════════
cat > database/schema.sql << 'EOF'
CREATE DATABASE IF NOT EXISTS vids CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE vids;

CREATE TABLE IF NOT EXISTS users (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  avatar_url    VARCHAR(500),
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS projects (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  user_id         INT NOT NULL,
  title           VARCHAR(200) NOT NULL,
  description     TEXT,
  pptx_url        VARCHAR(500),
  thumbnail_url   VARCHAR(500),
  total_slides    INT DEFAULT 0,
  total_duration  INT DEFAULT 0,
  status          ENUM('draft','processing','ready','error') DEFAULT 'draft',
  created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS slides (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  project_id        INT NOT NULL,
  slide_index       INT NOT NULL,
  image_url         VARCHAR(500),
  duration_seconds  INT DEFAULT 5,
  notes             TEXT,
  created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  UNIQUE KEY unique_slide (project_id, slide_index)
);

CREATE TABLE IF NOT EXISTS scripts (
  id                 INT AUTO_INCREMENT PRIMARY KEY,
  slide_id           INT NOT NULL,
  language           ENUM('en','hi','mr') NOT NULL DEFAULT 'en',
  text               TEXT NOT NULL,
  is_auto_generated  BOOLEAN DEFAULT TRUE,
  created_at         TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at         TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (slide_id) REFERENCES slides(id) ON DELETE CASCADE,
  UNIQUE KEY unique_script (slide_id, language)
);

CREATE TABLE IF NOT EXISTS voices (
  id        INT AUTO_INCREMENT PRIMARY KEY,
  name      VARCHAR(100) NOT NULL,
  voice_id  VARCHAR(150) NOT NULL,
  language  ENUM('en','hi','mr') NOT NULL,
  gender    ENUM('male','female') NOT NULL,
  style     VARCHAR(50),
  provider  VARCHAR(50) DEFAULT 'edge-tts',
  is_active BOOLEAN DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS voiceovers (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  script_id         INT NOT NULL,
  voice_id          INT NOT NULL,
  audio_url         VARCHAR(500),
  duration_seconds  FLOAT,
  speed             FLOAT DEFAULT 1.0,
  pitch             FLOAT DEFAULT 0.0,
  status            ENUM('pending','processing','ready','error') DEFAULT 'pending',
  error_message     TEXT,
  created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (script_id) REFERENCES scripts(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS videos (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  project_id        INT NOT NULL,
  language          ENUM('en','hi','mr') NOT NULL,
  video_url         VARCHAR(500),
  file_size_mb      FLOAT,
  duration_seconds  FLOAT,
  status            ENUM('pending','processing','ready','error') DEFAULT 'pending',
  error_message     TEXT,
  progress          INT DEFAULT 0,
  created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

INSERT INTO voices (name, voice_id, language, gender, style) VALUES
  ('Neerja',  'en-IN-NeerjaNeural',  'en', 'female', 'neutral'),
  ('Prabhat', 'en-IN-PrabhatNeural', 'en', 'male',   'professional'),
  ('Jenny',   'en-US-JennyNeural',   'en', 'female', 'warm'),
  ('Swara',   'hi-IN-SwaraNeural',   'hi', 'female', 'neutral'),
  ('Madhur',  'hi-IN-MadhurNeural',  'hi', 'male',   'professional'),
  ('Aarohi',  'mr-IN-AarohiNeural',  'mr', 'female', 'neutral'),
  ('Manohar', 'mr-IN-ManoharNeural', 'mr', 'male',   'neutral');
EOF

# ═══════════════════════════════════════════════════════════════════════════════
# BACKEND FILES
# ═══════════════════════════════════════════════════════════════════════════════

# ── backend/src/config/database.js ───────────────────────────────────────────
cat > backend/src/config/database.js << 'EOF'
const { Sequelize } = require('sequelize');
require('dotenv').config();

const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    dialect: 'mysql',
    logging: process.env.NODE_ENV === 'development' ? console.log : false,
    pool: { max: 10, min: 0, acquire: 30000, idle: 10000 },
  }
);

const testConnection = async () => {
  try {
    await sequelize.authenticate();
    console.log('✅ MySQL connected');
  } catch (err) {
    console.error('❌ MySQL error:', err.message);
    process.exit(1);
  }
};

module.exports = { sequelize, testConnection };
EOF

# ── backend/src/models/index.js ──────────────────────────────────────────────
cat > backend/src/models/index.js << 'EOF'
const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const User = sequelize.define('User', {
  id:            { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name:          { type: DataTypes.STRING(100), allowNull: false },
  email:         { type: DataTypes.STRING(150), allowNull: false, unique: true },
  password_hash: { type: DataTypes.STRING(255), allowNull: false },
  avatar_url:    { type: DataTypes.STRING(500) },
}, { tableName: 'users' });

const Project = sequelize.define('Project', {
  id:             { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  user_id:        { type: DataTypes.INTEGER, allowNull: false },
  title:          { type: DataTypes.STRING(200), allowNull: false },
  description:    { type: DataTypes.TEXT },
  pptx_url:       { type: DataTypes.STRING(500) },
  thumbnail_url:  { type: DataTypes.STRING(500) },
  total_slides:   { type: DataTypes.INTEGER, defaultValue: 0 },
  total_duration: { type: DataTypes.INTEGER, defaultValue: 0 },
  status:         { type: DataTypes.ENUM('draft','processing','ready','error'), defaultValue: 'draft' },
}, { tableName: 'projects' });

const Slide = sequelize.define('Slide', {
  id:               { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  project_id:       { type: DataTypes.INTEGER, allowNull: false },
  slide_index:      { type: DataTypes.INTEGER, allowNull: false },
  image_url:        { type: DataTypes.STRING(500) },
  duration_seconds: { type: DataTypes.INTEGER, defaultValue: 5 },
  notes:            { type: DataTypes.TEXT },
}, { tableName: 'slides', timestamps: false });

const Script = sequelize.define('Script', {
  id:                { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  slide_id:          { type: DataTypes.INTEGER, allowNull: false },
  language:          { type: DataTypes.ENUM('en','hi','mr'), allowNull: false, defaultValue: 'en' },
  text:              { type: DataTypes.TEXT, allowNull: false },
  is_auto_generated: { type: DataTypes.BOOLEAN, defaultValue: true },
}, { tableName: 'scripts' });

const Voice = sequelize.define('Voice', {
  id:        { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name:      { type: DataTypes.STRING(100), allowNull: false },
  voice_id:  { type: DataTypes.STRING(150), allowNull: false },
  language:  { type: DataTypes.ENUM('en','hi','mr'), allowNull: false },
  gender:    { type: DataTypes.ENUM('male','female'), allowNull: false },
  style:     { type: DataTypes.STRING(50) },
  is_active: { type: DataTypes.BOOLEAN, defaultValue: true },
}, { tableName: 'voices', timestamps: false });

const Voiceover = sequelize.define('Voiceover', {
  id:               { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  script_id:        { type: DataTypes.INTEGER, allowNull: false },
  voice_id:         { type: DataTypes.INTEGER, allowNull: false },
  audio_url:        { type: DataTypes.STRING(500) },
  duration_seconds: { type: DataTypes.FLOAT },
  speed:            { type: DataTypes.FLOAT, defaultValue: 1.0 },
  pitch:            { type: DataTypes.FLOAT, defaultValue: 0.0 },
  status:           { type: DataTypes.ENUM('pending','processing','ready','error'), defaultValue: 'pending' },
  error_message:    { type: DataTypes.TEXT },
}, { tableName: 'voiceovers' });

const Video = sequelize.define('Video', {
  id:               { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  project_id:       { type: DataTypes.INTEGER, allowNull: false },
  language:         { type: DataTypes.ENUM('en','hi','mr'), allowNull: false },
  video_url:        { type: DataTypes.STRING(500) },
  file_size_mb:     { type: DataTypes.FLOAT },
  duration_seconds: { type: DataTypes.FLOAT },
  status:           { type: DataTypes.ENUM('pending','processing','ready','error'), defaultValue: 'pending' },
  error_message:    { type: DataTypes.TEXT },
  progress:         { type: DataTypes.INTEGER, defaultValue: 0 },
}, { tableName: 'videos' });

User.hasMany(Project,      { foreignKey: 'user_id',   as: 'projects' });
Project.belongsTo(User,    { foreignKey: 'user_id',   as: 'user' });
Project.hasMany(Slide,     { foreignKey: 'project_id',as: 'slides' });
Slide.belongsTo(Project,   { foreignKey: 'project_id',as: 'project' });
Slide.hasMany(Script,      { foreignKey: 'slide_id',  as: 'scripts' });
Script.belongsTo(Slide,    { foreignKey: 'slide_id',  as: 'slide' });
Script.hasMany(Voiceover,  { foreignKey: 'script_id', as: 'voiceovers' });
Voiceover.belongsTo(Script,{ foreignKey: 'script_id', as: 'script' });
Voice.hasMany(Voiceover,   { foreignKey: 'voice_id',  as: 'voiceovers' });
Voiceover.belongsTo(Voice, { foreignKey: 'voice_id',  as: 'voice' });
Project.hasMany(Video,     { foreignKey: 'project_id',as: 'videos' });
Video.belongsTo(Project,   { foreignKey: 'project_id',as: 'project' });

module.exports = { User, Project, Slide, Script, Voice, Voiceover, Video, sequelize };
EOF

# ── backend/src/services/pptxService.js ──────────────────────────────────────
cat > backend/src/services/pptxService.js << 'EOF'
const { exec } = require('child_process');
const path = require('path');
const fs = require('fs').promises;
const { existsSync, mkdirSync } = require('fs');
const { v4: uuidv4 } = require('uuid');
const util = require('util');
const execAsync = util.promisify(exec);

const SLIDES_DIR = process.env.SLIDES_DIR || './uploads/slides';
const BASE_URL   = process.env.BASE_URL   || 'http://localhost:5001';

function getLibreOfficePath() {
  if (process.env.LIBREOFFICE_PATH) return process.env.LIBREOFFICE_PATH;
  const mac = '/Applications/LibreOffice.app/Contents/MacOS/soffice';
  if (existsSync(mac)) return mac;
  return 'soffice';
}

async function extractSlides(pptxPath, projectId) {
  const outDir      = path.join(SLIDES_DIR, String(projectId));
  const libreoffice = getLibreOfficePath();
  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

  await execAsync(`"${libreoffice}" --headless --convert-to pdf --outdir "${outDir}" "${pptxPath}"`, { timeout: 120000 });

  const pdfName = path.basename(pptxPath, path.extname(pptxPath)) + '.pdf';
  const pdfPath = path.join(outDir, pdfName);
  if (!existsSync(pdfPath)) throw new Error('LibreOffice failed — is it installed? brew install --cask libreoffice');

  await execAsync(
    `ffmpeg -i "${pdfPath}" -vf "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:white" -compression_algo raw -pix_fmt rgb24 "${outDir}/slide_%03d.png" -y`,
    { timeout: 180000 }
  );

  const files    = await fs.readdir(outDir);
  const pngFiles = files.filter(f => f.startsWith('slide_') && f.endsWith('.png')).sort();
  await fs.unlink(pdfPath).catch(() => {});

  return pngFiles.map((filename, index) => ({
    index,
    imagePath: path.join(outDir, filename),
    imageUrl:  `${BASE_URL}/uploads/slides/${projectId}/${filename}`,
  }));
}

async function extractNotes(pptxPath) {
  const script = `
import sys, json
try:
    from pptx import Presentation
    prs = Presentation(sys.argv[1])
    notes = []
    for slide in prs.slides:
        tf = slide.notes_slide.notes_text_frame if slide.has_notes_slide else None
        notes.append(tf.text.strip() if tf else '')
    print(json.dumps(notes))
except:
    print(json.dumps([]))
`;
  const tmpPy = `/tmp/notes_${uuidv4()}.py`;
  await fs.writeFile(tmpPy, script);
  let python = 'python3';
  for (const p of ['/opt/homebrew/bin/python3', '/usr/local/bin/python3']) {
    if (existsSync(p)) { python = p; break; }
  }
  try {
    const { stdout } = await execAsync(`"${python}" "${tmpPy}" "${pptxPath}"`, { timeout: 30000 });
    return JSON.parse(stdout.trim()) || [];
  } catch { return []; }
  finally { await fs.unlink(tmpPy).catch(() => {}); }
}

module.exports = { extractSlides, extractNotes };
EOF

# ── backend/src/services/ttsService.js ───────────────────────────────────────
cat > backend/src/services/ttsService.js << 'EOF'
const { exec } = require('child_process');
const util  = require('util');
const path  = require('path');
const fs    = require('fs').promises;
const { existsSync, mkdirSync } = require('fs');
const { v4: uuidv4 } = require('uuid');
const execAsync = util.promisify(exec);

const AUDIO_DIR = process.env.AUDIO_DIR || './uploads/audio';
const BASE_URL  = process.env.BASE_URL  || 'http://localhost:5001';

const VOICES = {
  en: [
    { id: 1, name: 'Neerja',  voice_id: 'en-IN-NeerjaNeural',  gender: 'female', style: 'neutral' },
    { id: 2, name: 'Prabhat', voice_id: 'en-IN-PrabhatNeural', gender: 'male',   style: 'professional' },
    { id: 3, name: 'Jenny',   voice_id: 'en-US-JennyNeural',   gender: 'female', style: 'warm' },
  ],
  hi: [
    { id: 4, name: 'Swara',   voice_id: 'hi-IN-SwaraNeural',   gender: 'female', style: 'neutral' },
    { id: 5, name: 'Madhur',  voice_id: 'hi-IN-MadhurNeural',  gender: 'male',   style: 'professional' },
  ],
  mr: [
    { id: 6, name: 'Aarohi',  voice_id: 'mr-IN-AarohiNeural',  gender: 'female', style: 'neutral' },
    { id: 7, name: 'Manohar', voice_id: 'mr-IN-ManoharNeural', gender: 'male',   style: 'neutral' },
  ],
};

function getEdgeTTSPath() {
  for (const p of ['/opt/homebrew/bin/edge-tts', '/usr/local/bin/edge-tts']) {
    if (existsSync(p)) return p;
  }
  return 'edge-tts';
}

async function generateVoiceover({ text, language, voiceId, speed = 1.0, pitch = 0.0, scriptId }) {
  if (!existsSync(AUDIO_DIR)) mkdirSync(AUDIO_DIR, { recursive: true });
  const filename  = `vo_${scriptId}_${uuidv4()}.mp3`;
  const audioPath = path.join(AUDIO_DIR, filename);
  const rateStr   = `${Math.round((speed - 1) * 100) >= 0 ? '+' : ''}${Math.round((speed - 1) * 100)}%`;
  const pitchStr  = `${Math.round(pitch * 8) >= 0 ? '+' : ''}${Math.round(pitch * 8)}Hz`;
  const tmpTxt    = `/tmp/vidsync_tts_${uuidv4()}.txt`;
  await fs.writeFile(tmpTxt, text, 'utf8');
  const edgeTTS = getEdgeTTSPath();
  try {
    await execAsync(`"${edgeTTS}" --voice "${voiceId}" --rate="${rateStr}" --pitch="${pitchStr}" --file "${tmpTxt}" --write-media "${audioPath}"`, { timeout: 60000 });
  } finally {
    await fs.unlink(tmpTxt).catch(() => {});
  }
  const durationSeconds = await getAudioDuration(audioPath);
  return { audioPath, audioUrl: `${BASE_URL}/uploads/audio/${filename}`, durationSeconds };
}

async function getAudioDuration(filePath) {
  try {
    const { stdout } = await execAsync(`ffprobe -v quiet -show_entries format=duration -of csv=p=0 "${filePath}"`, { timeout: 10000 });
    return parseFloat(stdout.trim()) || 0;
  } catch { return 0; }
}

function listVoices(language) {
  return language ? (VOICES[language] || []) : Object.values(VOICES).flat();
}

module.exports = { generateVoiceover, listVoices, VOICES };
EOF

# ── backend/src/services/videoService.js ─────────────────────────────────────
cat > backend/src/services/videoService.js << 'EOF'
const ffmpeg = require('fluent-ffmpeg');
const path   = require('path');
const fs     = require('fs').promises;
const { existsSync, mkdirSync } = require('fs');
const { v4: uuidv4 } = require('uuid');

const VIDEOS_DIR = process.env.VIDEOS_DIR || './uploads/videos';
const BASE_URL   = process.env.BASE_URL   || 'http://localhost:5001';

function getFFmpegPath() {
  if (process.env.FFMPEG_PATH && existsSync(process.env.FFMPEG_PATH)) return process.env.FFMPEG_PATH;
  for (const p of ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg']) {
    if (existsSync(p)) return p;
  }
  return 'ffmpeg';
}
function getFFprobePath() {
  for (const p of ['/opt/homebrew/bin/ffprobe', '/usr/local/bin/ffprobe']) {
    if (existsSync(p)) return p;
  }
  return 'ffprobe';
}
ffmpeg.setFfmpegPath(getFFmpegPath());
ffmpeg.setFfprobePath(getFFprobePath());

function renderSlideSegment(imagePath, audioPath, durationSeconds, outputPath) {
  return new Promise((resolve, reject) => {
    ffmpeg()
      .input(imagePath).inputOptions(['-loop 1', `-t ${durationSeconds}`])
      .input(audioPath)
      .outputOptions(['-c:v libx264','-tune stillimage','-c:a aac','-b:a 192k','-pix_fmt yuv420p','-shortest',`-t ${durationSeconds}`,'-r 24','-vf scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black'])
      .output(outputPath)
      .on('end', () => resolve(outputPath))
      .on('error', err => reject(new Error(`ffmpeg error: ${err.message}`)))
      .run();
  });
}

function concatenateSegments(segmentPaths, outputPath, onProgress) {
  return new Promise((resolve, reject) => {
    const listPath = outputPath.replace('.mp4', '_list.txt');
    require('fs').writeFileSync(listPath, segmentPaths.map(p => `file '${p}'`).join('\n'), 'utf8');
    ffmpeg()
      .input(listPath).inputOptions(['-f concat', '-safe 0'])
      .outputOptions(['-c:v libx264','-c:a aac','-movflags +faststart','-pix_fmt yuv420p'])
      .output(outputPath)
      .on('progress', info => { if (onProgress && info.percent) onProgress(Math.round(info.percent)); })
      .on('end', async () => { await fs.unlink(listPath).catch(() => {}); resolve(outputPath); })
      .on('error', err => reject(new Error(`ffmpeg concat error: ${err.message}`)))
      .run();
  });
}

async function renderVideo({ projectId, language, slides, onProgress }) {
  if (!existsSync(VIDEOS_DIR)) mkdirSync(VIDEOS_DIR, { recursive: true });
  const workDir = path.join(VIDEOS_DIR, `tmp_${projectId}_${language}_${uuidv4()}`);
  mkdirSync(workDir, { recursive: true });
  const segmentPaths = [];

  for (let i = 0; i < slides.length; i++) {
    const { imagePath, audioPath, durationSeconds } = slides[i];
    const segPath = path.join(workDir, `segment_${String(i).padStart(3,'0')}.mp4`);
    onProgress && onProgress(Math.round((i / slides.length) * 70), `Rendering slide ${i+1} of ${slides.length}…`);
    await renderSlideSegment(imagePath, audioPath, durationSeconds, segPath);
    segmentPaths.push(segPath);
  }

  onProgress && onProgress(75, 'Combining slides…');
  const filename  = `video_${projectId}_${language}_${uuidv4()}.mp4`;
  const videoPath = path.join(VIDEOS_DIR, filename);
  await concatenateSegments(segmentPaths, videoPath, pct => {
    onProgress && onProgress(75 + Math.round(pct * 0.2), 'Encoding…');
  });

  const stat           = await fs.stat(videoPath);
  const fileSizeMb     = +(stat.size / (1024*1024)).toFixed(2);
  const durationSeconds = slides.reduce((s, sl) => s + sl.durationSeconds, 0);
  for (const p of segmentPaths) await fs.unlink(p).catch(() => {});
  await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  onProgress && onProgress(100, 'Done!');
  return { videoPath, videoUrl: `${BASE_URL}/uploads/videos/${filename}`, fileSizeMb, durationSeconds };
}

module.exports = { renderVideo, renderSlideSegment, concatenateSegments };
EOF

# ── backend/src/services/scriptService.js ────────────────────────────────────
cat > backend/src/services/scriptService.js << 'EOF'
const axios = require('axios');

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const MODEL = 'claude-sonnet-4-20250514';

async function generateScript({ notes, slideTitle, slideIndex, totalSlides, language = 'en', targetSeconds = 30 }) {
  const targetWords = Math.round(targetSeconds * 2.5);
  const langName    = { en: 'English', hi: 'Hindi (Devanagari)', mr: 'Marathi (Devanagari)' }[language];
  const prompt = `You are creating a professional video voiceover script for a presentation slide.
Slide ${slideIndex+1} of ${totalSlides}. Title: ${slideTitle || '(untitled)'}
Speaker notes: ${notes || '(none — generate from title)'}
Write ONLY in ${langName}. Target: ~${targetWords} words (~${targetSeconds}s spoken). Tone: professional, engaging.
Output ONLY the spoken script text, no stage directions.`;

  const res = await axios.post('https://api.anthropic.com/v1/messages',
    { model: MODEL, max_tokens: 1000, messages: [{ role: 'user', content: prompt }] },
    { headers: { 'x-api-key': ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' } }
  );
  return res.data.content[0].text.trim();
}

async function translateScript({ englishText, targetLang }) {
  const langName = { hi: 'Hindi (Devanagari)', mr: 'Marathi (Devanagari)' }[targetLang];
  const prompt = `Translate this professional presentation voiceover from English to ${langName}.
Keep numbers and proper nouns as-is. Output ONLY the translated text.

English: ${englishText}`;

  const res = await axios.post('https://api.anthropic.com/v1/messages',
    { model: MODEL, max_tokens: 1500, messages: [{ role: 'user', content: prompt }] },
    { headers: { 'x-api-key': ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' } }
  );
  return res.data.content[0].text.trim();
}

module.exports = { generateScript, translateScript };
EOF

# ── backend/src/controllers/authController.js ────────────────────────────────
cat > backend/src/controllers/authController.js << 'EOF'
const bcrypt = require('bcryptjs');
const jwt    = require('jsonwebtoken');
const { User } = require('../models');

const JWT_SECRET  = process.env.JWT_SECRET  || 'change_this';
const JWT_EXPIRES = process.env.JWT_EXPIRES_IN || '7d';

async function register(req, res) {
  try {
    const { name, email, password } = req.body;
    const existing = await User.findOne({ where: { email } });
    if (existing) return res.status(409).json({ success: false, message: 'Email already registered' });
    const password_hash = await bcrypt.hash(password, 12);
    const user = await User.create({ name, email, password_hash });
    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: JWT_EXPIRES });
    res.status(201).json({ success: true, data: { token, user: { id: user.id, name: user.name, email: user.email } } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
}

async function login(req, res) {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ where: { email } });
    if (!user) return res.status(401).json({ success: false, message: 'Invalid credentials' });
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return res.status(401).json({ success: false, message: 'Invalid credentials' });
    const token = jwt.sign({ id: user.id, email: user.email }, JWT_SECRET, { expiresIn: JWT_EXPIRES });
    res.json({ success: true, data: { token, user: { id: user.id, name: user.name, email: user.email } } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
}

async function me(req, res) {
  try {
    const user = await User.findByPk(req.user.id, { attributes: ['id','name','email','avatar_url','created_at'] });
    res.json({ success: true, data: user });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
}

module.exports = { register, login, me };
EOF

# ── backend/src/controllers/projectController.js ─────────────────────────────
cat > backend/src/controllers/projectController.js << 'EOF'
const path = require('path');
const { Project, Slide, Script } = require('../models');
const { extractSlides, extractNotes } = require('../services/pptxService');
const { generateScript } = require('../services/scriptService');

const BASE_URL = process.env.BASE_URL || 'http://localhost:5001';

async function listProjects(req, res) {
  try {
    const projects = await Project.findAll({ where: { user_id: req.user.id }, order: [['created_at','DESC']] });
    res.json({ success: true, data: projects });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
}

async function getProject(req, res) {
  try {
    const project = await Project.findOne({
      where: { id: req.params.id, user_id: req.user.id },
      include: [{ association: 'slides', include: [{ association: 'scripts' }] }, { association: 'videos' }],
    });
    if (!project) return res.status(404).json({ success: false, message: 'Not found' });
    res.json({ success: true, data: project });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
}

async function createProject(req, res) {
  try {
    const { title, description } = req.body;
    const project = await Project.create({ user_id: req.user.id, title, description });
    res.status(201).json({ success: true, data: project });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
}

async function uploadPptx(req, res) {
  try {
    const project = await Project.findOne({ where: { id: req.params.id, user_id: req.user.id } });
    if (!project) return res.status(404).json({ success: false, message: 'Not found' });
    if (!req.file)  return res.status(400).json({ success: false, message: 'No file uploaded' });

    await project.update({ status: 'processing', pptx_url: `${BASE_URL}/uploads/pptx/${req.file.filename}` });

    const slideData = await extractSlides(req.file.path, project.id);
    const notes     = await extractNotes(req.file.path);

    for (const s of slideData) {
      const slide = await Slide.create({ project_id: project.id, slide_index: s.index, image_url: s.imageUrl, duration_seconds: 5, notes: notes[s.index] || '' });
      let scriptText = notes[s.index] || `Slide ${s.index + 1}`;
      if (process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_API_KEY !== 'your_anthropic_api_key') {
        try {
          scriptText = await generateScript({ notes: notes[s.index] || '', slideTitle: `Slide ${s.index+1}`, slideIndex: s.index, totalSlides: slideData.length, language: 'en', targetSeconds: 30 });
        } catch (e) { console.warn('Script generation failed, using notes:', e.message); }
      }
      await Script.create({ slide_id: slide.id, language: 'en', text: scriptText, is_auto_generated: true });
    }

    await project.update({ status: 'draft', total_slides: slideData.length, thumbnail_url: slideData[0]?.imageUrl });
    res.json({ success: true, message: `${slideData.length} slides extracted`, data: { project_id: project.id, slide_count: slideData.length } });
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({ success: false, message: err.message });
  }
}

async function deleteProject(req, res) {
  try {
    const project = await Project.findOne({ where: { id: req.params.id, user_id: req.user.id } });
    if (!project) return res.status(404).json({ success: false, message: 'Not found' });
    await project.destroy();
    res.json({ success: true, message: 'Deleted' });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
}

module.exports = { listProjects, getProject, createProject, uploadPptx, deleteProject };
EOF

# ── backend/src/controllers/voiceoverController.js ───────────────────────────
cat > backend/src/controllers/voiceoverController.js << 'EOF'
const { Script, Voiceover, Voice, Slide, Project, Video } = require('../models');
const { generateVoiceover, listVoices: listVoicesStatic } = require('../services/ttsService');
const { translateScript } = require('../services/scriptService');
const { renderVideo }     = require('../services/videoService');

async function updateScript(req, res) {
  try {
    const { text, language } = req.body;
    const script = await Script.findByPk(req.params.id);
    if (!script) return res.status(404).json({ success: false, message: 'Not found' });
    await script.update({ text, language, is_auto_generated: false });
    res.json({ success: true, data: script });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
}

async function translateScriptHandler(req, res) {
  try {
    const { targetLang } = req.body;
    const sourceScript   = await Script.findByPk(req.params.id);
    if (!sourceScript) return res.status(404).json({ success: false, message: 'Not found' });
    const translatedText = await translateScript({ englishText: sourceScript.text, targetLang });
    const [targetScript] = await Script.findOrCreate({ where: { slide_id: sourceScript.slide_id, language: targetLang }, defaults: { text: translatedText, is_auto_generated: true } });
    if (targetScript.is_auto_generated) await targetScript.update({ text: translatedText });
    res.json({ success: true, data: targetScript });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
}

async function listVoicesHandler(req, res) {
  try {
    res.json({ success: true, data: listVoicesStatic(req.query.language) });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
}

async function generateVoiceoverHandler(req, res) {
  try {
    const { scriptId, voiceId, speed = 1.0, pitch = 0.0 } = req.body;
    const script  = await Script.findByPk(scriptId);
    if (!script) return res.status(404).json({ success: false, message: 'Script not found' });

    // voiceId here is the voice_id string (e.g. 'hi-IN-SwaraNeural'), not a DB id
    const voiceover = await Voiceover.create({ script_id: scriptId, voice_id: voiceId, speed, pitch, status: 'processing' });

    generateVoiceover({ text: script.text, language: script.language, voiceId, speed, pitch, scriptId })
      .then(async ({ audioUrl, durationSeconds }) => {
        await voiceover.update({ audio_url: audioUrl, duration_seconds: durationSeconds, status: 'ready' });
        await Slide.update({ duration_seconds: Math.ceil(durationSeconds) }, { where: { id: script.slide_id } });
      })
      .catch(async err => { await voiceover.update({ status: 'error', error_message: err.message }); });

    res.json({ success: true, data: { voiceoverId: voiceover.id, status: 'processing' } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
}

async function getVoiceoverStatus(req, res) {
  try {
    const vo = await Voiceover.findByPk(req.params.id);
    if (!vo) return res.status(404).json({ success: false, message: 'Not found' });
    res.json({ success: true, data: vo });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
}

async function generateVideoHandler(req, res) {
  try {
    const { projectId, language } = req.body;
    const project = await Project.findOne({ where: { id: projectId, user_id: req.user.id }, include: [{ association: 'slides', include: [{ association: 'scripts', where: { language }, include: [{ association: 'voiceovers', where: { status: 'ready' }, order: [['created_at','DESC']], limit: 1 }] }] }] });
    if (!project) return res.status(404).json({ success: false, message: 'Not found' });

    const video = await Video.create({ project_id: projectId, language, status: 'processing', progress: 0 });
    const slideData = project.slides.map(slide => ({
      imagePath:       slide.image_url.replace(`${process.env.BASE_URL}/`, './'),
      audioPath:       slide.scripts[0].voiceovers[0].audio_url.replace(`${process.env.BASE_URL}/`, './'),
      durationSeconds: slide.duration_seconds,
    }));

    renderVideo({ projectId, language, slides: slideData, onProgress: async (pct) => { await Video.update({ progress: pct }, { where: { id: video.id } }); } })
      .then(async ({ videoUrl, fileSizeMb, durationSeconds }) => {
        await video.update({ video_url: videoUrl, file_size_mb: fileSizeMb, duration_seconds: durationSeconds, status: 'ready', progress: 100 });
        await project.update({ status: 'ready' });
      })
      .catch(async err => { await video.update({ status: 'error', error_message: err.message }); });

    res.json({ success: true, data: { videoId: video.id, status: 'processing' } });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
}

async function getVideoStatus(req, res) {
  try {
    const video = await Video.findByPk(req.params.id);
    if (!video) return res.status(404).json({ success: false, message: 'Not found' });
    res.json({ success: true, data: video });
  } catch (err) { res.status(500).json({ success: false, message: err.message }); }
}

module.exports = { updateScript, translateScriptHandler, listVoicesHandler, generateVoiceoverHandler, getVoiceoverStatus, generateVideoHandler, getVideoStatus };
EOF

# ── backend/src/index.js ─────────────────────────────────────────────────────
cat > backend/src/index.js << 'EOF'
const express  = require('express');
const cors     = require('cors');
const path     = require('path');
const multer   = require('multer');
const jwt      = require('jsonwebtoken');
const { existsSync, mkdirSync } = require('fs');
require('dotenv').config();

const { testConnection } = require('./config/database');
const authCtrl    = require('./controllers/authController');
const projectCtrl = require('./controllers/projectController');
const voCtrl      = require('./controllers/voiceoverController');

const app = express();
app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:3000', credentials: true }));
app.use(express.json());

const UPLOADS = path.resolve('./uploads');
if (!existsSync(UPLOADS)) mkdirSync(UPLOADS, { recursive: true });
app.use('/uploads', express.static(UPLOADS));

function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return res.status(401).json({ success: false, message: 'No token' });
  try { req.user = jwt.verify(header.split(' ')[1], process.env.JWT_SECRET || 'change_this'); next(); }
  catch { res.status(401).json({ success: false, message: 'Invalid token' }); }
}

const pptxStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = './uploads/pptx';
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => cb(null, `${Date.now()}_${file.originalname.replace(/[^a-zA-Z0-9._-]/g,'_')}`),
});
const uploadPptx = multer({ storage: pptxStorage, fileFilter: (req, file, cb) => { if (path.extname(file.originalname).toLowerCase() !== '.pptx') return cb(new Error('Only .pptx allowed')); cb(null, true); }, limits: { fileSize: 100 * 1024 * 1024 } });

// Auth
app.post('/api/auth/register', authCtrl.register);
app.post('/api/auth/login',    authCtrl.login);
app.get( '/api/auth/me',       authenticate, authCtrl.me);
// Projects
app.get(   '/api/projects',            authenticate, projectCtrl.listProjects);
app.post(  '/api/projects',            authenticate, projectCtrl.createProject);
app.get(   '/api/projects/:id',        authenticate, projectCtrl.getProject);
app.delete('/api/projects/:id',        authenticate, projectCtrl.deleteProject);
app.post(  '/api/projects/:id/upload', authenticate, uploadPptx.single('file'), projectCtrl.uploadPptx);
// Scripts
app.put( '/api/scripts/:id',           authenticate, voCtrl.updateScript);
app.post('/api/scripts/:id/translate', authenticate, voCtrl.translateScriptHandler);
// Voices
app.get('/api/voices', authenticate, voCtrl.listVoicesHandler);
// Voiceovers
app.post('/api/voiceovers/generate',   authenticate, voCtrl.generateVoiceoverHandler);
app.get( '/api/voiceovers/:id/status', authenticate, voCtrl.getVoiceoverStatus);
// Videos
app.post('/api/videos/generate',   authenticate, voCtrl.generateVideoHandler);
app.get( '/api/videos/:id/status', authenticate, voCtrl.getVideoStatus);
// Health
app.get('/health', (req, res) => res.json({ status: 'ok' }));

const PORT = process.env.PORT || 5001;
async function start() {
  await testConnection();
  app.listen(PORT, () => console.log(`🚀 Backend running → http://localhost:${PORT}`));
}
start();
EOF

# ═══════════════════════════════════════════════════════════════════════════════
# FRONTEND FILES
# ═══════════════════════════════════════════════════════════════════════════════

cat > frontend/index.html << 'EOF'
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>VidSync</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
EOF

cat > frontend/vite.config.js << 'EOF'
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    open: true,
    proxy: {
      '/api':     { target: 'http://localhost:5001', changeOrigin: true },
      '/uploads': { target: 'http://localhost:5001', changeOrigin: true },
    },
  },
});
EOF

cat > frontend/tailwind.config.js << 'EOF'
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: { extend: {} },
  plugins: [],
};
EOF

cat > frontend/postcss.config.js << 'EOF'
export default { plugins: { tailwindcss: {}, autoprefixer: {} } };
EOF

cat > frontend/src/index.css << 'EOF'
@tailwind base;
@tailwind components;
@tailwind utilities;
* { -webkit-font-smoothing: antialiased; }
EOF

cat > frontend/src/main.jsx << 'EOF'
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
ReactDOM.createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
EOF

cat > frontend/src/App.jsx << 'EOF'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import EditorPage from './pages/Editor';
import LoginPage  from './pages/Login';
function RequireAuth({ children }) {
  return localStorage.getItem('token') ? children : <Navigate to="/login" replace />;
}
export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<RequireAuth><Dashboard /></RequireAuth>} />
        <Route path="/editor/:id" element={<RequireAuth><EditorPage /></RequireAuth>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
EOF

cat > frontend/src/services/api.js << 'EOF'
import axios from 'axios';
const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5001/api' });
api.interceptors.request.use(config => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
api.interceptors.response.use(res => res, err => {
  if (err.response?.status === 401) { localStorage.removeItem('token'); window.location.href = '/login'; }
  return Promise.reject(err);
});
export const authAPI     = { register: d => api.post('/auth/register',d), login: d => api.post('/auth/login',d), me: () => api.get('/auth/me') };
export const projectsAPI = {
  list:   ()        => api.get('/projects'),
  get:    id        => api.get(`/projects/${id}`),
  create: d         => api.post('/projects',d),
  delete: id        => api.delete(`/projects/${id}`),
  uploadPptx: (projectId, file, onProgress) => {
    const form = new FormData(); form.append('file', file);
    return api.post(`/projects/${projectId}/upload`, form, { headers: { 'Content-Type': 'multipart/form-data' }, onUploadProgress: e => onProgress && onProgress(Math.round((e.loaded/e.total)*100)) });
  },
};
export const scriptsAPI   = { update: (id,d) => api.put(`/scripts/${id}`,d), translate: (id,targetLang) => api.post(`/scripts/${id}/translate`,{targetLang}) };
export const voicesAPI    = { list: lang => api.get('/voices', { params: { language: lang } }) };
export const voiceoversAPI = {
  generate: d  => api.post('/voiceovers/generate',d),
  status:   id => api.get(`/voiceovers/${id}/status`),
  waitForReady: (id, onUpdate, ms=2000) => new Promise((resolve,reject) => {
    const poll = setInterval(async () => {
      try {
        const { data } = await api.get(`/voiceovers/${id}/status`);
        onUpdate && onUpdate(data.data);
        if (data.data.status==='ready') { clearInterval(poll); resolve(data.data); }
        else if (data.data.status==='error') { clearInterval(poll); reject(new Error(data.data.error_message)); }
      } catch(err) { clearInterval(poll); reject(err); }
    }, ms);
  }),
};
export const videosAPI = {
  generate: d  => api.post('/videos/generate',d),
  status:   id => api.get(`/videos/${id}/status`),
  waitForReady: (id, onUpdate, ms=3000) => new Promise((resolve,reject) => {
    const poll = setInterval(async () => {
      try {
        const { data } = await api.get(`/videos/${id}/status`);
        onUpdate && onUpdate(data.data);
        if (data.data.status==='ready') { clearInterval(poll); resolve(data.data); }
        else if (data.data.status==='error') { clearInterval(poll); reject(new Error(data.data.error_message)); }
      } catch(err) { clearInterval(poll); reject(err); }
    }, ms);
  }),
};
export default api;
EOF

cat > frontend/src/store/editorStore.js << 'EOF'
import { create } from 'zustand';
const useEditorStore = create((set, get) => ({
  project: null, slides: [], activeSlideIndex: 0,
  setProject: p => set({ project: p }),
  setSlides:  s => set({ slides: s }),
  setActiveSlide: i => set({ activeSlideIndex: i }),
  getActiveSlide: () => { const { slides, activeSlideIndex } = get(); return slides[activeSlideIndex] || null; },
  selectedLanguage: 'hi', selectedVoice: null, speed: 1.0, pitch: 0.0,
  setLanguage: lang  => set({ selectedLanguage: lang, selectedVoice: null }),
  setVoice:    voice => set({ selectedVoice: voice }),
  setSpeed:    speed => set({ speed }),
  setPitch:    pitch => set({ pitch }),
  pendingScripts: {},
  setPendingScript:   (slideId, lang, text) => set(s => ({ pendingScripts: { ...s.pendingScripts, [`${slideId}_${lang}`]: text } })),
  clearPendingScript: (slideId, lang)       => set(s => { const n={...s.pendingScripts}; delete n[`${slideId}_${lang}`]; return { pendingScripts: n }; }),
  getPendingScript:   (slideId, lang)       => get().pendingScripts[`${slideId}_${lang}`],
  voiceoverStatus: {},
  setVoiceoverStatus: (scriptId, info) => set(s => ({ voiceoverStatus: { ...s.voiceoverStatus, [scriptId]: info } })),
  videoJob: null, setVideoJob: job => set({ videoJob: job }),
  rightPanel: 'voice', isPlaying: false,
  setRightPanel: p => set({ rightPanel: p }),
  setPlaying:    p => set({ isPlaying: p }),
}));
export default useEditorStore;
EOF

cat > frontend/src/pages/Login.jsx << 'EOF'
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authAPI } from '../services/api';
export default function LoginPage() {
  const navigate = useNavigate();
  const [form, setForm]   = useState({ email:'', password:'' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  async function handleSubmit(e) {
    e.preventDefault(); setLoading(true); setError('');
    try { const res = await authAPI.login(form); localStorage.setItem('token', res.data.data.token); navigate('/'); }
    catch (err) { setError(err.response?.data?.message || 'Login failed'); }
    finally { setLoading(false); }
  }
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <div className="w-12 h-12 bg-blue-600 rounded-xl flex items-center justify-center text-white text-xl font-bold mx-auto mb-3">V</div>
          <h1 className="text-2xl font-bold text-gray-900">VidSync</h1>
          <p className="text-gray-500 text-sm mt-1">Turn presentations into videos</p>
        </div>
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Sign in</h2>
          {error && <div className="bg-red-50 text-red-700 text-sm px-3 py-2 rounded-lg mb-4">{error}</div>}
          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Email</label>
              <input type="email" value={form.email} onChange={e=>setForm(f=>({...f,email:e.target.value}))} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="you@example.com" required />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Password</label>
              <input type="password" value={form.password} onChange={e=>setForm(f=>({...f,password:e.target.value}))} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="••••••••" required />
            </div>
            <button type="submit" disabled={loading} className="w-full py-2.5 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition">
              {loading ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
          <p className="text-xs text-center text-gray-400 mt-4">No account? <a href="/register" className="text-blue-600 hover:underline">Register</a></p>
        </div>
      </div>
    </div>
  );
}
EOF

cat > frontend/src/pages/Dashboard.jsx << 'EOF'
import { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { projectsAPI } from '../services/api';
export default function Dashboard() {
  const navigate = useNavigate();
  const [projects,setProjects]           = useState([]);
  const [loading,setLoading]             = useState(true);
  const [showModal,setShowModal]         = useState(false);
  const [newTitle,setNewTitle]           = useState('');
  const [pptxFile,setPptxFile]           = useState(null);
  const [uploadProgress,setUploadProgress] = useState(0);
  const [uploading,setUploading]         = useState(false);
  const fileRef = useRef();
  useEffect(() => { projectsAPI.list().then(r=>setProjects(r.data.data)).finally(()=>setLoading(false)); },[]);
  async function handleCreate() {
    if (!newTitle.trim()) return;
    setUploading(true);
    try {
      const res = await projectsAPI.create({ title: newTitle });
      const projectId = res.data.data.id;
      if (pptxFile) { setUploadProgress(5); await projectsAPI.uploadPptx(projectId, pptxFile, pct=>setUploadProgress(pct)); }
      setShowModal(false); setNewTitle(''); setPptxFile(null);
      navigate(`/editor/${projectId}`);
    } catch(err) { alert('Error: '+err.message); }
    finally { setUploading(false); setUploadProgress(0); }
  }
  async function handleDelete(e,id) {
    e.stopPropagation();
    if (!confirm('Delete this project?')) return;
    await projectsAPI.delete(id);
    setProjects(ps=>ps.filter(p=>p.id!==id));
  }
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-6 py-3 flex items-center gap-4">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 bg-blue-600 rounded-md flex items-center justify-center text-white text-sm font-bold">V</div>
          <span className="text-lg font-semibold text-gray-900">VidSync</span>
        </div>
        <div className="flex-1" />
        <button onClick={()=>setShowModal(true)} className="px-4 py-1.5 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 transition font-medium">+ New Project</button>
      </header>
      <main className="max-w-5xl mx-auto px-6 py-8">
        <h1 className="text-xl font-semibold text-gray-900 mb-6">My Projects</h1>
        {loading ? <div className="text-center py-16 text-gray-400">Loading…</div>
        : projects.length===0 ? (
          <div className="text-center py-24 border-2 border-dashed border-gray-200 rounded-xl">
            <p className="text-gray-400 mb-3 text-lg">No projects yet</p>
            <button onClick={()=>setShowModal(true)} className="px-5 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition text-sm font-medium">+ Create Project</button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {projects.map(p=>(
              <div key={p.id} onClick={()=>navigate(`/editor/${p.id}`)} className="bg-white border border-gray-200 rounded-xl overflow-hidden hover:border-blue-400 hover:shadow-md transition-all cursor-pointer group">
                <div className="aspect-video bg-gray-800 overflow-hidden relative">
                  {p.thumbnail_url ? <img src={p.thumbnail_url} alt={p.title} className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-4xl">📊</div>}
                  <button onClick={e=>handleDelete(e,p.id)} className="absolute top-2 right-2 w-7 h-7 bg-black/50 text-white rounded-full hidden group-hover:flex items-center justify-center hover:bg-red-600 transition text-xs">✕</button>
                </div>
                <div className="p-3">
                  <h3 className="text-sm font-medium text-gray-900 truncate">{p.title}</h3>
                  <div className="flex items-center justify-between mt-1.5">
                    <span className="text-xs text-gray-400">{p.total_slides} slides</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${p.status==='ready'?'bg-green-100 text-green-700':p.status==='processing'?'bg-yellow-100 text-yellow-700':'bg-gray-100 text-gray-600'}`}>{p.status}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
      {showModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-xl p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">New Project</h2>
            <label className="block text-xs font-medium text-gray-600 mb-1">Project title</label>
            <input type="text" value={newTitle} onChange={e=>setNewTitle(e.target.value)} placeholder="e.g. Q4 Sales Presentation" className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-blue-500" />
            <label className="block text-xs font-medium text-gray-600 mb-1">Upload PowerPoint (.pptx)</label>
            <div onClick={()=>fileRef.current?.click()} className="border-2 border-dashed border-gray-200 rounded-xl p-6 text-center cursor-pointer hover:border-blue-400 transition">
              {pptxFile ? <p className="text-sm text-blue-600 font-medium">{pptxFile.name}</p> : <><p className="text-2xl mb-2">📤</p><p className="text-sm text-gray-500">Click to select a .pptx file</p></>}
            </div>
            <input ref={fileRef} type="file" accept=".pptx" className="hidden" onChange={e=>setPptxFile(e.target.files?.[0]||null)} />
            {uploading && (
              <div className="mt-4">
                <div className="flex justify-between text-xs text-gray-500 mb-1"><span>Processing…</span><span>{uploadProgress}%</span></div>
                <div className="w-full bg-gray-100 rounded-full h-1.5"><div className="bg-blue-600 h-1.5 rounded-full transition-all" style={{width:`${uploadProgress}%`}} /></div>
              </div>
            )}
            <div className="flex gap-3 mt-6">
              <button onClick={()=>setShowModal(false)} disabled={uploading} className="flex-1 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50 transition">Cancel</button>
              <button onClick={handleCreate} disabled={!newTitle.trim()||uploading} className="flex-1 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition">{uploading?'Creating…':'Create Project'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
EOF

cat > frontend/src/pages/Editor.jsx << 'EOF'
import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import useEditorStore from '../store/editorStore';
import { projectsAPI, videosAPI } from '../services/api';
import VoicePanel from '../components/Voice/VoicePanel';
import ScriptEditor from '../components/Script/ScriptEditor';
const LANG_LABELS = { en:'English', hi:'हिंदी', mr:'मराठी' };
export default function EditorPage() {
  const { id } = useParams(); const navigate = useNavigate();
  const { project,setProject,slides,setSlides,activeSlideIndex,setActiveSlide,rightPanel,setRightPanel,selectedLanguage,videoJob,setVideoJob,isPlaying,setPlaying } = useEditorStore();
  const [loading,setLoading]     = useState(true);
  const [generating,setGenerating] = useState(false);
  useEffect(() => { projectsAPI.get(id).then(r=>{ setProject(r.data.data); setSlides(r.data.data.slides||[]); }).finally(()=>setLoading(false)); },[id]);
  const activeSlide = slides[activeSlideIndex];
  async function handleGenerateVideo() {
    setGenerating(true);
    try {
      const res = await videosAPI.generate({ projectId:id, language:selectedLanguage });
      const { videoId } = res.data.data;
      setVideoJob({ videoId, status:'processing', progress:0 });
      await videosAPI.waitForReady(videoId, video=>setVideoJob({ videoId, status:video.status, progress:video.progress, videoUrl:video.video_url }));
    } catch(err) { alert('Video generation failed: '+err.message); setVideoJob(null); }
    finally { setGenerating(false); }
  }
  if (loading) return <div className="h-screen flex items-center justify-center"><div className="text-center"><div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3"/><p className="text-sm text-gray-500">Loading…</p></div></div>;
  return (
    <div className="h-screen flex bg-gray-100 overflow-hidden font-sans">
      <div className="w-52 bg-white border-r border-gray-200 flex flex-col flex-shrink-0">
        <div className="p-3 border-b border-gray-100 flex items-center gap-2">
          <button onClick={()=>navigate('/')} className="text-gray-400 hover:text-gray-700 text-lg">←</button>
          <div className="flex-1 min-w-0"><p className="text-sm font-medium text-gray-900 truncate">{project?.title}</p><p className="text-xs text-gray-400">{slides.length} slides</p></div>
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          {slides.map((slide,i)=>{
            const hasVoice = slide.scripts?.some(s=>s.language===selectedLanguage&&s.voiceovers?.some(v=>v.status==='ready'));
            return (
              <button key={slide.id} onClick={()=>setActiveSlide(i)} className={`w-full text-left rounded-lg p-2 mb-1.5 border transition-all ${i===activeSlideIndex?'border-blue-500 bg-blue-50':'border-transparent hover:bg-gray-50'}`}>
                <div className="relative w-full aspect-video bg-gray-800 rounded overflow-hidden mb-1.5">
                  {slide.image_url?<img src={slide.image_url} alt={`Slide ${i+1}`} className="w-full h-full object-cover"/>:<div className="w-full h-full flex items-center justify-center text-gray-500 text-xs">Slide {i+1}</div>}
                  {hasVoice&&<div className="absolute top-1 right-1 w-2 h-2 bg-green-400 rounded-full"/>}
                </div>
                <p className="text-xs font-medium text-gray-700">Slide {i+1}</p>
                <p className="text-xs text-gray-400">{slide.duration_seconds}s</p>
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="h-12 bg-white border-b border-gray-200 flex items-center px-4 gap-3">
          <div className="flex-1"/>
          {videoJob?.status==='processing'&&<div className="flex items-center gap-2 text-sm text-blue-600"><span className="animate-spin">⏳</span>Rendering… {videoJob.progress}%</div>}
          {videoJob?.status==='ready'&&<a href={videoJob.videoUrl} download className="px-3 py-1.5 bg-green-600 text-white text-sm rounded-lg hover:bg-green-700 transition">⬇ Download</a>}
          <button onClick={handleGenerateVideo} disabled={generating} className="px-4 py-1.5 bg-blue-600 text-white text-sm rounded-lg font-medium hover:bg-blue-700 disabled:opacity-50 transition flex items-center gap-2">{generating?'⏳ Generating…':'▶ Generate Video'}</button>
        </div>
        <div className="flex-1 bg-gray-900 flex items-center justify-center relative overflow-hidden">
          {activeSlide?.image_url?<img src={activeSlide.image_url} alt={`Slide ${activeSlideIndex+1}`} className="max-w-full max-h-full object-contain shadow-2xl"/>:<div className="w-96 h-56 bg-gray-700 rounded-lg flex items-center justify-center text-gray-400">Slide {activeSlideIndex+1}</div>}
          <div className="absolute top-3 left-3 bg-black/50 text-white text-xs px-2.5 py-1 rounded-full">{activeSlideIndex+1} / {slides.length}</div>
          <div className="absolute top-3 right-3 bg-blue-600/90 text-white text-xs px-2.5 py-1 rounded-full">{LANG_LABELS[selectedLanguage]}</div>
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 bg-black/60 rounded-full px-4 py-2">
            <button onClick={()=>setActiveSlide(Math.max(0,activeSlideIndex-1))} className="text-white hover:text-gray-300 px-1">⏮</button>
            <button onClick={()=>setPlaying(!isPlaying)} className="w-9 h-9 bg-blue-600 rounded-full text-white flex items-center justify-center hover:bg-blue-700">{isPlaying?'⏸':'▶'}</button>
            <button onClick={()=>setActiveSlide(Math.min(slides.length-1,activeSlideIndex+1))} className="text-white hover:text-gray-300 px-1">⏭</button>
            <span className="text-white text-xs font-mono ml-2">{activeSlide?.duration_seconds||0}s</span>
          </div>
        </div>
        <div className="h-20 bg-white border-t border-gray-200 flex items-center px-4 gap-2 overflow-x-auto">
          {slides.map((slide,i)=>(
            <button key={slide.id} onClick={()=>setActiveSlide(i)} className={`flex-shrink-0 h-12 rounded border-2 flex flex-col items-center justify-center transition-all ${i===activeSlideIndex?'border-blue-500 bg-blue-50':'border-gray-200 bg-gray-50 hover:border-gray-400'}`} style={{width:`${Math.max(60,(slide.duration_seconds/5)*40)}px`}}>
              <span className="text-xs font-medium text-gray-600">S{i+1}</span>
              <span className="text-xs text-gray-400">{slide.duration_seconds}s</span>
            </button>
          ))}
        </div>
      </div>
      <div className="w-72 bg-white border-l border-gray-200 flex flex-col flex-shrink-0">
        <div className="flex border-b border-gray-100">
          {[{id:'voice',label:'🎙 Voice'},{id:'text',label:'📝 Script'},{id:'slides',label:'🗂 Slides'}].map(tab=>(
            <button key={tab.id} onClick={()=>setRightPanel(tab.id)} className={`flex-1 py-2.5 text-xs font-medium border-b-2 transition-colors ${rightPanel===tab.id?'border-blue-600 text-blue-600':'border-transparent text-gray-500 hover:text-gray-700'}`}>{tab.label}</button>
          ))}
        </div>
        <div className="flex-1 overflow-hidden">
          {rightPanel==='voice'&&<VoicePanel/>}
          {rightPanel==='text'&&<ScriptEditor/>}
          {rightPanel==='slides'&&(
            <div className="p-3 space-y-2 overflow-y-auto h-full">
              {slides.map((slide,i)=>{
                const hasScript=slide.scripts?.find(s=>s.language===selectedLanguage);
                const hasVoice=slide.scripts?.some(s=>s.language===selectedLanguage&&s.voiceovers?.some(v=>v.status==='ready'));
                return (
                  <button key={slide.id} onClick={()=>{setActiveSlide(i);setRightPanel('voice');}} className={`w-full flex items-center gap-2 p-2 rounded-lg text-left border transition ${i===activeSlideIndex?'border-blue-400 bg-blue-50':'border-gray-100 hover:bg-gray-50'}`}>
                    <div className="w-14 h-9 bg-gray-800 rounded overflow-hidden flex-shrink-0">{slide.image_url&&<img src={slide.image_url} className="w-full h-full object-cover" alt=""/>}</div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-gray-800">Slide {i+1}</p>
                      <div className="flex gap-1 mt-0.5">
                        <span className={`text-xs px-1.5 rounded-sm ${hasScript?'bg-green-100 text-green-700':'bg-gray-100 text-gray-400'}`}>{hasScript?'✓ script':'no script'}</span>
                        <span className={`text-xs px-1.5 rounded-sm ${hasVoice?'bg-green-100 text-green-700':'bg-amber-100 text-amber-700'}`}>{hasVoice?'✓ voice':'no voice'}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
EOF

cat > frontend/src/components/Voice/VoicePanel.jsx << 'EOF'
import { useEffect, useState } from 'react';
import useEditorStore from '../../store/editorStore';
import { voicesAPI, voiceoversAPI } from '../../services/api';
const LANGUAGES = [{ code:'en',label:'English'},{ code:'hi',label:'हिंदी'},{ code:'mr',label:'मराठी'}];
export default function VoicePanel() {
  const { selectedLanguage,setLanguage,selectedVoice,setVoice,speed,setSpeed,pitch,setPitch,getActiveSlide,voiceoverStatus,setVoiceoverStatus } = useEditorStore();
  const [voices,setVoices]       = useState([]);
  const [generating,setGenerating] = useState(false);
  const activeSlide = getActiveSlide();
  useEffect(()=>{ voicesAPI.list(selectedLanguage).then(r=>setVoices(r.data.data)); },[selectedLanguage]);
  useEffect(()=>{ if(voices.length>0&&!selectedVoice) setVoice(voices[0]); },[voices]);
  async function handleGenerate() {
    if (!activeSlide||!selectedVoice) return;
    const script = activeSlide.scripts?.find(s=>s.language===selectedLanguage);
    if (!script) { alert(`No ${selectedLanguage} script for this slide. Add one in the Script tab first.`); return; }
    setGenerating(true);
    try {
      const res = await voiceoversAPI.generate({ scriptId:script.id, voiceId:selectedVoice.voice_id, speed, pitch });
      const { voiceoverId } = res.data.data;
      setVoiceoverStatus(script.id,{ status:'processing', voiceoverId });
      const result = await voiceoversAPI.waitForReady(voiceoverId, vo=>setVoiceoverStatus(script.id,{ status:vo.status, voiceoverId, audioUrl:vo.audio_url }));
      setVoiceoverStatus(script.id,{ status:'ready', voiceoverId, audioUrl:result.audio_url });
    } catch(err) { alert('Voiceover failed: '+err.message); }
    finally { setGenerating(false); }
  }
  const activeScript   = activeSlide?.scripts?.find(s=>s.language===selectedLanguage);
  const activeVoStatus = activeScript ? voiceoverStatus[activeScript.id] : null;
  return (
    <div className="flex flex-col gap-4 p-4 h-full overflow-y-auto">
      <div>
        <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">Language</p>
        <div className="flex gap-2 flex-wrap">
          {LANGUAGES.map(lang=>(
            <button key={lang.code} onClick={()=>setLanguage(lang.code)} className={`px-3 py-1.5 rounded-full text-sm border transition-all ${selectedLanguage===lang.code?'bg-blue-600 text-white border-blue-600':'bg-gray-50 text-gray-600 border-gray-200 hover:border-gray-400'}`}>{lang.label}</button>
          ))}
        </div>
      </div>
      <div>
        <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">Voice</p>
        <div className="flex flex-col gap-2">
          {voices.map(voice=>(
            <button key={voice.id} onClick={()=>setVoice(voice)} className={`flex items-center gap-3 p-2.5 rounded-lg border text-left transition-all ${selectedVoice?.id===voice.id?'border-blue-500 bg-blue-50':'border-gray-200 hover:border-gray-300 hover:bg-gray-50'}`}>
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium flex-shrink-0 ${voice.gender==='female'?'bg-pink-100 text-pink-700':'bg-blue-100 text-blue-700'}`}>{voice.name[0]}</div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900">{voice.name}</p>
                <p className="text-xs text-gray-500 capitalize">{voice.gender} · {voice.style}</p>
              </div>
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">Speed — {speed.toFixed(1)}×</p>
        <input type="range" min="0.5" max="2.0" step="0.1" value={speed} onChange={e=>setSpeed(parseFloat(e.target.value))} className="w-full"/>
        <div className="flex justify-between text-xs text-gray-400 mt-1"><span>Slow</span><span>Normal</span><span>Fast</span></div>
      </div>
      <div>
        <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-2">Pitch — {pitch>=0?'+':''}{pitch}st</p>
        <input type="range" min="-10" max="10" step="1" value={pitch} onChange={e=>setPitch(parseInt(e.target.value))} className="w-full"/>
      </div>
      {activeVoStatus&&(
        <div className={`rounded-lg p-3 text-sm ${activeVoStatus.status==='ready'?'bg-green-50 text-green-700 border border-green-200':activeVoStatus.status==='processing'?'bg-yellow-50 text-yellow-700 border border-yellow-200':'bg-red-50 text-red-700 border border-red-200'}`}>
          {activeVoStatus.status==='ready'&&'✓ Voiceover ready'}
          {activeVoStatus.status==='processing'&&'⏳ Generating voiceover…'}
          {activeVoStatus.status==='error'&&'✗ Generation failed'}
          {activeVoStatus.status==='ready'&&activeVoStatus.audioUrl&&<audio controls src={activeVoStatus.audioUrl} className="w-full mt-2 h-8"/>}
        </div>
      )}
      <button onClick={handleGenerate} disabled={generating||!selectedVoice||!activeSlide} className="w-full py-2.5 bg-blue-600 text-white rounded-lg font-medium text-sm hover:bg-blue-700 disabled:opacity-50 transition flex items-center justify-center gap-2">
        {generating?<><span className="animate-spin">⏳</span>Generating…</>:<>🎙 Generate Voiceover</>}
      </button>
    </div>
  );
}
EOF

cat > frontend/src/components/Script/ScriptEditor.jsx << 'EOF'
import { useState, useEffect } from 'react';
import useEditorStore from '../../store/editorStore';
import { scriptsAPI } from '../../services/api';
const LANG_LABELS = { en:'English', hi:'हिंदी', mr:'मराठी' };
export default function ScriptEditor() {
  const { getActiveSlide,selectedLanguage,pendingScripts,setPendingScript,clearPendingScript } = useEditorStore();
  const [activeTab,setActiveTab]   = useState(selectedLanguage);
  const [saving,setSaving]         = useState(false);
  const [translating,setTranslating] = useState(false);
  const [saved,setSaved]           = useState(false);
  const activeSlide = getActiveSlide();
  useEffect(()=>setActiveTab(selectedLanguage),[selectedLanguage]);
  if (!activeSlide) return <div className="p-4 text-sm text-gray-400">No slide selected</div>;
  const getScript  = lang => activeSlide.scripts?.find(s=>s.language===lang);
  const getText    = lang => { const key=`${activeSlide.id}_${lang}`; return pendingScripts[key]??getScript(lang)?.text??''; };
  const isDirty    = lang => { const key=`${activeSlide.id}_${lang}`; return pendingScripts[key]!==undefined&&pendingScripts[key]!==(getScript(lang)?.text??''); };
  async function handleSave() {
    const script=getScript(activeTab); const text=getText(activeTab);
    setSaving(true);
    try { if(script) await scriptsAPI.update(script.id,{text,language:activeTab}); clearPendingScript(activeSlide.id,activeTab); setSaved(true); setTimeout(()=>setSaved(false),2000); }
    catch(err) { alert('Save failed: '+err.message); }
    finally { setSaving(false); }
  }
  async function handleTranslate(targetLang) {
    const enScript=getScript('en');
    if (!enScript) { alert('Please save an English script first.'); return; }
    setTranslating(true);
    try { const res=await scriptsAPI.translate(enScript.id,targetLang); setPendingScript(activeSlide.id,targetLang,res.data.data.text); }
    catch(err) { alert('Translation failed: '+err.message); }
    finally { setTranslating(false); }
  }
  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="flex border-b border-gray-100 px-4 pt-3 gap-1">
        {['en','hi','mr'].map(lang=>(
          <button key={lang} onClick={()=>setActiveTab(lang)} className={`px-3 py-1.5 text-xs rounded-t-md transition-all border-b-2 -mb-px ${activeTab===lang?'border-blue-600 text-blue-600 font-medium':'border-transparent text-gray-500 hover:text-gray-700'}`}>
            {LANG_LABELS[lang]}{isDirty(lang)&&<span className="ml-1 w-1.5 h-1.5 bg-orange-400 rounded-full inline-block"/>}
          </button>
        ))}
      </div>
      <div className="flex flex-col flex-1 overflow-hidden p-4 gap-3">
        <div className="flex-1 flex flex-col">
          <div className="flex items-center justify-between mb-1.5">
            <p className="text-xs text-gray-500">Slide {activeSlide.slide_index+1} — {LANG_LABELS[activeTab]}</p>
            <span className="text-xs text-gray-400">{getText(activeTab).split(' ').filter(Boolean).length} words</span>
          </div>
          <textarea value={getText(activeTab)} onChange={e=>setPendingScript(activeSlide.id,activeTab,e.target.value)} className={`flex-1 w-full p-3 text-sm border rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-blue-500 ${isDirty(activeTab)?'border-orange-300':'border-gray-200'}`} placeholder={activeTab==='en'?'Enter English voiceover script…':activeTab==='hi'?'हिंदी स्क्रिप्ट यहाँ लिखें…':'मराठी स्क्रिप्ट येथे लिहा…'} dir="auto"/>
        </div>
        {activeTab!=='en'&&(
          <button onClick={()=>handleTranslate(activeTab)} disabled={translating||!getScript('en')} className="flex items-center justify-center gap-2 w-full py-2 text-xs border border-gray-200 rounded-lg text-gray-600 hover:bg-gray-50 disabled:opacity-50 transition">
            {translating?<><span className="animate-spin">⏳</span>Translating…</>:<>✨ Auto-translate from English</>}
          </button>
        )}
        <button onClick={handleSave} disabled={saving||!isDirty(activeTab)} className={`w-full py-2.5 rounded-lg font-medium text-sm transition-colors flex items-center justify-center gap-2 ${saved?'bg-green-600 text-white':isDirty(activeTab)?'bg-blue-600 text-white hover:bg-blue-700':'bg-gray-100 text-gray-400 cursor-not-allowed'}`}>
          {saving?'💾 Saving…':saved?'✓ Saved':'💾 Save Script'}
        </button>
        {activeSlide.notes&&<div className="mt-1"><p className="text-xs text-gray-400 mb-1">Original slide notes:</p><p className="text-xs text-gray-500 bg-gray-50 rounded p-2 border border-gray-100 leading-relaxed">{activeSlide.notes}</p></div>}
      </div>
    </div>
  );
}
EOF

echo ""
echo "✅ All files created successfully!"
echo ""
echo "Your folder structure is now complete. Next steps:"
echo ""
echo "1. Create the database:"
echo "   mysql -u root -p < database/schema.sql"
echo ""
echo "2. Start backend:"
echo "   cd backend && npm install && npm run dev"
echo ""
echo "3. Start frontend (new terminal tab):"
echo "   cd frontend && npm install && npm run dev"
echo ""
echo "4. Open: http://localhost:3000"
