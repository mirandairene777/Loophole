export const statusHeaders = [
  "strict-transport-security",
  "content-security-policy",
  "x-frame-options",
] as const;

export type SecurityHeader = typeof statusHeaders[number];
export const scanFailures = ["not_provided", "unsupported", "blocked", "timeout", "unreachable"] as const;
export type UrlScanNotes =
  | { result: typeof scanFailures[number] }
  | {
    result: "response" | "redirect_unchecked";
    http_status: number;
    method: "HEAD" | "GET";
    redirects: number;
    headers: Record<SecurityHeader, boolean>;
  };

