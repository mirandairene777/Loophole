"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { architectureOptions, architectureType, defaultArchitecture, missingReadinessMigration } from "@/lib/readiness";
import { maxSchemaLength } from "@/lib/sandbox";
import { prepareSandbox, uploadSandbox } from "@/lib/sandbox-upload";
import { feedbackTags, httpsUrl, techTags } from "@/lib/systems";
import { createClient } from "@/utils/supabase/client";

const imageExtensions: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
};

export default function PostForm({review,seed="",onPublished}:{review:boolean;seed?:string;onPublished?:()=>void}) {
  const router = useRouter();
  const [result,setResult] = useState("");
  const [checking,setChecking] = useState(false);
  const [include,setInclude] = useState(false);
  const [auth,setAuth] = useState(false);
  const [message,setMessage] = useState("");
  async function check(local:boolean) {
    if (!form.current) return;
    const values = new FormData(form.current);
    const sql = String(values.get("schema_or_flow") || "");
    const input = ["description","live_demo_url","schema_or_flow"].map(name=>values.get(name)).filter(Boolean).join("\n");
    setChecking(true);
    setMessage("");
    setResult("");
    setInclude(false);
    try {
      if (local) {
        const {analyzeRlsSchema} = await import("@/src/lib/rls-analyzer");
        const report = analyzeRlsSchema(sql || String(values.get("description")));
        if (report.error || !report.tables.length) throw Error(report.error?.message || "Include a CREATE TABLE statement.");
        setResult(report.tables.length + (report.tables.length === 1 ? " table" : " tables") + " · " + report.findings.length + (report.findings.length === 1 ? " RLS finding\n" : " RLS findings\n") + report.findings.map(f=>f.message).join("\n"));
      } else {
        if (!input.trim()) throw Error("Describe the workflow or paste a schema first.");
        const response = await fetch("/api/ai/draft",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({draft:input})});
        if (response.status === 401) setAuth(true);
        if (!response.ok || !response.body) throw Error((await response.json()).error || "Review unavailable.");
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let output = "";
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          output += chunk.value;
          setResult(output);
        }
        if (!output.trim()) throw Error("No review returned. Try again.");
      }
    } catch(e) {
      setResult("");
      setMessage(e instanceof Error ? e.message : "Review failed.");
    } finally { setChecking(false); }
  }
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
    if (busy || checking) return;
    const values = new FormData(event.currentTarget);
    const title = String(values.get("title")).trim();
    const tagline = String(values.get("tagline")).trim();
    const description = String(values.get("description")).trim() + (include && result ? "\n\nDraft review\n" + result : "");
    if (description.length > 6000) return setError("Shorten the description or exclude the review to fit 6,000 characters.");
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
      if (!user || user.is_anonymous) {setAuth(true); throw new Error("Sign in to publish.");}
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
      onPublished?.();
      router.push("/system/" + data.id);
      router.refresh();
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
      <fieldset className="draft-input" disabled={checking || busy} onChange={()=>{setResult("");setInclude(false)}}>
        <label>System description<textarea defaultValue={seed} name="description" rows={4} required maxLength={6000} placeholder="What does the system do? Where could it break?" /></label>
        <label id={onPublished ? "studio-live-url" : "live-url"}>Repository or live URL<input type="url" name="live_demo_url" placeholder="https://github.com/owner/repo" maxLength={2048}/></label>
        <label>SQL schema or workflow<textarea id={onPublished ? "studio-schema" : "schema-or-flow"} name="schema_or_flow" rows={4} maxLength={maxSchemaLength} spellCheck={false} placeholder="CREATE TABLE …" /></label>
        <small>RLS runs locally. AI sends this draft to Gemini. URLs are references only. Omit secrets and personal data.</small>
        <div className="chips"><button type="button" className="button primary" onClick={()=>check(false)}>Run AI Stress-Test</button>
          <button type="button" className="button" onClick={()=>check(true)}>Check RLS</button></div>
      </fieldset>
      {checking && <p role="status">Reviewing draft…</p>}
      {message && <p className="error" role="alert">{message}</p>}
      {auth && <a className="button" target="_blank" rel="noopener" href="/login">Sign in in a new tab ↗</a>}
      {result && <section className="draft-output"><p className="preserve">{result}</p>
        {!checking && <label className="toggle"><input type="checkbox" checked={include} onChange={e=>setInclude(e.target.checked)}/>Include this review in the published description</label>}
      </section>}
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

      <div id={onPublished ? "studio-build" : "build-zip"} className="build-drop scroll-mt-24" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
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
      <button className="button primary" disabled={busy || checking}>{busy ? "Publishing…" : "Publish system"}</button>
    </form>
  );
}
