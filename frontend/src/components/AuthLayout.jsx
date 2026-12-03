import { useState } from "react";
import ThemeToggle from "./ThemeToggle";

export function Logo({ size = "md" }) {
  const box = size === "lg" ? "w-11 h-11 rounded-xl" : "w-8 h-8 rounded-lg";
  const icon = size === "lg" ? "w-5 h-5" : "w-3.5 h-3.5";
  return (
    <div
      className={`${box} bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center shadow-md shadow-blue-600/30 shrink-0`}
    >
      <svg className={`${icon} text-white ml-0.5`} viewBox="0 0 24 24" fill="currentColor">
        <path d="M7 4.5v15l12-7.5z" />
      </svg>
    </div>
  );
}

const FEATURES = [
  { icon: "📊", title: "Upload any .pptx", text: "Every slide becomes a scene, notes become your script." },
  { icon: "🗣️", title: "Natural voiceovers", text: "Free neural voices in English, हिंदी and मराठी." },
  { icon: "🎬", title: "Studio-quality export", text: "Transitions, captions, music and photo overlays." },
];

export default function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-gray-50 dark:bg-gray-950">
      {/* Brand panel */}
      <aside className="hidden lg:flex relative overflow-hidden flex-col justify-between p-12 text-white bg-gradient-to-br from-blue-700 via-indigo-700 to-violet-800">
        <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute bottom-0 right-0 w-[28rem] h-[28rem] rounded-full bg-fuchsia-400/20 blur-3xl" />
        <div
          className="absolute inset-0 opacity-[.07]"
          style={{
            backgroundImage:
              "linear-gradient(white 1px, transparent 1px), linear-gradient(90deg, white 1px, transparent 1px)",
            backgroundSize: "40px 40px",
          }}
        />

        <div className="relative flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center ring-1 ring-white/25">
            <svg className="w-4 h-4 ml-0.5" viewBox="0 0 24 24" fill="currentColor">
              <path d="M7 4.5v15l12-7.5z" />
            </svg>
          </div>
          <span className="text-xl font-bold tracking-tight">VidSync</span>
        </div>

        <div className="relative max-w-md">
          <h2 className="text-4xl font-extrabold leading-tight tracking-tight">
            Turn slides into stories people actually watch.
          </h2>
          <p className="mt-4 text-blue-100/90 text-lg">
            From PowerPoint to narrated, multilingual video in minutes.
          </p>

          <ul className="mt-10 space-y-4">
            {FEATURES.map((f, i) => (
              <li
                key={f.title}
                className="flex gap-4 p-4 rounded-2xl bg-white/10 backdrop-blur ring-1 ring-white/15 animate-slide-up"
                style={{ animationDelay: `${i * 80}ms`, animationFillMode: "backwards" }}
              >
                <span className="text-2xl">{f.icon}</span>
                <div>
                  <p className="font-semibold">{f.title}</p>
                  <p className="text-sm text-blue-100/80">{f.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-blue-100/60">© {new Date().getFullYear()} VidSync</p>
      </aside>

      {/* Form panel */}
      <main className="relative flex items-center justify-center p-6 sm:p-10">
        <div className="absolute top-4 right-4">
          <ThemeToggle compact />
        </div>
        <div className="w-full max-w-sm animate-pop-in">
          <div className="lg:hidden flex items-center gap-2.5 mb-8">
            <Logo size="lg" />
            <span className="text-2xl font-bold text-gray-900 dark:text-white tracking-tight">VidSync</span>
          </div>

          <h1 className="text-2xl font-bold text-gray-900 dark:text-white tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-gray-500 dark:text-gray-400">{subtitle}</p>}

          <div className="mt-8">{children}</div>

          {footer && <div className="mt-6 text-sm text-center text-gray-500 dark:text-gray-400">{footer}</div>}
        </div>
      </main>
    </div>
  );
}

/** Password input with a show/hide eye toggle. */
export function PasswordInput({ className, ...props }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input {...props} type={show ? "text" : "password"} className={`input pr-11 ${className}`} />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? "Hide password" : "Show password"}
        className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
      >
        {show ? (
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.1A9.8 9.8 0 0112 5c5 0 9 4.5 10 7-.4 1-1.2 2.3-2.4 3.6M6.6 6.6C4.4 8 2.8 10.2 2 12c1 2.5 5 7 10 7 1.8 0 3.4-.5 4.8-1.3" />
          </svg>
        ) : (
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        )}
      </button>
    </div>
  );
}
