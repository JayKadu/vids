# VidSync — Presentation to Video with Multilingual Voiceover

Convert PowerPoint (.pptx) presentations into narrated MP4 videos with
**English**, **Hindi (हिंदी)**, and **Marathi (मराठी)** voiceovers, edited in
a full timeline-based studio. 100% free TTS — no API keys needed for voice
generation.

---

## Features

- **PPTX → video pipeline** — upload a `.pptx`, get every slide extracted as
  a PNG, narrate each one, and render a final MP4 with ffmpeg.
- **Free multilingual TTS** — Microsoft Edge's neural voices via `edge-tts`,
  no accounts or billing, for English, Hindi, and Marathi.
- **AI script generation & translation** — Claude auto-generates English
  narration from slide notes, and can translate it to Hindi/Marathi.
- **Multi-track timeline editor** — a filmstrip video track and a per-slide
  narration track with real decoded audio waveforms, a zoom control, and a
  live playhead synced to playback.
- **Photo overlays** — add any number of photos on top of a slide, drag to
  move, resize from any of 8 handles, and adjust opacity — baked into the
  rendered video.
- **Slide transitions** — cut, fade, slide, zoom, wipe, or blur between
  slides in the final export.
- **Light/dark mode**, a collapsible tool panel (Voice / Script / Slides /
  Photo / Export), and an admin panel for user/project management.

---

## Tech Stack

| Layer      | Technology                                           |
| ---------- | ----------------------------------------------------- |
| Frontend   | React 18, Vite, TailwindCSS, Zustand                 |
| Backend    | Node.js 18+, Express                                 |
| Database   | MySQL 8 + Sequelize ORM                              |
| TTS        | Microsoft Edge TTS via `edge-tts` — **free, no key** |
| AI Scripts | Anthropic Claude API (auto-generate & translate)     |
| Video      | ffmpeg                                               |
| Images     | sharp (photo overlay processing)                     |
| PPTX→PNG   | LibreOffice headless + ffmpeg                        |

---

## macOS Setup (one command)

```bash
bash setup-mac.sh
```

This script auto-detects Apple Silicon vs Intel, installs all dependencies via
Homebrew, sets up the database, and verifies TTS is working. Run it once after
cloning.

### What it installs

| Tool        | How                               | Why                         |
| ----------- | ---------------------------------- | ---------------------------- |
| Homebrew    | from brew.sh (if missing)         | macOS package manager       |
| Node.js     | `brew install node`               | backend + frontend          |
| Python 3    | `brew install python3`            | TTS + slide note extraction |
| ffmpeg      | `brew install ffmpeg`             | video rendering             |
| LibreOffice | `brew install --cask libreoffice` | PPTX → PDF → PNG            |
| MySQL 8     | `brew install mysql`              | database                    |
| edge-tts    | `pip3 install edge-tts`           | Hindi/Marathi/English TTS   |
| gtts        | `pip3 install gtts`               | TTS fallback                |
| python-pptx | `pip3 install python-pptx`        | extract slide notes         |

### Manual install (if you prefer step-by-step)

```bash
# 1. Install Homebrew
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# 2. Install tools
brew install node python3 ffmpeg mysql
brew install --cask libreoffice
brew services start mysql

# 3. Install Python packages (free TTS — no API key)
pip3 install edge-tts gtts python-pptx

# 4. Test Hindi TTS works
edge-tts --voice "hi-IN-SwaraNeural" --text "नमस्ते" --write-media test.mp3

# 5. Install project dependencies
cd backend  && npm install
cd ../frontend && npm install
```

---

## Configuration

```bash
cd backend
cp ../.env.example .env
```

Then edit `backend/.env` — the two values you must change:

```env
DB_PASSWORD=your_mysql_root_password
ANTHROPIC_API_KEY=your_key_here    # only needed for auto-script generation
```

Everything else (ffmpeg path, LibreOffice path, Python path) is **auto-detected**
from standard Homebrew locations for both Apple Silicon and Intel Macs.

> `.env` (and `frontend/.env.local`) hold real secrets and are gitignored —
> never commit them. `.env.example` is the safe, placeholder-only template.

---

## Database setup

```bash
mysql -u root -p < database/schema.sql
```

This creates the `vids` database, all tables, and seeds the built-in TTS
voices. If you're picking up an existing database that predates a feature,
apply the relevant migration file from `database/` (e.g.
`mysql -u root -p < database/add_slide_overlays_table.sql`) — each one is
named for what it adds and is safe to run once.

---

## Running the project

Open two terminal tabs:

```bash
# Tab 1 — Backend  (http://localhost:5001)
cd backend
npm run dev

# Tab 2 — Frontend  (http://localhost:3000)
cd frontend
npm run dev
```

Then open **http://localhost:3000** in your browser.

---

## Workflow

```
1. Register / Login
2. Dashboard → "New Project" → enter title → upload a .pptx file
3. System extracts all slides as PNG images
4. English scripts are auto-generated via Claude AI (from slide notes)
5. In the Editor:
   a. Select a slide in the timeline (filmstrip on top, narration
      waveforms below — drag the zoom slider to see more detail)
   b. Voice tab → pick language (English / हिंदी / मराठी) and a voice
   c. Script tab → review/edit the text, or hit "Auto-translate from English"
   d. Click "Generate Voiceover" — edge-tts runs locally, ~2–5 sec per slide
   e. Photo tab → optionally add photos on top of a slide, drag/resize/adjust
      opacity
   f. Export tab → pick a transition style
   g. Repeat b–e for each slide
6. Click "Generate Video" → ffmpeg stitches everything into an MP4
7. Download and share
```

