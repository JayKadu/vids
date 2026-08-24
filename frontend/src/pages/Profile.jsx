import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { authAPI } from "../services/api";
import api from "../services/api";
import ThemeToggle from "../components/ThemeToggle";

const PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]).{8,}$/;

const PASSWORD_RULES = [
  { label: "At least 8 characters", test: (p) => p.length >= 8 },
  { label: "1 uppercase letter (A–Z)", test: (p) => /[A-Z]/.test(p) },
  { label: "1 lowercase letter (a–z)", test: (p) => /[a-z]/.test(p) },
  { label: "1 number (0–9)", test: (p) => /\d/.test(p) },
  {
    label: "1 special character (!@#$…)",
    test: (p) => /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/.test(p),
  },
];

function PasswordStrength({ password }) {
  if (!password) return null;
  const passed = PASSWORD_RULES.filter((r) => r.test(password)).length;
  const colors = [
    "bg-red-400",
    "bg-red-400",
    "bg-orange-400",
    "bg-yellow-400",
    "bg-green-500",
  ];
  const labels = ["Very weak", "Weak", "Fair", "Good", "Strong"];
  return (
    <div className="mt-2 space-y-2">
      <div className="flex gap-1">
        {[0, 1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className={`h-1.5 flex-1 rounded-full transition-all ${i < passed ? colors[passed - 1] : "bg-gray-200 dark:bg-gray-600"}`}
          />
        ))}
      </div>
      <p
        className={`text-xs font-medium ${passed >= 5 ? "text-green-600 dark:text-green-400" : passed >= 3 ? "text-yellow-600 dark:text-yellow-400" : "text-red-500 dark:text-red-400"}`}
      >
        {labels[passed - 1] || "Very weak"}
      </p>
      <ul className="space-y-0.5">
        {PASSWORD_RULES.map((rule) => (
          <li
            key={rule.label}
            className={`text-xs flex items-center gap-1.5 transition-colors
              ${rule.test(password) ? "text-green-600 dark:text-green-400" : "text-gray-400 dark:text-gray-500"}`}
          >
            <span>{rule.test(password) ? "✓" : "○"}</span>
            {rule.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function ProfilePage() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const [pwForm, setPwForm] = useState({ current: "", newPw: "", confirm: "" });
  const [pwError, setPwError] = useState("");
  const [pwSuccess, setPwSuccess] = useState("");
  const [pwLoading, setPwLoading] = useState(false);
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  useEffect(() => {
    authAPI
      .me()
      .then((r) => setUser(r.data.data))
      .catch(() => navigate("/login"))
      .finally(() => setLoading(false));
  }, []);

  async function handlePasswordChange(e) {
    e.preventDefault();
    setPwError("");
    setPwSuccess("");
    if (!pwForm.current.trim()) {
      setPwError("Enter your current password.");
      return;
    }
    if (!PASSWORD_REGEX.test(pwForm.newPw)) {
      setPwError("New password does not meet the requirements below.");
      return;
    }
    if (pwForm.newPw !== pwForm.confirm) {
      setPwError("New passwords do not match.");
      return;
    }

    setPwLoading(true);
    try {
      await api.put("/auth/password", {
        currentPassword: pwForm.current,
        newPassword: pwForm.newPw,
      });
      setPwSuccess("Password changed successfully!");
      setPwForm({ current: "", newPw: "", confirm: "" });
    } catch (err) {
      setPwError(err.response?.data?.message || "Failed to change password.");
    } finally {
      setPwLoading(false);
    }
  }

  const initials = user?.name
    ? user.name
        .split(" ")
        .map((w) => w[0])
        .join("")
        .toUpperCase()
        .slice(0, 2)
    : "?";

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center transition-colors">
        <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 transition-colors">
      {/* Nav */}
      <header className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-6 py-3 flex items-center gap-3">
        <button
          onClick={() => navigate("/")}
          className="text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-200
            text-lg font-medium flex items-center gap-1 transition-colors"
        >
          ← <span className="text-sm">Dashboard</span>
        </button>
        <div className="flex-1" />
        <ThemeToggle compact />
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 bg-blue-600 rounded-md flex items-center justify-center text-white text-sm font-bold">
            V
          </div>
          <span className="text-base font-semibold text-gray-900 dark:text-white">
            VidSync
          </span>
        </div>
      </header>

      <main className="max-w-xl mx-auto px-6 py-10 space-y-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
          Profile
        </h1>

        {/* User info card */}
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-6 flex items-center gap-5">
          {user?.avatar_url ? (
            <img
              src={user.avatar_url}
              alt={user.name}
              className="w-16 h-16 rounded-full object-cover border-2 border-gray-200 dark:border-gray-600"
            />
          ) : (
            <div
              className="w-16 h-16 rounded-full bg-blue-600 flex items-center justify-center
              text-white text-xl font-bold flex-shrink-0"
            >
              {initials}
            </div>
          )}
          <div>
            <p className="text-lg font-semibold text-gray-900 dark:text-white">
              {user?.name}
            </p>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {user?.email}
            </p>
            <div className="flex items-center gap-2 mt-1.5">
              {user?.role && (
                <span
                  className={`text-xs px-2 py-0.5 rounded-full font-medium
                  ${
                    user.role === "admin"
                      ? "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-400"
                      : "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400"
                  }`}
                >
                  {user.role}
                </span>
              )}
              <p className="text-xs text-gray-400 dark:text-gray-500">
                Member since{" "}
                {new Date(user?.created_at).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </p>
            </div>
          </div>
        </div>

        {/* Appearance card */}
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-6">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white mb-1">
            Appearance
          </h2>
          <p className="text-xs text-gray-400 dark:text-gray-500 mb-4">
            Choose your preferred colour theme.
          </p>
          <ThemeToggle />
        </div>

        {/* Change password card */}
        <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-6">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white mb-1">
            Change Password
          </h2>
          <p className="text-xs text-gray-400 dark:text-gray-500 mb-5">
            Choose a strong password to keep your account secure.
          </p>

          {pwError && (
            <div
              className="bg-red-50 dark:bg-red-900/30 border border-red-100 dark:border-red-800
              text-red-700 dark:text-red-400 text-sm px-4 py-2.5 rounded-lg mb-4"
            >
              {pwError}
            </div>
          )}
          {pwSuccess && (
            <div
              className="bg-green-50 dark:bg-green-900/30 border border-green-100 dark:border-green-800
              text-green-700 dark:text-green-400 text-sm px-4 py-2.5 rounded-lg mb-4"
            >
              ✓ {pwSuccess}
            </div>
          )}

          <form onSubmit={handlePasswordChange} className="space-y-4">
            {/* Current password */}
            <div>
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                Current password
              </label>
              <div className="relative">
                <input
                  type={showCurrent ? "text" : "password"}
                  value={pwForm.current}
                  onChange={(e) =>
                    setPwForm((f) => ({ ...f, current: e.target.value }))
                  }
                  placeholder="Enter current password"
                  required
                  className="w-full border border-gray-200 dark:border-gray-600
                    bg-white dark:bg-gray-700 text-gray-900 dark:text-white
                    placeholder-gray-400 dark:placeholder-gray-500
                    rounded-lg px-3 py-2 text-sm pr-12
                    focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2
                    text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                  aria-label={showCurrent ? "Hide password" : "Show password"}
                >
                  {showCurrent ? (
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
            </div>

            {/* New password */}
            <div>
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                New password
              </label>
              <div className="relative">
                <input
                  type={showNew ? "text" : "password"}
                  value={pwForm.newPw}
                  onChange={(e) =>
                    setPwForm((f) => ({ ...f, newPw: e.target.value }))
                  }
                  placeholder="Enter new password"
                  required
                  className={`w-full border rounded-lg px-3 py-2 text-sm pr-12
                    bg-white dark:bg-gray-700 text-gray-900 dark:text-white
                    placeholder-gray-400 dark:placeholder-gray-500
                    focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors
                    ${
                      pwForm.newPw && !PASSWORD_REGEX.test(pwForm.newPw)
                        ? "border-red-300 dark:border-red-600"
                        : pwForm.newPw
                          ? "border-green-400 dark:border-green-600"
                          : "border-gray-200 dark:border-gray-600"
                    }`}
                />
                <button
                  type="button"
                  onClick={() => setShowNew((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2
                    text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                  aria-label={showNew ? "Hide password" : "Show password"}
                >
                  {showNew ? (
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
              <PasswordStrength password={pwForm.newPw} />
            </div>

            {/* Confirm password */}
            <div>
              <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1">
                Confirm new password
              </label>
              <div className="relative">
                <input
                  type={showConfirm ? "text" : "password"}
                  value={pwForm.confirm}
                  onChange={(e) =>
                    setPwForm((f) => ({ ...f, confirm: e.target.value }))
                  }
                  placeholder="Re-enter new password"
                  required
                  className={`w-full border rounded-lg px-3 py-2 text-sm pr-12
                    bg-white dark:bg-gray-700 text-gray-900 dark:text-white
                    placeholder-gray-400 dark:placeholder-gray-500
                    focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors
                    ${
                      pwForm.confirm && pwForm.confirm !== pwForm.newPw
                        ? "border-red-300 dark:border-red-600"
                        : pwForm.confirm && pwForm.confirm === pwForm.newPw
                          ? "border-green-400 dark:border-green-600"
                          : "border-gray-200 dark:border-gray-600"
                    }`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((s) => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2
                    text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                  aria-label={showConfirm ? "Hide password" : "Show password"}
                >
                  {showConfirm ? (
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
              {pwForm.confirm && pwForm.confirm !== pwForm.newPw && (
                <p className="text-xs text-red-500 dark:text-red-400 mt-1">
                  Passwords don't match
                </p>
              )}
              {pwForm.confirm && pwForm.confirm === pwForm.newPw && (
                <p className="text-xs text-green-600 dark:text-green-400 mt-1">
                  ✓ Passwords match
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={pwLoading}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg
                text-sm font-medium disabled:opacity-50 transition-colors mt-2"
            >
              {pwLoading ? "Changing password…" : "Change Password"}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
