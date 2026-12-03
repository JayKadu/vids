const ffmpeg = require("fluent-ffmpeg");
const path = require("path");
const fs = require("fs").promises;
const { existsSync, mkdirSync, writeFileSync } = require("fs");
const { v4: uuidv4 } = require("uuid");
const { renderCaptionImage } = require("./captionService");

const VIDEOS_DIR = path.resolve(process.env.VIDEOS_DIR || "./uploads/videos");
const BASE_URL = process.env.BASE_URL || "http://localhost:5001";

function getFFmpegPath() {
  if (process.env.FFMPEG_PATH && existsSync(process.env.FFMPEG_PATH))
    return process.env.FFMPEG_PATH;
  for (const p of ["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"]) {
    if (existsSync(p)) return p;
  }
  return "ffmpeg";
}

function getFFprobePath() {
  for (const p of ["/opt/homebrew/bin/ffprobe", "/usr/local/bin/ffprobe"]) {
    if (existsSync(p)) return p;
  }
  return "ffprobe";
}

const FFMPEG_BIN = getFFmpegPath();
const FFPROBE_BIN = getFFprobePath();

ffmpeg.setFfmpegPath(FFMPEG_BIN);
ffmpeg.setFfprobePath(FFPROBE_BIN);

/**
 * Convert a URL or relative path → absolute filesystem path.
 */
function toAbsPath(urlOrPath) {
  if (!urlOrPath) return null;
  if (urlOrPath.startsWith("http://") || urlOrPath.startsWith("https://")) {
    const url = new URL(urlOrPath);
    return path.resolve("." + url.pathname);
  }
  return path.resolve(urlOrPath);
}

const CANVAS_W = 1920;
const CANVAS_H = 1080;

// Selectable export resolutions. Slide images/overlays are always
// letterboxed/pillarboxed to fit (never cropped) whatever target is picked.
const RESOLUTIONS = {
  "16:9": { width: 1920, height: 1080 }, // Landscape — YouTube, standard
  "9:16": { width: 1080, height: 1920 }, // Vertical — Reels/Shorts/Stories
  "1:1": { width: 1080, height: 1080 }, // Square — Instagram feed
};

function resolveCanvasSize(resolution) {
  return RESOLUTIONS[resolution] || RESOLUTIONS["16:9"];
}

/**
 * Render ONE slide segment with one or more photo overlays composited on
 * top, using a raw ffmpeg filter_complex (fluent-ffmpeg doesn't cleanly
 * support building this kind of multi-input filter graph). Overlays are
 * chained in order, each stretched to exactly fill its own box (no
 * aspect-ratio preservation) — matching the editor preview, where dragging
 * a resize handle stretches the photo rather than letterboxing it.
 */