---

## Free TTS Voices

No accounts, no API keys, no billing. `edge-tts` uses Microsoft Edge's neural
voices (the same engine as Edge "Read Aloud").

| Language | Voice ID            | Gender | Quality    |
| -------- | -------------------- | ------ | ----------- |
| Hindi    | hi-IN-SwaraNeural   | Female | ⭐⭐⭐⭐⭐ |
| Hindi    | hi-IN-MadhurNeural  | Male   | ⭐⭐⭐⭐⭐ |
| Marathi  | mr-IN-AarohiNeural  | Female | ⭐⭐⭐⭐⭐ |
| Marathi  | mr-IN-ManoharNeural | Male   | ⭐⭐⭐⭐⭐ |
| English  | en-IN-NeerjaNeural  | Female | ⭐⭐⭐⭐⭐ |
| English  | en-IN-PrabhatNeural | Male   | ⭐⭐⭐⭐⭐ |

```bash
# See all 400+ available voices
edge-tts --list-voices
```

---

## Project Structure

```
vidsync/
├── setup-mac.sh                  ← run this first on macOS
├── .env.example                  copy → backend/.env, fill in real values
├── database/
│   ├── schema.sql                Full schema + seed voices (fresh installs)
│   └── add_*.sql / fix_*.sql     Incremental migrations, apply as needed
├── backend/
│   ├── package.json
│   └── src/
│       ├── index.js              Express app + all routes
│       ├── config/
│       │   └── database.js       Sequelize/MySQL connection
│       ├── models/
│       │   └── index.js          All models + associations
│       ├── controllers/
│       │   ├── authController.js
│       │   ├── projectController.js
│       │   ├── voiceoverController.js   scripts, TTS, video generation
│       │   ├── slideController.js       photo overlays
│       │   └── adminController.js
│       └── services/
│           ├── pptxService.js    PPTX → PNG (LibreOffice + ffmpeg)
│           ├── ttsService.js     edge-tts free voiceover
│           ├── videoService.js   ffmpeg video rendering + overlay compositing
│           ├── scriptService.js  Claude AI script generation
│           └── transitionService.js
└── frontend/
    ├── package.json
    └── src/
        ├── App.jsx
        ├── pages/
        │   ├── Dashboard.jsx     project list + upload
        │   ├── Editor.jsx        main studio — preview, timeline, tool panel
        │   ├── Admin.jsx
        │   ├── Profile.jsx
        │   └── Login.jsx / Register.jsx
        ├── components/
        │   ├── Voice/VoicePanel.jsx      language + voice + speed/pitch
        │   ├── Script/ScriptEditor.jsx   per-language text editor
        │   ├── Waveform.jsx              decodes + draws real audio peaks
        │   └── ThemeToggle.jsx
        ├── services/api.js       Axios API client
        └── store/                Zustand global state (editor, theme)
```

---

## API Reference

| Method | Endpoint                        | Auth | Description                     |
| ------ | -------------------------------- | ---- | -------------------------------- |
| POST   | /api/auth/register               | ✗    | Register                        |
| POST   | /api/auth/login                  | ✗    | Login → JWT token               |
| GET    | /api/auth/me                     | ✓    | Current user                    |
| GET    | /api/projects                    | ✓    | List all projects               |
| POST   | /api/projects                    | ✓    | Create project                  |
| GET    | /api/projects/:id                | ✓    | Project + slides + scripts      |
| POST   | /api/projects/:id/upload         | ✓    | Upload .pptx                    |
| PUT    | /api/scripts/:id                 | ✓    | Save edited script              |
| POST   | /api/scripts/:id/translate       | ✓    | Auto-translate EN → HI / MR     |
| GET    | /api/voices?language=hi          | ✓    | List available voices           |
| POST   | /api/voiceovers/generate         | ✓    | Generate TTS audio              |
| GET    | /api/voiceovers/:id/status       | ✓    | Poll voiceover status           |
| POST   | /api/slides/:id/overlays         | ✓    | Add a photo overlay to a slide  |
| PUT    | /api/overlays/:id                | ✓    | Adjust a photo's position/size  |
| DELETE | /api/overlays/:id                | ✓    | Remove a photo overlay          |
| POST   | /api/videos/generate             | ✓    | Render final MP4                |
| POST   | /api/videos/generate-all         | ✓    | Render all 3 languages at once  |
| GET    | /api/videos/:id/status           | ✓    | Poll video progress             |

---

## Troubleshooting on macOS

**"command not found: edge-tts"**

```bash
# Apple Silicon
export PATH="/opt/homebrew/bin:$PATH"
# Intel
export PATH="/usr/local/bin:$PATH"
# Or reinstall:
pip3 install --force-reinstall edge-tts
```

**"LibreOffice failed to produce a PDF"**

```bash
# Verify LibreOffice is installed
ls /Applications/LibreOffice.app
# If missing:
brew install --cask libreoffice
```

**"MySQL connection refused"**

```bash
brew services start mysql
# Check status:
brew services list | grep mysql
```

**Apple Silicon (M1/M2/M3) — Homebrew not on PATH after install**
Add to your `~/.zshrc`:

```bash
eval "$(/opt/homebrew/bin/brew shellenv)"
```

Then: `source ~/.zshrc`
