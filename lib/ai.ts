import { isReadinessScore } from "./readiness";
import { scanFailures, type UrlScanNotes } from "./url-scan";

export const severities = ["High", "Medium", "Low"] as const;
export const auditCategories = ["Logic Loophole", "Security Gap", "Edge Case"] as const;
export const frontendFocuses = [
  "Client State", "User Flow", "Responsive Layout", "Accessibility", "Input Validation", "Client-Side Secrets",
] as const;
export const auditFocuses = [...frontendFocuses, "Data Integrity", "Concurrency", "Permissions", "Service Reliability", "Game State"] as const;
export const personas = ["Strict Thesis Panelist", "Skeptical Client", "Security Pentester"] as const;
export const maxMessageLength = 1200;
export const maxReplyLength = 2400;
export const maxChatMessages = 11;

export type Persona = typeof personas[number];
export type ChatMessage = { role: "user" | "assistant"; content: string };
export type AiLoophole = {
  title: string;
  severity: typeof severities[number];
  category: typeof auditCategories[number];
  scenario: string;
  fix_suggestion: string;
  evidence?: string;
  focus?: typeof auditFocuses[number];
};
export type AuditReport = { loopholes: AiLoophole[]; defense_questions: string[] };
export type ScoredAuditReport = AuditReport & { readiness_score: number; verdict_summary: string };
export type AiAudit = AuditReport & {
  id: string; system_id: string; created_at: string;
  server_generated: boolean;
  readiness_score: number | null; verdict_summary: string | null; url_scan_notes: UrlScanNotes | null;
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(value);
}

export function boundedText(value: unknown, max: number) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= max ? trimmed : null;
}

export function parseAuditReport(value: unknown): AuditReport | null {
  if (!isRecord(value) || !Array.isArray(value.loopholes) || value.loopholes.length > 5
    || !Array.isArray(value.defense_questions) || value.defense_questions.length !== 3) return null;

  const loopholes: AiLoophole[] = [];
  for (const item of value.loopholes) {
    if (!isRecord(item)) return null;
    const title = boundedText(item.title, 180);
    const scenario = boundedText(item.scenario, 1400);
    const fix_suggestion = boundedText(item.fix_suggestion, 1400);
    const severity = severities.find((level) => level === item.severity);
    const category = auditCategories.find((name) => name === item.category);
    if (!title || !scenario || !fix_suggestion || !severity || !category) return null;
    const evidence = boundedText(item.evidence, 180);
    const focus = auditFocuses.find((name) => name === item.focus);
    loopholes.push({ title, severity, category, scenario, fix_suggestion, ...(evidence && { evidence }), ...(focus && { focus }) });
  }

  const defense_questions: string[] = [];
  for (const item of value.defense_questions) {
    const question = boundedText(item, 550);
    if (!question) return null;
    defense_questions.push(question);
  }
  if (new Set(loopholes.map(({ title }) => title.toLowerCase())).size !== loopholes.length
    || new Set(defense_questions.map((question) => question.toLowerCase())).size !== 3) return null;
  return { loopholes, defense_questions };
}

function parseUrlScanNotes(value: unknown): UrlScanNotes | null {
  if (!isRecord(value)) return null;
  const failure = scanFailures.find((result) => result === value.result);
  if (failure) return { result: failure };

  const { result, http_status, method, redirects, headers } = value;
  if ((result !== "response" && result !== "redirect_unchecked")
    || typeof http_status !== "number" || !Number.isInteger(http_status) || http_status < 100 || http_status > 599
    || (method !== "HEAD" && method !== "GET")
    || typeof redirects !== "number" || !Number.isInteger(redirects) || redirects < 0 || redirects > 2
    || !isRecord(headers)) return null;
  const { "strict-transport-security": hsts, "content-security-policy": csp, "x-frame-options": xfo } = headers;
  if (typeof hsts !== "boolean" || typeof csp !== "boolean" || typeof xfo !== "boolean") return null;
  return {
    result, http_status, method, redirects,
    headers: { "strict-transport-security": hsts, "content-security-policy": csp, "x-frame-options": xfo },
  };
}

export function parseAudit(value: unknown): AiAudit | null {
  if (!isRecord(value) || !isUuid(value.id) || !isUuid(value.system_id)
    || typeof value.created_at !== "string" || !Number.isFinite(Date.parse(value.created_at))) return null;
  const report = parseAuditReport(value);
  const verdict_summary = boundedText(value.verdict_summary, 800);
  const readiness_score = verdict_summary && isReadinessScore(value.readiness_score) ? value.readiness_score : null;
  return report && {
    ...report, id: value.id, system_id: value.system_id, created_at: value.created_at,
    server_generated: value.server_generated === true,
    readiness_score, verdict_summary: readiness_score === null ? null : verdict_summary,
    url_scan_notes: parseUrlScanNotes(value.url_scan_notes),
  };
}

export function parseChatMessages(value: unknown): ChatMessage[] | null {
  if (!Array.isArray(value) || !value.length || value.length > maxChatMessages || value.length % 2 === 0) return null;
  const messages: ChatMessage[] = [];
  for (const [index, message] of value.entries()) {
    const role = index % 2 === 0 ? "user" : "assistant";
    if (!isRecord(message) || message.role !== role) return null;
    const content = boundedText(message.content, role === "user" ? maxMessageLength : maxReplyLength);
    if (!content) return null;
    messages.push({ role, content });
  }
  return messages;
}
