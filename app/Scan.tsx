"use client";
import { useEffect, useState } from "react";
import ShareReport from "@/components/ShareReport";
import Link from "@/components/PendingLink";
import Script from "next/script";
import { billingMetrics } from "@/src/lib/billing-predictor";
import type { AnalysisResult } from "@/src/lib/rls-analyzer";
import { privateWorkflow } from "@/src/lib/cli-setup";

import { CodeXml, GitBranch, LockKeyhole, ArrowRight } from "lucide-react";

const examples = [
  [
    "Invoices",
    "Missing RLS",
    "CREATE TABLE public.invoices (\n  id uuid PRIMARY KEY,\n  user_id uuid NOT NULL,\n  amount numeric(10, 2),\n  created_at timestamp DEFAULT now()\n);",
  ],
  [
    "Event Log",
    "Growth",
    "create table public.events (id uuid primary key, user_id uuid, payload jsonb);\nalter table public.events enable row level security;",
  ],
  [
    "Team Notes",
    "Policy",
    "create table public.notes (id uuid primary key, user_id uuid, body text);\nalter table public.notes enable row level security;\ncreate policy own_notes on public.notes for select to authenticated using (auth.uid() = user_id);",
  ],
];
const limit = 120000;
async function migrations(input: string) {
  if (!/^https?:/i.test(input)) return input;
  const repo = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/?$/.exec(
    input,
  )?.[1];
  if (!repo) throw Error("Use https://github.com/owner/repo or paste SQL.");
  const signal = AbortSignal.timeout(12000);
  const res = await fetch(
    "https://api.github.com/repos/" + repo + "/contents/supabase/migrations",
    { signal },
  );
  if (!res.ok)
    throw Error(
      "Could not read supabase/migrations. Check public access or paste the SQL.",
    );
  const files = (
    (await res.json()) as { name: string; size: number; download_url: string }[]
  )
    .filter((f) => f.name.endsWith(".sql"))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (
    !files.length ||
    files.length > 25 ||
    files.reduce((n, f) => n + f.size, 0) > limit
  )
    throw Error(
      "Use 1–25 SQL migrations up to 120 KB total, or paste a smaller schema.",
    );
  return (
    await Promise.all(
      files.map(async (f) => {
        if (!f.download_url?.startsWith("https://raw.githubusercontent.com/"))
          throw Error("Expected a public SQL file.");
        const r = await fetch(f.download_url, { signal, redirect: "error" });
        if (!r.ok) throw Error("GitHub could not load " + f.name);
        return r.text();
      }),
    )
  ).join("\n");
}

type Paddle = {
  Environment: { set: (env: string) => void };
  Initialized?: boolean;
  Initialize: (opts: { token: string }) => void;
  Checkout: {
    open: (opts: {
      items: { priceId: string; quantity: number }[];
      customData: { loophole_user: string };
    }) => void;
  };
};
const token = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN;
const sandbox = process.env.NEXT_PUBLIC_PADDLE_ENV === "sandbox";

