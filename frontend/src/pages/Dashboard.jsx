import { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { projectsAPI, authAPI } from "../services/api";
import ThemeToggle from "../components/ThemeToggle";

const STATUS_COLORS = {
  draft: "bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300",
  processing:
    "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-400",
  ready: "bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400",
  error: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400",
};

function UserMenu() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [open, setOpen] = useState(false);
  const menuRef = useRef();

  useEffect(() => {
    authAPI
      .me()
      .then((r) => setUser(r.data.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    function handler(e) {
      if (menuRef.current && !menuRef.current.contains(e.target))
        setOpen(false);
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  function handleLogout() {
    localStorage.removeItem("token");
    navigate("/login");
  }

  const initials = user?.name
    ? user.name
        .split(" ")
        .map((w) => w[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : "?";

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 group"
      >
        {user?.avatar_url ? (
          <img
            src={user.avatar_url}
            alt={user.name}
            className="w-9 h-9 rounded-full object-cover border-2 border-gray-200 dark:border-gray-600 group-hover:border-blue-400 transition"
          />
        ) : (
          <div
            className="w-9 h-9 rounded-full bg-blue-600 flex items-center justify-center
              text-white text-sm font-semibold border-2 border-transparent group-hover:border-blue-400 transition"
          >
            {user ? initials : "?"}
          </div>
        )}
        <svg
          className={`w-3.5 h-3.5 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M19 9l-7 7-7-7"
          />
        </svg>
      </button>

      {open && (
        <div
          className="absolute right-0 top-12 w-64 bg-white dark:bg-gray-800
          rounded-2xl shadow-xl border border-gray-100 dark:border-gray-700 z-50 overflow-hidden"
        >
          {/* User info */}
          <div className="px-4 py-4 border-b border-gray-100 dark:border-gray-700 flex items-center gap-3">
            {user?.avatar_url ? (
              <img
                src={user.avatar_url}
                className="w-11 h-11 rounded-full object-cover flex-shrink-0"
                alt=""
              />
            ) : (
              <div
                className="w-11 h-11 rounded-full bg-blue-600 flex items-center justify-center
                  text-white text-sm font-bold flex-shrink-0"
              >
                {initials}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">
                {user?.name || "…"}
              </p>
              <p className="text-xs text-gray-400 truncate">
                {user?.email || "…"}
              </p>
              {user?.role && (
                <span
                  className={`text-xs px-1.5 py-0.5 rounded-full font-medium mt-0.5 inline-block
                  ${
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

          {/* Theme toggle inside dropdown */}
          <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700">
            <p className="text-xs font-medium text-gray-400 dark:text-gray-500 mb-2">
              Appearance
            </p>
            <ThemeToggle />
          </div>

          {/* Actions */}
          <div className="py-1.5">
            <button
              onClick={() => {
                setOpen(false);
                navigate("/profile");
              }}
              className="w-full flex items-center gap-3 px-4 py-2.5 text-sm
                text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition"
            >
              <span className="text-base">👤</span> Edit Profile & Password
            </button>
            {user?.role === "admin" && (
              <button
                onClick={() => {
                  setOpen(false);
                  navigate("/admin");
                }}
                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm
                  text-purple-700 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-900/20 transition"
              >
                <span className="text-base">🛡</span> Admin Panel
              </button>
            )}
            <div className="border-t border-gray-100 dark:border-gray-700 my-1" />
            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-4 py-2.5 text-sm
                text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition"
            >
              <span className="text-base">🚪</span> Log out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [pptxFile, setPptxFile] = useState(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef();

  useEffect(() => {
    projectsAPI
      .list()
      .then((r) => setProjects(r.data.data))
      .finally(() => setLoading(false));
  }, []);

  async function handleCreate() {
    if (!newTitle.trim()) return;
    setUploading(true);
    try {
      const res = await projectsAPI.create({ title: newTitle });
      const projectId = res.data.data.id;
      if (pptxFile) {
        setUploadProgress(5);
        await projectsAPI.uploadPptx(projectId, pptxFile, (pct) =>
          setUploadProgress(pct),
        );
      }
      setShowModal(false);
      setNewTitle("");
      setPptxFile(null);
      navigate(`/editor/${projectId}`);
    } catch (err) {
      alert("Error: " + err.message);
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  }

  async function handleDelete(e, id) {
    e.stopPropagation();
    if (!confirm("Delete this project?")) return;
    await projectsAPI.delete(id);
    setProjects((ps) => ps.filter((p) => p.id !== id));
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 transition-colors">
      {/* Nav */}
      <header className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-6 py-3 flex items-center gap-4">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 bg-blue-600 rounded-md flex items-center justify-center text-white text-sm font-bold">
            V
          </div>
          <span className="text-lg font-semibold text-gray-900 dark:text-white">
            VidSync
          </span>
        </div>
        <div className="flex-1" />
        {/* Theme toggle in navbar (compact) */}
        <ThemeToggle compact />
        <button
          onClick={() => setShowModal(true)}
          className="px-4 py-1.5 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 transition font-medium"
        >
          + New Project
        </button>
        <UserMenu />
      </header>

      <main className="max-w-5xl mx-auto px-6 py-8">
        <h1 className="text-xl font-semibold text-gray-900 dark:text-white mb-6">
          My Projects
        </h1>

        {loading ? (
          <div className="text-center py-16 text-gray-400">Loading…</div>
        ) : projects.length === 0 ? (
          <div className="text-center py-24 border-2 border-dashed border-gray-200 dark:border-gray-700 rounded-xl">
            <p className="text-gray-400 mb-3 text-lg">No projects yet</p>
            <button
              onClick={() => setShowModal(true)}
              className="px-5 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition text-sm font-medium"
            >
              + Create Project
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {projects.map((p) => (
              <div
                key={p.id}
                onClick={() => navigate(`/editor/${p.id}`)}
                className="bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700
                  rounded-xl overflow-hidden hover:border-blue-400 hover:shadow-md transition-all cursor-pointer group"
              >
                <div className="aspect-video bg-gray-800 dark:bg-gray-900 overflow-hidden relative">
                  {p.thumbnail_url ? (
                    <img
                      src={p.thumbnail_url}
                      alt={p.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-4xl">
                      📊
                    </div>
                  )}
                  <button
                    onClick={(e) => handleDelete(e, p.id)}
                    className="absolute top-2 right-2 w-7 h-7 bg-black/50 text-white rounded-full
                      hidden group-hover:flex items-center justify-center hover:bg-red-600 transition text-xs"
                  >
                    ✕
                  </button>
                </div>
                <div className="p-3">
                  <h3 className="text-sm font-medium text-gray-900 dark:text-white truncate">
                    {p.title}
                  </h3>
                  <div className="flex items-center justify-between mt-1.5">
                    <span className="text-xs text-gray-400">
                      {p.total_slides} slides
                    </span>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full ${STATUS_COLORS[p.status]}`}
                    >
                      {p.status}
                    </span>
                  </div>
                  <p className="text-xs text-gray-400 mt-1">
                    {new Date(p.createdAt).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Create modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-gray-800 rounded-2xl w-full max-w-md shadow-xl p-6">
            <h2 className="text-lg font-semibold text-gray-900 dark:text-white mb-4">
              New Project
            </h2>
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
              Project title
            </label>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="e.g. Q4 Sales Presentation"
              className="w-full border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700
                text-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm mb-4
                focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
              Upload PowerPoint (.pptx)
            </label>
            <div
              onClick={() => fileRef.current?.click()}
              className="border-2 border-dashed border-gray-200 dark:border-gray-600 rounded-xl p-6
                text-center cursor-pointer hover:border-blue-400 transition"
            >
              {pptxFile ? (
                <p className="text-sm text-blue-600 font-medium">
                  {pptxFile.name}
                </p>
              ) : (
                <>
                  <p className="text-2xl mb-2">📤</p>
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    Click to select a .pptx file
                  </p>
                </>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept=".pptx"
              className="hidden"
              onChange={(e) => setPptxFile(e.target.files?.[0] || null)}
            />
            {uploading && (
              <div className="mt-4">
                <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400 mb-1">
                  <span>Processing…</span>
                  <span>{uploadProgress}%</span>
                </div>
                <div className="w-full bg-gray-100 dark:bg-gray-700 rounded-full h-1.5">
                  <div
                    className="bg-blue-600 h-1.5 rounded-full transition-all"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}
            <div className="flex gap-3 mt-6">
              <button
                onClick={() => setShowModal(false)}
                disabled={uploading}
                className="flex-1 py-2 border border-gray-200 dark:border-gray-600
                  text-gray-600 dark:text-gray-300 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-700 transition"
              >
                Cancel
              </button>
              <button
                onClick={handleCreate}
                disabled={!newTitle.trim() || uploading}
                className="flex-1 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium
                  hover:bg-blue-700 disabled:opacity-50 transition"
              >
                {uploading ? "Creating…" : "Create Project"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
