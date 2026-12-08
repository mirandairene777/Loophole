import "server-only";

const minute = 60_000;
const windows = new Map<string, { expires: number; count: number }>();

export function takeAiQuota(key: string, limit: number) {
  const now = Date.now();
  const window = windows.get(key);
  if (window && window.expires > now) {
    if (window.count >= limit) return false;
    window.count += 1;
    return true;
  }

  if (windows.size >= 2048) {
    for (const [entry, value] of windows) {
      if (value.expires <= now) windows.delete(entry);
    }
    if (windows.size >= 2048 && !windows.has(key)) return false;
  }

  windows.set(key, { expires: now + minute, count: 1 });
  return true;
}
