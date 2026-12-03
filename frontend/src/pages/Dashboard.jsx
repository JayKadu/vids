import { useEffect, useState, useRef, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { projectsAPI, authAPI } from "../services/api";
import { logout } from "../services/session";
import { toast, confirmDialog, errMsg } from "../store/toastStore";
import ThemeToggle from "../components/ThemeToggle";
import { Logo } from "../components/AuthLayout";

const MAX_PPTX_MB = 100; // matches backend multer limit

const STATUS = {
  draft: { label: "Draft", pill: "bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300", dot: "bg-gray-400" },
  processing: { label: "Converting", pill: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400", dot: "bg-amber-500 animate-pulse" },
  ready: { label: "Ready", pill: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400", dot: "bg-emerald-500" },
  error: { label: "Error", pill: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400", dot: "bg-red-500" },
};

const FILTERS = [
  { id: "all", label: "All" },
  { id: "draft", label: "Drafts" },
  { id: "processing", label: "Processing" },
  { id: "ready", label: "Ready" },
];

const SORTS = {
  newest: { label: "Newest first", fn: (a, b) => new Date(b.createdAt) - new Date(a.createdAt) },
  oldest: { label: "Oldest first", fn: (a, b) => new Date(a.createdAt) - new Date(b.createdAt) },
  name: { label: "Name (A–Z)", fn: (a, b) => (a.title || "").localeCompare(b.title || "") },
};

function timeAgo(date) {
  const d = new Date(date);
  const s = Math.floor((Date.now() - d) / 1000);
  if (isNaN(s)) return "";
  if (s < 60) return "just now";
  const units = [
    ["year", 31536000], ["month", 2592000], ["week", 604800],
    ["day", 86400], ["hour", 3600], ["minute", 60],
  ];
  for (const [u, n] of units) {
    const v = Math.floor(s / n);
    if (v >= 1) return `${v} ${u}${v > 1 ? "s" : ""} ago`;
  }
  return d.toLocaleDateString("en-IN");
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function initialsOf(name) {
  return name
    ? name.split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2)
    : "?";
}

function Avatar({ user, size = "w-9 h-9", text = "text-sm" }) {
  return user?.avatar_url ? (
    <img src={user.avatar_url} alt="" className={`${size} rounded-full object-cover`} />
  ) : (
    <div className={`${size} ${text} rounded-full bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center text-white font-semibold`}>
      {initialsOf(user?.name)}
    </div>
  );
}

function UserMenu({ user }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const menuRef = useRef();

  useEffect(() => {
    function handler(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) setOpen(false);
    }
    function onKey(e) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handler);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const item = "w-full flex items-center gap-3 px-4 py-2.5 text-sm transition";

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex items-center gap-1.5 rounded-full p-0.5 ring-2 ring-transparent hover:ring-blue-400/60 transition"
      >
        <Avatar user={user} />
      </button>

      {open && (
        <div role="menu" className="absolute right-0 top-12 w-64 card shadow-xl z-50 overflow-hidden animate-pop-in">
          <div className="px-4 py-4 border-b border-gray-100 dark:border-gray-700 flex items-center gap-3">
            <Avatar user={user} size="w-11 h-11" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">{user?.name || "…"}</p>
              <p className="text-xs text-gray-400 truncate">{user?.email || "…"}</p>
              {user?.role && (
                <span
                  className={`text-[11px] px-1.5 py-0.5 rounded-full font-medium mt-1 inline-block capitalize ${
                    user.role === "admin"
                      ? "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-400"
                      : "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400"
                  }`}
                >
                  {user.role}
                </span>
              )}
            </div>
          </div>

          <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700">
            <p className="text-xs font-medium text-gray-400 dark:text-gray-500 mb-2">Appearance</p>
            <ThemeToggle />
          </div>

          <div className="py-1.5">
            <button onClick={() => navigate("/profile")} className={`${item} text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700`}>
              <span className="text-base">👤</span> Profile & password
            </button>
            {user?.role === "admin" && (
              <button onClick={() => navigate("/admin")} className={`${item} text-purple-700 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-900/20`}>
                <span className="text-base">🛡</span> Admin panel
              </button>
            )}
            <div className="border-t border-gray-100 dark:border-gray-700 my-1" />
            <button onClick={() => logout()} className={`${item} text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20`}>
              <span className="text-base">🚪</span> Log out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ icon, label, value, accent }) {
  return (
    <div className="card p-4 flex items-center gap-3.5">
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center text-xl ${accent}`}>{icon}</div>
      <div>
        <p className="text-2xl font-bold text-gray-900 dark:text-white leading-none">{value}</p>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{label}</p>
      </div>
    </div>
  );
}

function ProjectCard({ p, onOpen, onDelete, index }) {
  const st = STATUS[p.status] || STATUS.draft;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => e.key === "Enter" && onOpen()}
      className="card overflow-hidden cursor-pointer group hover:-translate-y-1 hover:shadow-xl hover:shadow-blue-900/5 hover:border-blue-300 dark:hover:border-blue-700 transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 animate-slide-up"
      style={{ animationDelay: `${Math.min(index, 8) * 40}ms`, animationFillMode: "backwards" }}
    >
      <div className="aspect-video bg-gradient-to-br from-slate-800 to-slate-900 overflow-hidden relative">
        {p.thumbnail_url ? (
          <img src={p.thumbnail_url} alt="" loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-400">
            <span className="text-4xl">📊</span>
            <span className="text-xs">No slides yet</span>
          </div>
        )}

        {/* Hover overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/0 to-black/0 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
          <span className="w-12 h-12 rounded-full bg-white/90 text-blue-600 flex items-center justify-center shadow-lg scale-75 group-hover:scale-100 transition-transform">
            <svg className="w-5 h-5 ml-0.5" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.5v15l12-7.5z" /></svg>
          </span>
        </div>

        <span className={`absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-0.5 rounded-full backdrop-blur ${st.pill}`}>
          <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
          {st.label}
        </span>

        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          aria-label={`Delete ${p.title}`}
          title="Delete project"
          className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/50 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-red-600 transition"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.9 12.1A2 2 0 0116.1 21H7.9a2 2 0 01-2-1.9L5 7m5 4v6m4-6v6M15 7V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
        </button>
      </div>
      <div className="p-4">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white truncate" title={p.title}>{p.title}</h3>
        <div className="flex items-center gap-3 mt-2 text-xs text-gray-500 dark:text-gray-400">
          <span className="inline-flex items-center gap-1">
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></svg>
            {p.total_slides || 0} slide{p.total_slides === 1 ? "" : "s"}
          </span>
          <span className="text-gray-300 dark:text-gray-600">•</span>
          <span title={new Date(p.createdAt).toLocaleString("en-IN")}>{timeAgo(p.createdAt)}</span>
        </div>
      </div>
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="card overflow-hidden">
      <div className="aspect-video skeleton" />
      <div className="p-4 space-y-2.5">
        <div className="h-3.5 w-2/3 rounded skeleton" />
        <div className="h-3 w-1/3 rounded skeleton" />
      </div>
    </div>
  );
}

function EmptyState({ onCreate }) {
  const steps = [
    { icon: "📤", title: "Upload", text: "Drop in a .pptx — slides and speaker notes are extracted automatically." },
    { icon: "🎙", title: "Narrate", text: "Generate or translate scripts and pick a voice in English, हिंदी or मराठी." },
    { icon: "🎬", title: "Export", text: "Add music, transitions and captions, then render an MP4." },
  ];
  return (
    <div className="card p-8 sm:p-12 text-center relative overflow-hidden">
      <div className="absolute inset-x-0 -top-32 h-64 bg-gradient-to-b from-blue-500/10 to-transparent blur-2xl pointer-events-none" />
      <div className="relative">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center text-3xl shadow-lg shadow-blue-600/30 animate-float">
          🎞
        </div>
        <h2 className="mt-5 text-xl font-bold text-gray-900 dark:text-white">Create your first video</h2>
        <p className="mt-1.5 text-sm text-gray-500 dark:text-gray-400 max-w-md mx-auto">
          Turn any presentation into a narrated video in three simple steps.
        </p>
        <div className="grid sm:grid-cols-3 gap-4 mt-8 text-left">
          {steps.map((s, i) => (
            <div key={s.title} className="rounded-xl p-4 bg-gray-50 dark:bg-gray-900/50 border border-gray-100 dark:border-gray-700">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center">{i + 1}</span>
                <span className="font-semibold text-sm text-gray-900 dark:text-white">{s.icon} {s.title}</span>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-2 leading-relaxed">{s.text}</p>
            </div>
          ))}
        </div>
        <button onClick={onCreate} className="btn-primary mt-8 px-6 py-2.5">
          <span className="text-lg leading-none">+</span> New project
        </button>
      </div>
    </div>
  );
}

function NewProjectModal({ onClose, onCreated }) {
  const [title, setTitle] = useState("");
  const [file, setFile] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState(null); // null | "creating" | "uploading" | "processing"
  const [error, setError] = useState("");
  const fileRef = useRef();
  const titleTouched = useRef(false);
  const busy = !!stage;

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  function pickFile(f) {
    setError("");
    if (!f) return;
    if (!/\.pptx$/i.test(f.name)) {
      setError("Please choose a PowerPoint .pptx file (older .ppt files aren't supported — re-save as .pptx).");
      return;
    }
    if (f.size > MAX_PPTX_MB * 1024 * 1024) {
      setError(`That file is ${(f.size / 1048576).toFixed(0)} MB — the limit is ${MAX_PPTX_MB} MB.`);
      return;
    }
    setFile(f);
    // Suggest a title from the filename unless the user already typed one
    if (!titleTouched.current || !title.trim()) {
      setTitle(f.name.replace(/\.pptx$/i, "").replace(/[_-]+/g, " ").trim());
    }
  }

  async function handleCreate(e) {
    e?.preventDefault();
    if (!title.trim() || busy) return;
    setError("");
    setStage("creating");
    try {
      const res = await projectsAPI.create({ title: title.trim() });
      const projectId = res.data.data.id;
      if (file) {
        setStage("uploading");
        await projectsAPI.uploadPptx(projectId, file, (pct) => {
          setProgress(pct);
          if (pct >= 100) setStage("processing");
        });
        // Slides are converted in the background; the editor shows progress.
      }
      onCreated(projectId);
    } catch (err) {
      setError(errMsg(err));
      setStage(null);
      setProgress(0);
    }
  }

  const stageLabel = {
    creating: "Creating project…",
    uploading: `Uploading… ${progress}%`,
    processing: "Upload complete — opening the editor…",
  }[stage];

  return (
    <div
      className="fixed inset-0 bg-gray-950/50 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in"
      onMouseDown={() => !busy && onClose()}
    >
      <form
        onSubmit={handleCreate}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-project-title"
        className="card w-full max-w-lg shadow-2xl p-6 animate-pop-in"
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 id="new-project-title" className="text-lg font-bold text-gray-900 dark:text-white">New project</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Upload a deck to get started — you can add it later too.</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="p-1.5 -m-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-40">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <div
          onClick={() => !busy && fileRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (!busy) pickFile(e.dataTransfer.files?.[0]);
          }}
          className={`mt-5 rounded-xl border-2 border-dashed p-6 text-center cursor-pointer transition-all ${
            dragOver
              ? "border-blue-500 bg-blue-50 dark:bg-blue-900/20 scale-[1.01]"
              : file
                ? "border-emerald-300 dark:border-emerald-700 bg-emerald-50/50 dark:bg-emerald-900/10"
                : "border-gray-200 dark:border-gray-600 hover:border-blue-400 hover:bg-gray-50 dark:hover:bg-gray-900/40"
          }`}
        >
          {file ? (
            <div className="flex items-center gap-3 text-left">
              <div className="w-11 h-11 rounded-lg bg-orange-100 dark:bg-orange-900/30 text-orange-600 flex items-center justify-center font-bold text-xs shrink-0">PPTX</div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{file.name}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">{(file.size / 1048576).toFixed(1)} MB · click to change</p>
              </div>
              {!busy && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFile(null);
                  }}
                  className="text-xs text-gray-500 hover:text-red-600 px-2 py-1"
                >
                  Remove
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="w-12 h-12 mx-auto rounded-full bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 dark:text-blue-400">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M12 4v12m0-12l-4 4m4-4l4 4" /></svg>
              </div>
              <p className="mt-3 text-sm text-gray-700 dark:text-gray-300">
                <span className="font-semibold text-blue-600 dark:text-blue-400">Click to upload</span> or drag & drop
              </p>
              <p className="text-xs text-gray-400 mt-1">PowerPoint .pptx · up to {MAX_PPTX_MB} MB</p>
            </>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
          className="hidden"
          onChange={(e) => {
            pickFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />

        <label htmlFor="project-title" className="label mt-5">Project title</label>
        <input
          id="project-title"
          type="text"
          autoFocus
          value={title}
          disabled={busy}
          onChange={(e) => {
            titleTouched.current = true;
            setTitle(e.target.value);
          }}
          placeholder="e.g. Q4 Sales Presentation"
          className="input"
          maxLength={200}
        />

        {error && (
          <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        {busy && (
          <div className="mt-4">
            <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400 mb-1.5">
              <span>{stageLabel}</span>
            </div>
            <div className="w-full bg-gray-100 dark:bg-gray-700 rounded-full h-2 overflow-hidden">
              {stage === "processing" || stage === "creating" ? (
                <div className="h-full w-1/3 rounded-full bg-gradient-to-r from-blue-600 to-violet-600 animate-indeterminate" />
              ) : (
                <div className="bg-gradient-to-r from-blue-600 to-violet-600 h-full rounded-full transition-all" style={{ width: `${progress}%` }} />
              )}
            </div>
          </div>
        )}

        <div className="flex gap-3 mt-6">
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary flex-1">Cancel</button>
          <button type="submit" disabled={!title.trim() || busy} className="btn-primary flex-1">
            {busy && <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />}
            {busy ? "Working…" : file ? "Create & upload" : "Create project"}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState(() => {
    try {
      return localStorage.getItem("vidsync_sort") || "newest";
    } catch {
      return "newest";
    }
  });
  const searchRef = useRef();

  function loadProjects() {
    setLoading(true);
    setLoadError("");
    projectsAPI
      .list()
      .then((r) => setProjects(r.data.data || []))
      .catch((err) => setLoadError(errMsg(err)))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadProjects();
    authAPI.me().then((r) => setUser(r.data.data)).catch(() => {});
  }, []);

  // Refresh cards while any deck is still converting in the background
  const anyProcessing = projects.some((p) => p.status === "processing");
  useEffect(() => {
    if (!anyProcessing) return;
    const t = setInterval(() => {
      projectsAPI
        .list()
        .then((r) => setProjects(r.data.data || []))
        .catch(() => {});
    }, 5000);
    return () => clearInterval(t);
  }, [anyProcessing]);

  useEffect(() => {
    try {
      localStorage.setItem("vidsync_sort", sort);
    } catch {}
  }, [sort]);

  // Keyboard shortcuts: "/" focuses search, "n" opens New Project
  useEffect(() => {
    function onKey(e) {
      const tag = e.target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key.toLowerCase() === "n" && !showModal) {
        e.preventDefault();
        setShowModal(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showModal]);

  const stats = useMemo(
    () => ({
      total: projects.length,
      slides: projects.reduce((n, p) => n + (p.total_slides || 0), 0),
      ready: projects.filter((p) => p.status === "ready").length,
      inProgress: projects.filter((p) => p.status === "draft" || p.status === "processing").length,
    }),
    [projects],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects
      .filter((p) => filter === "all" || p.status === filter)
      .filter((p) => !q || (p.title || "").toLowerCase().includes(q))
      .sort(SORTS[sort].fn);
  }, [projects, query, filter, sort]);

  async function handleDelete(p) {
    const ok = await confirmDialog({
      title: `Delete “${p.title}”?`,
      message: "This permanently removes the project, its slides, voiceovers and videos.",
      confirmLabel: "Delete project",
      danger: true,
    });
    if (!ok) return;
    try {
      await projectsAPI.delete(p.id);
      setProjects((ps) => ps.filter((x) => x.id !== p.id));
      toast.success("Project deleted");
    } catch (err) {
      toast.error(errMsg(err), { title: "Couldn't delete project" });
    }
  }

  const firstName = user?.name?.split(" ")[0];

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 transition-colors">
      {/* Nav */}
      <header className="sticky top-0 z-40 bg-white/80 dark:bg-gray-900/80 backdrop-blur-lg border-b border-gray-200/80 dark:border-gray-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center gap-3">
          <div className="flex items-center gap-2.5">
            <Logo />
            <span className="text-lg font-bold text-gray-900 dark:text-white tracking-tight">VidSync</span>
          </div>
          <div className="flex-1" />
          <ThemeToggle compact />
          <button onClick={() => setShowModal(true)} className="btn-primary px-3 sm:px-4" title="New project (N)">
            <span className="text-lg leading-none">+</span>
            <span className="hidden sm:inline">New project</span>
          </button>
          <UserMenu user={user} />
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        {/* Greeting */}
        <div className="mb-8">
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white tracking-tight">
            {greeting()}
            {firstName ? `, ${firstName}` : ""} 👋
          </h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1">
            {stats.total
              ? `You have ${stats.total} project${stats.total === 1 ? "" : "s"}. Pick up where you left off.`
              : "Let's turn your first presentation into a video."}
          </p>
        </div>

        {!loading && stats.total > 0 && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-8">
            <StatCard icon="📁" label="Projects" value={stats.total} accent="bg-blue-50 dark:bg-blue-900/30" />
            <StatCard icon="🖼" label="Slides" value={stats.slides} accent="bg-violet-50 dark:bg-violet-900/30" />
            <StatCard icon="✅" label="Videos ready" value={stats.ready} accent="bg-emerald-50 dark:bg-emerald-900/30" />
            <StatCard icon="✏️" label="In progress" value={stats.inProgress} accent="bg-amber-50 dark:bg-amber-900/30" />
          </div>
        )}

        {/* Toolbar */}
        {!loading && stats.total > 0 && (
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center mb-5">
            <div className="relative flex-1 sm:max-w-xs">
              <svg className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><circle cx="11" cy="11" r="7" /><path strokeLinecap="round" d="M20 20l-3.5-3.5" /></svg>
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && (setQuery(""), e.currentTarget.blur())}
                placeholder="Search projects"
                aria-label="Search projects"
                className="input pl-9 pr-10 py-2"
              />
              <span className="kbd absolute right-2 top-1/2 -translate-y-1/2 hidden sm:inline-flex">/</span>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-gray-100 dark:bg-gray-800 overflow-x-auto">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition ${
                    filter === f.id
                      ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm"
                      : "text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="sm:ml-auto">
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort projects" className="input py-2 pr-8 w-auto cursor-pointer">
                {Object.entries(SORTS).map(([k, v]) => (
                  <option key={k} value={k}>{v.label}</option>
                ))}
              </select>
            </div>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}
          </div>
        ) : loadError ? (
          <div className="card p-10 text-center">
            <p className="text-3xl">⚠️</p>
            <p className="mt-3 font-semibold text-gray-900 dark:text-white">Couldn't load your projects</p>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{loadError}</p>
            <button onClick={loadProjects} className="btn-secondary mt-5">Try again</button>
          </div>
        ) : projects.length === 0 ? (
          <EmptyState onCreate={() => setShowModal(true)} />
        ) : visible.length === 0 ? (
          <div className="card p-10 text-center">
            <p className="text-3xl">🔍</p>
            <p className="mt-3 font-semibold text-gray-900 dark:text-white">No matching projects</p>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Try a different search or filter.</p>
            <button onClick={() => { setQuery(""); setFilter("all"); }} className="btn-secondary mt-5">Clear filters</button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {visible.map((p, i) => (
              <ProjectCard key={p.id} p={p} index={i} onOpen={() => navigate(`/editor/${p.id}`)} onDelete={() => handleDelete(p)} />
            ))}
          </div>
        )}

        {!loading && stats.total > 0 && (
          <p className="hidden sm:block text-center text-xs text-gray-400 dark:text-gray-500 mt-10">
            Tip: press <span className="kbd">N</span> for a new project, <span className="kbd">/</span> to search
          </p>
        )}
      </main>

      {showModal && (
        <NewProjectModal
          onClose={() => setShowModal(false)}
          onCreated={(id) => {
            setShowModal(false);
            toast.success("Project created");
            navigate(`/editor/${id}`);
          }}
        />
      )}
    </div>
  );
}