async function renderSlideSegmentWithOverlay(
  imagePath,
  audioPath,
  durationSeconds,
  outputPath,
  overlays,
  canvasW = CANVAS_W,
  canvasH = CANVAS_H,
) {
  const { exec } = require("child_process");
  const util = require("util");
  const execAsync = util.promisify(exec);

  console.log(
    `  [segment+overlay] image=${imagePath} overlays=${overlays.length} audio=${audioPath} dur=${durationSeconds}s → ${outputPath} (${canvasW}x${canvasH})`,
  );

  const inputArgs = [`-loop 1 -i "${imagePath}"`];
  overlays.forEach((o) => inputArgs.push(`-loop 1 -i "${o.path}"`));
  const audioInputIndex = overlays.length + 1;
  inputArgs.push(`-i "${audioPath}"`);

  const filterParts = [
    `[0:v]scale=${canvasW}:${canvasH}:force_original_aspect_ratio=decrease,` +
      `pad=${canvasW}:${canvasH}:(ow-iw)/2:(oh-ih)/2:black[base0]`,
  ];

  let lastLabel = "base0";
  overlays.forEach((o, i) => {
    const ox = Math.round(clamp01(o.x) * canvasW);
    const oy = Math.round(clamp01(o.y) * canvasH);
    const ow = Math.max(2, Math.round(clamp01(o.width) * canvasW));
    const oh = Math.max(2, Math.round(clamp01(o.height) * canvasH));
    const opacity = clamp01(o.opacity ?? 1);
    const isLast = i === overlays.length - 1;
    const outLabel = isLast ? "outv" : `base${i + 1}`;

    filterParts.push(
      `[${i + 1}:v]format=rgba,scale=${ow}:${oh},colorchannelmixer=aa=${opacity}[ovl${i}]`,
    );
    filterParts.push(
      `[${lastLabel}][ovl${i}]overlay=${ox}:${oy}:format=auto${isLast ? ",fps=24" : ""}[${outLabel}]`,
    );
    lastLabel = outLabel;
  });

  const filter = filterParts.join(";");

  const cmd =
    `"${FFMPEG_BIN}" ${inputArgs.join(" ")} ` +
    `-filter_complex "${filter}" -map "[outv]" -map ${audioInputIndex}:a ` +
    `-t ${durationSeconds} -c:v libx264 -preset fast -tune stillimage ` +
    `-c:a aac -b:a 128k -ar 44100 -ac 2 -pix_fmt yuv420p -shortest ` +
    `-avoid_negative_ts make_zero "${outputPath}" -y`;

  try {
    await execAsync(cmd, { timeout: 120_000, maxBuffer: 10 * 1024 * 1024 });
  } catch (err) {
    throw new Error(`Segment render failed: ${err.message}`);
  }

  console.log(`  [segment] ✓ ${path.basename(outputPath)}`);
  return outputPath;
}

function clamp01(n) {
  return Math.min(1, Math.max(0, n));
}

/**
 * Render ONE slide segment: static image + audio → MP4.
 * Each segment is self-contained and can be inspected independently.
 *
 * @param {Array} [overlays] — optional array of {path, x, y, width, height, opacity}
 * @param {number} [canvasW] — output width  (default 1920)
 * @param {number} [canvasH] — output height (default 1080)
 */
function renderSlideSegment(
  imagePath,
  audioPath,
  durationSeconds,
  outputPath,
  overlays,
  canvasW = CANVAS_W,
  canvasH = CANVAS_H,
) {
  if (overlays && overlays.length > 0) {
    return renderSlideSegmentWithOverlay(
      imagePath,
      audioPath,
      durationSeconds,
      outputPath,
      overlays,
      canvasW,
      canvasH,
    );
  }

  return new Promise((resolve, reject) => {
    const dur = Math.max(1, Math.ceil(durationSeconds + 0.5)); // add small buffer

    console.log(
      `  [segment] image=${imagePath} audio=${audioPath} dur=${durationSeconds}s → ${outputPath} (${canvasW}x${canvasH})`,
    );

    ffmpeg()
      .input(imagePath)
      .inputOptions(["-loop 1"])
      .input(audioPath)
      .outputOptions([
        `-t ${durationSeconds}`, // duration from audio
        "-c:v libx264",
        "-preset fast",
        "-tune stillimage",
        "-c:a aac",
        "-b:a 128k",
        "-ar 44100", // fixed sample rate avoids concat issues
        "-ac 2", // stereo
        "-pix_fmt yuv420p",
        `-vf scale=${canvasW}:${canvasH}:force_original_aspect_ratio=decrease,pad=${canvasW}:${canvasH}:(ow-iw)/2:(oh-ih)/2:black,fps=24`,
        "-shortest",
        "-avoid_negative_ts make_zero",
      ])
      .output(outputPath)
      .on("start", (cmd) => console.log(`  [ffmpeg] ${cmd.slice(0, 120)}…`))
      .on("end", () => {
        console.log(`  [segment] ✓ ${path.basename(outputPath)}`);
        resolve(outputPath);
      })
      .on("error", (err) => {
        console.error(`  [segment] ✗ ${err.message}`);
        reject(new Error(`Segment render failed: ${err.message}`));
      })
      .run();
  });
}

/**
 * Apply xfade transition between two segment files.
 * Returns path to joined output file.
 */
