const { exec } = require("child_process");
const path = require("path");
const fs = require("fs").promises;
const { existsSync, mkdirSync } = require("fs");
const { v4: uuidv4 } = require("uuid");
const util = require("util");
const execAsync = util.promisify(exec);

const SLIDES_DIR = process.env.SLIDES_DIR || "./uploads/slides";
const BASE_URL = process.env.BASE_URL || "http://localhost:5001";

function getLibreOfficePath() {
  if (process.env.LIBREOFFICE_PATH) return process.env.LIBREOFFICE_PATH;
  const mac = "/Applications/LibreOffice.app/Contents/MacOS/soffice";
  if (existsSync(mac)) return mac;
  return "soffice";
}

function getGhostscriptPath() {
  for (const p of ["/opt/homebrew/bin/gs", "/usr/local/bin/gs"]) {
    if (existsSync(p)) return p;
  }
  return "gs";
}

/**
 * Convert PPTX → PNG slides.
 *
 * Pipeline:
 *   1. LibreOffice: PPTX → PDF
 *   2. Ghostscript: PDF → one PNG per page
 *   3. Verify page count matches expected, delete any blank first page
 */
async function extractSlides(pptxPath, projectId) {
  // Slide images are served publicly from /uploads, so the folder name has a
  // random part — knowing a project id isn't enough to fetch its slides.
  const dirName = `${projectId}_${uuidv4()}`;
  const outDir = path.resolve(path.join(SLIDES_DIR, dirName));
  const libreoffice = getLibreOfficePath();
  const gs = getGhostscriptPath();

  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

  // ── Step 1: PPTX → PDF via LibreOffice ──────────────────────────────────
  console.log(`[extractSlides] Converting PPTX to PDF: ${pptxPath}`);
  await execAsync(
    `"${libreoffice}" --headless --convert-to pdf --outdir "${outDir}" "${pptxPath}"`,
    { timeout: 120_000 },
  );

  const pdfName = path.basename(pptxPath, path.extname(pptxPath)) + ".pdf";
  const pdfPath = path.join(outDir, pdfName);

  if (!existsSync(pdfPath)) {
    throw new Error(
      "LibreOffice failed to produce a PDF. Run: brew install --cask libreoffice",
    );
  }

  // Get page count from PDF so we can verify output
  const pageCount = await getPdfPageCount(pdfPath, gs);
  console.log(`[extractSlides] PDF has ${pageCount} pages`);

  // ── Step 2: PDF → PNG via Ghostscript ───────────────────────────────────
  // Use -dFirstPage and -dLastPage to render each page individually.
  // This avoids any off-by-one issues with batch output naming.
  console.log(`[extractSlides] Rendering ${pageCount} pages to PNG`);

  const pngFiles = [];

  for (let page = 1; page <= pageCount; page++) {
    const paddedIndex = String(page - 1).padStart(3, "0"); // 0-based: 000, 001, 002…
    const outFile = path.join(outDir, `slide_${paddedIndex}.png`);

    await execAsync(
      `"${gs}" -dBATCH -dNOPAUSE -dSAFER -dQUIET ` +
        `-sDEVICE=png16m -r150 ` +
        `-dFirstPage=${page} -dLastPage=${page} ` +
        `-dPDFFitPage -g1920x1080 ` +
        `-sOutputFile="${outFile}" ` +
        `"${pdfPath}"`,
      { timeout: 60_000 },
    );

    if (!existsSync(outFile)) {
      console.warn(`[extractSlides] Warning: page ${page} produced no output`);
      continue;
    }

    // Check file size — LibreOffice sometimes adds a blank page 1
    const stat = await fs.stat(outFile);
    if (stat.size < 5001 && page === 1 && pageCount > 1) {
      console.log(
        `[extractSlides] Page 1 looks blank (${stat.size} bytes) — skipping`,
      );
      await fs.unlink(outFile).catch(() => {});
      continue;
    }

    pngFiles.push(outFile);
  }

  // ── Step 3: Rename to fill any gaps (if blank page 1 was removed) ────────
  // Re-number so slide_000.png, slide_001.png etc. are always contiguous
  const finalSlides = [];
  for (let i = 0; i < pngFiles.length; i++) {
    const src = pngFiles[i];
    const dest = path.join(outDir, `slide_${String(i).padStart(3, "0")}.png`);
    if (src !== dest) {
      await fs.rename(src, dest).catch(async () => {
        await execAsync(`cp "${src}" "${dest}"`);
        await fs.unlink(src).catch(() => {});
      });
    }
    finalSlides.push({
      index: i,
      imagePath: dest,
      imageUrl: `${BASE_URL}/uploads/slides/${dirName}/slide_${String(i).padStart(3, "0")}.png`,
    });
  }

  // Cleanup PDF
  await fs.unlink(pdfPath).catch(() => {});

  console.log(`[extractSlides] Done — ${finalSlides.length} slides extracted`);

  if (finalSlides.length === 0) {
    throw new Error("No slides were extracted. Check your PPTX file.");
  }

  return finalSlides;
}

