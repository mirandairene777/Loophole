"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { architectureOptions, architectureType, defaultArchitecture, missingReadinessMigration } from "@/lib/readiness";
import { maxSchemaLength } from "@/lib/sandbox";
import { prepareSandbox, uploadSandbox } from "@/lib/sandbox-upload";
import { feedbackTags, httpsUrl, techTags } from "@/lib/systems";
import { createClient } from "@/utils/supabase/client";

const imageExtensions: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
};

export default function PostForm({review}:{review:boolean}) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const raw = review && sessionStorage.getItem("reviewDraft");
    if (!raw || !form.current) return;
    const {title,summary} = JSON.parse(raw);
    for (const [name,value] of [["title", title],["tagline","Please review these findings and suggest what to test next."],["description",summary]]) {
      const field = form.current.elements.namedItem(name);
      if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) field.value = value;
    }
  }, [review]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const [buildZip, setBuildZip] = useState<File | null>(null);
  const buildInput = useRef<HTMLInputElement>(null);

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const title = String(values.get("title")).trim();
    const tagline = String(values.get("tagline")).trim();
    const description = String(values.get("description")).trim();
    const demo = String(values.get("live_demo_url")).trim();
    const demoUrl = httpsUrl(demo);
    const screenshot = values.get("thumbnail");
    const schemaOrFlow = String(values.get("schema_or_flow") ?? "").trim();
    if (!title || !tagline || !description || (demo && !demoUrl)) {
      setError("Fill in the title, tagline, and system flow. Use an HTTPS URL for a live demo.");
      return;
    }

    setError("");
    setProgress("");
    setBusy(true);
    const cleanup: (() => Promise<unknown>)[] = [];
    let canRemoveUploads = true;
    try {
      const client = createClient();
      const { data: { user } } = await client.auth.getUser();
      if (!user) throw new Error("Your session expired. Sign in again before posting.");
      if (schemaOrFlow.length > maxSchemaLength) throw new Error("Keep the schema or workflow under 12,000 characters.");
      const files = buildZip ? await prepareSandbox(buildZip, setProgress) : null;

      let thumbnailUrl: string | null = null;
      const bucket = client.storage.from("system-thumbnails");
      if (screenshot instanceof File && screenshot.size) {
        const extension = imageExtensions[screenshot.type];
        if (!extension || screenshot.size > 4 * 1024 * 1024) {
          throw new Error("Choose a JPG, PNG, WebP, or GIF file up to 4 MB.");
        }
        const path = user.id + "/" + crypto.randomUUID() + "." + extension;
        const { error: uploadError } = await bucket.upload(path, screenshot, { contentType: screenshot.type });
        if (uploadError) throw uploadError;
        cleanup.push(() => bucket.remove([path]));
        thumbnailUrl = bucket.getPublicUrl(path).data.publicUrl;
      }
      const sandbox = files ? await uploadSandbox(client, user.id, files, setProgress) : null;
      if (sandbox) cleanup.push(sandbox.remove);

      const customTech = String(values.get("custom_tech")).split(",").map((tag) => tag.trim()).filter(Boolean);
      const tech = [...new Set([...values.getAll("tech").map(String), ...customTech])].slice(0, 20);
      setProgress("Publishing system…");
      // Keep the files if the database may have committed before a network failure.
      canRemoveUploads = false;
      const { data, error: insertError, status } = await client.from("systems").insert({
        user_id: user.id, title, tagline, description,
        architecture_type: architectureType(values.get("architecture_type")),
        live_demo_url: demoUrl, thumbnail_url: thumbnailUrl,
        sandbox_index_url: sandbox?.url ?? null, schema_or_flow: schemaOrFlow || null,
        is_private: values.has("is_private"),
        tech_stack: tech, feedback_needed: values.getAll("feedback"),
        collab_open: values.has("collab_open"),
      }).select("id").single();

      if (insertError) {
        canRemoveUploads = status >= 400 && status < 500;
        if (missingReadinessMigration(insertError)) throw new Error("Apply the Phase 5 migration before publishing systems.");
        throw insertError;
      }
      window.location.assign("/system/" + data.id);
    } catch (failure) {
      if (canRemoveUploads) await Promise.allSettled(cleanup.map((remove) => remove()));
      const message = (failure as { message?: string } | null)?.message;
      setError(message || "Unable to publish your system. Try again.");
      setProgress("");
      setBusy(false);
    }
  }

  return (
    <form ref={form} onSubmit={publish} className="fields">
      {error && <p role="alert" className="error">{error}</p>}
      <label>Title<input name="title" required maxLength={100} /></label>
      <label>Tagline<input name="tagline" required maxLength={180} /></label>
      <fieldset className="architecture-selector">
        <legend>System architecture</legend>
        <div className="architecture-options">
          {architectureOptions.map(({ value, example }) => (
            <label key={value} className="architecture-option">
              <input type="radio" name="architecture_type" value={value} required defaultChecked={value === defaultArchitecture} />
              <span><strong>{value}</strong><small>{example}</small></span>
            </label>
          ))}
        </div>
      </fieldset>
      <label>System flow / description<textarea name="description" rows={6} required maxLength={6000} /></label>
      <details className="schema-input">
        <summary>Paste Database Schema (SQL/Prisma) or System Workflow (Optional)</summary>
        <label className="sr-only" htmlFor="schema-or-flow">Database schema or workflow</label>
        <textarea id="schema-or-flow" name="schema_or_flow" rows={7} maxLength={maxSchemaLength} spellCheck={false} />
        <small>Sent to Gemini for the audit. Keep credentials and real data out of the schema. Audit findings are visible on the system page.</small>
      </details>
      <div id="build-zip" className="build-drop scroll-mt-24" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
        event.preventDefault();
        if (!busy && event.dataTransfer.files[0]) setBuildZip(event.dataTransfer.files[0]);
      }}>
        <label>Local static build (.zip)<input ref={buildInput} type="file" accept=".zip,application/zip" disabled={busy}
          onChange={(event) => setBuildZip(event.target.files?.[0] ?? null)} /></label>
        <small>Drop a ZIP up to 15 MB with index.html at its root. Use relative asset paths.</small>
        {buildZip && <div className="build-selection">
          <span>{buildZip.name}</span>
          <button type="button" className="text-button" disabled={busy} onClick={() => {
            if (buildInput.current) buildInput.current.value = "";
            setBuildZip(null);
          }}>Remove build</button>
        </div>}
      </div>
      <label id="live-url" className="scroll-mt-24">Live demo or GitHub repository URL<input name="live_demo_url" type="url" maxLength={2048} placeholder="https://" />
        <small>Use your hosted demo as an alternative to a ZIP.</small>
      </label>
      <label>Screenshot<input type="file" name="thumbnail" accept={Object.keys(imageExtensions).join(",")} /><small>JPG, PNG, WebP, or GIF, up to 4 MB.</small></label>
      <fieldset><legend>Tech stack</legend><div className="choices">
        {techTags.map((tag) => <label key={tag}><input type="checkbox" name="tech" value={tag} />{tag}</label>)}
      </div></fieldset>
      <label>Additional technologies<input name="custom_tech" maxLength={180} /><small>Separate tags with commas.</small></label>
      <fieldset><legend>Feedback needed</legend><div className="choices">
        {feedbackTags.map((tag) => <label key={tag}><input type="checkbox" name="feedback" value={tag} />{tag}</label>)}
      </div></fieldset>
      <label className="toggle"><input name="collab_open" type="checkbox" defaultChecked />Open for Collab</label>
      <label><span className="toggle"><input name="is_private" type="checkbox" />Unlisted link</span>
        <small>Hide this project from discovery. Anyone with the link can view it.</small>
      </label>
      {progress && <p className="notice" role="status">{progress}</p>}
      <button className="button primary" disabled={busy}>{busy ? "Publishing…" : "Publish system"}</button>
    </form>
  );
}
