"use client";

import Script from "next/script";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";

type TurnstileApi = {
  render(container: HTMLElement, options: {
    sitekey: string;
    action: string;
    theme: "dark";
    appearance: "interaction-only";
    size: "flexible";
    callback: (token: string) => void;
    "expired-callback": () => void;
    "error-callback": () => boolean;
    "timeout-callback": () => void;
  }): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
};

declare global {
  interface Window { turnstile?: TurnstileApi }
}

export interface TurnstileWidgetHandle { reset(): void }

const scriptUrl = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const unavailable = "Guest verification unavailable (blocked by browser extension) — sign in with GitHub or Google instead.";

export default function TurnstileWidget({ siteKey, onToken, ref }: {
  siteKey?: string;
  onToken: (token: string | undefined) => void;
  ref?: Ref<TurnstileWidgetHandle>;
}) {
  const container = useRef<HTMLDivElement>(null);
  const widget = useRef<{ api: TurnstileApi; id: string } | null>(null);
  const [scriptReady, setScriptReady] = useState(false);
  const [status, setStatus] = useState<"waiting" | "verified" | "unavailable">("waiting");

  useImperativeHandle(ref, () => ({
    reset() {
      onToken(undefined);
      const active = widget.current;
      if (!active) return;
      setStatus("waiting");
      try { active.api.reset(active.id); }
      catch { setStatus("unavailable"); }
    },
  }), [onToken]);

  useEffect(() => {
    if (!siteKey) return;
    if (window.turnstile?.render) {
      setScriptReady(true);
      return;
    }
    const timer = window.setTimeout(() => setStatus("unavailable"), 10_000);
    return () => window.clearTimeout(timer);
  }, [siteKey, scriptReady]);

  useEffect(() => {
    if (!scriptReady || !siteKey || !container.current) return;
    const api = window.turnstile;
    if (!api?.render) { setStatus("unavailable"); return; }
    let alive = true;
    function clearToken() {
      if (!alive) return;
      onToken(undefined);
      setStatus("waiting");
    }

    try {
      const id = api.render(container.current, {
        sitekey: siteKey, action: "loophole_guest", theme: "dark", appearance: "interaction-only", size: "flexible",
        callback(token) {
          if (!alive) return;
          onToken(token);
          setStatus("verified");
        },
        "expired-callback": clearToken,
        "timeout-callback": clearToken,
        "error-callback"() {
          if (alive) {
            onToken(undefined);
            setStatus("unavailable");
          }
          return true;
        },
      });
      widget.current = { api, id };
    } catch {
      onToken(undefined);
      setStatus("unavailable");
    }
    return () => {
      alive = false;
      const active = widget.current;
      widget.current = null;
      if (active) {
        try { active.api.remove(active.id); } catch { /* The host DOM may already be detached. */ }
      }
    };
  }, [scriptReady, siteKey, onToken]);

  return <>
    {siteKey && <Script id="loophole-turnstile" src={scriptUrl} strategy="afterInteractive"
      onReady={() => { setStatus("waiting"); setScriptReady(true); }}
      onError={() => { onToken(undefined); setStatus("unavailable"); }} />}
    {siteKey && <div ref={container} />}
    {(!siteKey || status === "unavailable")
      ? <p className="notice" role="status">{unavailable}</p>
      : status === "waiting" && <p className="muted" role="status">Verifying your browser…</p>}
  </>;
}
