export const categories = ["Logic Loophole", "Security Gap", "UI Suggestion", "Collab Offer"] as const;
export const feedbackTags = [...categories, "Thesis Defense Prep"];
export const featuredTech = ["Next.js", "PHP", "Python", "Unity", "Laravel", "React"] as const;
export const techTags = [...featuredTech, "TypeScript", "Supabase", "PostgreSQL", "Tailwind CSS", "Vue", "Django", "Node.js", "Flutter", "Firebase", "Figma"];
export const loopholeCategories = ["Logic Loophole", "Security Gap"] as const;

export type Profile = {
  id: string; username: string | null; full_name: string | null; role_tag: string;
  avatar_url: string | null; loophole_points: number; bio?: string | null; website_url?: string | null;
};

export type Feedback = {
  id: string; user_id: string; category: typeof categories[number]; content: string;
  is_verified: boolean; created_at: string; author: Profile | null;
};

export type System = {
  id: string; user_id: string; title: string; tagline: string; description: string;
  live_demo_url: string | null; thumbnail_url: string | null; tech_stack: string[];
  sandbox_index_url?: string | null; is_private?: boolean;
  architecture_type?: ArchitectureType; readiness_score?: number | null;
  feedback_needed: string[]; collab_open: boolean; created_at: string;
  creator: Profile | null; feedback?: Feedback[]; loophole_count?: number;
  comment_count?: number; demo?: boolean;
  star_count?: number; starred?: boolean; top_finding?: string | null; finding_label?: string; checked_loophole_count?: number;
  updated_at?: string | null;
};

export function httpsUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function portfolioUrl(value: string | null | undefined) {
  return value ? httpsUrl(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : "https://" + value) : null;
}

export function isLoophole(category: string) {
  return loopholeCategories.some((value) => value === category);
}

// Signup appends the 32 hex digits of the account UUID. Guest suffixes distinguish accounts.
export function cleanHandle(username: string) {
  return /^guest_/i.test(username) ? username : username.replace(/_[a-f0-9]{32}$/i, "");
}

export function profileUrl(username: string) {
  return "/profile/" + encodeURIComponent(cleanHandle(username));
}

import type { ArchitectureType } from "./readiness";

