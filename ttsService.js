const { exec } = require("child_process");
const util = require("util");
const path = require("path");
const fs = require("fs").promises;
const { existsSync, mkdirSync } = require("fs");
const { v4: uuidv4 } = require("uuid");

const execAsync = util.promisify(exec);

const AUDIO_DIR = process.env.AUDIO_DIR || "./uploads/audio";
const BASE_URL = process.env.BASE_URL || "http://localhost:5001";

/**
 * All available voices — Microsoft Edge TTS (free, no API key)
 * Install:  pip3 install edge-tts
 * List all: edge-tts --list-voices
 */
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

/**
 * Resolve `edge-tts` binary path.
 * On macOS with Homebrew Python, pip-installed scripts land in:
 *   Apple Silicon : /opt/homebrew/bin/edge-tts
 *   Intel Mac     : /usr/local/bin/edge-tts
 * Falls back to plain `edge-tts` if already on PATH.
 */
function getEdgeTTSPath() {
  for (const p of [
    "/opt/homebrew/bin/edge-tts", // Apple Silicon (M1/M2/M3)
    "/usr/local/bin/edge-tts", // Intel Mac
  ]) {
    if (existsSync(p)) return p;
  }
  return "edge-tts"; // hope it's on PATH
}

/**
 * Generate audio using Microsoft Edge TTS (free, no API key needed).
 *
 * @param {object} opts
 * @param {string}  opts.text      - script text (supports Devanagari)
 * @param {string}  opts.language  - 'en' | 'hi' | 'mr'
 * @param {string}  opts.voiceId   - e.g. 'hi-IN-SwaraNeural'
 * @param {number}  opts.speed     - 0.5–2.0  (default 1.0)
 * @param {number}  opts.pitch     - -10 to 10 semitones (default 0)
 * @param {number}  opts.scriptId  - used to name the output file
 * @returns {Promise<{audioUrl, audioPath, durationSeconds}>}
 */
async function generateVoiceover({
  text,
  language,
  voiceId,
  speed = 1.0,
  pitch = 0.0,
  scriptId,
}) {
  if (!existsSync(AUDIO_DIR)) mkdirSync(AUDIO_DIR, { recursive: true });

  const filename = `vo_script_${scriptId}_${uuidv4()}.mp3`;
  const audioPath = path.join(AUDIO_DIR, filename);

  // edge-tts rate: "+50%" = 1.5×,  "-20%" = 0.8×
  const ratePercent = Math.round((speed - 1) * 100);
  const rateStr = `${ratePercent >= 0 ? "+" : ""}${ratePercent}%`;

  // pitch: rough semitone → Hz conversion
  const pitchHz = Math.round(pitch * 8);
  const pitchStr = `${pitchHz >= 0 ? "+" : ""}${pitchHz}Hz`;

  // Write text to tmp file to avoid shell-escaping Devanagari
  // macOS: /tmp is always writable
  const tmpTxt = `/tmp/vidsync_tts_${uuidv4()}.txt`;
  await fs.writeFile(tmpTxt, text, "utf8");

  const edgeTTS = getEdgeTTSPath();

  try {
    await execAsync(
      `"${edgeTTS}" --voice "${voiceId}" --rate="${rateStr}" --pitch="${pitchStr}" --file "${tmpTxt}" --write-media "${audioPath}"`,
      { timeout: 60_000 },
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

/**
 * Fallback: gTTS (Google Translate TTS) — simpler, no speed/pitch control.
 * Install: pip3 install gtts
 */
async function generateVoiceoverGTTS({ text, language, scriptId }) {
  if (!existsSync(AUDIO_DIR)) mkdirSync(AUDIO_DIR, { recursive: true });

  const langMap = { en: "en", hi: "hi", mr: "mr" };
  const filename = `vo_gtts_${scriptId}_${uuidv4()}.mp3`;
  const audioPath = path.join(AUDIO_DIR, filename);
  const tmpTxt = `/tmp/vidsync_gtts_${uuidv4()}.txt`;

  await fs.writeFile(tmpTxt, text, "utf8");

  // Resolve Homebrew python3
  let python = "python3";
  for (const p of ["/opt/homebrew/bin/python3", "/usr/local/bin/python3"]) {
    if (existsSync(p)) {
      python = p;
      break;
    }
  }

  const pyCode = `
from gtts import gTTS, lang
import sys
tts = gTTS(text=open(sys.argv[1], encoding='utf-8').read(), lang='${langMap[language] || "hi"}')
tts.save(sys.argv[2])
`;
  const tmpPy = `/tmp/vidsync_gtts_${uuidv4()}.py`;
  await fs.writeFile(tmpPy, pyCode);

  try {
    await execAsync(`"${python}" "${tmpPy}" "${tmpTxt}" "${audioPath}"`, {
      timeout: 60_000,
    });
  } finally {
    await fs.unlink(tmpPy).catch(() => {});
    await fs.unlink(tmpTxt).catch(() => {});
  }

  const durationSeconds = await getAudioDuration(audioPath);
  return {
    audioPath,
    audioUrl: `${BASE_URL}/uploads/audio/${filename}`,
    durationSeconds,
  };
}

/**
 * Get audio duration in seconds using ffprobe (installed with ffmpeg via Homebrew).
 */
async function getAudioDuration(filePath) {
  try {
    const { stdout } = await execAsync(
      `ffprobe -v quiet -show_entries format=duration -of csv=p=0 "${filePath}"`,
      { timeout: 10_000 },
    );
    return parseFloat(stdout.trim()) || 0;
  } catch {
    return 0;
  }
}

/**
 * Return voice list for a given language (no external call needed).
 */
function listVoices(language) {
  return language ? VOICES[language] || [] : Object.values(VOICES).flat();
}

module.exports = {
  generateVoiceover,
  generateVoiceoverGTTS,
  listVoices,
  VOICES,
};
