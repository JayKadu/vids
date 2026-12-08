/**
 * The JWT signing secret. Anyone who knows it can mint a valid login token for
 * any user, so the server refuses to start with a missing or well-known one.
 */
require("dotenv").config();

// Defaults that have shipped in this repo's templates — publicly known.
const KNOWN_DEFAULTS = new Set([
  "change_this",
  "change_this_secret",
  "changeme",
  "secret",
  "dahwiuehdjkasdhkjasd",
  "replace-with-a-long-random-string",
]);
const MIN_LENGTH = 32;
const HOW_TO =
  'Generate one with:  node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'base64url\'))"';

function loadJwtSecret() {
  const secret = (process.env.JWT_SECRET || "").trim();
  const isProd = process.env.NODE_ENV === "production";

  if (!secret || KNOWN_DEFAULTS.has(secret)) {
    throw new Error(
      `JWT_SECRET is ${secret ? "set to a publicly known default" : "not set"}. ` +
        `Set a long random value in backend/.env (or .env for Docker). ${HOW_TO}`,
    );
  }
  if (secret.length < MIN_LENGTH) {
    const msg = `JWT_SECRET is only ${secret.length} characters; use at least ${MIN_LENGTH}. ${HOW_TO}`;
    if (isProd) throw new Error(msg);
    console.warn(`⚠️  ${msg}`);
  }
  return secret;
}

const JWT_SECRET = loadJwtSecret();

module.exports = { JWT_SECRET };