async function applyTransition(segA, segB, durationA, transition, outputPath) {
  const { exec } = require("child_process");
  const util = require("util");
  const execAsync = util.promisify(exec);

  if (transition === "none") {
    // Simple re-encode concat of two files
    const listFile = outputPath + ".txt";
    writeFileSync(listFile, `file '${segA}'\nfile '${segB}'`);
    await execAsync(
      `"${FFMPEG_BIN}" -f concat -safe 0 -i "${listFile}" ` +
        `-c:v libx264 -preset fast -c:a aac -ar 44100 -ac 2 -pix_fmt yuv420p ` +
        `"${outputPath}" -y`,
      { timeout: 120_000 },
    );
    await fs.unlink(listFile).catch(() => {});
    return outputPath;
  }

  const XFADE = {
    fade: "fade",
    slide: "slideleft",
    wipe: "wipeleft",
    blur: "fadeblack",
    zoom: "fade", // fallback to fade for zoom
  };

  const xfadeName = XFADE[transition] || "fade";
  const td = 0.5; // transition duration seconds
  const offset = Math.max(0.1, durationA - td);

  await execAsync(
    `"${FFMPEG_BIN}" -i "${segA}" -i "${segB}" ` +
      `-filter_complex ` +
      `"[0:v][1:v]xfade=transition=${xfadeName}:duration=${td}:offset=${offset}[v];` +
      `[0:a][1:a]acrossfade=d=${td}[a]" ` +
      `-map "[v]" -map "[a]" ` +
      `-c:v libx264 -preset fast -c:a aac -ar 44100 -ac 2 -pix_fmt yuv420p ` +
      `"${outputPath}" -y`,
    { timeout: 120_000 },
  );

  return outputPath;
}

/**
 * Concatenate all segments into one final video using ffmpeg concat demuxer.
 * This is the RELIABLE method — no transitions, just clean cuts.
 * Used when transition = 'none' for multiple segments.
 */
async function concatSegments(segmentPaths, outputPath, onProgress) {
  const { exec } = require("child_process");
  const util = require("util");
  const execAsync = util.promisify(exec);

  const listPath = outputPath.replace(".mp4", "_concat.txt");
  const lines = segmentPaths.map((p) => `file '${path.resolve(p)}'`).join("\n");
  writeFileSync(listPath, lines, "utf8");

  console.log(
    `[concat] Joining ${segmentPaths.length} segments → ${outputPath}`,
  );
  console.log(`[concat] List:\n${lines}`);

  await execAsync(
    `"${FFMPEG_BIN}" -f concat -safe 0 -i "${listPath}" ` +
      `-c:v libx264 -preset fast ` +
      `-c:a aac -ar 44100 -ac 2 ` +
      `-movflags +faststart ` +
      `-pix_fmt yuv420p ` +
      `"${outputPath}" -y`,
    { timeout: 600_000, maxBuffer: 10 * 1024 * 1024 },
  );

  await fs.unlink(listPath).catch(() => {});
  console.log(`[concat] ✓ Final video: ${outputPath}`);
  return outputPath;
}

/**
 * Join segments with transitions (pairwise left fold).
 */
async function concatWithTransitions(
  segmentPaths,
  durations,
  transition,
  outputPath,
  onProgress,
) {
  if (segmentPaths.length === 1) {
    await fs.copyFile(segmentPaths[0], outputPath);
    return outputPath;
  }

  const workDir = path.dirname(outputPath);
  const tmpFiles = [];
  let current = segmentPaths[0];
  let currentDur = durations[0];

  for (let i = 1; i < segmentPaths.length; i++) {
    onProgress &&
      onProgress(
        65 + Math.round((i / segmentPaths.length) * 30),
        `Applying transition ${i}/${segmentPaths.length - 1}…`,
      );

    const next = segmentPaths[i];
    const joined = path.join(workDir, `_joined_${i}_${uuidv4()}.mp4`);
    tmpFiles.push(joined);

    await applyTransition(current, next, currentDur, transition, joined);

    // Don't delete the original segments — only delete intermediate joined files
    if (i > 1) {
      const prev = tmpFiles[tmpFiles.length - 2];
      await fs.unlink(prev).catch(() => {});
    }

    current = joined;
    currentDur = currentDur + durations[i] - 0.5; // approximate
  }

  await fs.rename(current, outputPath).catch(async () => {
    await fs.copyFile(current, outputPath);
    await fs.unlink(current).catch(() => {});
  });

  return outputPath;
}

