# VidSync backend — Node/Express API + PPTX→video render pipeline.
# Needs LibreOffice (PPTX→PDF), Ghostscript (PDF→PNG), ffmpeg (video), and
# Python + edge-tts (free TTS) alongside Node — hence a Debian base rather
# than Alpine, where these packages are far more reliable.
FROM node:20-bookworm-slim

# ── System dependencies ──────────────────────────────────────────────────────
# libreoffice here is the full metapackage — large (~600MB) but the most
# reliable way to get consistent PPTX→PDF conversion across all slide layouts.
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    ghostscript \
    libreoffice \
    python3 \
    python3-pip \
    curl \
  && rm -rf /var/lib/apt/lists/*

# Free TTS + slide-notes extraction — installed system-wide (Debian 12 blocks
# plain `pip install` outside a venv; this is a container, so that's fine).
RUN pip3 install --no-cache-dir --break-system-packages \
    edge-tts \
    gtts \
    python-pptx

WORKDIR /app

# Install Node deps first so this layer is cached unless package*.json changes
COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

RUN mkdir -p uploads/pptx uploads/slides uploads/audio uploads/videos uploads/overlays

ENV NODE_ENV=production
EXPOSE 5001

CMD ["node", "src/index.js"]
