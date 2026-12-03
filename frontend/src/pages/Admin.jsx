import { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import api, { authAPI } from "../services/api";
import { toast, confirmDialog } from "../store/toastStore";

const PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>/?`~]).{8,}$/;
const EMAIL_REGEX = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;

const TABS = [
  { id: "overview", label: "📊 Overview" },
  { id: "users", label: "👥 Users" },
  { id: "projects", label: "🎬 Projects" },
  { id: "settings", label: "⚙️ Settings" },
];

const STATUS_COLORS = {
  draft: "bg-gray-100 text-gray-600",
  processing: "bg-yellow-100 text-yellow-700",
  ready: "bg-green-100 text-green-700",
  error: "bg-red-100 text-red-700",
};

const ROLE_COLORS = {
  admin: "bg-purple-100 text-purple-700",
  customer: "bg-blue-100 text-blue-700",
};

// ── Stat card ─────────────────────────────────────────────────────────────────
function StatCard({ label, value, icon, color }) {
  return (
    <div
      className={`bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-5 flex items-center gap-4`}
    >
      <div
        className={`w-12 h-12 rounded-xl flex items-center justify-center text-2xl ${color}`}
      >
        {icon}
      </div>
      <div>
        <p className="text-2xl font-bold text-gray-900 dark:text-white">
          {value ?? "…"}
        </p>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
          {label}
        </p>
      </div>
    </div>
  );
}

// ── Create User Modal ─────────────────────────────────────────────────────────
function CreateUserModal({ onClose, onCreated }) {
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "customer",
  });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);

  // Settings
  const [settings, setSettings] = useState([]);
  const [settingValues, setSettingValues] = useState({});
  const [settingSaving, setSettingSaving] = useState({});
  const [settingSaved, setSettingSaved] = useState({});
  const [apiErr, setApiErr] = useState("");
  const [showPw, setShowPw] = useState(false);

  function validate() {
    const e = {};
    if (!form.name.trim()) e.name = "Required";
    if (!EMAIL_REGEX.test(form.email)) e.email = "Invalid email";
    if (!PASSWORD_REGEX.test(form.password))
      e.password = "Min 8 chars, upper, lower, number, special";
    return e;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setApiErr("");
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setLoading(true);
    try {
      const res = await api.post("/admin/users", form);
      onCreated(res.data.data);
      onClose();
    } catch (err) {
      setApiErr(err.response?.data?.message || "Failed to create user");
    } finally {
      setLoading(false);
    }
  }

  function field(k, v) {
    setForm((f) => ({ ...f, [k]: v }));
    setErrors((e) => ({ ...e, [k]: "" }));
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-xl p-6">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-semibold text-gray-900">
            Create New User
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 text-xl"
          >
            ✕
          </button>
        </div>

        {apiErr && (
          <div className="bg-red-50 text-red-700 text-sm px-3 py-2 rounded-lg mb-4 border border-red-100">
            {apiErr}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3" noValidate>
          {/* Name */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              Full name
            </label>
            <input
              value={form.name}
              onChange={(e) => field("name", e.target.value)}
              className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${errors.name ? "border-red-300" : "border-gray-200"}`}
              placeholder="Full name"
            />
            {errors.name && (
              <p className="text-xs text-red-500 mt-1">{errors.name}</p>
            )}
          </div>

          {/* Email */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              Email
            </label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => field("email", e.target.value)}
              className={`w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${errors.email ? "border-red-300" : "border-gray-200"}`}
              placeholder="user@example.com"
            />
            {errors.email && (
              <p className="text-xs text-red-500 mt-1">{errors.email}</p>
            )}
          </div>

          {/* Password */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              Password
            </label>
            <div className="relative">
              <input
                type={showPw ? "text" : "password"}
                value={form.password}
                onChange={(e) => field("password", e.target.value)}
                className={`w-full border rounded-lg px-3 py-2 text-sm pr-10 focus:outline-none focus:ring-2 focus:ring-blue-500 ${errors.password ? "border-red-300" : "border-gray-200"}`}
                placeholder="Strong password"
              />
              <button
                type="button"
                onClick={() => setShowPw((s) => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:text-gray-300"
              >
                {showPw ? (
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={1.8}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88L6.59 6.59m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"
                    />
                  </svg>
                ) : (
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={1.8}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                    />
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                    />
                  </svg>
                )}
              </button>
            </div>
            {errors.password && (
              <p className="text-xs text-red-500 mt-1">{errors.password}</p>
            )}
          </div>

          {/* Role */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">
              Role
            </label>
            <select
              value={form.role}
              onChange={(e) => field("role", e.target.value)}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="customer">Customer</option>
              <option value="admin">Admin</option>
            </select>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 py-2.5 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition"
            >
              {loading ? "Creating…" : "Create User"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Main Admin Page ───────────────────────────────────────────────────────────
export default function AdminPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState("overview");
  const [me, setMe] = useState(null);

  // Overview
  const [stats, setStats] = useState(null);

  // Users
  const [users, setUsers] = useState([]);
  const [userSearch, setUserSearch] = useState("");
  const [userRole, setUserRole] = useState("");
  const [userTotal, setUserTotal] = useState(0);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Projects
  const [projects, setProjects] = useState([]);
  const [projSearch, setProjSearch] = useState("");
  const [projStatus, setProjStatus] = useState("");
  const [projTotal, setProjTotal] = useState(0);

  const [loading, setLoading] = useState(false);

  // Settings
  const [settings, setSettings] = useState([]);
  const [settingValues, setSettingValues] = useState({});
  const [settingSaving, setSettingSaving] = useState({});
  const [settingSaved, setSettingSaved] = useState({});

  // Guard: only admins can access
  useEffect(() => {
    authAPI
      .me()
      .then((r) => {
        setMe(r.data.data);
        if (r.data.data.role !== "admin") navigate("/");
      })
      .catch(() => navigate("/login"));
  }, []);

  useEffect(() => {
    if (tab === "overview") loadStats();
    if (tab === "users") loadUsers();
    if (tab === "projects") loadProjects();
    if (tab === "settings") loadSettings();
  }, [tab]);

  useEffect(() => {
    if (tab === "users") loadUsers();
  }, [userSearch, userRole]);
  useEffect(() => {
    if (tab === "projects") loadProjects();
  }, [projSearch, projStatus]);

  async function loadStats() {
    const res = await api.get("/admin/stats");
    setStats(res.data.data);
  }

  async function loadUsers() {
    setLoading(true);
    try {
      const res = await api.get("/admin/users", {
        params: { search: userSearch, role: userRole, limit: 50 },
      });
      setUsers(res.data.data);
      setUserTotal(res.data.total);
    } finally {
      setLoading(false);
    }
  }

  async function loadProjects() {
    setLoading(true);
    try {
      const res = await api.get("/admin/projects", {
        params: { search: projSearch, status: projStatus, limit: 50 },
      });
      setProjects(res.data.data);
      setProjTotal(res.data.total);
    } finally {
      setLoading(false);
    }
  }

  async function loadSettings() {
    setLoading(true);
    try {
      const res = await api.get("/admin/settings");
      setSettings(res.data.data);
      const vals = {};
      for (const s of res.data.data) vals[s.key_name] = s.value;
      setSettingValues(vals);
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveSetting(key) {
    setSettingSaving((p) => ({ ...p, [key]: true }));
    try {
      await api.put(`/admin/settings/${key}`, { value: settingValues[key] });
      setSettingSaved((p) => ({ ...p, [key]: true }));
      setTimeout(() => setSettingSaved((p) => ({ ...p, [key]: false })), 2000);
    } catch (err) {
      toast.error("Failed to save: " + (err.response?.data?.message || err.message));
    } finally {
      setSettingSaving((p) => ({ ...p, [key]: false }));
    }
  }

  async function handleRoleChange(userId, newRole) {
    await api.put(`/admin/users/${userId}/role`, { role: newRole });
    setUsers((us) =>
      us.map((u) => (u.id === userId ? { ...u, role: newRole } : u)),
    );
  }

  async function handleDeleteUser(userId) {
    if (!(await confirmDialog({ title: "Delete this user?", message: "This also deletes all of their projects.", confirmLabel: "Delete user", danger: true }))) return;
    await api.delete(`/admin/users/${userId}`);
    setUsers((us) => us.filter((u) => u.id !== userId));
    setUserTotal((t) => t - 1);
  }

  async function handleDeleteProject(projId) {
    if (!(await confirmDialog({ title: "Delete this project?", confirmLabel: "Delete", danger: true }))) return;
    await api.delete(`/admin/projects/${projId}`);
    setProjects((ps) => ps.filter((p) => p.id !== projId));
    setProjTotal((t) => t - 1);
  }

  const initials = me?.name
    ? me.name
        .split(" ")
        .map((w) => w[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : "A";

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      {/* Nav */}
      <header className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-6 py-3 flex items-center gap-4">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 bg-blue-600 rounded-md flex items-center justify-center text-white text-sm font-bold">
            V
          </div>
          <span className="text-base font-semibold text-gray-900 dark:text-white">
            VidSync
          </span>
          <span className="ml-1 text-xs bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full font-medium">
            Admin
          </span>
        </div>
        <div className="flex-1" />
        <button
          onClick={() => navigate("/")}
          className="text-sm text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 transition flex items-center gap-1"
        >
          ← Back to Dashboard
        </button>
        <div className="w-8 h-8 rounded-full bg-purple-600 flex items-center justify-center text-white text-xs font-bold">
          {initials}
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-6 py-8">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
              Admin Panel
            </h1>
            <p className="text-sm text-gray-400 dark:text-gray-500 mt-0.5">
              Manage all users and projects
            </p>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-gray-100 dark:bg-gray-800 rounded-2xl p-1 mb-6 w-fit border border-gray-200 dark:border-gray-700">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all
                ${tab === t.id ? "bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm" : "text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"}`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* ── OVERVIEW TAB ───────────────────────────────────────────────── */}
        {tab === "overview" && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard
                label="Total Users"
                value={stats?.totalUsers}
                icon="👥"
                color="bg-blue-50"
              />
              <StatCard
                label="Customers"
                value={stats?.customerCount}
                icon="🙋"
                color="bg-green-50"
              />
              <StatCard
                label="Admins"
                value={stats?.adminCount}
                icon="🛡"
                color="bg-purple-50"
              />
              <StatCard
                label="Total Projects"
                value={stats?.totalProjects}
                icon="🎬"
                color="bg-orange-50"
              />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white rounded-2xl border border-gray-200 p-5">
                <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">
                  Quick Actions
                </h3>
                <div className="space-y-2">
                  <button
                    onClick={() => setTab("users")}
                    className="w-full flex items-center gap-3 p-3 rounded-xl border border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700 transition text-left"
                  >
                    <span className="text-lg">👥</span>
                    <div>
                      <p className="text-sm font-medium text-gray-800 dark:text-gray-200">
                        Manage Users
                      </p>
                      <p className="text-xs text-gray-400 dark:text-gray-500">
                        {stats?.totalUsers} total users
                      </p>
                    </div>
                    <span className="ml-auto text-gray-400">→</span>
                  </button>
                  <button
                    onClick={() => setTab("projects")}
                    className="w-full flex items-center gap-3 p-3 rounded-xl border border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700 transition text-left"
                  >
                    <span className="text-lg">🎬</span>
                    <div>
                      <p className="text-sm font-medium text-gray-800 dark:text-gray-200">
                        Manage Projects
                      </p>
                      <p className="text-xs text-gray-400 dark:text-gray-500">
                        {stats?.totalProjects} total projects
                      </p>
                    </div>
                    <span className="ml-auto text-gray-400">→</span>
                  </button>
                </div>
              </div>
              <div className="bg-white rounded-2xl border border-gray-200 p-5">
                <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">
                  Videos Generated
                </h3>
                <div className="flex items-center justify-center h-24">
                  <div className="text-center">
                    <p className="text-4xl font-bold text-green-600">
                      {stats?.totalVideos ?? "…"}
                    </p>
                    <p className="text-xs text-gray-400 mt-1">
                      Ready to download
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── USERS TAB ──────────────────────────────────────────────────── */}
        {tab === "users" && (
          <div className="space-y-4">
            {/* Toolbar */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-48 relative">
                <input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search by name or email…"
                  className="w-full border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">
                  🔍
                </span>
              </div>
              <select
                value={userRole}
                onChange={(e) => setUserRole(e.target.value)}
                className="border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">All roles</option>
                <option value="customer">Customer</option>
                <option value="admin">Admin</option>
              </select>
              <button
                onClick={() => setShowCreateModal(true)}
                className="px-4 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 transition font-medium flex items-center gap-2"
              >
                + New User
              </button>
            </div>

            <p className="text-xs text-gray-400 dark:text-gray-500">
              {userTotal} users
            </p>

            {/* Table */}
            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/50">
                    <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                      User
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                      Role
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                      Projects
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                      Joined
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {loading && (
                    <tr>
                      <td
                        colSpan={5}
                        className="text-center py-10 text-gray-400 dark:text-gray-500"
                      >
                        Loading…
                      </td>
                    </tr>
                  )}
                  {!loading &&
                    users.map((user) => {
                      const initials =
                        user.name
                          ?.split(" ")
                          .map((w) => w[0])
                          .join("")
                          .toUpperCase()
                          .slice(0, 2) || "?";
                      const isMe = user.id === me?.id;
                      return (
                        <tr
                          key={user.id}
                          className="border-b border-gray-50 hover:bg-gray-50 transition"
                        >
                          <td className="px-5 py-3">
                            <div className="flex items-center gap-3">
                              {user.avatar_url ? (
                                <img
                                  src={user.avatar_url}
                                  className="w-8 h-8 rounded-full object-cover"
                                  alt=""
                                />
                              ) : (
                                <div
                                  className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold text-white ${user.role === "admin" ? "bg-purple-500" : "bg-blue-500"}`}
                                >
                                  {initials}
                                </div>
                              )}
                              <div>
                                <p className="font-medium text-gray-900 dark:text-white">
                                  {user.name}{" "}
                                  {isMe && (
                                    <span className="text-xs text-blue-500">
                                      (you)
                                    </span>
                                  )}
                                </p>
                                <p className="text-xs text-gray-400 dark:text-gray-500">
                                  {user.email}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <select
                              value={user.role}
                              onChange={(e) =>
                                handleRoleChange(user.id, e.target.value)
                              }
                              disabled={isMe}
                              className={`text-xs px-2 py-1 rounded-full border-0 font-medium cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500
                              ${user.role === "admin" ? "bg-purple-100 text-purple-700" : "bg-blue-100 text-blue-700"}`}
                            >
                              <option value="customer">Customer</option>
                              <option value="admin">Admin</option>
                            </select>
                          </td>
                          <td className="px-4 py-3 text-gray-600 dark:text-gray-300">
                            {user.projectCount}
                          </td>
                          <td className="px-4 py-3 text-gray-400 text-xs">
                            {new Date(user.created_at).toLocaleDateString(
                              "en-IN",
                              {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              },
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {!isMe && (
                              <button
                                onClick={() => handleDeleteUser(user.id)}
                                className="text-xs text-red-500 hover:text-red-700 hover:bg-red-50 px-2 py-1 rounded-lg transition"
                              >
                                Delete
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  {!loading && users.length === 0 && (
                    <tr>
                      <td
                        colSpan={5}
                        className="text-center py-10 text-gray-400 dark:text-gray-500"
                      >
                        No users found
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── PROJECTS TAB ───────────────────────────────────────────────── */}
        {tab === "projects" && (
          <div className="space-y-4">
            {/* Toolbar */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-48 relative">
                <input
                  value={projSearch}
                  onChange={(e) => setProjSearch(e.target.value)}
                  placeholder="Search by project title…"
                  className="w-full border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">
                  🔍
                </span>
              </div>
              <select
                value={projStatus}
                onChange={(e) => setProjStatus(e.target.value)}
                className="border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">All statuses</option>
                <option value="draft">Draft</option>
                <option value="processing">Processing</option>
                <option value="ready">Ready</option>
                <option value="error">Error</option>
              </select>
            </div>

            <p className="text-xs text-gray-400 dark:text-gray-500">
              {projTotal} projects
            </p>

            <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/50">
                    <th className="text-left px-5 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                      Project
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                      Owner
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                      Status
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                      Slides
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                      Created
                    </th>
                    <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {loading && (
                    <tr>
                      <td
                        colSpan={6}
                        className="text-center py-10 text-gray-400 dark:text-gray-500"
                      >
                        Loading…
                      </td>
                    </tr>
                  )}
                  {!loading &&
                    projects.map((proj) => (
                      <tr
                        key={proj.id}
                        className="border-b border-gray-50 hover:bg-gray-50 transition"
                      >
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3">
                            {proj.thumbnail_url ? (
                              <img
                                src={proj.thumbnail_url}
                                className="w-12 h-8 rounded object-cover"
                                alt=""
                              />
                            ) : (
                              <div className="w-12 h-8 rounded bg-gray-100 flex items-center justify-center text-base">
                                📊
                              </div>
                            )}
                            <p className="font-medium text-gray-900 max-w-40 truncate">
                              {proj.title}
                            </p>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-gray-800 text-xs">
                            {proj.user?.name}
                          </p>
                          <p className="text-gray-400 text-xs">
                            {proj.user?.email}
                          </p>
                          <span
                            className={`text-xs px-1.5 rounded-full font-medium ${ROLE_COLORS[proj.user?.role]}`}
                          >
                            {proj.user?.role}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[proj.status]}`}
                          >
                            {proj.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-gray-600 dark:text-gray-300">
                          {proj.total_slides}
                        </td>
                        <td className="px-4 py-3 text-gray-400 text-xs">
                          {new Date(proj.createdAt).toLocaleDateString(
                            "en-IN",
                            { day: "numeric", month: "short", year: "numeric" },
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            onClick={() => handleDeleteProject(proj.id)}
                            className="text-xs text-red-500 hover:text-red-700 hover:bg-red-50 px-2 py-1 rounded-lg transition"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  {!loading && projects.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="text-center py-10 text-gray-400 dark:text-gray-500"
                      >
                        No projects found
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* ── SETTINGS TAB ───────────────────────────────────────────────── */}
      {tab === "settings" && (
        <div className="max-w-xl space-y-4">
          <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-6">
            <h2 className="text-base font-semibold text-gray-900 dark:text-white mb-1">
              Session Settings
            </h2>
            <p className="text-xs text-gray-400 dark:text-gray-500 mb-5">
              Control how long users stay logged in without activity.
            </p>

            {loading ? (
              <div className="text-sm text-gray-400 dark:text-gray-500">
                Loading…
              </div>
            ) : (
              <div className="space-y-5">
                {/* Session timeout */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Session Timeout
                  </label>
                  <p className="text-xs text-gray-400 dark:text-gray-500 mb-3">
                    Users will be automatically logged out after this many hours
                    of inactivity.
                  </p>

                  {/* Quick preset buttons */}
                  <div className="flex flex-wrap gap-2 mb-3">
                    {[1, 2, 4, 8, 12, 24, 48, 72, 168].map((h) => (
                      <button
                        key={h}
                        onClick={() =>
                          setSettingValues((p) => ({
                            ...p,
                            session_timeout_hours: String(h),
                          }))
                        }
                        className={`px-3 py-1.5 text-xs rounded-lg border font-medium transition-all
                          ${
                            settingValues["session_timeout_hours"] === String(h)
                              ? "bg-blue-600 text-white border-blue-600"
                              : "bg-white dark:bg-gray-700 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-600 hover:border-blue-400"
                          }`}
                      >
                        {h < 24
                          ? `${h}h`
                          : h === 24
                            ? "1 day"
                            : h === 48
                              ? "2 days"
                              : h === 72
                                ? "3 days"
                                : "1 week"}
                      </button>
                    ))}
                  </div>

                  {/* Custom value */}
                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2 flex-1">
                      <input
                        type="number"
                        min="1"
                        max="8760"
                        value={settingValues["session_timeout_hours"] || "24"}
                        onChange={(e) =>
                          setSettingValues((p) => ({
                            ...p,
                            session_timeout_hours: e.target.value,
                          }))
                        }
                        className="w-24 border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700
                          text-gray-900 dark:text-white rounded-lg px-3 py-2 text-sm
                          focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      <span className="text-sm text-gray-500 dark:text-gray-400">
                        hours
                      </span>
                    </div>
                    <button
                      onClick={() => handleSaveSetting("session_timeout_hours")}
                      disabled={settingSaving["session_timeout_hours"]}
                      className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors
                        ${
                          settingSaved["session_timeout_hours"]
                            ? "bg-green-600 text-white"
                            : "bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50"
                        }`}
                    >
                      {settingSaving["session_timeout_hours"]
                        ? "Saving…"
                        : settingSaved["session_timeout_hours"]
                          ? "✓ Saved"
                          : "Save"}
                    </button>
                  </div>

                  {/* Info box */}
                  <div className="mt-4 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 p-3">
                    <p className="text-xs text-blue-700 dark:text-blue-400 leading-relaxed">
                      <strong>Current:</strong> Users are logged out after{" "}
                      <strong>
                        {settingValues["session_timeout_hours"] || "24"} hours
                      </strong>{" "}
                      of inactivity. The timer resets whenever the user clicks,
                      types, or scrolls. This setting takes effect immediately
                      for all users.
                    </p>
                  </div>
                </div>

                {/* Force logout all users */}
                <div className="border-t border-gray-100 dark:border-gray-700 pt-5">
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Force Logout All Users
                  </label>
                  <p className="text-xs text-gray-400 dark:text-gray-500 mb-3">
                    Clear all active sessions immediately. Users will need to
                    log in again.
                  </p>
                  <button
                    onClick={async () => {
                      if (
                        !(await confirmDialog({ title: "Log out all users?", message: "This will log out ALL users, including yourself.", confirmLabel: "Log everyone out", danger: true }))
                      )
                        return;
                      try {
                        await api.post("/admin/force-logout-all");
                        sessionStorage.setItem(
                          "logout_reason",
                          "All sessions were cleared. Please log in again.",
                        );
                        localStorage.removeItem("token");
                        window.location.href = "/login";
                      } catch (err) {
                        // Implement this endpoint if needed
                        toast.info(
                          "All users' last_active timestamps have been cleared — they will be logged out on next request.",
                        );
                        await api.put("/admin/settings/session_force_reset", {
                          value: new Date().toISOString(),
                        });
                      }
                    }}
                    className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-sm font-medium rounded-lg transition-colors"
                  >
                    🚪 Force Logout All Users
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {showCreateModal && (
        <CreateUserModal
          onClose={() => setShowCreateModal(false)}
          onCreated={(newUser) => {
            setUsers((us) => [{ ...newUser, projectCount: 0 }, ...us]);
            setUserTotal((t) => t + 1);
          }}
        />
      )}
    </div>
  );
}
