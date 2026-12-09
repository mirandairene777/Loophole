"use client";

import { useRef, useState, type FormEvent } from "react";
import { UserRound } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import TurnstileWidget, { type TurnstileWidgetHandle } from "@/src/components/TurnstileWidget";

export default function LoginForm({ next, configured, initialError, guestSiteKey }: {
  next: string; configured: boolean; initialError?: string; guestSiteKey?: string;
}) {
  const [mode, setMode] = useState<"signin" | "signup" | "magic">("signin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const [notice, setNotice] = useState("");
  const [captchaToken, setCaptchaToken] = useState<string>();
  const turnstile = useRef<TurnstileWidgetHandle>(null);
  const guestPending = useRef(false);
  const authBlocked = busy || !configured;

  function callbackUrl() {
    const callback = new URL("/auth/callback", window.location.origin);
    callback.searchParams.set("next", next);
    return callback.toString();
  }

  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (authBlocked) return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email")).trim();
    const password = String(data.get("password") ?? "");
    setBusy(true);
    setError(undefined);
    setNotice("");
    try {
      const supabase = createClient();
      if (mode === "magic") {
        const result = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: callbackUrl() } });
        if (result.error) throw result.error;
        setNotice("Check your inbox for your sign-in link.");
        return;
      }
      const result = mode === "signup"
        ? await supabase.auth.signUp({ email, password, options: {
            emailRedirectTo: callbackUrl(),
            data: { full_name: String(data.get("full_name")).trim() },
          } })
        : await supabase.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      if (result.data.session) window.location.assign(next);
      else setNotice("Check your inbox to confirm your account.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Sign-in failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function oauth(provider: "google" | "github") {
    setBusy(true);
    setError(undefined);
    setNotice("");
    try {
      const { error } = await createClient().auth.signInWithOAuth({
        provider, options: { redirectTo: callbackUrl() },
      });
      if (error) throw error;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not start sign-in.");
      setBusy(false);
    }
  }

  async function continueAsGuest() {
    if (authBlocked || !guestSiteKey || !captchaToken || guestPending.current) return;
    guestPending.current = true;
    setBusy(true);
    setError(undefined);
    setNotice("");

    let signedIn = false;
    try {
      const response = await fetch("/api/auth/guest-verification", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ captchaToken }),
      });
      if (!response.ok) throw new Error("Guest verification couldn’t be completed. Try again.");
      const { proof } = await response.json();
      if (typeof proof !== "string") throw new Error("Guest verification couldn’t be completed. Try again.");
      const { data, error } = await createClient().auth.signInAnonymously({
        options: { captchaToken, data: { loophole_guest_proof: proof } },
      });
      if (error) throw error;
      if (!data.session) throw new Error("Could not start a guest session. Try again.");
      signedIn = true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Guest sign-in failed. Try again.");
    } finally {
      turnstile.current?.reset();
      guestPending.current = false;
      if (signedIn) window.location.assign("/");
      else setBusy(false);
    }
  }

  return (
    <>
      <h1>{mode === "signup" ? "Create an account" : mode === "magic" ? "Get a sign-in link" : "Sign in to Loophole"}</h1>
      {!configured && <p className="notice">Sign-in becomes available once Supabase is configured.</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {notice && <p role="status" className="notice">{notice}</p>}
      <div className="guest-signin">
        {configured && <TurnstileWidget ref={turnstile} siteKey={guestSiteKey} onToken={setCaptchaToken} />}
        <button type="button" className="button primary" disabled={authBlocked || !guestSiteKey || !captchaToken} onClick={continueAsGuest}>
          <UserRound size={17} aria-hidden="true" />Continue as Guest (No Email Needed)
        </button>
      </div>
      <form onSubmit={authenticate} className="fields">
        {mode === "signup" && <label>Display name<input name="full_name" autoComplete="name" required maxLength={80} /></label>}
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        {mode !== "magic" && <label>Password<input name="password" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={mode === "signup" ? 6 : undefined} required /></label>}
        <button className="button primary" disabled={authBlocked}>{mode === "signup" ? "Sign up" : mode === "magic" ? "Email me a link" : "Sign in"}</button>
      </form>
      <div className="oauth">
        <button className="button" disabled={busy || !configured} onClick={() => oauth("google")}>Continue with Google</button>
        <button className="button" disabled={busy || !configured} onClick={() => oauth("github")}>Continue with GitHub</button>
      </div>
      <div className="mode-links">
        {mode !== "signin" && <button disabled={busy} onClick={() => setMode("signin")}>Use password</button>}
        {mode !== "signup" && <button disabled={busy} onClick={() => setMode("signup")}>Create an account</button>}
        {mode !== "magic" && <button disabled={busy} onClick={() => setMode("magic")}>Email me a sign-in link</button>}
      </div>
    </>
  );
}
