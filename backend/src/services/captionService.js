const sharp = require("sharp");

function escapeXml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapText(text, maxCharsPerLine) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxCharsPerLine && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Renders a caption band (semi-transparent bar + centered white text) as a
 * standalone transparent PNG sized to sit along the bottom of a video
 * canvas — meant to be composited via the existing photo-overlay pipeline
 * rather than ffmpeg's drawtext/subtitles filters, which need libass/
 * freetype that aren't always present in a given ffmpeg build.
 *
 * @returns {{ outputPath: string, bandHeight: number }}
 */
async function renderCaptionImage({
  text,
  canvasWidth,
  canvasHeight,
  outputPath,
}) {
  const fontSize = Math.round(Math.max(20, Math.min(42, canvasHeight * 0.035)));
  const lineHeight = Math.round(fontSize * 1.35);
  const paddingV = Math.round(fontSize * 0.6);
  const maxCharsPerLine = Math.max(
    10,
    Math.floor((canvasWidth * 0.86) / (fontSize * 0.55)),
  );

  const lines = wrapText(text, maxCharsPerLine).slice(0, 4); // cap at 4 lines
  const bandHeight = paddingV * 2 + lines.length * lineHeight;
  const strokeWidth = Math.max(1, +(fontSize * 0.06).toFixed(2));

  const textEls = lines
    .map((line, i) => {
      const y = paddingV + fontSize + i * lineHeight;
      return (
        `<text x="50%" y="${y}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" ` +
        `font-size="${fontSize}" font-weight="600" fill="#ffffff" ` +
        `stroke="#000000" stroke-width="${strokeWidth}" paint-order="stroke">` +
        `${escapeXml(line)}</text>`
      );
    })
    .join("");

  const svg = `
    <svg width="${canvasWidth}" height="${bandHeight}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${canvasWidth}" height="${bandHeight}" fill="black" opacity="0.55" />
      ${textEls}
    </svg>
  `;

  await sharp(Buffer.from(svg)).png().toFile(outputPath);
  return { outputPath, bandHeight };
}

module.exports = { renderCaptionImage };
