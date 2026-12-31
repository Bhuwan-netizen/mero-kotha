// Small in-memory rate limiter. Fine for a single Render instance; if you
// ever run more than one instance, move these counters to Redis.
const buckets = new Map();

const now = () => Date.now();

const getBucket = (key, windowMs) => {
  let b = buckets.get(key);
  if (!b || b.resetAt <= now()) {
    b = { count: 0, resetAt: now() + windowMs };
    buckets.set(key, b);
  }
  return b;
};

// Clear out expired counters every 10 minutes so memory stays small.
setInterval(() => {
  const t = now();
  for (const [key, b] of buckets) if (b.resetAt <= t) buckets.delete(key);
}, 10 * 60 * 1000).unref();

// Best guess at the real visitor IP. Render sits behind Cloudflare, which
// sets CF-Connecting-IP and overwrites any value the visitor sends.
const clientIp = (req) => {
  const cf = req.headers['cf-connecting-ip'];
  if (typeof cf === 'string' && cf.trim()) return cf.trim();
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) return xff.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
};

const retryAfter = (res, b) => {
  res.set('Retry-After', String(Math.max(1, Math.ceil((b.resetAt - now()) / 1000))));
};

// Count every request; block once `max` is reached inside the window.
const limit = ({ name, windowMs, max, key, message }) => (req, res, next) => {
  const id = key ? key(req) : clientIp(req);
  if (!id) return next();
  const b = getBucket(`${name}:${id}`, windowMs);
  b.count += 1;
  if (b.count > max) {
    retryAfter(res, b);
    return res.status(429).json({ success: false, message: message || 'Too many requests. Please try again later.' });
  }
  next();
};

// For counting failures only (e.g. wrong passwords). Call `record` before
// checking the password, so guesses sent at the same time are all counted, and
// `undo` if the attempt turns out not to be a failure.
const failures = ({ name, windowMs, max }) => ({
  isBlocked(id) {
    const b = buckets.get(`${name}:${id}`);
    return !!b && b.resetAt > now() && b.count >= max;
  },
  record(id) {
    getBucket(`${name}:${id}`, windowMs).count += 1;
  },
  undo(id) {
    const b = buckets.get(`${name}:${id}`);
    if (b && b.count > 0) b.count -= 1;
  },
  reset(id) {
    buckets.delete(`${name}:${id}`);
  },
});

module.exports = { limit, failures, clientIp };
