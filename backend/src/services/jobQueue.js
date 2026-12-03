/**
 * jobQueue.js — a small in-process job queue with per-type concurrency limits.
 *
 * Why not Bull? Bull needs Redis, which would add another service to install
 * and run. Here MySQL is the source of truth instead: every job is a row
 * (voiceovers, videos, projects) whose status is `pending` → `processing` →
 * `ready`/`error`, and every input a job needs is stored on that row. So if
 * the server restarts mid-job, `recoverJobs()` (services/jobs.js) finds the
 * unfinished rows on boot and queues them again — nothing is left stuck on
 * "processing".
 */

const LIMITS = {
  tts: Number(process.env.TTS_CONCURRENCY) || 3, // edge-tts is light
  render: Number(process.env.RENDER_CONCURRENCY) || 1, // ffmpeg is CPU-heavy
  import: Number(process.env.IMPORT_CONCURRENCY) || 1, // LibreOffice is heavy
};

const queues = {}; // type -> { running, waiting: [{ key, fn }] }
const keys = new Set(); // "type:key" queued or running — prevents duplicates

function q(type) {
  if (!queues[type]) queues[type] = { running: 0, waiting: [] };
  return queues[type];
}

function pump(type) {
  const queue = q(type);
  const limit = LIMITS[type] || 1;
  while (queue.running < limit && queue.waiting.length > 0) {
    const job = queue.waiting.shift();
    queue.running++;
    Promise.resolve()
      .then(job.fn)
      .catch((err) => console.error(`[queue:${type}] ${job.key} failed:`, err.message))
      .finally(() => {
        queue.running--;
        keys.delete(`${type}:${job.key}`);
        pump(type);
      });
  }
}

/**
 * Queue `fn` under `type`. A job with the same type+key that is already
 * queued or running is not queued twice. Returns false if it was a duplicate.
 * `fn` must handle its own errors (mark its row as `error`).
 */
function enqueue(type, key, fn) {
  const id = `${type}:${key}`;
  if (keys.has(id)) return false;
  keys.add(id);
  q(type).waiting.push({ key, fn });
  pump(type);
  return true;
}

/** Position in line (0 = running or next), for status messages. */
function stats() {
  return Object.fromEntries(
    Object.entries(queues).map(([t, v]) => [t, { running: v.running, waiting: v.waiting.length }]),
  );
}

module.exports = { enqueue, stats, LIMITS };
