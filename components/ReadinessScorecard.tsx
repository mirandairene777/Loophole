"use client";

import { motion } from "motion/react";
import { readinessTier, type ArchitectureType } from "@/lib/readiness";
import { statusHeaders, type UrlScanNotes } from "@/lib/url-scan";
import { AnimatedCounter } from "./ui/motion-primitives";
import { usePrefersReducedMotion } from "./ui/use-prefers-reduced-motion";

const headerNames = {
  "strict-transport-security": "Strict-Transport-Security",
  "content-security-policy": "Content-Security-Policy",
  "x-frame-options": "X-Frame-Options",
};

function LiveUrlCheck({ notes }: { notes: UrlScanNotes }) {
  if (notes.result === "not_provided") return null;
  if ("http_status" in notes) {
    const reachable = notes.http_status >= 200 && notes.http_status < 300;
    const label = notes.result === "redirect_unchecked" ? "Redirect not followed"
      : reachable ? "Successful response" : "Unsuccessful response";
    return (
      <details className="readiness-url">
        <summary>Live URL check · HTTP {notes.http_status} ({notes.method})</summary>
        <p>{label}{notes.redirects > 0 && " after " + notes.redirects + (notes.redirects === 1 ? " redirect" : " redirects")}.</p>
        <dl>
          {statusHeaders.map((header) => <div key={header}><dt>{headerNames[header]}</dt><dd>{notes.headers[header] ? "Present" : "Missing"}</dd></div>)}
        </dl>
      </details>
    );
  }

  const labels = {
    unsupported: "The check requires a public HTTPS hostname on the standard port.",
    blocked: "The hostname resolved to a restricted network address.",
    timeout: "The check timed out after five seconds.",
    unreachable: "The check could not reach the host over HTTPS.",
  };
  return <details className="readiness-url"><summary>Live URL check · unavailable</summary><p>{labels[notes.result]}</p></details>;
}

export default function ReadinessScorecard({ architecture, score, verdict, urlScan }: {
  architecture: ArchitectureType;
  score: number | null;
  verdict: string | null;
  urlScan: UrlScanNotes | null;
}) {
  const reduced = usePrefersReducedMotion();
  const tier = score === null ? null : readinessTier(score);

  return (
    <section className={"readiness-card" + (tier ? " readiness-" + tier.tone : "")} aria-labelledby="readiness-heading">
      <header className="readiness-heading">
        <h3 id="readiness-heading">Thesis Defense / Production Readiness</h3>
        <span className="chip architecture-pill">{architecture}</span>
      </header>
      {score === null || !tier ? <p className="readiness-pending">Readiness score pending an AI audit.</p> : (
        <>
          <div className="readiness-result">
            <div>
              <span className="readiness-result-label">Readiness Score</span>
              <strong className="readiness-value"><AnimatedCounter value={score} />%</strong>
            </div>
            <span className="chip readiness-badge">{tier.label}</span>
          </div>
          <div className="readiness-meter" role="meter" aria-label="Readiness Score" aria-valuemin={0} aria-valuemax={100}
            aria-valuenow={score} aria-valuetext={score + "%, " + tier.label}>
            <div style={{ width: score + "%" }}>
              <motion.div className="readiness-meter-fill" key={score}
                initial={reduced ? false : { scaleX: 0 }} animate={{ scaleX: 1 }}
                transition={{ duration: reduced ? 0 : 0.62, ease: "easeOut" }} />
            </div>
          </div>
          {verdict && <p className="readiness-summary">{verdict}</p>}
        </>
      )}
      {urlScan && <LiveUrlCheck notes={urlScan} />}
    </section>
  );
}
