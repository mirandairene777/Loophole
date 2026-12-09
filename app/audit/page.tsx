import type { Metadata } from "next";
import ToolPage from "@/components/ToolPage";

export const metadata: Metadata = { title: "Policy & Schema Audit" };

export default function AuditPage() {
  return <ToolPage tool="audit" />;
}
