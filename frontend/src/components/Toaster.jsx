import { useEffect, useRef } from "react";
import useToastStore from "../store/toastStore";

const STYLES = {
  success: {
    ring: "border-emerald-200 dark:border-emerald-800",
    icon: "bg-emerald-100 text-emerald-600 dark:bg-emerald-900/50 dark:text-emerald-400",
    path: "M5 13l4 4L19 7",
  },
  error: {
    ring: "border-red-200 dark:border-red-800",
    icon: "bg-red-100 text-red-600 dark:bg-red-900/50 dark:text-red-400",
    path: "M6 18L18 6M6 6l12 12",
  },
  info: {
    ring: "border-blue-200 dark:border-blue-800",
    icon: "bg-blue-100 text-blue-600 dark:bg-blue-900/50 dark:text-blue-400",
    path: "M13 16h-1v-4h-1m1-4h.01",
  },
};

function ConfirmDialog() {
  const { confirmState, closeConfirm } = useToastStore();
  const confirmBtn = useRef(null);

  useEffect(() => {
    if (!confirmState) return;
    confirmBtn.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") closeConfirm(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [confirmState, closeConfirm]);

  if (!confirmState) return null;
  const { title, message, confirmLabel, danger } = confirmState;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-gray-950/50 backdrop-blur-sm animate-fade-in"
      onMouseDown={() => closeConfirm(false)}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-sm card p-6 shadow-2xl animate-pop-in"
      >
        <div className="flex gap-4">
          <div
            className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center ${
              danger
                ? "bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-400"
                : "bg-blue-100 text-blue-600 dark:bg-blue-900/40 dark:text-blue-400"
            }`}
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
            </svg>
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-gray-900 dark:text-white">{title}</h3>
            {message && (
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400 whitespace-pre-line">{message}</p>
            )}
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-6">
          <button className="btn-secondary" onClick={() => closeConfirm(false)}>
            Cancel
          </button>
          <button
            ref={confirmBtn}
            className={danger ? "btn-danger" : "btn-primary"}
            onClick={() => closeConfirm(true)}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Toaster() {
  const { toasts, dismiss } = useToastStore();

  return (
    <>
      <div
        aria-live="polite"
        className="fixed z-[110] bottom-4 right-4 left-4 sm:left-auto flex flex-col gap-2 sm:w-96 pointer-events-none"
      >
        {toasts.map((t) => {
          const s = STYLES[t.type] || STYLES.info;
          return (
            <div
              key={t.id}
              className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl border bg-white/95 dark:bg-gray-800/95 backdrop-blur shadow-lg animate-slide-up ${s.ring}`}
            >
              <div className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center ${s.icon}`}>
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d={s.path} />
                </svg>
              </div>
              <div className="flex-1 min-w-0 pt-0.5">
                {t.title && (
                  <p className="text-sm font-semibold text-gray-900 dark:text-white">{t.title}</p>
                )}
                <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-line break-words">
                  {t.message}
                </p>
              </div>
              <button
                onClick={() => dismiss(t.id)}
                aria-label="Dismiss"
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-0.5"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          );
        })}
      </div>
      <ConfirmDialog />
    </>
  );
}