/**
 * Mix a looped/trimmed background music track under the video's existing
 * narration audio. Re-encodes audio only — the video stream is copied
 * untouched, so this pass is fast regardless of video length.
 */
async function mixBackgroundMusic(videoPath, musicPath, volume, outputPath) {
  const { exec } = require("child_process");
  const util = require("util");
  const execAsync = util.promisify(exec);

  const vol = Math.min(1, Math.max(0, volume ?? 0.15));

  const cmd =
    `"${FFMPEG_BIN}" -i "${videoPath}" -stream_loop -1 -i "${musicPath}" ` +
    `-filter_complex "[1:a]volume=${vol}[music];[0:a][music]amix=inputs=2:duration=first:dropout_transition=0[aout]" ` +
    `-map 0:v -map "[aout]" -c:v copy -c:a aac -b:a 128k -shortest "${outputPath}" -y`;

  try {
    await execAsync(cmd, { timeout: 300_000, maxBuffer: 10 * 1024 * 1024 });
  } catch (err) {
    throw new Error(`Music mix failed: ${err.message}`);
  }

  return outputPath;
}

/**
 * Main render pipeline.
 *
 * @param {object}   opts
 * @param {number}   opts.projectId
 * @param {string}   opts.language
 * @param {Array}    opts.slides          [{imagePath, audioPath, durationSeconds, overlays?, captionText?}]
 *   overlays (optional): [{path, x, y, width, height, opacity}] — x/y/width/height
 *   are fractions (0–1) of the render canvas. A slide may have any number of
 *   overlays; they're composited in array order.
 *   captionText (optional): narration text to burn in as a caption band
 *   along the bottom, when opts.captions is true.
 * @param {string}   opts.transition      'none'|'fade'|'slide'|'wipe'|'blur'|'zoom'
 * @param {string}   opts.resolution      '16:9'|'9:16'|'1:1' (default '16:9')
 * @param {boolean}  opts.captions        burn each slide's captionText in (default false)
 * @param {string}   [opts.musicPath]     background music file to mix in under the narration
 * @param {number}   [opts.musicVolume]   0–1, default 0.15 — music stays quiet under narration
 * @param {Function} opts.onProgress      (percent, message) => void
 */
