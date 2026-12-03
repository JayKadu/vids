import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { authAPI } from "../services/api";
import {
  startSessionMonitor,
  recordActivity,
  logout,
  SESSION_EXPIRED_MSG,
} from "../services/session";
import AuthLayout, { PasswordInput } from "../components/AuthLayout";

export default function LoginPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sessionMsg, setSessionMsg] = useState(
    () => sessionStorage.getItem("logout_reason") || "",
  );

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await authAPI.login(form);
      localStorage.setItem("token", res.data.data.token);
      sessionStorage.removeItem("logout_reason");
      recordActivity(); // fresh session — don't inherit a stale timestamp
      startSessionMonitor(() => logout(SESSION_EXPIRED_MSG));
      navigate("/");
    } catch (err) {
      setError(
        err.response?.data?.message ||
          (err.response ? "Login failed" : "Can't reach the server. Is the backend running?"),
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout
      title="Welcome back 👋"
      subtitle="Sign in to continue creating videos."
      footer={
        <>
          New to VidSync?{" "}
          <Link to="/register" className="font-semibold text-blue-600 dark:text-blue-400 hover:underline">
            Create a free account
          </Link>
        </>
      }
    >
      {sessionMsg && (
        <div className="flex items-start gap-2 bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-300 text-sm px-3.5 py-2.5 rounded-lg mb-4 border border-amber-200 dark:border-amber-800">
          <span>⏱</span>
          <span className="flex-1">{sessionMsg}</span>
          <button
            onClick={() => {
              sessionStorage.removeItem("logout_reason");
              setSessionMsg("");
            }}
            className="opacity-60 hover:opacity-100"
            aria-label="Dismiss"
          >
            ✕
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 text-sm px-3.5 py-2.5 rounded-lg mb-4 border border-red-200 dark:border-red-800 animate-pop-in"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            autoFocus
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            className="input"
            placeholder="you@example.com"
            required
          />
        </div>

        <div>
          <label htmlFor="password" className="label">Password</label>
          <PasswordInput
            id="password"
            autoComplete="current-password"
            value={form.password}
            onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
            placeholder="••••••••"
            required
          />
        </div>

        <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
          {loading && (
            <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
          )}
          {loading ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </AuthLayout>
  );
}
