import { Link, useNavigate } from "react-router-dom";
import ThemeToggle from "./ThemeToggle";
import { Logo } from "./AuthLayout";

/** Sticky top bar for secondary pages (Profile, Admin). */
export default function AppHeader({ title, children }) {
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-40 bg-white/80 dark:bg-gray-900/80 backdrop-blur-lg border-b border-gray-200/80 dark:border-gray-800">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center gap-3">
        <Link to="/" className="flex items-center gap-2.5 shrink-0" title="Back to projects">
          <Logo />
          <span className="text-lg font-bold text-gray-900 dark:text-white tracking-tight hidden sm:inline">VidSync</span>
        </Link>
        {title && (
          <>
            <span className="text-gray-300 dark:text-gray-700">/</span>
            <span className="text-sm font-semibold text-gray-700 dark:text-gray-200 truncate">{title}</span>
          </>
        )}
        <div className="flex-1" />
        {children}
        <ThemeToggle compact />
        <button onClick={() => navigate("/")} className="btn-secondary px-3 py-1.5">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 18l-6-6 6-6" /></svg>
          <span className="hidden sm:inline">My projects</span>
        </button>
      </div>
    </header>
  );
}
