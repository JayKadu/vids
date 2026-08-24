/**
 * session.js
 * Tracks user activity and auto-logs out after the configured timeout.
 * Also handles SESSION_EXPIRED responses from the API.
 */

const STORAGE_KEY = "vidsync_last_active";
const CHECK_INTERVAL_MS = 60_000; // check every minute

let intervalId = null;
let timeoutHours = 24; // default, overridden from API

/**
 * Start session monitoring.
 * Call once after login, passing a logout callback.
 */
export function startSessionMonitor(onExpire) {
  // Load timeout from API
  fetch("/api/settings/session-timeout")
    .then((r) => r.json())
    .then((d) => {
      if (d.data?.session_timeout_hours)
        timeoutHours = d.data.session_timeout_hours;
    })
    .catch(() => {});

  // Record activity on user interactions
  const updateActivity = () => {
    localStorage.setItem(STORAGE_KEY, Date.now().toString());
  };

  ["mousedown", "keydown", "scroll", "touchstart", "click"].forEach((event) => {
    window.addEventListener(event, updateActivity, { passive: true });
  });

  // Set initial timestamp
  updateActivity();

  // Check periodically
  intervalId = setInterval(() => {
    const lastActive = parseInt(localStorage.getItem(STORAGE_KEY) || "0");
    if (!lastActive) return;

    const diffHours = (Date.now() - lastActive) / (1000 * 60 * 60);
    if (diffHours >= timeoutHours) {
      stopSessionMonitor();
      onExpire();
    }
  }, CHECK_INTERVAL_MS);
}

/**
 * Stop session monitoring (call on logout).
 */
export function stopSessionMonitor() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
  ["mousedown", "keydown", "scroll", "touchstart", "click"].forEach((event) => {
    window.removeEventListener(event, () => {});
  });
}

/**
 * Record that the user is active right now.
 */
export function recordActivity() {
  localStorage.setItem(STORAGE_KEY, Date.now().toString());
}

/**
 * Clear session data on logout.
 */
export function clearSession() {
  localStorage.removeItem(STORAGE_KEY);
  stopSessionMonitor();
}
