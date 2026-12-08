#!/bin/bash
# ─────────────────────────────────────────────────────────────────────────────
# VidSync — macOS Setup Script
# Run once after cloning: bash setup-mac.sh
# ─────────────────────────────────────────────────────────────────────────────

set -e  # exit on any error

GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

info()    { echo -e "${GREEN}✔ $1${NC}"; }
warn()    { echo -e "${YELLOW}⚠ $1${NC}"; }
section() { echo -e "\n${YELLOW}▶ $1${NC}"; }

# ─── 0. Detect chip ───────────────────────────────────────────────────────────
section "Detecting Mac architecture"
ARCH=$(uname -m)
if [ "$ARCH" = "arm64" ]; then
  BREW_PREFIX="/opt/homebrew"
  info "Apple Silicon (M1/M2/M3) detected — Homebrew at $BREW_PREFIX"
else
  BREW_PREFIX="/usr/local"
  info "Intel Mac detected — Homebrew at $BREW_PREFIX"
fi

# ─── 1. Homebrew ──────────────────────────────────────────────────────────────
section "Checking Homebrew"
if ! command -v brew &>/dev/null; then
  warn "Homebrew not found. Installing…"
  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
  # Add brew to PATH for this session
  eval "$($BREW_PREFIX/bin/brew shellenv)"
else
  info "Homebrew already installed"
fi

# ─── 2. Node.js ───────────────────────────────────────────────────────────────
section "Checking Node.js"
if ! command -v node &>/dev/null; then
  warn "Node.js not found. Installing via Homebrew…"
  brew install node
else
  NODE_VER=$(node -v)
  info "Node.js $NODE_VER already installed"
fi

# ─── 3. Python 3 ──────────────────────────────────────────────────────────────
section "Checking Python 3"
if ! command -v python3 &>/dev/null; then
  warn "Python 3 not found. Installing via Homebrew…"
  brew install python3
else
  PY_VER=$(python3 --version)
  info "$PY_VER already installed"
fi

# ─── 4. ffmpeg ────────────────────────────────────────────────────────────────
section "Checking ffmpeg"
if ! command -v ffmpeg &>/dev/null; then
  warn "ffmpeg not found. Installing via Homebrew…"
  brew install ffmpeg
else
  info "ffmpeg already installed"
fi

# ─── 5. LibreOffice ───────────────────────────────────────────────────────────
section "Checking LibreOffice"
LO_PATH="/Applications/LibreOffice.app/Contents/MacOS/soffice"
if [ ! -f "$LO_PATH" ]; then
  warn "LibreOffice not found. Installing via Homebrew Cask…"
  brew install --cask libreoffice
else
  info "LibreOffice already installed"
fi

# ─── 6. MySQL ─────────────────────────────────────────────────────────────────
section "Checking MySQL"
if ! command -v mysql &>/dev/null; then
  warn "MySQL not found. Installing via Homebrew…"
  brew install mysql
  brew services start mysql
  warn "MySQL installed. Default root has no password."
  warn "Run: mysql_secure_installation   to set a root password."
else
  info "MySQL already installed"
  # Start MySQL service if not running
  brew services start mysql 2>/dev/null || true
fi

# ─── 7. Python packages (TTS — free, no API key) ─────────────────────────────
section "Installing Python TTS packages"
pip3 install --upgrade edge-tts gtts python-pptx
info "edge-tts, gtts, python-pptx installed"

# Quick smoke test
echo ""
warn "Testing edge-tts with Hindi voice…"
edge-tts --voice "hi-IN-SwaraNeural" --text "नमस्ते, यह एक परीक्षण है।" --write-media /tmp/vidsync_test.mp3
if [ -f "/tmp/vidsync_test.mp3" ]; then
  info "edge-tts working! Test audio saved to /tmp/vidsync_test.mp3"
  rm /tmp/vidsync_test.mp3
else
  warn "edge-tts test failed — check your internet connection."
fi

# ─── 8. Backend setup ─────────────────────────────────────────────────────────
section "Setting up backend"
cd backend
npm install
info "Backend npm packages installed"

if [ ! -f ".env" ]; then
  cp ../.env.example .env
  # Fill in a random JWT signing secret (the server refuses to start without one)
  SECRET=$(node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))")
  sed -i '' "s/^JWT_SECRET=.*/JWT_SECRET=${SECRET}/" .env
  info "Generated a random JWT_SECRET"
  warn ".env created from template. EDIT IT now:"
  warn "  • Set DB_PASSWORD to your MySQL root password"
  warn "  • Set ANTHROPIC_API_KEY for script auto-generation"
  warn "  Open: nano .env  or  open .env"
else
  info ".env already exists"
fi

# ─── 9. MySQL database ────────────────────────────────────────────────────────
section "Creating MySQL database"
echo ""
warn "About to create the 'vidsync' database."
warn "Enter your MySQL root password when prompted (blank if not set yet):"
mysql -u root -p < ../database/schema.sql && info "Database 'vidsync' created with all tables + seed voices" || warn "DB creation failed — check MySQL is running: brew services start mysql"

# ─── 10. Frontend setup ───────────────────────────────────────────────────────
section "Setting up frontend"
cd ../frontend
npm install
info "Frontend npm packages installed"

if [ ! -f ".env.local" ]; then
  echo "VITE_API_URL=http://localhost:5001/api" > .env.local
  info ".env.local created"
fi

cd ..

# ─── Done ─────────────────────────────────────────────────────────────────────
echo ""
echo -e "${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${GREEN}  ✅  VidSync setup complete!${NC}"
echo -e "${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""
echo "  Next steps:"
echo "  1. Edit backend/.env  →  set DB_PASSWORD and ANTHROPIC_API_KEY"
echo ""
echo "  2. Start backend:   cd backend && npm run dev"
echo "  3. Start frontend:  cd frontend && npm run dev"
echo ""
echo "  Then open:  http://localhost:3000"
echo ""
