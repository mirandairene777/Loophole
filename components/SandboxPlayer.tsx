"use client";

import { useRef, useState } from "react";
import { ArrowUpRight, Maximize, MonitorPlay, Play, X } from "lucide-react";

export default function SandboxPlayer({ title, source, uploaded, sample = false }: {
  title: string; source: string; uploaded: boolean; sample?: boolean;
}) {
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState("");
  const player = useRef<HTMLDivElement>(null);

  function toggle() {
    if (!uploaded && !sample && new URL(source, window.location.origin).origin === window.location.origin) {
      setNotice("Open this demo in a new tab.");
      return;
    }
    setNotice("");
    setRunning(!running);
  }

  async function fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await player.current?.requestFullscreen();
    } catch {
      setNotice("Fullscreen is unavailable in this browser.");
    }
  }

  return (
    <section className="panel sandbox-player" ref={player} aria-labelledby="preview-heading">
      <header className="sandbox-bar">
        <h2 id="preview-heading"><MonitorPlay size={20} aria-hidden="true" />Interactive System Preview</h2>
        <div className="sandbox-actions">
          <button type="button" className="button primary" aria-expanded={running} aria-controls="sandbox-display" onClick={toggle}>
            {running ? <><X size={16} aria-hidden="true" />Close Demo</> : <><Play size={16} aria-hidden="true" />Launch Interactive Demo</>}
          </button>
          {running && <button type="button" className="button secondary" onClick={() => void fullscreen()}>
            <Maximize size={16} aria-hidden="true" />Fullscreen
          </button>}
          <a className="button" href={source} target="_blank" rel="noopener noreferrer">Open in New Tab <ArrowUpRight size={16} aria-hidden="true" /></a>
        </div>
      </header>
      {notice && <p className="notice" role="status">{notice}</p>}
      <div id="sandbox-display" className="sandbox-display">
        {running
          ? <iframe title={title + " interactive preview"} src={source} sandbox="allow-scripts allow-same-origin allow-forms"
              allowFullScreen referrerPolicy="no-referrer" />
          : <p>{uploaded ? "Uploaded HTML / WebGL build" : "Hosted demo"}</p>}
      </div>
    </section>
  );
}
