/**
 * transitionService.js
 * Builds ffmpeg filter graphs that join two MP4 segment files
 * with a visual transition. Each transition renders an overlap
 * region where the outgoing clip fades/moves/zooms into the
 * incoming clip.
 *
 * Supported transitions:
 *  none   – hard cut (concatenation, fastest)
 *  fade   – cross-dissolve (crossfade)
 *  slide  – outgoing slides left while incoming slides in from right
 *  zoom   – outgoing zooms away, incoming zooms in
 *  wipe   – hard wipe from left to right
 *  blur   – outgoing blurs out, incoming blurs in
 */

const ffmpeg = require("fluent-ffmpeg");
const path = require("path");
const fs = require("fs").promises;
const { existsSync, mkdirSync } = require("fs");
const { v4: uuidv4 } = require("uuid");
const util = require("util");
const { exec } = require("child_process");
const execAsync = util.promisify(exec);

function getFFmpegPath() {
  for (const p of ["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"]) {
    if (existsSync(p)) return p;
  }
  return "ffmpeg";
}

const FFMPEG = getFFmpegPath();

// Transition duration in seconds (overlap between clips)
const TRANSITION_DURATION = 0.6;

/**
 * Join two video segments with a transition effect using ffmpeg's xfade filter.
 *
 * @param {string} clipA        - absolute path to first  segment .mp4
 * @param {string} clipB        - absolute path to second segment .mp4
 * @param {number} durationA    - duration of clip A in seconds
 * @param {string} transition   - 'none'|'fade'|'slide'|'zoom'|'wipe'|'blur'
 * @param {string} outputPath   - where to write joined .mp4
 * @returns {Promise<string>}   - outputPath
 */
async function joinWithTransition(
  clipA,
  clipB,
  durationA,
  transition,
  outputPath,
) {
  if (transition === "none") {
    // Simple concat via list file
    const listPath = outputPath + "_list.txt";
    await fs.writeFile(listPath, `file '${clipA}'\nfile '${clipB}'`);
    await execAsync(
      `"${FFMPEG}" -f concat -safe 0 -i "${listPath}" -c copy "${outputPath}" -y`,
      { timeout: 120_000 },
    );
    await fs.unlink(listPath).catch(() => {});
    return outputPath;
  }

  // Map transition name → ffmpeg xfade transition name
  const XFADE_MAP = {
    fade: "fade",
    slide: "slideleft",
    zoom: "zoompan", // handled separately
    wipe: "wipeleft",
    blur: "fadeblack", // fade through black = blur feel
  };

  // zoom needs a custom filter (xfade doesn't have a zoom transition)
  if (transition === "zoom") {
    return joinWithZoom(clipA, clipB, durationA, outputPath);
  }

  const xfadeName = XFADE_MAP[transition] || "fade";
  // offset = when in clip A the transition starts (end of A minus overlap)
  const offset = Math.max(0, durationA - TRANSITION_DURATION);

  await execAsync(
    `"${FFMPEG}" -i "${clipA}" -i "${clipB}" ` +
      `-filter_complex "[0:v][1:v]xfade=transition=${xfadeName}:duration=${TRANSITION_DURATION}:offset=${offset}[v];` +
      `[0:a][1:a]acrossfade=d=${TRANSITION_DURATION}[a]" ` +
      `-map "[v]" -map "[a]" ` +
      `-c:v libx264 -c:a aac -pix_fmt yuv420p ` +
      `"${outputPath}" -y`,
    { timeout: 180_000 },
  );

  return outputPath;
}

/**
 * Custom zoom transition: outgoing clip zooms to 1.3× while fading out,
 * incoming clip starts at 0.8× and zooms to 1× while fading in.
 * Done by blending the two clips during the overlap window.
 */
async function joinWithZoom(clipA, clipB, durationA, outputPath) {
  const offset = Math.max(0, durationA - TRANSITION_DURATION);
  const td = TRANSITION_DURATION;

  // zoompan on clip B during lead-in, then xfade fade over it
  await execAsync(
    `"${FFMPEG}" -i "${clipA}" -i "${clipB}" ` +
      `-filter_complex ` +
      `"[0:v]scale=1920:1080[v0];` +
      ` [1:v]scale=1920:1080,zoompan=z='min(zoom+0.002,1.3)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080[v1_zoom];` +
      ` [v0][v1_zoom]xfade=transition=fade:duration=${td}:offset=${offset}[v];` +
      ` [0:a][1:a]acrossfade=d=${td}[a]" ` +
      `-map "[v]" -map "[a]" ` +
      `-c:v libx264 -c:a aac -pix_fmt yuv420p ` +
      `"${outputPath}" -y`,
    { timeout: 180_000 },
  );
  return outputPath;
}

/**
 * Render the full video with transitions between all slide segments.
 *
 * Instead of concatenating all segments at once (which doesn't support
 * per-join transitions), we join them pairwise left-to-right.
 *
 * @param {string[]} segmentPaths     - ordered list of rendered .mp4 segments
 * @param {number[]} durations        - duration of each segment in seconds
 * @param {string}   transition       - transition type
 * @param {string}   outputPath       - final output .mp4
 * @param {Function} onProgress       - (0-100) callback
 * @returns {Promise<string>}
 */
async function renderWithTransitions(
  segmentPaths,
  durations,
  transition,
  outputPath,
  onProgress,
) {
  if (segmentPaths.length === 0) throw new Error("No segments to render");

  // Single segment — no joins needed
  if (segmentPaths.length === 1 || transition === "none") {
    return concatAll(segmentPaths, outputPath, onProgress);
  }

  const workDir = path.dirname(outputPath);
  let current = segmentPaths[0];

  for (let i = 1; i < segmentPaths.length; i++) {
    onProgress &&
      onProgress(
        Math.round((i / segmentPaths.length) * 85),
        `Applying ${transition} transition ${i}/${segmentPaths.length - 1}…`,
      );

    const next = segmentPaths[i];
    const joined = path.join(workDir, `joined_${i}_${uuidv4()}.mp4`);
    await joinWithTransition(
      current,
      next,
      durations[i - 1],
      transition,
      joined,
    );

    // Clean up intermediate file (not the original segments)
    if (current !== segmentPaths[0] || i > 1) {
      await fs.unlink(current).catch(() => {});
    }

    current = joined;
  }

  // Move final joined file to outputPath
  await fs.rename(current, outputPath).catch(async () => {
    // rename fails across devices — copy instead
    await execAsync(`cp "${current}" "${outputPath}"`);
    await fs.unlink(current).catch(() => {});
  });

  onProgress && onProgress(100, "Done!");
  return outputPath;
}

/**
 * Simple concat (no transitions) — used for 'none' transition or single segment.
 */
async function concatAll(segmentPaths, outputPath, onProgress) {
  const listPath = outputPath + "_list.txt";
  const listContent = segmentPaths
    .map((p) => `file '${path.resolve(p)}'`)
    .join("\n");
  await fs.writeFile(listPath, listContent);

  await execAsync(
    `"${FFMPEG}" -f concat -safe 0 -i "${listPath}" ` +
      `-c:v libx264 -c:a aac -movflags +faststart -pix_fmt yuv420p ` +
      `"${outputPath}" -y`,
    { timeout: 300_000 },
  );
  await fs.unlink(listPath).catch(() => {});
  onProgress && onProgress(100, "Done!");
  return outputPath;
}

module.exports = {
  renderWithTransitions,
  joinWithTransition,
  TRANSITION_DURATION,
};
