const minute = 60;
const hour = minute * 60;
const day = hour * 24;
const week = day * 7;
const month = day * 30;
const year = day * 365;

/** Compact relative time used by feed posts and notifications. */
export function timeAgo(value: string | Date) {
  const then = new Date(value).getTime();
  if (!Number.isFinite(then)) return "";
  const seconds = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (seconds < 45) return "just now";
  if (seconds < hour) return Math.floor(seconds / minute) + "m ago";
  if (seconds < day) return Math.floor(seconds / hour) + "h ago";
  if (seconds < week) return Math.floor(seconds / day) + "d ago";
  if (seconds < month) return Math.floor(seconds / week) + "w ago";
  if (seconds < year) return Math.floor(seconds / month) + "mo ago";
  return Math.floor(seconds / year) + "y ago";
}
