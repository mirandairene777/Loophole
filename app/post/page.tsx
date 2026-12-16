import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { isGeminiConfigured } from "@/lib/ai/gemini";
import { getViewer } from "@/lib/data";
import { loginUrl } from "@/lib/navigation";
import PostForm from "./PostForm";

export default async function PostPage({searchParams}:{searchParams:Promise<{review?:string}>}) {
  const review = (await searchParams).review === "1";
  const viewer = await getViewer();
  if (!viewer) redirect(loginUrl(review ? "/post?review=1" : "/post"));

  return (
    <main className="form-page">
      <Link className="back" href="/"><ArrowLeft size={16} /> Explore systems</Link>
      <section className="panel form-panel">
        <h1>Share a system</h1>
        <p>Share how your project works and what you’d like people to test.</p>
        {isGeminiConfigured() && <p className="ai-note">The AI Stress-Tester reviews your workflow and generates practice questions when you open your published system.</p>}
        <PostForm review={review} />
      </section>
    </main>
  );
}
