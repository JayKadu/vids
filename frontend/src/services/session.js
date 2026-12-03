/**
 * session.js
 * Tracks user activity and auto-logs out after the configured timeout.
 * Also handles SESSION_EXPIRED responses from the API.
 */

const STORAGE_KEY = "vidsync_last_active";
const CHECK_INTERVAL_MS = 60_000; // check every minute
const ACTIVITY_EVENTS = ["mousedown", "keydown", "scroll", "touchstart", "click"];

let intervalId = null;
let timeoutHours = 24; // default, overridden from API
let expireHandler = null;

function updateActivity() {
  localStorage.setItem(STORAGE_KEY, Date.now().toString());
}

function checkExpired() {
  const lastActive = parseInt(localStorage.getItem(STORAGE_KEY) || "0");
  if (!lastActive) return false;
  const diffHours = (Date.now() - lastActive) / (1000 * 60 * 60);
  if (diffHours >= timeoutHours) {
    const cb = expireHandler;
    stopSessionMonitor();
    cb && cb();
    return true;
  }
  return false;
}

/**
 * Start session monitoring. Safe to call on every page load: if the user was
 * inactive longer than the timeout (e.g. tab closed for days), onExpire fires.
 */
export function startSessionMonitor(onExpire) {
  stopSessionMonitor(); // never run two monitors at once
  expireHandler = onExpire;

  if (!localStorage.getItem(STORAGE_KEY)) updateActivity();

  fetch("/api/settings/session-timeout")
    .then((r) => r.json())
    .then((d) => {
      if (d.data?.session_timeout_hours)
        timeoutHours = d.data.session_timeout_hours;
    })
    .catch(() => {})
    .finally(() => {
      if (!checkExpired()) {
        ACTIVITY_EVENTS.forEach((event) =>
          window.addEventListener(event, updateActivity, { passive: true }),
        );
      }
    });

  intervalId = setInterval(checkExpired, CHECK_INTERVAL_MS);
}

/**
 * Stop session monitoring (call on logout).
 */
export function stopSessionMonitor() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
  expireHandler = null;
  ACTIVITY_EVENTS.forEach((event) =>
    window.removeEventListener(event, updateActivity),
  );
}

/**
 * Record that the user is active right now.
 */
export function recordActivity() {
  updateActivity();
}

/**
 * Clear session data on logout.
 */
export function clearSession() {
  localStorage.removeItem(STORAGE_KEY);
  stopSessionMonitor();
}

/**
 * Fully log the user out and send them to the login page.
 */
export function logout(reason) {
  clearSession();
  localStorage.removeItem("token");
  if (reason) sessionStorage.setItem("logout_reason", reason);
  window.location.href = "/login";
}

export const SESSION_EXPIRED_MSG =
  "Your session has expired. Please log in again.";
