export const staticArchitecture = "Frontend / Static Only";
export const defaultArchitecture = "Full-Stack with Database";
export const architectureOptions = [
  { value: staticArchitecture, example: "Portfolio, landing page, or static site" },
  { value: defaultArchitecture, example: "Sign-in, CRUD, and a database" },
  { value: "Game / Interactive Build", example: "Unity WebGL or browser game" },
  { value: "API / Backend Service", example: "Service endpoints or background processing" },
] as const;

export type ArchitectureType = typeof architectureOptions[number]["value"];

export function architectureType(value: unknown) {
  return architectureOptions.find((option) => option.value === value)?.value ?? defaultArchitecture;
}

export function isReadinessScore(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100;
}

export function readinessTier(score: number) {
  if (score >= 80) return { label: "Defense Ready", tone: "ready" };
  if (score >= 50) return { label: "Needs Edge-Case Fixes", tone: "fixes" };
  return { label: "Critical Loopholes", tone: "critical" };
}

export function missingReadinessMigration(error: { code: string; message: string }) {
  return ["42703", "PGRST204"].includes(error.code)
    && /architecture_type|readiness_score|verdict_summary|url_scan_notes/i.test(error.message);
}

export function missingAuditProvenanceMigration(error: { code: string; message: string }) {
  return ["42703", "PGRST204"].includes(error.code) && /\bserver_generated\b/i.test(error.message);
}