async function renderVideo({
  projectId,
  language,
  slides,
  transition = "none",
  resolution = "16:9",
  captions = false,
  musicPath = null,
  musicVolume = 0.15,
  onProgress,
}) {
  if (!existsSync(VIDEOS_DIR)) mkdirSync(VIDEOS_DIR, { recursive: true });

  const { width: canvasW, height: canvasH } = resolveCanvasSize(resolution);

  const workDir = path.join(
    VIDEOS_DIR,
    `work_${projectId}_${language}_${uuidv4()}`,
  );
  mkdirSync(workDir, { recursive: true });

  console.log(
    `\n[renderVideo] Starting: ${slides.length} slides, transition=${transition}, resolution=${resolution} (${canvasW}x${canvasH}), captions=${captions}`,
  );

  // ── Step 1: Render each slide to its own segment ─────────────────────────
  const segmentPaths = [];
  const durations = [];

  for (let i = 0; i < slides.length; i++) {
    const { imagePath, audioPath, durationSeconds, overlays, captionText } =
      slides[i];

    const absImage = toAbsPath(imagePath);
    const absAudio = toAbsPath(audioPath);

    if (!existsSync(absImage)) throw new Error(`Image not found: ${absImage}`);
    if (!existsSync(absAudio)) throw new Error(`Audio not found: ${absAudio}`);

    const absOverlays = (overlays || [])
      .map((o) => ({ ...o, path: toAbsPath(o.path) }))
      .filter((o) => {
        const ok = existsSync(o.path);
        if (!ok) console.warn(`  [overlay] not found, skipping: ${o.path}`);
        return ok;
      });

    // Captions are composited as a generated image via the same overlay
    // pipeline as photos — this build's ffmpeg has no libass/freetype, so
    // drawtext/subtitles filters aren't an option.
    if (captions && captionText && captionText.trim()) {
      const captionPath = path.join(
        workDir,
        `caption_${String(i).padStart(3, "0")}.png`,
      );
      const { bandHeight } = await renderCaptionImage({
        text: captionText.trim(),
        canvasWidth: canvasW,
        canvasHeight: canvasH,
        outputPath: captionPath,
      });
      const heightFrac = bandHeight / canvasH;
      const yFrac = Math.max(0, 1 - heightFrac - 0.03);
      absOverlays.push({
        path: captionPath,
        x: 0,
        y: yFrac,
        width: 1,
        height: heightFrac,
        opacity: 1,
      });
    }

    const segPath = path.join(workDir, `seg_${String(i).padStart(3, "0")}.mp4`);

    onProgress &&
      onProgress(
        Math.round((i / slides.length) * 60),
        `Rendering slide ${i + 1} of ${slides.length}…`,
      );

    await renderSlideSegment(
      absImage,
      absAudio,
      durationSeconds,
      segPath,
      absOverlays,
      canvasW,
      canvasH,
    );

    // Verify the segment was actually created and has content
    if (!existsSync(segPath))
      throw new Error(`Segment ${i + 1} was not created`);
    const segStat = await fs.stat(segPath);
    if (segStat.size < 1000)
      throw new Error(
        `Segment ${i + 1} is too small (${segStat.size} bytes) — render failed`,
      );

    segmentPaths.push(segPath);
    durations.push(durationSeconds);
  }

  console.log(`[renderVideo] All ${segmentPaths.length} segments rendered`);

  // ── Step 2: Join segments ─────────────────────────────────────────────────
  onProgress && onProgress(62, `Joining ${slides.length} slides…`);

  const filename = `video_${projectId}_${language}_${uuidv4()}.mp4`;
  const videoPath = path.join(VIDEOS_DIR, filename);

  if (transition === "none" || segmentPaths.length === 1) {
    // Reliable concat — used for 'none' or single slide
    await concatSegments(segmentPaths, videoPath, onProgress);
  } else {
    // Transition-based pairwise join
    await concatWithTransitions(
      segmentPaths,
      durations,
      transition,
      videoPath,
      onProgress,
    );
  }

  // ── Step 3: Verify output ─────────────────────────────────────────────────
  if (!existsSync(videoPath)) throw new Error("Final video was not produced");
  let finalStat = await fs.stat(videoPath);
  if (finalStat.size < 10_000)
    throw new Error(`Final video is too small (${finalStat.size} bytes)`);

  // ── Step 3.5: Mix in background music, if provided ────────────────────────
  const absMusicPath = musicPath ? toAbsPath(musicPath) : null;
  if (absMusicPath && existsSync(absMusicPath)) {
    onProgress && onProgress(92, "Mixing background music…");
    const mixedPath = videoPath.replace(/\.mp4$/, "_mixed.mp4");
    await mixBackgroundMusic(videoPath, absMusicPath, musicVolume, mixedPath);
    await fs.unlink(videoPath).catch(() => {});
    await fs.rename(mixedPath, videoPath);
    finalStat = await fs.stat(videoPath);
  } else if (absMusicPath) {
    console.warn(`[renderVideo] music file not found, skipping: ${absMusicPath}`);
  }

  // ── Step 4: Cleanup work dir ──────────────────────────────────────────────
  for (const p of segmentPaths) await fs.unlink(p).catch(() => {});
  await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});

  const fileSizeMb = +(finalStat.size / (1024 * 1024)).toFixed(2);
  const durationSeconds = slides.reduce((s, sl) => s + sl.durationSeconds, 0);

  console.log(`[renderVideo] ✓ Done: ${filename} (${fileSizeMb} MB)`);
  onProgress && onProgress(100, "Done!");

  return {
    videoPath,
    videoUrl: `${BASE_URL}/uploads/videos/${filename}`,
    fileSizeMb,
    durationSeconds,
  };
}

module.exports = {
  renderVideo,
  renderSlideSegment,
  toAbsPath,
  CANVAS_W,
  CANVAS_H,
  RESOLUTIONS,
};
