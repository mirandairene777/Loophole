import type { Profile, System } from "./systems";
import { staticArchitecture } from "./readiness";

const nina: Profile = {
  id: "nina", username: "ninareyes", full_name: "Nina Reyes", role_tag: "CS/IT Student",
  avatar_url: null, loophole_points: 30,
};
const eli: Profile = {
  id: "eli", username: "elicruz", full_name: "Eli Cruz", role_tag: "Developer",
  avatar_url: null, loophole_points: 20,
};

export const demos: System[] = [
  {
    id: "demo-campusqueue", user_id: nina.id, title: "CampusQueue", architecture_type: staticArchitecture,
    tagline: "A digital queue for campus offices, so students can spend less time in line.",
    description: "Students select an office, take a queue number, and follow their place from their phone. Staff call the next student from a shared dashboard.\n\nPlease review how the queue handles missed turns, students joining twice, and staff pausing service.",
    live_demo_url: "/showcase/campusqueue.html", thumbnail_url: "/showcase/campusqueue.png",
    tech_stack: ["Next.js", "Supabase", "Tailwind CSS"],
    feedback_needed: ["Logic Loophole", "Thesis Defense Prep"], collab_open: true,
    created_at: "2026-12-07T09:00:00Z", creator: nina, demo: true,
    feedback: [{ id: "queue-feedback", user_id: eli.id, category: "Logic Loophole",
      content: "When a student misses their turn, give staff an explicit way to restore their ticket to the queue.",
      is_verified: true, created_at: "2026-12-07T11:00:00Z", author: eli }],
  },
  {
    id: "demo-teamledger", user_id: eli.id, title: "TeamLedger", architecture_type: staticArchitecture,
    tagline: "Keep shared project expenses and reimbursements in one place.",
    description: "Team members log project purchases and attach receipts. A group lead reviews each purchase before it appears in the reimbursement report.\n\nReview how status changes are shown and whether the dashboard makes it easy to distinguish personal expenses from shared purchases.",
    live_demo_url: "/showcase/teamledger.html", thumbnail_url: "/showcase/teamledger.png",
    tech_stack: ["React", "TypeScript", "PostgreSQL"], feedback_needed: ["UI Suggestion", "Collab Offer"],
    collab_open: true, created_at: "2026-12-06T09:00:00Z", creator: eli, demo: true, feedback: [],
  },
];
