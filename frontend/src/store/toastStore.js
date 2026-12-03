import { create } from "zustand";

let nextId = 1;

const useToastStore = create((set, get) => ({
  toasts: [],
  confirmState: null, // { title, message, confirmLabel, danger, resolve }

  push: (type, message, opts = {}) => {
    const id = nextId++;
    const duration = opts.duration ?? (type === "error" ? 6000 : 3500);
    set((s) => ({ toasts: [...s.toasts, { id, type, message, title: opts.title }] }));
    if (duration > 0) setTimeout(() => get().dismiss(id), duration);
    return id;
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  openConfirm: (opts) =>
    new Promise((resolve) => set({ confirmState: { ...opts, resolve } })),
  closeConfirm: (result) => {
    const c = get().confirmState;
    if (c) c.resolve(result);
    set({ confirmState: null });
  },
}));

/** Non-blocking notifications — drop-in replacement for window.alert(). */
export const toast = {
  success: (msg, opts) => useToastStore.getState().push("success", msg, opts),
  error: (msg, opts) => useToastStore.getState().push("error", msg, opts),
  info: (msg, opts) => useToastStore.getState().push("info", msg, opts),
};

/**
 * Promise-based replacement for window.confirm().
 *   if (!(await confirmDialog({ title: "Delete?", danger: true }))) return;
 */
export function confirmDialog(opts) {
  if (typeof opts === "string") opts = { message: opts };
  return useToastStore.getState().openConfirm({
    title: "Are you sure?",
    confirmLabel: "Confirm",
    ...opts,
  });
}

/** Pulls a readable message out of an axios/Error object. */
export function errMsg(err) {
  return err?.response?.data?.message || err?.message || "Something went wrong";
}

export default useToastStore;
