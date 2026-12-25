// Sliding-window rate limit. Uses Redis when there are several instances, memory otherwise.
export function createLimiter(max, windowMs, getRedis = () => null) {
  const hits = new Map();
  return async (key) => {
    const now = Date.now();
    const redis = getRedis();
    if (redis) {
      const k = `rate:${max}:${windowMs}:${key}`;
      const script = `redis.call('ZREMRANGEBYSCORE', KEYS[1], 0, ARGV[1] - ARGV[2])
        if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[3]) then return 0 end
        redis.call('ZADD', KEYS[1], ARGV[1], ARGV[4]) redis.call('PEXPIRE', KEYS[1], ARGV[2]) return 1`;
      return (await redis.eval(script, 1, k, now, windowMs, max, `${now}-${Math.random()}`)) === 1;
    }
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    const ok = recent.length < max;
    if (ok) recent.push(now);
    hits.set(key, recent);
    return ok;
  };
}
