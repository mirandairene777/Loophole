import {
  assetFormat, maxSandboxBytes, maxSandboxFileBytes, maxSandboxFiles, maxZipBytes,
  sandboxBucket, sandboxSegments,
} from "./sandbox";
import type { createClient } from "@/utils/supabase/client";

type ZipEntry = import("jszip").JSZipObject;
type SandboxFile = { name: string; blob: Blob };
type StreamableZipEntry = ZipEntry & {
  internalStream(type: "uint8array"): import("jszip").JSZipStreamHelper<Uint8Array>;
};

function readEntry(entry: ZipEntry, remaining: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const pieces: BlobPart[] = [];
    let size = 0;
    // JSZip documents this browser stream API but omits it from its bundled types.
    const stream = (entry as StreamableZipEntry).internalStream("uint8array");
    stream.on("data", (bytes) => {
      size += bytes.byteLength;
      if (size > remaining) {
        stream.pause();
        reject(new Error("The extracted build is too large. Keep individual files under 50 MB and the total under 75 MB."));
        return;
      }
      pieces.push(new Uint8Array(bytes));
    }).on("error", reject).on("end", () => {
      resolve(new Blob(pieces, { type: assetFormat(entry.name).contentType }));
    }).resume();
  });
}

export async function prepareSandbox(zip: File, onProgress: (message: string) => void) {
  if (zip.size > maxZipBytes) throw new Error("Choose a ZIP file up to 15 MB.");
  onProgress("Checking your build…");
  const { default: JSZip } = await import("jszip");
  const archive = await JSZip.loadAsync(await zip.arrayBuffer()).catch(() => {
    throw new Error("This ZIP could not be read. Export a regular ZIP archive and try again.");
  });
  const entries = Object.values(archive.files).filter(({ dir, name }) =>
    !dir && !name.startsWith("__MACOSX/") && name.split("/").at(-1) !== ".DS_Store");
  if (entries.some((entry) => entry.name !== (entry.unsafeOriginalName ?? entry.name) || !sandboxSegments(entry.name))) {
    throw new Error("The ZIP contains an unsafe or hidden file path. Export only the files in your built site.");
  }
  if (!entries.some((entry) => entry.name === "index.html")) {
    throw new Error("Put index.html at the root of the ZIP. Compress the contents of your build folder.");
  }
  if (entries.length > maxSandboxFiles) throw new Error("The build can contain at most 500 files.");

  const files: SandboxFile[] = [];
  let bytes = 0;
  for (const entry of entries) {
    const blob = await readEntry(entry, Math.min(maxSandboxFileBytes, maxSandboxBytes - bytes));
    if (entry.name === "index.html" && !blob.size) throw new Error("The root index.html file is empty.");
    bytes += blob.size;
    files.push({ name: entry.name, blob });
  }
  return files;
}

export async function uploadSandbox(
  client: ReturnType<typeof createClient>,
  userId: string,
  files: SandboxFile[],
  onProgress: (message: string) => void,
) {
  const bucket = client.storage.from(sandboxBucket);
  const prefix = userId + "/" + Date.now() + "-" + crypto.randomUUID();
  // Keep the entry point unavailable until all the assets are present.
  const assets = files.filter(({ name }) => name !== "index.html");
  const entry = files.find(({ name }) => name === "index.html");
  if (!entry) throw new Error("The build needs a root index.html file.");

  const uploaded: string[] = [];
  async function upload({ name, blob }: SandboxFile) {
    const object = prefix + "/" + name;
    const { error } = await bucket.upload(object, blob, { contentType: blob.type, cacheControl: "3600" });
    if (error) throw error;
    uploaded.push(object);
    onProgress("Uploaded " + uploaded.length + " of " + files.length + " build files…");
  }
  try {
    onProgress("Uploading build files…");
    for (let offset = 0; offset < assets.length; offset += 4) {
      const batch = await Promise.allSettled(assets.slice(offset, offset + 4).map(upload));
      const failed = batch.find((result) => result.status === "rejected");
      if (failed) throw failed.reason;
    }
    await upload(entry);
  } catch (error) {
    if (uploaded.length) await bucket.remove(uploaded);
    throw error;
  }
  return {
    url: bucket.getPublicUrl(prefix + "/index.html").data.publicUrl,
    remove: () => bucket.remove(uploaded),
  };
}