/**
 * Get the number of pages in a PDF using Ghostscript.
 */
async function getPdfPageCount(pdfPath, gs) {
  try {
    const { stdout } = await execAsync(
      `"${gs}" -dBATCH -dNOPAUSE -dSAFER -dQUIET ` +
        `-sDEVICE=nullpage "${pdfPath}" 2>&1 | grep -c "Page "`,
      { timeout: 30_000 },
    );
    const count = parseInt(stdout.trim());
    if (count > 0) return count;
  } catch {
    /* fall through to pdfinfo method */
  }

  // Fallback: count pages using gs postscript
  try {
    const { stdout } = await execAsync(
      `"${gs}" -dBATCH -dNOPAUSE -dSAFER -dQUIET ` +
        `-sDEVICE=nullpage -c "(" -f "${pdfPath}" -c "GS_PDF_ProcSet /PagesCount get = quit"`,
      { timeout: 30_000 },
    );
    const count = parseInt(stdout.trim());
    if (count > 0) return count;
  } catch {
    /* fall through */
  }

  // Final fallback: render with batch output and count files produced
  // Use a tmp dir to count pages without the per-page loop
  const tmpDir = `/tmp/vidsync_count_${uuidv4()}`;
  mkdirSync(tmpDir, { recursive: true });
  try {
    await execAsync(
      `"${gs}" -dBATCH -dNOPAUSE -dSAFER -dQUIET ` +
        `-sDEVICE=png16m -r36 ` + // tiny resolution just for counting
        `-sOutputFile="${tmpDir}/p_%03d.png" ` +
        `"${pdfPath}"`,
      { timeout: 60_000 },
    );
    const files = (await fs.readdir(tmpDir)).filter((f) => f.endsWith(".png"));
    const count = files.length;
    return count || 1;
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Extract speaker notes from PPTX using python-pptx.
 */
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
except Exception as e:
    print(json.dumps([]))
`;
  const tmpPy = `/tmp/notes_${uuidv4()}.py`;
  await fs.writeFile(tmpPy, script);

  let python = "python3";
  for (const p of ["/opt/homebrew/bin/python3", "/usr/local/bin/python3"]) {
    if (existsSync(p)) {
      python = p;
      break;
    }
  }

  try {
    const { stdout } = await execAsync(`"${python}" "${tmpPy}" "${pptxPath}"`, {
      timeout: 30_000,
    });
    return JSON.parse(stdout.trim()) || [];
  } catch {
    return [];
  } finally {
    await fs.unlink(tmpPy).catch(() => {});
  }
}

/**
 * Delete a project's slide image folders, except `keepUrl`'s folder.
 * Matches both the current "<id>_<uuid>" layout and the legacy "<id>" one.
 */
async function removeSlideDirs(projectId, keepUrl = null) {
  const keep = keepUrl ? path.basename(path.dirname(new URL(keepUrl).pathname)) : null;
  const root = path.resolve(SLIDES_DIR);
  const entries = await fs.readdir(root).catch(() => []);
  const id = String(projectId);
  for (const name of entries) {
    if (name === keep) continue;
    if (name === id || name.startsWith(`${id}_`)) {
      await fs.rm(path.join(root, name), { recursive: true, force: true }).catch(() => {});
    }
  }
}

module.exports = { extractSlides, extractNotes, removeSlideDirs };
