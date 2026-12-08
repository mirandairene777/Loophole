import "server-only";

import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";
import { checkServerIdentity } from "node:tls";
import type { UrlScanNotes } from "@/lib/url-scan";

const restricted = new BlockList();
for (const range of [
  "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12",
  "192.0.0.0/24", "192.0.2.0/24", "192.88.99.0/24", "192.168.0.0/16", "198.18.0.0/15",
  "198.51.100.0/24", "203.0.113.0/24", "224.0.0.0/4", "240.0.0.0/4",
]) {
  const [address, bits] = range.split("/");
  restricted.addSubnet(address, Number(bits), "ipv4");
}
for (const range of ["2001::/23", "2001:db8::/32", "2002::/16", "3fff::/20"]) {
  const [address, bits] = range.split("/");
  restricted.addSubnet(address, Number(bits), "ipv6");
}
const globalIPv6 = new BlockList();
globalIPv6.addSubnet("2000::", 3, "ipv6");

function publicAddress(address: string, family: number) {
  if (family === 4) return isIP(address) === 4 && !restricted.check(address, "ipv4");
  return family === 6 && isIP(address) === 6 && globalIPv6.check(address, "ipv6") && !restricted.check(address, "ipv6");
}

function scanTarget(value: string, base?: URL) {
  if (value.length > 2048) return null;
  try {
    const url = new URL(value, base);
    if (url.protocol !== "https:" || url.port || url.username || url.password) return null;

    const host = url.hostname.replace(/\.$/, "").toLowerCase();
    if (!host.includes(".") || isIP(host) || host.includes(":")
      || /(?:^|\.)(?:localhost|local|internal|test|invalid|localdomain)$|\.home\.arpa$/i.test(host)) return null;
    url.hostname = host;
    return url;
  } catch {
    return null;
  }
}

function withinDeadline<T>(promise: Promise<T>, signal: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
    void promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

type HttpNotes = Extract<UrlScanNotes, { http_status: number }>;

function hasHeader(value: string | string[] | undefined) {
  return Array.isArray(value) ? value.some((entry) => entry.trim()) : Boolean(value?.trim());
}

function inspectHeaders(url: URL, address: string, method: HttpNotes["method"], redirects: number, signal: AbortSignal) {
  return new Promise<{ notes: HttpNotes; location?: string }>((resolve, reject) => {
    // Dial the validated IP directly. Preserve Host, SNI, and hostname verification for the intended origin.
    const req = request({
      hostname: address,
      port: 443,
      servername: url.hostname,
      checkServerIdentity: (_, cert) => checkServerIdentity(url.hostname, cert),
      rejectUnauthorized: true,
      path: url.pathname + url.search,
      method,
      signal,
      agent: false,
      maxHeaderSize: 16_384,
      headers: { Host: url.host, "User-Agent": "Loophole-Readiness-Check/1.0", Accept: "*/*" },
    }, (res) => {
      const status = res.statusCode;
      if (!status || status < 100 || status > 599) {
        res.destroy();
        reject(new Error("Missing HTTP status"));
        return;
      }

      const { "strict-transport-security": hsts, "content-security-policy": csp, "x-frame-options": xfo, location } = res.headers;
      resolve({
        notes: {
          result: "response", http_status: status, method, redirects,
          headers: {
            "strict-transport-security": hasHeader(hsts),
            "content-security-policy": hasHeader(csp),
            "x-frame-options": hasHeader(xfo),
          },
        },
        location,
      });
      res.destroy();
    });
    req.once("error", reject);
    req.end();
  });
}

const redirectStatuses = new Set([301, 302, 303, 307, 308]);
const maxRedirects = 2;

export async function scanLiveUrl(value: string | null | undefined): Promise<UrlScanNotes> {
  if (!value?.trim()) return { result: "not_provided" };
  const original = scanTarget(value);
  if (!original) return { result: "unsupported" };
  let target: URL = original;

  const signal = AbortSignal.timeout(5000);
  let unfinishedRedirect: HttpNotes | undefined;
  try {
    for (let redirects = 0; redirects <= maxRedirects; redirects++) {
      const records = await withinDeadline(lookup(target.hostname, { all: true }), signal);
      if (!records.length) return unfinishedRedirect ?? { result: "unreachable" };
      if (records.some(({ address, family }) => !publicAddress(address, family))) {
        return unfinishedRedirect ?? { result: "blocked" };
      }
      const address = (records.find(({ family }) => family === 4) ?? records[0]).address;
      let response = await inspectHeaders(target, address, "HEAD", redirects, signal);
      if (response.notes.http_status === 405 || response.notes.http_status === 501) {
        response = await inspectHeaders(target, address, "GET", redirects, signal);
      }
      if (!redirectStatuses.has(response.notes.http_status)) return response.notes;

      unfinishedRedirect = { ...response.notes, result: "redirect_unchecked" };
      const next = response.location ? scanTarget(response.location, target) : null;
      if (!next) return unfinishedRedirect;
      target = next;
    }
    return unfinishedRedirect ?? { result: "unreachable" };
  } catch {
    return unfinishedRedirect ?? { result: signal.aborted ? "timeout" : "unreachable" };
  }
}
