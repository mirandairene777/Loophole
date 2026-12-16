import Scan from "../Scan";
import { price } from "@/lib/pro";
import { getViewer } from "@/lib/data";
import StudioTabs from "@/components/StudioTabs";
import "../workbench.css";

export default async function Scanner() {
  const viewer = await getViewer();
  return <main className="work mx-auto max-w-5xl px-4">
    <StudioTabs />
    <Scan user={viewer?.user.id} price={process.env.PADDLE_CHECKOUT_ENABLED === "true" ? price : undefined}/>
  </main>;
}
