import type { Metadata } from "next";
import ToolPage from "@/components/ToolPage";

export const metadata: Metadata = { title: "Free-Tier Speedometer" };

export default function BillingPage() {
  return <ToolPage tool="billing" />;
}
