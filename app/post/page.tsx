import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { isGeminiConfigured } from "@/lib/ai/gemini";
import { getViewer } from "@/lib/data";
import { loginUrl } from "@/lib/navigation";
import PostForm from "./PostForm";

export default async function PostPage() {
  const viewer = await getViewer();
  if (!viewer || viewer.user.is_anonymous) redirect(loginUrl("/post"));

  return (
    <main className="form-page">
      <Link className="back" href="/"><ArrowLeft size={16} /> Explore systems</Link>
      <section className="panel form-panel">
        <h1>Post a system</h1>
        <p>Share how your project works and what you’d like people to test.</p>
        {isGeminiConfigured() && <p className="ai-note">The AI Stress-Tester reviews your workflow and generates practice questions when you open your published system.</p>}
        <PostForm />
      </section>
    </main>
  );
}
