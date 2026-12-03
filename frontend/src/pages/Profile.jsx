import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import api, { authAPI } from "../services/api";
import { logout } from "../services/session";
import { toast } from "../store/toastStore";
import ThemeToggle from "../components/ThemeToggle";
import AppHeader from "../components/AppHeader";
import { PasswordInput } from "../components/AuthLayout";

const PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]).{8,}$/;

const PASSWORD_RULES = [
  { label: "8+ characters", test: (p) => p.length >= 8 },
  { label: "Uppercase letter", test: (p) => /[A-Z]/.test(p) },
  { label: "Lowercase letter", test: (p) => /[a-z]/.test(p) },
  { label: "Number", test: (p) => /\d/.test(p) },
  { label: "Special character", test: (p) => /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?`~]/.test(p) },
];

function PasswordStrength({ password }) {
  if (!password) return null;
  const passed = PASSWORD_RULES.filter((r) => r.test(password)).length;
  const color = ["bg-red-400", "bg-red-400", "bg-orange-400", "bg-yellow-400", "bg-emerald-500"][passed - 1] || "bg-red-400";
  const label = ["Very weak", "Weak", "Fair", "Good", "Strong"][passed - 1] || "Very weak";
  return (
    <div className="mt-2.5 space-y-2">
      <div className="flex items-center gap-2">
        <div className="flex gap-1 flex-1">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className={`h-1.5 flex-1 rounded-full transition-all ${i < passed ? color : "bg-gray-200 dark:bg-gray-700"}`} />
          ))}
        </div>
        <span className="text-xs font-medium text-gray-500 dark:text-gray-400 w-16 text-right">{label}</span>
      </div>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-1">
        {PASSWORD_RULES.map((rule) => {
          const ok = rule.test(password);
          return (
            <li key={rule.label} className={`text-xs flex items-center gap-1.5 ${ok ? "text-emerald-600 dark:text-emerald-400" : "text-gray-400 dark:text-gray-500"}`}>
              <span className="w-3">{ok ? "✓" : "○"}</span>
              {rule.label}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Section({ title, description, children }) {
  return (
    <section className="card p-6 grid sm:grid-cols-3 gap-4 sm:gap-8">
      <div>
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">{title}</h2>
        {description && <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">{description}</p>}
      </div>
      <div className="sm:col-span-2">{children}</div>
    </section>
  );
}

export default function ProfilePage() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [pwForm, setPwForm] = useState({ current: "", newPw: "", confirm: "" });
  const [pwError, setPwError] = useState("");
  const [pwLoading, setPwLoading] = useState(false);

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
    if (!pwForm.current.trim()) return setPwError("Enter your current password.");
    if (!PASSWORD_REGEX.test(pwForm.newPw)) return setPwError("The new password doesn't meet all the requirements yet.");
    if (pwForm.newPw !== pwForm.confirm) return setPwError("The new passwords don't match.");
    if (pwForm.newPw === pwForm.current) return setPwError("Pick a password different from your current one.");

    setPwLoading(true);
    try {
      await api.put("/auth/password", { currentPassword: pwForm.current, newPassword: pwForm.newPw });
      toast.success("Password changed");
      setPwForm({ current: "", newPw: "", confirm: "" });
    } catch (err) {
      setPwError(err.response?.data?.message || "Failed to change password.");
    } finally {
      setPwLoading(false);
    }
  }

  const initials = user?.name ? user.name.split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2) : "?";
  const joined = new Date(user?.createdAt || user?.created_at);
  const field = (k) => (e) => {
    setPwError("");
    setPwForm((f) => ({ ...f, [k]: e.target.value }));
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 transition-colors">
      <AppHeader title="Profile" />

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-5">
        {loading ? (
          <div className="card h-28 skeleton" />
        ) : (
          <div className="card p-6 flex flex-col sm:flex-row sm:items-center gap-5 relative overflow-hidden">
            <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-r from-blue-600/10 via-violet-600/10 to-transparent pointer-events-none" />
            {user?.avatar_url ? (
              <img src={user.avatar_url} alt="" className="relative w-16 h-16 rounded-full object-cover ring-4 ring-white dark:ring-gray-800" />
            ) : (
              <div className="relative w-16 h-16 rounded-full bg-gradient-to-br from-blue-500 to-violet-600 flex items-center justify-center text-white text-xl font-bold ring-4 ring-white dark:ring-gray-800 shrink-0">
                {initials}
              </div>
            )}
            <div className="relative flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-xl font-bold text-gray-900 dark:text-white truncate">{user?.name}</p>
                {user?.role && (
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-full font-semibold capitalize ${
                      user.role === "admin"
                        ? "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300"
                        : "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300"
                    }`}
                  >
                    {user.role}
                  </span>
                )}
              </div>
              <p className="text-sm text-gray-500 dark:text-gray-400 truncate">{user?.email}</p>
              {!isNaN(joined) && (
                <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">
                  Member since {joined.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}
                </p>
              )}
            </div>
            <div className="relative flex gap-2">
              {user?.role === "admin" && (
                <button onClick={() => navigate("/admin")} className="btn-secondary">Admin panel</button>
              )}
              <button onClick={() => logout()} className="btn btn-secondary !text-red-600 dark:!text-red-400">Log out</button>
            </div>
          </div>
        )}

        <Section title="Appearance" description="Light, dark, or follow your system setting.">
          <ThemeToggle />
        </Section>

        <Section title="Password" description="Use at least 8 characters with a mix of letters, numbers and symbols.">
          <form onSubmit={handlePasswordChange} className="space-y-4" noValidate>
            {pwError && (
              <div role="alert" className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-sm px-3.5 py-2.5 rounded-lg">
                {pwError}
              </div>
            )}
            <div>
              <label htmlFor="pw-current" className="label">Current password</label>
              <PasswordInput id="pw-current" autoComplete="current-password" value={pwForm.current} onChange={field("current")} placeholder="Your current password" />
            </div>
            <div>
              <label htmlFor="pw-new" className="label">New password</label>
              <PasswordInput
                id="pw-new"
                autoComplete="new-password"
                value={pwForm.newPw}
                onChange={field("newPw")}
                placeholder="Create a strong password"
                className={pwForm.newPw ? (PASSWORD_REGEX.test(pwForm.newPw) ? "border-emerald-400 dark:border-emerald-600" : "") : ""}
              />
              <PasswordStrength password={pwForm.newPw} />
            </div>
            <div>
              <label htmlFor="pw-confirm" className="label">Confirm new password</label>
              <PasswordInput
                id="pw-confirm"
                autoComplete="new-password"
                value={pwForm.confirm}
                onChange={field("confirm")}
                placeholder="Type it again"
                className={pwForm.confirm ? (pwForm.confirm === pwForm.newPw ? "border-emerald-400 dark:border-emerald-600" : "input-error") : ""}
              />
              {pwForm.confirm && pwForm.confirm !== pwForm.newPw && (
                <p className="text-xs text-red-500 mt-1">Passwords don't match</p>
              )}
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={pwLoading} className="btn-primary">
                {pwLoading && <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                {pwLoading ? "Updating…" : "Update password"}
              </button>
            </div>
          </form>
        </Section>
      </main>
    </div>
  );
}
