"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";

type TurnstileApi = {
  render(container: HTMLElement, options: {
    sitekey: string;
    theme: "dark";
    appearance: "interaction-only";
    size: "flexible";
    callback: (token: string) => void;
    "expired-callback": () => void;
    "error-callback": () => void;
  }): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
};

const scriptUrl = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

export default function Turnstile({ siteKey, onToken }: {
  siteKey: string;
  onToken: (token: string | undefined) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const [verified, setVerified] = useState(false);
  const reset = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!ready || !container.current) return;
    const api = (window as Window & { turnstile?: TurnstileApi }).turnstile;
    if (!api) return;
    let mounted = true;
    function clearToken() {
      if (!mounted) return;
      onToken(undefined);
      setVerified(false);
    }
    const id = api.render(container.current, {
      sitekey: siteKey,
      theme: "dark",
      appearance: "interaction-only",
      size: "flexible",
      callback(token) {
        if (!mounted) return;
        setError(false);
        setVerified(true);
        onToken(token);
      },
      "expired-callback": clearToken,
      "error-callback"() {
        clearToken();
        if (mounted) setError(true);
      },
    });
    reset.current = () => {
      clearToken();
      setError(false);
      api.reset(id);
    };
    return () => {
      mounted = false;
      reset.current = null;
      api.remove(id);
    };
  }, [ready, onToken, siteKey]);

  return (
    <>
      <Script src={scriptUrl} onReady={() => setReady(true)} onError={() => setError(true)} />
      <div ref={container} />
      {error ? <p className="notice" role="status">Bot check unavailable.{" "}
        <button type="button" className="button" onClick={() => {
          if (reset.current) reset.current();
          else window.location.reload();
        }}>Retry</button>
      </p> : !verified && <p className="muted" role="status">Verifying your browser…</p>}
    </>
  );
}
