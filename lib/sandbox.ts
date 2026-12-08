import { isUuid } from "./ai";

export const sandboxBucket = "system-sandboxes";
export const maxZipBytes = 15 * 1024 * 1024;
export const maxSandboxFileBytes = 50 * 1024 * 1024;
export const maxSandboxBytes = 75 * 1024 * 1024;
export const maxSandboxFiles = 500;
export const maxSchemaLength = 12_000;

const mimeTypes: Record<string, string> = {
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  json: "application/json",
  map: "application/json",
  wasm: "application/wasm",
  txt: "text/plain; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  wav: "audio/wav",
  mp4: "video/mp4",
  webm: "video/webm",
};

export function assetFormat(path: string) {
  const encoding: "br" | "gzip" | undefined = path.endsWith(".br") ? "br" : path.endsWith(".gz") ? "gzip" : undefined;
  const filename = encoding ? path.slice(0, -3) : path;
  const extension = filename.split(".").pop()?.toLowerCase() ?? "";
  const contentType = Object.hasOwn(mimeTypes, extension) ? mimeTypes[extension] : "application/octet-stream";
  return { contentType, encoding };
}

export function sandboxSegments(path: string) {
  if (path.length > 450 || /[\x00-\x1f\x7f\\:%?#<>"|*]/.test(path)) return null;
  const segments = path.split("/");
  if (segments.length > 24 || segments.some((part) => !part || part.startsWith(".") || part !== part.trim())) return null;
  return segments;
}

export function sandboxBuildId(value: string) {
  return /^\d{13}-[0-9a-f-]{36}$/i.test(value);
}

export function encodedSandboxPath(segments: string[]) {
  return segments.map(encodeURIComponent).join("/");
}

function projectOrigin(projectUrl: string) {
  try {
    const url = new URL(projectUrl);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

export function sandboxStorageUrl(projectUrl: string, userId: string, buildId: string, path: string[]) {
  const origin = projectOrigin(projectUrl);
  if (!origin || !isUuid(userId) || !sandboxBuildId(buildId)) return null;
  const safe = sandboxSegments(path.join("/"));
  if (!safe || safe.length !== path.length) return null;
  return origin + "/storage/v1/object/public/" + sandboxBucket + "/" + encodedSandboxPath([userId, buildId, ...safe]);
}

export function sandboxPreviewUrl(projectUrl: string | undefined, indexUrl: string | null | undefined, owner: string) {
  if (!projectUrl || !indexUrl) return null;
  try {
    const url = new URL(indexUrl);
    const prefix = "/storage/v1/object/public/" + sandboxBucket + "/";
    if (url.origin !== projectOrigin(projectUrl) || !url.pathname.startsWith(prefix)) return null;
    const [userId, buildId, file, ...rest] = decodeURIComponent(url.pathname.slice(prefix.length)).split("/");
    if (userId !== owner || file !== "index.html" || rest.length) return null;
    return sandboxStorageUrl(projectUrl, userId, buildId, [file])
      ? "/sandbox/" + encodedSandboxPath([userId, buildId, file])
      : null;
  } catch {
    return null;
  }
}
