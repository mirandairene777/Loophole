import "server-only";

import { frontendFocuses, isRecord, boundedText, parseAuditReport, type AuditReport, type ScoredAuditReport } from "@/lib/ai";
import { isReadinessScore } from "@/lib/readiness";

// Reject backend findings even if a frontend-only model response labels one as a client concern.
const dataLayerTerms = /\b(?:back[\s-]?end|databases?|sql(?:ite|ite3)?|postgres(?:ql)?|mysql|mariadb|mongodb|supabase|prisma|dynamo(?:db)?|redis|firestore|foreign keys?|row[\s-]level security|rls)\b/i;
const serviceTerms = /\b(?:server[\s-]?side|servers?\s+(?:auth(?:entication|orization)?|permissions?|sessions?|logic|handlers?)|apis?[\s-]?(?:routes?|endpoints?|handlers?|services?|calls?|responses?|authorization|authentication)|(?:rest|graphql|rpc)\s+(?:apis?|endpoints?|services?)|rbac|idor|csrf|jwt|password hashing|authorization bypass|authentication bypass)\b/i;

export function staysOnFrontend(text: string) {
  const normalized = text.normalize("NFKC");
  return !dataLayerTerms.test(normalized) && !serviceTerms.test(normalized);
}

export function isFrontendReport(report: AuditReport & { verdict_summary: string | null }) {
  return report.loopholes.every((finding) =>
    finding.evidence && frontendFocuses.some((focus) => finding.focus === focus)
    && [finding.title, finding.evidence, finding.scenario, finding.fix_suggestion].every(staysOnFrontend),
  ) && report.defense_questions.every(staysOnFrontend)
    && Boolean(report.verdict_summary && staysOnFrontend(report.verdict_summary));
}

const sentences = new Intl.Segmenter("en", { granularity: "sentence" });

function normalizeEvidence(text: string) {
  return text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

export function groundedScorecard(
  value: unknown,
  brief: { description: string; tagline: string; tech_stack: string[] },
  frontendOnly: boolean,
): ScoredAuditReport | null {
  if (!isRecord(value) || !isReadinessScore(value.readiness_score)) return null;

  const verdict_summary = boundedText(value.verdict_summary, 800);
  if (!verdict_summary || Array.from(sentences.segment(verdict_summary)).length !== 2) return null;

  const report = parseAuditReport(value);
  if (!report) return null;
  if (value.readiness_score >= 80 && report.loopholes.some(({ severity }) => severity === "High")) return null;

  const workflow = [brief.description, brief.tagline].map(normalizeEvidence);
  const stack = brief.tech_stack.map(normalizeEvidence);
  const anchored = report.loopholes.every(({ evidence, focus }) => {
    if (!evidence || !focus) return false;
    const phrase = normalizeEvidence(evidence);
    return stack.includes(phrase) || (phrase.length >= 8 && workflow.some((description) => description.includes(phrase)));
  });
  if (!anchored) return null;

  const scored = { ...report, readiness_score: value.readiness_score, verdict_summary };
  return frontendOnly && !isFrontendReport(scored) ? null : scored;
}
