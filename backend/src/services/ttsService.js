const { exec, execFile } = require("child_process");
const util = require("util");
const path = require("path");
const fs = require("fs").promises;
const { existsSync, mkdirSync } = require("fs");
const { v4: uuidv4 } = require("uuid");
const execAsync = util.promisify(exec);
const execFileAsync = util.promisify(execFile);

// Edge voice names look like "en-IN-NeerjaNeural" / "hi-IN-MadhurNeural".
const VOICE_ID_RE = /^[a-z]{2,3}-[A-Z]{2,4}-[A-Za-z]+Neural$/;

const AUDIO_DIR = process.env.AUDIO_DIR || "./uploads/audio";
const BASE_URL = process.env.BASE_URL || "http://localhost:5001";

const VOICES = {
  en: [
    {
      id: 1,
      name: "Neerja",
      voice_id: "en-IN-NeerjaNeural",
      gender: "female",
      style: "neutral",
    },
    {
      id: 2,
      name: "Prabhat",
      voice_id: "en-IN-PrabhatNeural",
      gender: "male",
      style: "professional",
    },
    {
      id: 3,
      name: "Jenny",
      voice_id: "en-US-JennyNeural",
      gender: "female",
      style: "warm",
    },
  ],
  hi: [
    {
      id: 4,
      name: "Swara",
      voice_id: "hi-IN-SwaraNeural",
      gender: "female",
      style: "neutral",
    },
    {
      id: 5,
      name: "Madhur",
      voice_id: "hi-IN-MadhurNeural",
      gender: "male",
      style: "professional",
    },
  ],
  mr: [
    {
      id: 6,
      name: "Aarohi",
      voice_id: "mr-IN-AarohiNeural",
      gender: "female",
      style: "neutral",
    },
    {
      id: 7,
      name: "Manohar",
      voice_id: "mr-IN-ManoharNeural",
      gender: "male",
      style: "neutral",
    },
  ],
};

function getEdgeTTSPath() {
  for (const p of ["/opt/homebrew/bin/edge-tts", "/usr/local/bin/edge-tts"]) {
    if (existsSync(p)) return p;
  }
  return "edge-tts";
}

async function generateVoiceover({
  text,
  language,
  voiceId,
  speed = 1.0,
  pitch = 0.0,
  scriptId,
}) {
  if (!VOICE_ID_RE.test(String(voiceId || ""))) throw new Error("Invalid voice");
  speed = Number(speed) || 1;
  pitch = Number(pitch) || 0;
  if (!existsSync(AUDIO_DIR)) mkdirSync(AUDIO_DIR, { recursive: true });
  const filename = `vo_${scriptId}_${uuidv4()}.mp3`;
  const audioPath = path.join(AUDIO_DIR, filename);
  const rateStr = `${Math.round((speed - 1) * 100) >= 0 ? "+" : ""}${Math.round((speed - 1) * 100)}%`;
  const pitchStr = `${Math.round(pitch * 8) >= 0 ? "+" : ""}${Math.round(pitch * 8)}Hz`;
  const tmpTxt = `/tmp/vidsync_tts_${uuidv4()}.txt`;
  await fs.writeFile(tmpTxt, text, "utf8");
  const edgeTTS = getEdgeTTSPath();
  try {
    // execFile (no shell): arguments can't be interpreted as shell syntax
    await execFileAsync(
      edgeTTS,
      [
        "--voice", voiceId,
        `--rate=${rateStr}`,
        `--pitch=${pitchStr}`,
        "--file", tmpTxt,
        "--write-media", audioPath,
      ],
      { timeout: 60000 },
    );
  } finally {
    await fs.unlink(tmpTxt).catch(() => {});
  }
  const durationSeconds = await getAudioDuration(audioPath);
  return {
    audioPath,
    audioUrl: `${BASE_URL}/uploads/audio/${filename}`,
    durationSeconds,
  };
}

async function getAudioDuration(filePath) {
  try {
    const { stdout } = await execAsync(
      `ffprobe -v quiet -show_entries format=duration -of csv=p=0 "${filePath}"`,
      { timeout: 10000 },
    );
    return parseFloat(stdout.trim()) || 0;
  } catch {
    return 0;
  }
}

function listVoices(language) {
  return language ? VOICES[language] || [] : Object.values(VOICES).flat();
}

module.exports = { generateVoiceover, listVoices, VOICES, VOICE_ID_RE };
