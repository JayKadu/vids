# VidSync — Presentation to Video with Multilingual Voiceover

VidSync turns a PowerPoint deck (`.pptx`) into a narrated MP4 video. Each slide
becomes a scene, its speaker notes become the narration script, and free neural
text-to-speech reads that script aloud in **English**, **Hindi (हिंदी)** or
**Marathi (मराठी)**. A browser-based studio lets you edit scripts, pick voices,
add photos, music, captions and transitions, then render the final video with
ffmpeg.

> **TL;DR for new developers** — React (Vite) frontend talks to an Express API.
> The API stores everything in MySQL via Sequelize, shells out to LibreOffice,
> `edge-tts` and ffmpeg to do the heavy lifting, and writes all media to
> `backend/uploads/`, which it serves statically. Long-running work (PPTX import,
> TTS, video rendering) goes through a MySQL-backed job queue that survives
> restarts; the frontend polls for status.

---

## Contents

1. [Features](#features)
2. [How it works](#how-it-works)
3. [Tech stack](#tech-stack)
4. [Data model](#data-model)
5. [Project structure](#project-structure)
6. [Getting started](#getting-started) (macOS · Docker · manual)
7. [Configuration](#configuration)
8. [Using the app](#using-the-app)
9. [API reference](#api-reference)
10. [Security](#security)
11. [Known gaps & gotchas](#known-gaps--gotchas)
12. [Troubleshooting](#troubleshooting)

---

## Features

| Area | What you get |
| --- | --- |
| **Import** | Upload a `.pptx` (up to 100 MB). Every slide is rendered to a PNG and speaker notes are extracted. |
| **Scripts** | English narration is auto-generated from notes with Claude (if an API key is set), and can be auto-translated to Hindi/Marathi. Fully editable per slide, per language. |
| **Voices** | Free Microsoft Edge neural voices via `edge-tts` — no account, no API key. Adjustable speed and pitch, with preview. |
| **Editor** | Slide preview, multi-track timeline (filmstrip + narration waveforms), zoom, live playhead, play-through of all voiceovers. |
| **Photo overlays** | Any number of photos per slide — drag to move, resize from 8 handles, adjust opacity. Baked into the export. |
| **Export** | Transitions (cut, fade, slide, zoom, wipe, blur), aspect ratio (16:9, 9:16, 1:1), burned-in captions, background music with volume control, and one-click export of all three languages. |
| **Accounts** | JWT auth, `customer` / `admin` roles, profile & password change, configurable inactivity timeout. |
| **Admin panel** | Platform stats, user & project management, global settings, force-logout-all. |
| **UX** | Script autosave, one-click "translate all slides", "generate missing voiceovers", a pre-render check with one-click fix, an in-app video player and download when rendering finishes, export settings remembered per project, light/dark theme, keyboard shortcuts, project search/filter/sort. |

---

## How it works

### Architecture

```
┌──────────────────────────┐   HTTP/JSON + JWT    ┌──────────────────────────────┐
│  Frontend (React + Vite) │ ───────────────────▶ │  Backend (Express, :5001)    │
│  :3000                   │ ◀─── poll status ─── │                              │
│  Zustand stores          │                      │  controllers → services      │
└──────────────────────────┘                      └──────┬───────────┬───────────┘
            ▲                                            │           │ child processes
            │  <img>/<audio>/<video> from /uploads       │           ▼
            │                                            │   LibreOffice · edge-tts
            └──────────── backend/uploads/ ◀─────────────┤   ffmpeg · python-pptx
                         (pptx, slides, audio,           │
                          overlays, music, videos)       ▼
                                                   MySQL 8 (Sequelize)
                                                   Anthropic API (optional)
```

### The pipeline, step by step

1. **Create project → upload PPTX** (`POST /api/projects/:id/upload`)
   - The project status becomes `processing`.
   - `pptxService` converts PPTX → PDF with headless LibreOffice, then PDF → one
     PNG per page. `python-pptx` pulls out the speaker notes.
   - For every slide it creates a `Slide` row and an English `Script`. The
     script is either Claude-generated from the notes (`scriptService`) or,
     with no API key, the raw notes / a placeholder.
   - The project status returns to `draft`, and the first slide becomes the thumbnail.
   - The upload request returns `202` as soon as the file is saved; conversion
     runs as a background `import` job. The editor shows "Converting your
     slides…" and polls until the project leaves `processing`. Uploading a new
     deck to an existing project replaces its slides.

2. **Edit scripts** (`PUT /api/scripts/:id`, `POST /api/scripts/:id/translate`)
   - One `Script` per slide per language (`en`, `hi`, `mr`).

3. **Generate voiceovers** (`POST /api/voiceovers/generate`)
   - The API creates a `Voiceover` row with status `pending`, returns immediately,
     and queues a `tts` job that runs `edge-tts` (`ttsService`).
   - On success it stores the MP3 URL and duration, and **sets the slide's
     duration to the audio length**, so slides stay as long as their narration.
   - The frontend polls `GET /api/voiceovers/:id/status` every 2 s.

4. **Render video** (`POST /api/videos/generate` or `/generate-all`)
   - The API checks every slide has a voiceover (`400` with the slide numbers
     if not), creates a `Video` row (`pending`), and queues a `render` job that
     runs `videoService.renderVideo` (`progress` 0–100):
     1. Each slide → its own MP4 segment: slide image scaled onto the chosen
        canvas, photo overlays and the caption band composited on top, and its
        voiceover as audio.
     2. Segments are joined, using ffmpeg `xfade` for transitions or plain concat for `cut`.
     3. Background music, if present, is mixed underneath at the project's volume.
   - Captions are drawn as PNG images with `sharp` (`captionService`) and laid
     on top the same way as photo overlays, so this works with ffmpeg builds
     that lack libass/freetype.
   - The frontend polls `GET /api/videos/:id/status` every 3 s for progress.

### Background jobs

`services/jobQueue.js` is a small in-process queue with a concurrency limit per
job type; `services/jobs.js` holds the jobs themselves. There's no Redis —
MySQL is the source of truth. Each job is a row (`voiceovers`, `videos`, or a
`projects` row in `processing`) that stores every input it needs, and its
status moves `pending` → `processing` → `ready`/`error`.

On startup, `recoverJobs()` re-queues every row left `pending`/`processing` by
the last run, so a restart or crash never leaves work stuck.

| Queue | Default concurrency | Env override |
| --- | --- | --- |
| `tts` | 3 | `TTS_CONCURRENCY` |
| `render` (ffmpeg) | 1 | `RENDER_CONCURRENCY` |
| `import` (LibreOffice) | 1 | `IMPORT_CONCURRENCY` |

### Frontend at a glance

- **Routing** (`App.jsx`): `/login`, `/register` (guest-only); `/`, `/editor/:id`,
  `/profile`, `/admin` (need a token in `localStorage`).
- **State**: Zustand. `editorStore` holds the project, slides, active slide,
  selected language/voice, playback state, and video job. `themeStore` holds
  light/dark mode. `toastStore` holds notifications and the confirm dialog.
- **API client** (`services/api.js`): an Axios instance that attaches the JWT. On a
  401 (other than a failed login) it clears the session and redirects to `/login`.
- **Session** (`services/session.js`): records user activity and logs the user out
  after `session_timeout_hours` (an admin setting, default 24 h) of inactivity, including across reloads.
- **Styling**: Tailwind CSS with shared component classes (`btn-primary`,
  `input`, `card`, `kbd`, `skeleton` …) in `src/index.css`. Dark mode is
  class-based (`.dark` on `<html>`).

---

## Tech stack

| Layer      | Technology |
| ---------- | ---------- |
| Frontend   | React 18, Vite 5, Tailwind CSS 3, Zustand, React Router 6, Axios |
| Backend    | Node.js 18+, Express 4, Multer (uploads), JWT + bcrypt |
| Database   | MySQL 8 + Sequelize 6 |
| TTS        | Microsoft Edge TTS via `edge-tts` (Python) — **free, no key**; `gtts` fallback |
| AI scripts | Anthropic Claude API (optional — auto-generate & translate) |
| Video      | ffmpeg (`xfade` transitions, overlay compositing, audio mixing) |
| Images     | sharp (photo overlays, caption bands) |
| PPTX → PNG | LibreOffice headless → PDF → PNG; `python-pptx` for notes |
| Deploy     | Docker Compose (MySQL + backend + nginx-served frontend) |

---

## Data model

```
User ─┬─< Project ─┬─< Slide ─┬─< Script ──< Voiceover
      │            │          └─< SlideOverlay
      │            └─< Video
Setting (global key/value)      Voice (seeded voice catalogue)
```

| Table | Key columns | Notes |
| --- | --- | --- |
| `users` | `name`, `email`, `password_hash`, `role` (`customer`/`admin`), `avatar_url`, `last_active` | |
| `projects` | `user_id`, `title`, `status` (`draft`/`processing`/`ready`/`error`), `total_slides`, `thumbnail_url`, `pptx_url`, `background_music_url`, `background_music_volume` | |
| `slides` | `project_id`, `slide_index`, `image_url`, `duration_seconds`, `notes` | Duration is synced to its voiceover length. |
| `slide_overlays` | `slide_id`, `image_url`, `x`, `y`, `width`, `height`, `opacity`, `z_index` | Position/size are **fractions (0–1)** of the slide, so they work at any resolution. |
| `scripts` | `slide_id`, `language` (`en`/`hi`/`mr`), `text`, `is_auto_generated` | |
| `voiceovers` | `script_id`, `voice_name` (e.g. `hi-IN-SwaraNeural`), `audio_url`, `duration_seconds`, `speed`, `pitch`, `status` | The latest `ready` row per script is the one used. |
| `videos` | `project_id`, `language`, `transition`, `resolution`, `captions`, `status`, `progress`, `video_url`, `file_size_mb` | |
| `voices` | `voice_id`, `language`, `gender`, `style` | Seeded by `schema.sql`. |
| `settings` | `key_name`, `value` | e.g. `session_timeout_hours`. |

---

## Project structure

```
files/
├── README.md
├── setup-mac.sh                ← one-command macOS setup
├── docker-compose.yml          MySQL + backend + frontend
├── .env.example                template for backend/.env and Docker .env
├── database/
│   ├── schema.sql              full schema + seed voices (fresh installs)
│   └── add_*.sql / fix_*.sql   incremental migrations for older databases
├── backend/
│   ├── Dockerfile              includes LibreOffice, ffmpeg, Python TTS
│   ├── uploads/                ALL generated media (gitignored)
│   │   ├── pptx/  slides/  audio/  overlays/  music/  videos/
│   └── src/
│       ├── index.js            Express app: middleware, multer, every route
│       ├── config/database.js  Sequelize connection
│       ├── models/index.js     all models + associations
│       ├── controllers/
│       │   ├── authController.js        register, login, me, change password
│       │   ├── projectController.js     CRUD, PPTX upload, background music
│       │   ├── slideController.js       photo overlays
│       │   ├── voiceoverController.js   scripts, voices, TTS, video rendering
│       │   └── adminController.js       stats, users, projects
│       └── services/
│           ├── pptxService.js      PPTX → PDF → PNG, notes extraction
│           ├── scriptService.js    Claude script generation & translation
│           ├── ttsService.js       edge-tts wrapper + duration probe
│           ├── videoService.js     segment render, overlays, xfade, music mix
│           ├── captionService.js   caption band PNGs via sharp
│           ├── jobQueue.js         in-process queue, per-type concurrency
│           ├── jobs.js             TTS / render / import jobs + restart recovery
│           ├── settingsService.js  read/write `settings` table
│           └── transitionService.js  (legacy — not used by videoService)
└── frontend/
    ├── Dockerfile, nginx.conf  production build served by nginx
    ├── index.html, public/favicon.svg
    └── src/
        ├── App.jsx             routes, auth guards, session resume, <Toaster/>
        ├── index.css           theme variables + Tailwind component classes
        ├── pages/
        │   ├── Login.jsx / Register.jsx   built on components/AuthLayout
        │   ├── Dashboard.jsx              project grid, stats, search, new-project modal
        │   ├── Editor.jsx                 the studio: preview, timeline, tool panel
        │   ├── BulkExport.jsx             Export tab: music, all-language export
        │   ├── TransitionPicker.jsx / ResolutionPicker.jsx
        │   ├── Profile.jsx
        │   └── Admin.jsx
        ├── components/
        │   ├── AuthLayout.jsx         split-screen auth shell, Logo, PasswordInput
        │   ├── AppHeader.jsx          top bar for Profile / Admin
        │   ├── Toaster.jsx            toasts + confirm dialog
        │   ├── Voice/VoicePanel.jsx   language, voice, speed/pitch, generate
        │   ├── Script/ScriptEditor.jsx per-language editor + translate
        │   ├── Waveform.jsx           decodes audio, draws peaks
        │   └── ThemeToggle.jsx
        ├── services/api.js, session.js
        └── store/editorStore.js, themeStore.js, toastStore.js
```

> The `pptxService.js`, `ttsService.js`, `videoService.js`, `vite.config.js` and
> `create-structure.sh` files in the **repo root** are older scaffolding copies.
> The live code is under `backend/src/services/` and `frontend/`.

---

## Getting started

### Option A — macOS, one command

```bash
bash setup-mac.sh
```

Detects Apple Silicon vs Intel, installs everything via Homebrew, creates the
database, and checks that TTS works. Run it once after cloning.

| Tool        | How                               | Why                         |
| ----------- | --------------------------------- | --------------------------- |
| Homebrew    | from brew.sh (if missing)         | macOS package manager       |
| Node.js     | `brew install node`               | backend + frontend          |
| Python 3    | `brew install python3`            | TTS + slide note extraction |
| ffmpeg      | `brew install ffmpeg`             | video rendering             |
| LibreOffice | `brew install --cask libreoffice` | PPTX → PDF → PNG            |
| MySQL 8     | `brew install mysql`              | database                    |
| edge-tts    | `pip3 install edge-tts`           | Hindi/Marathi/English TTS   |
| gtts        | `pip3 install gtts`               | TTS fallback                |
| python-pptx | `pip3 install python-pptx`        | extract slide notes         |

### Option B — Docker

No local Node/MySQL/LibreOffice needed. Requires
[Docker Desktop](https://www.docker.com/products/docker-desktop/).

```bash
cp .env.example .env
# edit .env — set a real DB_PASSWORD, JWT_SECRET and (optionally) ANTHROPIC_API_KEY
docker compose up -d --build
```

- Frontend → **http://localhost:3000** · Backend → **http://localhost:5001**
- MySQL data lives in a named volume; `database/schema.sql` seeds itself on first boot.
- `backend/uploads/` is bind-mounted, so media survives `docker compose down`.

```bash
docker compose logs -f backend    # tail logs
docker compose down               # stop (keeps data)
docker compose down -v            # stop and wipe the database too
```

> **Deploying beyond localhost:** `BASE_URL`, `FRONTEND_URL` and `VITE_API_URL`
> must be URLs your users' *browsers* can reach (not Docker service names). Set
> them in `.env` before building.
> The backend image is ~2 GB because it bundles LibreOffice. That's expected.

### Option C — Manual

```bash
# 1. Tools
brew install node python3 ffmpeg mysql
brew install --cask libreoffice
brew services start mysql
pip3 install edge-tts gtts python-pptx

# 2. Sanity-check Hindi TTS
edge-tts --voice "hi-IN-SwaraNeural" --text "नमस्ते" --write-media test.mp3

# 3. Database
mysql -u root -p < database/schema.sql

# 4. Dependencies
cd backend  && npm install && cp ../.env.example .env   # then edit .env
cd ../frontend && npm install

# 5. Run (two terminals)
cd backend  && npm run dev      # http://localhost:5001
cd frontend && npm run dev      # http://localhost:3000
```

**Upgrading an existing database:** apply only the migrations you're missing,
for example `mysql -u root -p vids < database/add_project_music.sql`. Each file is named
after what it adds and is meant to be run once.

**Making yourself an admin:** register normally, then
`UPDATE users SET role='admin' WHERE email='you@example.com';`

---

## Configuration

`backend/.env` (copied from `.env.example`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `5001` | API port |
| `DB_HOST` / `DB_PORT` / `DB_NAME` / `DB_USER` / `DB_PASSWORD` | `localhost` / `3306` / `vids` / `root` / — | MySQL connection. **Set `DB_PASSWORD`.** |
| `JWT_SECRET` | — | **Required.** 32+ random characters. The API refuses to start if it's missing or a known placeholder, and refuses anything shorter than 32 characters in production. `setup-mac.sh` generates one. |
| `JWT_EXPIRES_IN` | `7d` | Token lifetime |
| `UPLOADS_DIR`, `SLIDES_DIR`, `AUDIO_DIR`, `VIDEOS_DIR` | `./uploads/...` | Where media is written |
| `BASE_URL` | `http://localhost:5001` | Prefix for every media URL stored in the DB |
| `FRONTEND_URL` | `http://localhost:3000` | CORS origin |
| `ANTHROPIC_API_KEY` | — | Optional. Enables AI script generation & translation. |
| `TTS_CONCURRENCY` / `RENDER_CONCURRENCY` / `IMPORT_CONCURRENCY` | `3` / `1` / `1` | Parallel background jobs per type |
| `TRUST_PROXY` | unset | Set (e.g. `1`) only when the API is behind a reverse proxy, so rate limits see real client IPs |

`frontend/.env.local`: `VITE_API_URL=http://localhost:5001/api`.
In development, Vite also proxies `/api` and `/uploads` to the backend (`frontend/vite.config.js`).

ffmpeg, LibreOffice and `edge-tts` paths are auto-detected from the standard
Homebrew locations on both Apple Silicon and Intel.

> `.env` files contain secrets and are gitignored. Never commit them.

---

## Using the app

```
1. Register / sign in
2. Dashboard → "New project" → drop in a .pptx (the title is filled in from the file name)
3. Wait for slides to convert → you land in the Editor
4. For each language you need:
   a. Script tab  → review/edit, or "Auto-translate from English"
   b. Voice tab   → pick a voice, tweak speed/pitch, "Generate All Slides"
5. Optional: Photo tab (overlays), Export tab (music, transition, aspect ratio, captions)
6. "Generate Video" (current language) or export all languages → download MP4
```

### Keyboard shortcuts

| Where | Key | Action |
| --- | --- | --- |
| Dashboard | `N` | New project |
| Dashboard | `/` | Focus search (`Esc` clears) |
| Editor | `Space` | Play / stop narration from the current slide |
| Editor | `←` / `→` | Previous / next slide |
| Editor | `Home` / `End` | First / last slide |
| Dialogs | `Esc` | Close |

Shortcuts are ignored while you're typing in an input or script box.

### Free TTS voices

| Language | Voice ID            | Gender |
| -------- | ------------------- | ------ |
| Hindi    | hi-IN-SwaraNeural   | Female |
| Hindi    | hi-IN-MadhurNeural  | Male   |
| Marathi  | mr-IN-AarohiNeural  | Female |
| Marathi  | mr-IN-ManoharNeural | Male   |
| English  | en-IN-NeerjaNeural  | Female |
| English  | en-IN-PrabhatNeural | Male   |

Run `edge-tts --list-voices` to see all 400+ voices.

---

## API reference

All endpoints are under `/api` and need `Authorization: Bearer <token>` unless marked public.
Responses are shaped `{ success, data | message }`.

| Method | Endpoint | Description |
| --- | --- | --- |
| **Auth** | | |
| POST | `/auth/register` | Register (public) |
| POST | `/auth/login` | Login → JWT (public) |
| GET | `/auth/me` | Current user |
| PUT | `/auth/password` | Change password |
| **Projects** | | |
| GET / POST | `/projects` | List / create |
| GET / DELETE | `/projects/:id` | Project with slides, scripts, voiceovers, overlays / delete |
| POST | `/projects/:id/upload` | Upload `.pptx` (multipart `file`) → `202`; poll the project until `status` leaves `processing` |
| POST / PUT / DELETE | `/projects/:id/music` | Upload / set volume / remove background music |
| **Slides & overlays** | | |
| GET | `/slides/:id` | Single slide |
| POST | `/slides/:id/overlays` | Add photo overlay (multipart `file`) |
| PUT / DELETE | `/overlays/:id` | Move/resize/opacity / remove |
| **Scripts & voices** | | |
| POST | `/scripts` | Create a script for a slide + language |
| PUT | `/scripts/:id` | Update text |
| POST | `/scripts/:id/translate` | Translate EN → `hi` / `mr` |
| GET | `/voices?language=hi` | Voice list |
| POST | `/voices/preview` | Short preview clip |
| **Voiceovers** | | |
| POST | `/voiceovers/generate` | Start TTS → `{ voiceoverId }` |
| GET | `/voiceovers/:id/status` | Poll |
| **Videos** | | |
| POST | `/videos/generate` | Render one language |
| POST | `/videos/generate-all` | Render en + hi + mr |
| GET | `/videos/project/:projectId` | All videos for a project |
| GET | `/videos/:id/status` | Poll progress |
| **Admin** (role `admin`) | | |
| GET | `/admin/stats` | Platform stats |
| GET / POST | `/admin/users` | List / create users |
| GET / PUT / DELETE | `/admin/users/:id…` | Inspect, change role, delete |
| GET / DELETE | `/admin/projects…` | List / delete any project |
| POST | `/admin/force-logout-all` | Invalidate every session |
| GET / PUT | `/admin/settings[/:key]` | Global settings |
| **Public** | | |
| GET | `/settings/session-timeout` | Inactivity timeout in hours |
| GET | `/health` (no `/api` prefix) | Health check |

---

## Security

- **Ownership.** Every project, slide, script, voiceover, overlay and video
  endpoint checks that the record belongs to the logged-in user (through its
  project). Other users' IDs return `404`, so they can't even be confirmed to
  exist. Helpers live in `backend/src/middleware/ownership.js`.
- **JWT secret.** Loaded once in `backend/src/config/jwt.js`; see
  [Configuration](#configuration) for the startup rules.
- **Rate limits** (`backend/src/middleware/security.js`, in memory, per process):

  | Endpoint | Limit |
  | --- | --- |
  | `POST /api/auth/login` | 10 per 15 min per IP + email, 50 per 15 min per IP |
  | `POST /api/auth/register` | 10 per hour per IP |
  | `PUT /api/auth/password` | 10 per 15 min per user |

  Over the limit, the API returns `429` with a `Retry-After` header.
- **Headers.** `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`.
  `Cross-Origin-Resource-Policy` is deliberately `cross-origin`, because the
  frontend loads media from the API's origin.
- **Uploaded and generated media** get random UUID names: PPTX, overlays,
  music, audio, videos, and slide-image folders (`<projectId>_<uuid>/`). Old
  slide images are deleted on re-import and when a project is deleted.
- **No shell injection.** The TTS voice ID is checked against the Edge voice
  name pattern and passed to `edge-tts` without a shell. Other ffmpeg arguments
  are server-generated paths, clamped numbers or whitelisted values.

**Still open:** `/uploads` is served without authentication. URLs are
unguessable, but anyone who *has* a link (shared or leaked) can open it. Fixing
that means signed URLs or an authenticated media route.

## Known gaps & gotchas

- **Jobs run inside the API process.** They resume after a restart, but you
  can't scale them out to separate worker machines. If you need that, swap
  `jobQueue.js` for Bull + Redis; the job functions in `jobs.js` stay as they are.
- A job that crashes the whole process (for example, ffmpeg running out of memory) is retried on
  every boot. Mark its row `error` by hand if that happens.
- **Project `status`** goes `processing` → `draft` on upload (or `error` if
  conversion fails) and becomes `ready` once any video renders.
- `npm run db:migrate` / `db:seed` point to `src/scripts/`, which doesn't exist.
  Use the SQL files in `database/` instead.
- `.ppt` (the old binary format) isn't supported. Re-save the deck as `.pptx`.
- Media URLs are stored as absolute URLs built from `BASE_URL`, so changing it
  later leaves old rows pointing at the old host.

---

## Troubleshooting

**"command not found: edge-tts"**

```bash
export PATH="/opt/homebrew/bin:$PATH"   # Apple Silicon
export PATH="/usr/local/bin:$PATH"      # Intel
pip3 install --force-reinstall edge-tts
```

**"LibreOffice failed to produce a PDF"**

```bash
ls /Applications/LibreOffice.app || brew install --cask libreoffice
```

**"MySQL connection refused"**

```bash
brew services start mysql
brew services list | grep mysql
```

**Login page says "Can't reach the server"**: the backend isn't running on
`:5001`, or `VITE_API_URL` points somewhere else.

**A voiceover or video is stuck on "processing"**: restart the backend. It
resumes unfinished jobs on boot. Check the backend log for the job's error.

**Apple Silicon: Homebrew not on PATH after install.** Add this to `~/.zshrc`:

```bash
eval "$(/opt/homebrew/bin/brew shellenv)"
```
