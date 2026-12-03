import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { authAPI } from "../services/api";
import { startSessionMonitor, recordActivity, logout, SESSION_EXPIRED_MSG } from "../services/session";
import AuthLayout, { PasswordInput } from "../components/AuthLayout";

const EMAIL_REGEX = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;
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
    <div className="mt-2 space-y-1.5">
      <div className="flex gap-1">
        {[0, 1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className={`h-1 flex-1 rounded-full transition-all ${i < passed ? colors[passed - 1] : "bg-gray-200 dark:bg-gray-700"}`}
          />
        ))}
      </div>
      <p
        className={`text-xs font-medium ${passed >= 5 ? "text-green-600" : passed >= 3 ? "text-yellow-600" : "text-red-500"}`}
      >
        {labels[passed - 1] || "Very weak"}
      </p>
      <ul className="space-y-0.5">
        {PASSWORD_RULES.map((rule) => (
          <li
            key={rule.label}
            className={`text-xs flex items-center gap-1.5 ${rule.test(password) ? "text-green-600" : "text-gray-400 dark:text-gray-500"}`}
          >
            <span>{rule.test(password) ? "✓" : "○"}</span>
            {rule.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function RegisterPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [apiError, setApiError] = useState("");
  
  function validate() {
    const e = {};
    if (!form.name.trim()) e.name = "Full name is required.";
    if (!EMAIL_REGEX.test(form.email)) e.email = "Enter a valid email address.";
    if (!PASSWORD_REGEX.test(form.password))
      e.password = "Password does not meet requirements.";
    if (form.password !== form.confirmPassword)
      e.confirmPassword = "Passwords do not match.";
    return e;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setApiError("");
    const errs = validate();
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setLoading(true);
    try {
      const res = await authAPI.register({
        name: form.name,
        email: form.email,
        password: form.password,
      });
      localStorage.setItem("token", res.data.data.token);
      recordActivity();
      startSessionMonitor(() => logout(SESSION_EXPIRED_MSG));
      navigate("/");
    } catch (err) {
      setApiError(err.response?.data?.message || "Registration failed");
    } finally {
      setLoading(false);
    }
  }

  function field(key, val) {
    setForm((f) => ({ ...f, [key]: val }));
    setErrors((e) => ({ ...e, [key]: "" }));
  }

  const confirmState = !form.confirmPassword
    ? ""
    : form.password === form.confirmPassword
      ? "border-green-400 dark:border-green-600"
      : "input-error";

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Free forever. No credit card, no TTS API keys."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="font-semibold text-blue-600 dark:text-blue-400 hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      {apiError && (
        <div role="alert" className="bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 text-sm px-3.5 py-2.5 rounded-lg mb-4 border border-red-200 dark:border-red-800 animate-pop-in">
          {apiError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="name" className="label">Full name</label>
          <input
            id="name"
            type="text"
            autoComplete="name"
            autoFocus
            value={form.name}
            onChange={(e) => field("name", e.target.value)}
            className={`input ${errors.name ? "input-error" : ""}`}
            placeholder="Your name"
          />
          {errors.name && <p className="text-xs text-red-500 mt-1">{errors.name}</p>}
        </div>

        <div>
          <label htmlFor="email" className="label">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={(e) => field("email", e.target.value)}
            className={`input ${errors.email ? "input-error" : ""}`}
            placeholder="you@example.com"
          />
          {errors.email && <p className="text-xs text-red-500 mt-1">{errors.email}</p>}
        </div>

        <div>
          <label htmlFor="password" className="label">Password</label>
          <PasswordInput
            id="password"
            autoComplete="new-password"
            value={form.password}
            onChange={(e) => field("password", e.target.value)}
            className={
              errors.password
                ? "input-error"
                : form.password && PASSWORD_REGEX.test(form.password)
                  ? "border-green-400 dark:border-green-600"
                  : ""
            }
            placeholder="Create a strong password"
          />
          <PasswordStrength password={form.password} />
          {errors.password && <p className="text-xs text-red-500 mt-1">{errors.password}</p>}
        </div>

        <div>
          <label htmlFor="confirm" className="label">Confirm password</label>
          <PasswordInput
            id="confirm"
            autoComplete="new-password"
            value={form.confirmPassword}
            onChange={(e) => field("confirmPassword", e.target.value)}
            className={confirmState}
            placeholder="Re-enter password"
          />
          {errors.confirmPassword && (
            <p className="text-xs text-red-500 mt-1">{errors.confirmPassword}</p>
          )}
        </div>

        <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
          {loading && (
            <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
          )}
          {loading ? "Creating account…" : "Create account"}
        </button>
      </form>
    </AuthLayout>
  );
}
