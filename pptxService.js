const { exec } = require("child_process");
const path = require("path");
const fs = require("fs").promises;
const { existsSync, mkdirSync } = require("fs");
const { v4: uuidv4 } = require("uuid");
const util = require("util");

const execAsync = util.promisify(exec);

const SLIDES_DIR = process.env.SLIDES_DIR || "./uploads/slides";
const BASE_URL = process.env.BASE_URL || "http://localhost:5001";

/**
 * On macOS, LibreOffice is installed as an .app bundle via Homebrew:
 *   brew install --cask libreoffice
 *
 * The binary is at:
 *   /Applications/LibreOffice.app/Contents/MacOS/soffice
 *
 * We try that path first, then fall back to the env var or plain `soffice`.
 */
function getLibreOfficePath() {
  if (process.env.LIBREOFFICE_PATH) return process.env.LIBREOFFICE_PATH;
  const macPath = "/Applications/LibreOffice.app/Contents/MacOS/soffice";
  if (existsSync(macPath)) return macPath;
  return "soffice"; // fallback: assumes it's in PATH
}

/**
 * Convert an uploaded .pptx file into individual PNG images.
 * Pipeline: PPTX → PDF (LibreOffice) → PNG per page (ffmpeg)
 *
 * @param {string} pptxPath  - absolute path to the uploaded .pptx
 * @param {number} projectId
 * @returns {Promise<Array<{index, imagePath, imageUrl}>>}
 */
async function extractSlides(pptxPath, projectId) {
  const outDir = path.join(SLIDES_DIR, String(projectId));
  const libreoffice = getLibreOfficePath();

  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

  // Step 1: LibreOffice → PDF
  await execAsync(
    `"${libreoffice}" --headless --convert-to pdf --outdir "${outDir}" "${pptxPath}"`,
    { timeout: 120_000 },
  );

  const pdfName = path.basename(pptxPath, path.extname(pptxPath)) + ".pdf";
  const pdfPath = path.join(outDir, pdfName);

  if (!existsSync(pdfPath)) {
    throw new Error(
      `LibreOffice failed to produce a PDF. Check that LibreOffice is installed:\n  brew install --cask libreoffice`,
    );
  }

  // Step 2: ffmpeg PDF → PNG (1920×1080, white letterbox)
  // On macOS ffmpeg is installed via: brew install ffmpeg
  await execAsync(
    `ffmpeg -i "${pdfPath}" ` +
      `-vf "scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:white" ` +
      `-compression_algo raw -pix_fmt rgb24 "${outDir}/slide_%03d.png" -y`,
    { timeout: 180_000 },
  );

  const files = await fs.readdir(outDir);
  const pngFiles = files
    .filter((f) => f.startsWith("slide_") && f.endsWith(".png"))
    .sort();

  const slides = pngFiles.map((filename, index) => ({
    index,
    imagePath: path.join(outDir, filename),
    imageUrl: `${BASE_URL}/uploads/slides/${projectId}/${filename}`,
  }));

  await fs.unlink(pdfPath).catch(() => {});

  return slides;
}

/**
 * Extract speaker notes from PPTX using python-pptx.
 * On macOS: pip3 install python-pptx  (uses Homebrew Python at /usr/local/bin/python3
 * or /opt/homebrew/bin/python3 on Apple Silicon)
 */
async function extractNotes(pptxPath) {
  const pythonScript = `
import sys, json
try:
    from pptx import Presentation
    prs = Presentation(sys.argv[1])
    notes = []
    for slide in prs.slides:
        tf = slide.notes_slide.notes_text_frame if slide.has_notes_slide else None
        notes.append(tf.text.strip() if tf else '')
    print(json.dumps(notes))
except Exception as e:
    print(json.dumps([]))
`;

  // macOS temp dir is /var/folders/... but /tmp is a symlink that always works
  const tmpScript = `/tmp/extract_notes_${uuidv4()}.py`;
  await fs.writeFile(tmpScript, pythonScript);

  try {
    // Try Homebrew Python locations (Apple Silicon: /opt/homebrew, Intel: /usr/local)
    let python = "python3";
    for (const p of ["/opt/homebrew/bin/python3", "/usr/local/bin/python3"]) {
      if (existsSync(p)) {
        python = p;
        break;
      }
    }
    const { stdout } = await execAsync(
      `"${python}" "${tmpScript}" "${pptxPath}"`,
      { timeout: 30_000 },
    );
    return JSON.parse(stdout.trim()) || [];
  } catch {
    return [];
  } finally {
    await fs.unlink(tmpScript).catch(() => {});
  }
}

module.exports = { extractSlides, extractNotes };
