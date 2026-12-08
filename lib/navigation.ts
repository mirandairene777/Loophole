export function safeNext(value: string | null | undefined) {
  return value && /^\/(?![\/\\])/.test(value) && !/[\\\u0000-\u0020]/.test(value) ? value : "/";
}

export function loginUrl(next: string) {
  return "/login?next=" + encodeURIComponent(next);
}