export default function Scan({
  user,
  price,
}: {
  user?: string;
  price?: string;
}) {
  const [input, setInput] = useState(examples[0][2]);
  const [repo, setRepo] = useState(false);
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  function switchMode(next: boolean) {
    setRepo(next);
    setReport(undefined);
    setError("");
  }
  const [interactive, setInteractive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState<{
    result: AnalysisResult;
    sql: string;
    review?: string;
  }>();
  const [pro, setPro] = useState(false);
  const [key, setKey] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setInteractive(true);
    if (user)
      fetch("/api/pro")
        .then((r) => r.json())
        .then((r) => setPro(r.pro))
        .catch(() => setError("Could not check your plan."));
  }, [user]);

  async function run(sample?: string) {
    setBusy(true);
    setError("");
    setReport(undefined);
    setCopied(false);
    if (sample) { setRepo(false); setInput(sample); }
    try {
      const used = Number(localStorage.getItem("loophole.scans"));
      if (!sample && !pro && used >= 3)
        throw Error(
          "You’ve used all three reports. Run npx loophole-check locally or choose Pro.",
        );
      if (!sample && repo && !url.trim().startsWith("https://github.com/")) throw Error("Enter a public GitHub repository URL.");
      const sql = sample || (repo ? await migrations(url.trim()) : input.trim());
      if (sql.length > limit) throw Error("Paste a smaller migration.");
      const { analyzeRlsSchema } = await import("@/src/lib/rls-analyzer");
      const result = analyzeRlsSchema(sql);
      if (result.error)
        throw Error("Line " + result.error.line + " · " + result.error.message);
      if (!result.tables.length)
        throw Error(
          "Include the CREATE TABLE statement for the policies you want to check.",
        );
      if (!sample && !pro)
        localStorage.setItem("loophole.scans", String(used + 1));
      setReport({ result, sql });
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Scan failed. Try pasting SQL.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function review() {
    if (!report) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/pro", { method: "POST", body: report.sql });
      if (!res.ok) throw Error();
      const { review } = await res.json();
      if (!review) throw Error();
      setReport({ ...report, review });
    } catch {
      setError(
        "Review unavailable. Check Pro access and retry with up to 60,000 characters.",
      );
    } finally {
      setBusy(false);
    }
  }

  function checkout() {
    const paddle = (window as Window & { Paddle?: Paddle }).Paddle;
    if (!user || !price || !token || !paddle) return;
    try {
      if (!paddle.Initialized) {
        if (sandbox) paddle.Environment.set("sandbox");
        paddle.Initialize({ token });
      }
      paddle.Checkout.open({
        items: [{ priceId: price, quantity: 1 }],
        customData: { loophole_user: user },
      });
    } catch {
      setError("Checkout couldn’t open. Please try again later.");
    }
  }
  const result = report?.result;
  const wide = result?.tables.filter((t) =>
    t.columns.some((c) => /payload|body|content|metadata|blob/i.test(c)),
  );
  const rowKB = wide?.length ? 4 : 1;
  const days = Math.floor(billingMetrics.databaseSize.free * 1000 / rowKB);
  return (
    <section id="scan">
      <header>
        <h1>Who can read your rows?</h1>
        <p>Find gaps in Supabase row-level security and estimate when you’ll outgrow the free tier.</p>
      </header>
      <fieldset className="bench min-w-0" disabled={!interactive} aria-busy={!interactive || busy}>
        <div className="modes">
          <button disabled={busy} aria-pressed={!repo} onClick={() => switchMode(false)}><CodeXml size={17}/>Paste SQL / Migration</button>
          <button disabled={busy} aria-pressed={repo} onClick={() => switchMode(true)}><GitBranch size={16}/>GitHub Repo URL</button>
        </div>
        {repo ? <div className="repo">
          <label>Public repository with SQL files in <code>supabase/migrations</code>
            <input disabled={busy} type="url" placeholder="https://github.com/owner/repo" value={url} onChange={e => { setUrl(e.target.value); switchMode(true); }}/>
          </label>
        </div> : <div className="editor">
          <pre aria-hidden="true">{input.split("\n").map((line,i) => <span key={i}><em>{i+1}</em>{line.split(/(\b(?:create|table|primary|key|not|null|default|alter|enable|row|level|security|policy|on|for|select|using|to|uuid|numeric|timestamp|jsonb|text|now)\b)/gi).map((part,j) => j%2 ? <b key={j}>{part}</b> : part)}{"\n"}</span>)}</pre>
          <textarea aria-label="SQL migration" spellCheck={false} wrap="off" maxLength={limit} disabled={busy} value={input}
            placeholder="Paste CREATE TABLE statements and policies"
            onScroll={e => { const t=e.currentTarget; t.previousElementSibling?.scrollTo(t.scrollLeft,t.scrollTop); }}
            onChange={e => { setInput(e.target.value); switchMode(false); }}/>
        </div>}
        <div className="samples">{examples.map(([name,detail,sql]) =>
          <button key={name} disabled={busy} onClick={() => run(sql)}>{name} · {detail}</button>)}</div>
        <div className="run"><span><LockKeyhole size={14}/> Local scan · No signup required</span>
          <button className="action green" disabled={busy || !(repo ? url : input).trim()}
            onClick={() => run(repo ? undefined : examples.find(x => x[2] === input)?.[2])}>
            {!interactive ? "Opening scanner…" : busy ? "Checking…" : "Scan Schema Free"} <ArrowRight size={17}/>
          </button>
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="text-amber-300">
          {error}
        </p>
      )}
      {result && (
        <div
          aria-live="polite"
          className="space-y-2 border-t border-slate-700 pt-4 break-words"
        >
          <h2>Critical RLS Leaks · {result.tables.filter(t => !t.rlsEnabled).length}</h2>
          {result.patch && <button className="action" onClick={async () => {
            try { await navigator.clipboard.writeText(result.patch); setCopied(true); }
            catch { setError("Clipboard unavailable. Select the SQL below."); }
          }}>{copied ? "Copied" : "Copy Fix SQL"}</button>}
          {result.patch && <details><summary>Review suggested SQL</summary><pre className="overflow-auto">{result.patch}</pre></details>}
          {result.findings.map((f, i) => (
            <p key={i} className="text-amber-300">
              L{f.line} · {f.message}
            </p>
          ))}
          <h2>Row Exposure Matrix</h2>
          {result.tables.map((t) => (
            <div key={t.name} className="overflow-auto">
              {t.name} · RLS {t.rlsEnabled ? "on" : "off"} · {t.policies.length}{" "}
              policies
              <table><thead><tr><th>Role</th>{Object.keys(t.cells.anon).map(op => <th key={op}>{op}</th>)}</tr></thead>
                <tbody>{Object.entries(t.cells).map(([role,cells]) => <tr key={role}><th>{role}</th>{Object.entries(cells).map(([op,state]) =>
                  <td key={op} data-op={op} data-state={state}>{state.replaceAll("_"," ").toLowerCase()}</td>)}</tr>)}</tbody>
              </table>
            </div>
          ))}
          <p>
            Static checks only. Grants and runtime access need separate
            verification.
          </p>
          <h2>Free-Tier Runway Meter · {days} days</h2>
          <meter aria-label="Days of runway within one year" max={365} value={Math.min(days,365)} />
          <p>
            {wide?.length
              ? "Potentially large fields in " +
                wide.map((t) => t.name).join(", ") +
                ". "
              : ""}
            At {rowKB} KB per row and 1,000 inserts/day across these tables,{" "}
            {billingMetrics.databaseSize.free} GB lasts about{" "}
            {Math.floor(
              (billingMetrics.databaseSize.free * 1e6) / rowKB / 1000,
            )}{" "}
            days before indexes. Assumes an empty database.{" "}
            <Link className="underline" href="/billing">
              Check actual usage
            </Link>
          </p>
          <ShareReport title="Schema review" summary={result.tables.length + " tables checked · " + result.findings.length + " RLS findings. Estimated free-tier runway: " + days + " days at 1,000 inserts/day."} />
          {pro && (
            <>
              <button className="button" disabled={busy} onClick={review}>
                Send SQL to Gemini for architecture review
              </button>
              <a
                className="button"
                download="audit.json"
                href={
                  "data:application/json;charset=utf-8," +
                  encodeURIComponent(
                    JSON.stringify(
                      {
                        tables: result.tables,
                        findings: result.findings,
                        patch: result.patch,
                        review: report.review,
                      },
                      null,
                      2,
                    ),
                  )
                }
              >
                Export JSON
              </a>
              <p className="whitespace-pre-wrap">{report.review}</p>
            </>
          )}
        </div>
      )}
      <div id="pricing">
        <article><h2>Free</h2><strong>$0</strong>
          <p>3 reports per browser, unlimited examples and local scans with <code>npx loophole-check</code>.</p>
          <a className="action" href="#scan">Scan for free</a>
        </article>
        <article><h2>Pro</h2><strong>$9<small>/mo</small></strong>
          <p>Unlimited private CI checks, AI architecture and security reviews, and JSON exports.</p>
        {pro ? (
          <details>
            <summary>Set up private GitHub Actions</summary>
            <p>
              Save this key as LOOPHOLE_KEY in Actions secrets. Save the
              workflow as .github/workflows/loophole.yml. Trusted pushes send
              migration SQL to Loophole for analysis.
            </p>
            <button
              className="button"
              onClick={async () =>
                setKey((await (await fetch("/api/pro?key")).json()).key)
              }
            >
              Reveal CI key
            </button>
            <code className="break-all">{key}</code>
            <pre className="overflow-auto">{privateWorkflow}</pre>
          </details>
        ) : price && token ? (
          user ? (
            <>
              <Script
                src="https://cdn.paddle.com/paddle/v2/paddle.js"
                onReady={() => setReady(true)}
                onError={() => setError("Paddle could not load.")}
              />
              <button className="button" disabled={!ready} onClick={checkout}>
                {sandbox ? "Test checkout" : "Upgrade to Pro"}
              </button>
            </>
          ) : (
            <Link className="button" href="/login?next=/scanner%23pricing">
              Sign in for Pro
            </Link>
          )
        ) : (
          <p>Checkout is currently unavailable.</p>
        )}
        </article>
      </div>
    </section>
  );
}
