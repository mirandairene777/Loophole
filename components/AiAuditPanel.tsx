"use client";
import ShareReport from "@/components/ShareReport";

import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { motion } from "motion/react";
import { isRecord, parseAudit, type AiAudit } from "@/lib/ai";
import type { ArchitectureType } from "@/lib/readiness";
import ReadinessScorecard from "./ReadinessScorecard";
import { MotionButton } from "./ui/motion-primitives";
import { usePrefersReducedMotion } from "./ui/use-prefers-reduced-motion";

export default function AiAuditPanel({ systemId, architecture, initialAudit, owner, unavailable }: {
  systemId: string;
  architecture: ArchitectureType;
  initialAudit: AiAudit | null;
  owner: boolean;
  unavailable: string | null;
}) {
  const [latestAudit, setLatestAudit] = useState<AiAudit | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const autoStarted = useRef(false);
  const showLatest = latestAudit && (!initialAudit || Date.parse(latestAudit.created_at) >= Date.parse(initialAudit.created_at));
  const audit = showLatest ? latestAudit : initialAudit;
  const publishedAudit = audit?.server_generated ? audit : null;
  const canRun = owner && !unavailable;
  const reduced = usePrefersReducedMotion();

  const run = useCallback(async (onlyIfMissing: boolean) => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/ai/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ systemId, onlyIfMissing }),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        throw new Error(isRecord(result) && typeof result.error === "string" ? result.error : "Could not run the audit.");
      }
      const saved = isRecord(result) && parseAudit(result.audit);
      if (!saved || !saved.server_generated || saved.system_id !== systemId) throw new Error("The audit response was incomplete. Try again.");
      setLatestAudit(saved);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not run the audit. Try again.");
    } finally {
      setBusy(false);
    }
  }, [systemId]);

  useEffect(() => {
    if (!canRun || publishedAudit?.readiness_score != null || autoStarted.current) return;
    autoStarted.current = true;
    void run(true);
  }, [publishedAudit, canRun, run]);

  return (
    <section className="panel detail-body ai-audit" aria-labelledby="audit-heading" aria-busy={busy}>
      <header className="ai-heading">
        <div className="ai-title">
          <h2 id="audit-heading"><ShieldCheck size={21} aria-hidden="true" />AI Stress-Tester</h2>
          <span className="chip">Automated QA &amp; Defense Reviewer</span>
        </div>
        {canRun && <MotionButton className="button secondary" type="button" disabled={busy} onClick={() => void run(false)}>
          <RefreshCw size={15} aria-hidden="true" />{busy ? "Auditing…" : audit ? "Re-run Audit" : "Run Audit"}
        </MotionButton>}
      </header>
      <ReadinessScorecard architecture={architecture} score={publishedAudit?.readiness_score ?? null}
        verdict={publishedAudit?.verdict_summary ?? null} urlScan={publishedAudit?.url_scan_notes ?? null} />
      {audit && !publishedAudit && <p className="notice">The previous audit is unverified. A new audit will replace it when the builder runs one.</p>}
      {busy && (
        <div className="audit-loading">
          <p role="status">Reviewing the project evidence and live URL, if supplied…</p>
          <div className="audit-scan-track" aria-hidden="true"><span /></div>
          {!publishedAudit && <div className="audit-skeleton" aria-hidden="true">
            <div><span /><span /></div>
            <div><span /><span /></div>
          </div>}
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {unavailable && !busy && (owner || !audit) && <p className="notice">{unavailable}</p>}
      {publishedAudit ? (
        <>
          <p className="ai-note">AI-generated design hypotheses. Review each scenario against your implementation.</p>
          <div className="audit-findings" key={publishedAudit.id + publishedAudit.created_at}>
            {publishedAudit.loopholes.map((finding, index) => (
              <motion.article key={finding.title} className="audit-finding motion-reveal border border-[#30363d] bg-[#161b22] rounded-xl p-4"
                initial={reduced ? false : { opacity: 0, y: 13 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: reduced ? 0 : 0.34, delay: reduced ? 0 : index * 0.07, ease: "easeOut" }}>
                <div className="chips">
                  <span className={"chip severity-" + finding.severity.toLowerCase()}>{finding.severity}</span>
                  <span className="chip">{finding.category}</span>
                  {finding.focus && <span className="chip">{finding.focus}</span>}
                </div>
                <h3>{finding.title}</h3>
                <dl>
                  {finding.evidence && <><dt>Project evidence</dt><dd>“{finding.evidence}”</dd></>}
                  <dt>Failure scenario</dt><dd>{finding.scenario}</dd>
                  <dt>Recommended fix</dt><dd>{finding.fix_suggestion}</dd>
                </dl>
              </motion.article>
            ))}
          </div>
          {publishedAudit.loopholes.length === 0 && <p className="ai-note">This audit found no distinct findings grounded in the submitted details.</p>}
          <ShareReport title="Stress test review" summary={publishedAudit.loopholes.map(f => f.title + " — " + f.scenario).join("\n")} />
          <div className="audit-questions">
            <h3>Thesis Defense / Client Questions</h3>
            <ol>{publishedAudit.defense_questions.map((question) => <li key={question}>{question}</li>)}</ol>
          </div>
        </>
      ) : !audit && !busy && !error && !unavailable && !owner && <p>The builder’s first audit hasn’t been published yet.</p>}
    </section>
  );
}
