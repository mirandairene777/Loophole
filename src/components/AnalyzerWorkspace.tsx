"use client";

import { useEffect, useState } from "react";
import BillingPredictor from "./BillingPredictor";
import RlsAnalyzer from "./RlsAnalyzer";
import WorkspaceDialog, { type WorkspaceIntent } from "./WorkspaceDialog";

export default function AnalyzerWorkspace({ signedIn, tool }: { signedIn: boolean; tool: "audit" | "billing" }) {
  const [intent, setIntent] = useState<WorkspaceIntent | null>(null);
  useEffect(() => {
    const workspaceId = new URLSearchParams(window.location.search).get("workspace");
    if (workspaceId) setIntent({ kind: "history", workspaceId });
  }, []);
  return <div className="tool-content">
    {tool === "audit" ? <RlsAnalyzer signedIn={signedIn} onWorkspace={setIntent} /> : <BillingPredictor onWorkspace={setIntent} />}
    {intent && <WorkspaceDialog intent={intent} signedIn={signedIn} onClose={() => setIntent(null)} />}
  </div>;
}
