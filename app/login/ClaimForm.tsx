"use client";

import { useState, type FormEvent } from "react";
import { createClient } from "@/utils/supabase/client";

export default function ClaimForm({ initialError }: { initialError?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);
  const [notice, setNotice] = useState("");

  async function claim(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email")).trim();
    setBusy(true);
    setError(undefined);
    setNotice("");

    try {
      const emailRedirectTo = new URL("/auth/callback", window.location.origin).href;
      const { error: linkError } = await createClient().auth.updateUser({ email }, { emailRedirectTo });
      if (linkError) throw linkError;
      setNotice("Check your email for the confirmation link. Once confirmed, you can sign in with an email link.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not link your email. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>Claim your guest account</h1>
      <p>Link an email to keep your systems, feedback, and points when you switch devices.</p>
      <form onSubmit={claim} className="fields">
        <label>Email<input name="email" type="email" autoComplete="email" required /></label>
        <button className="button primary" disabled={busy}>{busy ? "Sending…" : "Send confirmation link"}</button>
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
      </form>
    </>
  );
}
