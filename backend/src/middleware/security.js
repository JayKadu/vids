/**
 * Small, dependency-free security middleware.
 */

/**
 * Baseline security headers (a subset of what `helmet` sets). Media is loaded
 * cross-origin by the frontend (<img>/<audio>/<video> from this API's
 * /uploads), so Cross-Origin-Resource-Policy must stay "cross-origin" —
 * helmet's default of "same-origin" would break every slide and voiceover.
 */
function securityHeaders(req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  res.setHeader("X-DNS-Prefetch-Control", "off");
  res.removeHeader("X-Powered-By");
  next();
}

/**
 * In-memory fixed-window rate limiter.
 *   rateLimit({ windowMs, max, key: (req) => string, message })
 * Fine for a single API process; use a shared store (e.g. Redis) if you run
 * several instances behind a load balancer.
 */
function rateLimit({ windowMs, max, key = (req) => req.ip, message }) {
  const hits = new Map(); // key -> { count, resetAt }

  // Drop expired entries so the map can't grow without bound
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  }, Math.min(windowMs, 60_000));
  sweep.unref();

  return function limiter(req, res, next) {
    const now = Date.now();
    const k = key(req);
    let entry = hits.get(k);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(k, entry);
    }
    entry.count++;

    const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
    res.setHeader("RateLimit-Limit", String(max));
    res.setHeader("RateLimit-Remaining", String(Math.max(0, max - entry.count)));
    res.setHeader("RateLimit-Reset", String(retryAfter));

    if (entry.count > max) {
      res.setHeader("Retry-After", String(retryAfter));
      const mins = Math.ceil(retryAfter / 60);
      return res.status(429).json({
        success: false,
        code: "RATE_LIMITED",
        message:
          message ||
          `Too many attempts. Please try again in ${mins} minute${mins === 1 ? "" : "s"}.`,
      });
    }
    next();
  };
}

const MIN = 60 * 1000;
const emailKey = (req) =>
  `${req.ip}|${String(req.body?.email || "").trim().toLowerCase()}`;

const limiters = {
  // Per IP + email: stops password guessing against one account…
  loginPerAccount: rateLimit({ windowMs: 15 * MIN, max: 10, key: emailKey }),
  // …and per IP overall: stops spraying many accounts from one machine.
  loginPerIp: rateLimit({ windowMs: 15 * MIN, max: 50 }),
  register: rateLimit({ windowMs: 60 * MIN, max: 10 }),
  passwordChange: rateLimit({ windowMs: 15 * MIN, max: 10, key: (req) => `pw|${req.user?.id || req.ip}` }),
};

module.exports = { securityHeaders, rateLimit, limiters };
