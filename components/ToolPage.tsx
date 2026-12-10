import AppShell from "./AppShell";
import AnalyzerWorkspace from "@/src/components/AnalyzerWorkspace";
import { getViewer } from "@/lib/data";
import { profileUrl } from "@/lib/systems";

export default async function ToolPage({ tool }: { tool: "audit" | "billing" }) {
  const viewer = await getViewer();
  const username = viewer?.profile?.username;
  const mySystems = username ? profileUrl(username) + "?tab=systems#your-systems" : viewer ? "/post" : "/login";
  return <AppShell active={tool === "audit" ? "/audit" : "/billing"} mySystems={mySystems}>
    <AnalyzerWorkspace signedIn={Boolean(viewer)} tool={tool} />
  </AppShell>;
}
