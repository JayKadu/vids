const ffmpeg = require("fluent-ffmpeg");
const path = require("path");
const fs = require("fs").promises;
const { existsSync, mkdirSync } = require("fs");
const { v4: uuidv4 } = require("uuid");

const VIDEOS_DIR = process.env.VIDEOS_DIR || "./uploads/videos";
const BASE_URL = process.env.BASE_URL || "http://localhost:5001";

/**
 * Resolve ffmpeg binary path on macOS.
 * Homebrew installs it at:
 *   Apple Silicon : /opt/homebrew/bin/ffmpeg
 *   Intel Mac     : /usr/local/bin/ffmpeg
 */
function getFFmpegPath() {
  if (process.env.FFMPEG_PATH && existsSync(process.env.FFMPEG_PATH)) {
    return process.env.FFMPEG_PATH;
  }
  for (const p of ["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"]) {
    if (existsSync(p)) return p;
  }
  return "ffmpeg"; // fall back to PATH
}

function getFFprobePath() {
  if (process.env.FFPROBE_PATH && existsSync(process.env.FFPROBE_PATH)) {
    return process.env.FFPROBE_PATH;
  }
  for (const p of ["/opt/homebrew/bin/ffprobe", "/usr/local/bin/ffprobe"]) {
    if (existsSync(p)) return p;
  }
  return "ffprobe";
}

// Set ffmpeg/ffprobe paths when module loads
ffmpeg.setFfmpegPath(getFFmpegPath());
ffmpeg.setFfprobePath(getFFprobePath());

/**
 * Render one slide segment: static image + audio → MP4.
 *
 * @param {string} imagePath      - absolute path to slide PNG
 * @param {string} audioPath      - absolute path to voiceover MP3
 * @param {number} durationSeconds
 * @param {string} outputPath     - where to write the segment MP4
 * @returns {Promise<string>}     - resolves with outputPath
 */
function renderSlideSegment(imagePath, audioPath, durationSeconds, outputPath) {
  return new Promise((resolve, reject) => {
    ffmpeg()
      .input(imagePath)
      .inputOptions(["-loop 1", `-t ${durationSeconds}`])
      .input(audioPath)
      .outputOptions([
        "-c:v libx264",
        "-tune stillimage",
        "-c:a aac",
        "-b:a 192k",
        "-pix_fmt yuv420p",
        "-shortest",
        `-t ${durationSeconds}`,
        "-r 24",
        "-vf scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:black",
      ])
      .output(outputPath)
      .on("end", () => resolve(outputPath))
      .on("error", (err) =>
        reject(new Error(`ffmpeg segment error: ${err.message}`)),
      )
      .run();
  });
}

/**
 * Concatenate multiple MP4 segment files into one final video.
 *
 * @param {string[]} segmentPaths - ordered list of segment MP4 paths
 * @param {string}   outputPath   - final output MP4 path
 * @param {Function} onProgress   - called with 0–100
 * @returns {Promise<string>}
 */
function concatenateSegments(segmentPaths, outputPath, onProgress) {
  return new Promise((resolve, reject) => {
    // ffmpeg concat demuxer needs a text list file
    const listContent = segmentPaths.map((p) => `file '${p}'`).join("\n");
    const listPath = outputPath.replace(".mp4", "_list.txt");
    require("fs").writeFileSync(listPath, listContent, "utf8");

    ffmpeg()
      .input(listPath)
      .inputOptions(["-f concat", "-safe 0"])
      .outputOptions([
        "-c:v libx264",
        "-c:a aac",
        "-movflags +faststart", // web-optimised: moov atom at front
        "-pix_fmt yuv420p",
      ])
      .output(outputPath)
      .on("progress", (info) => {
        if (onProgress && info.percent) onProgress(Math.round(info.percent));
      })
      .on("end", async () => {
        await fs.unlink(listPath).catch(() => {});
        resolve(outputPath);
      })
      .on("error", (err) =>
        reject(new Error(`ffmpeg concat error: ${err.message}`)),
      )
      .run();
  });
}

/**
 * Full render pipeline.
 *
 * @param {object}   opts
 * @param {number}   opts.projectId
 * @param {string}   opts.language
 * @param {Array}    opts.slides         - [{ imagePath, audioPath, durationSeconds }]
 * @param {Function} opts.onProgress     - (percent, message) => void
 * @returns {Promise<{videoUrl, videoPath, fileSizeMb, durationSeconds}>}
 */
async function renderVideo({ projectId, language, slides, onProgress }) {
  if (!existsSync(VIDEOS_DIR)) mkdirSync(VIDEOS_DIR, { recursive: true });

  // macOS-safe temp dir inside uploads/videos
  const workDir = path.join(
    VIDEOS_DIR,
    `tmp_${projectId}_${language}_${uuidv4()}`,
  );
  mkdirSync(workDir, { recursive: true });

  const segmentPaths = [];

  for (let i = 0; i < slides.length; i++) {
    const { imagePath, audioPath, durationSeconds } = slides[i];
    const segPath = path.join(
      workDir,
      `segment_${String(i).padStart(3, "0")}.mp4`,
    );

    onProgress &&
      onProgress(
        Math.round((i / slides.length) * 70),
        `Rendering slide ${i + 1} of ${slides.length}…`,
      );

    await renderSlideSegment(imagePath, audioPath, durationSeconds, segPath);
    segmentPaths.push(segPath);
  }

  onProgress && onProgress(75, "Combining slides into final video…");

  const filename = `video_${projectId}_${language}_${uuidv4()}.mp4`;
  const videoPath = path.join(VIDEOS_DIR, filename);

  await concatenateSegments(segmentPaths, videoPath, (pct) => {
    onProgress &&
      onProgress(75 + Math.round(pct * 0.2), "Encoding final video…");
  });

  onProgress && onProgress(98, "Finalising…");

  const stat = await fs.stat(videoPath);
  const fileSizeMb = +(stat.size / (1024 * 1024)).toFixed(2);
  const durationSeconds = slides.reduce((sum, s) => sum + s.durationSeconds, 0);

  // Clean up temp segment files
  for (const p of segmentPaths) await fs.unlink(p).catch(() => {});
  await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});

  onProgress && onProgress(100, "Done!");

  return {
    videoPath,
    videoUrl: `${BASE_URL}/uploads/videos/${filename}`,
    fileSizeMb,
    durationSeconds,
  };
}

module.exports = { renderVideo, renderSlideSegment, concatenateSegments };
