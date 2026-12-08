import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { createBrotliDecompress, createGunzip } from "node:zlib";
import { assetFormat, maxSandboxBytes, sandboxStorageUrl } from "@/lib/sandbox";
import { supabaseUrl } from "@/utils/supabase/config";

type Context = { params: Promise<{ owner: string; build: string; path: string[] }> };

export const runtime = "nodejs";

function decodedAsset(upstream: Response, encoding: "br" | "gzip", signal: AbortSignal) {
  if (!upstream.body) return null;
  // Node and DOM declare the same runtime Web Streams API with different BYOB reader types.
  const source = Readable.fromWeb(upstream.body as unknown as NodeReadableStream<Uint8Array>);
  const decoder = upstream.headers.get("content-encoding") ? null
    : encoding === "br" ? createBrotliDecompress() : createGunzip();
  let size = 0;
  const limit = new Transform({
    transform(chunk, _encoding, callback) {
      size += chunk.length;
      if (size > maxSandboxBytes) callback(new Error("The decoded build asset exceeds 75 MB."));
      else callback(null, chunk);
    },
  });
  // Next.js can normalize response encodings, so serve the decoded bytes with the asset's MIME type.
  const transfer = decoder ? pipeline(source, decoder, limit, { signal }) : pipeline(source, limit, { signal });
  void transfer.catch(() => undefined);
  return Readable.toWeb(limit) as unknown as ReadableStream<Uint8Array>;
}

export async function GET(request: Request, { params }: Context) {
  const { owner, build, path } = await params;
  const url = supabaseUrl && sandboxStorageUrl(supabaseUrl, owner, build, path);
  if (!url) return new Response("Build asset not found.", { status: 404 });

  const { contentType, encoding } = assetFormat(path.at(-1) ?? "");
  const range = request.headers.get("range");
  const headers = new Headers({ "Accept-Encoding": "identity" });
  if (!encoding && range && /^bytes=(?:\d+-\d*|-\d+)$/.test(range)) headers.set("Range", range);
  let upstream: Response;
  try {
    upstream = await fetch(url, { headers, cache: "no-store", redirect: "error", signal: request.signal });
  } catch {
    return new Response("Build storage is temporarily unavailable.", { status: 502 });
  }
  if (!upstream.ok) {
    await upstream.body?.cancel();
    return new Response("Build asset unavailable.", { status: upstream.status === 404 ? 404 : upstream.status === 416 ? 416 : 502 });
  }

  // The response policy also isolates uploaded documents opened directly in a browser tab.
  const output = new Headers({
    "Content-Type": contentType,
    "Content-Security-Policy": "sandbox allow-scripts allow-forms; frame-ancestors 'self'; object-src 'none'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Access-Control-Allow-Origin": "*",
    "Cache-Control": "public, max-age=300, s-maxage=3600",
  });
  for (const name of ["content-range", "accept-ranges"]) {
    const value = upstream.headers.get(name);
    if (value && !encoding) output.set(name, value);
  }

  const body = encoding ? decodedAsset(upstream, encoding, request.signal) : upstream.body;
  return new Response(body, { status: upstream.status, headers: output });
}
