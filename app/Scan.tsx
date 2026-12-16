"use client";
import { useEffect, useState } from "react";
import Script from "next/script";
import { billingMetrics } from "@/src/lib/billing-predictor";
import type { AnalysisResult } from "@/src/lib/rls-analyzer";
import { privateWorkflow } from "@/src/lib/cli-setup";

const examples = [
  [
    "Invoices",
    "Missing RLS",
    "create table public.invoices (id uuid primary key, user_id uuid, amount numeric);",
  ],
  [
    "Event log",
    "Payload growth",
    "create table public.events (id uuid primary key, user_id uuid, payload jsonb);\nalter table public.events enable row level security;",
  ],
  [
    "Team notes",
    "Owner policy",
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
  const [input, setInput] = useState("");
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
    if (sample) setInput(sample);
    try {
      const used = Number(localStorage.getItem("loophole.scans"));
      if (!sample && !pro && used >= 3)
        throw Error(
          "You’ve used all three reports. Run npx loophole-check locally or choose Pro.",
        );
      const sql = await migrations(sample || input.trim());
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
  return (
    <section id="scan" className="panel mb-5 space-y-4 p-5 text-sm">
      <div className="mono text-xs text-emerald-400">
        SUPABASE / POLICY CHECK
      </div>
      <h1 className="text-3xl font-semibold tracking-tight">
        Who can read your rows?
      </h1>
      <p>
        Check row security and estimate database growth before you deploy. No
        signup.
      </p>
      <textarea
        className="w-full rounded-lg border border-slate-700 bg-black/30 p-3 font-mono text-sm"
        rows={5}
        aria-label="SQL or public GitHub repository URL"
        maxLength={limit}
        disabled={busy}
        placeholder={
          "Paste CREATE TABLE and policies here\nor https://github.com/owner/repo"
        }
        value={input}
        onChange={(e) => {
          setInput(e.target.value);
          setReport(undefined);
          setError("");
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          className="button primary"
          disabled={busy || !input.trim()}
          onClick={() => run()}
        >
          {busy ? "Checking…" : "Run free scan"}
        </button>
        <span className="text-xs text-slate-400">
          SQL stays in this browser. Use repos you manage.
        </span>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {examples.map(([name, detail, sql]) => (
          <button
            className="rounded-lg border border-slate-700 p-3 text-left hover:border-emerald-400"
            key={name}
            disabled={busy}
            onClick={() => run(sql)}
          >
            <span className="block text-xs text-slate-400">
              Example · {name}
            </span>
            {detail} ↗
          </button>
        ))}
      </div>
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
          <strong>
            Tables checked · {result.tables.length} / RLS findings ·{" "}
            {result.findings.length}
          </strong>
          {result.findings.map((f, i) => (
            <p key={i} className="text-amber-300">
              L{f.line} · {f.message}
            </p>
          ))}
          {result.tables.map((t) => (
            <p key={t.name}>
              {t.name} · RLS {t.rlsEnabled ? "on" : "off"} · {t.policies.length}{" "}
              policies
            </p>
          ))}
          <p>
            Static checks only. Grants and runtime access need separate
            verification.
          </p>
          <strong>Free database estimate</strong>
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
            <a className="underline" href="/billing">
              Check actual usage
            </a>
          </p>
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
      <div className="space-y-2 border-t border-slate-700 pt-3">
        <p>
          Free · 3 reports per browser, unlimited examples and{" "}
          <code>npx loophole-check</code>
        </p>
        <p>
          Pro · $9/month · Unlimited private CI checks, AI architecture and
          security review, JSON exports.
        </p>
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
            <a className="button" href="/login?next=/?checkout=pro">
              Sign in for Pro
            </a>
          )
        ) : (
          <p>Checkout is currently unavailable.</p>
        )}
      </div>
    </section>
  );
}
