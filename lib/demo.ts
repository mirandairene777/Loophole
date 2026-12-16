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

const maya = { ...eli, id:"maya", username:"mayatan", full_name:"Maya Tan" };
const sam = { ...eli, id:"sam", username:"sampark", full_name:"Sam Park" };
export const demos: System[] = [
  {
    id: "demo-campusqueue", user_id: nina.id, title: "CampusQueue", architecture_type: staticArchitecture,
    tagline: "A digital queue for campus offices, so students can spend less time in line.",
    description: "Students select an office, take a queue number, and follow their place from their phone. Staff call the next student from a shared dashboard.\n\nPlease review how the queue handles missed turns, students joining twice, and staff pausing service.",
    live_demo_url: "/showcase/campusqueue.html", thumbnail_url: "/showcase/campusqueue.png",
    tech_stack: ["Next.js", "Supabase", "Tailwind CSS"],
    feedback_needed: ["Logic Loophole", "Thesis Defense Prep"], collab_open: true,
    created_at: "2026-12-07T09:00:00Z", creator: nina, demo: true,
  },
  {
    id: "demo-teamledger", user_id: eli.id, title: "TeamLedger", architecture_type: staticArchitecture,
    tagline: "Keep shared project expenses and reimbursements in one place.",
    description: "Team members log project purchases and attach receipts. A group lead reviews each purchase before it appears in the reimbursement report.\n\nReview how status changes are shown and whether the dashboard makes it easy to distinguish personal expenses from shared purchases.",
    live_demo_url: "/showcase/teamledger.html", thumbnail_url: "/showcase/teamledger.png",
    tech_stack: ["React", "TypeScript", "PostgreSQL"], feedback_needed: ["UI Suggestion", "Collab Offer"],
    collab_open: true, created_at: "2026-12-06T09:00:00Z", creator: eli, demo: true, feedback: [],
  },
  {
    id:"demo-relay", user_id:maya.id, creator:maya, title:"Relay · Webhook delivery queue",
    tagline:"Retry failed deliveries without charging a merchant twice. What happens when the receiver times out after saving the event?",
    description:"A Python worker leases jobs from Postgres. Delivery attempts share one event ID. Retries back off for up to six hours. Review the gap between acknowledgement and marking a job complete.",
    live_demo_url:null, thumbnail_url:null, tech_stack:["Python","PostgreSQL","Supabase"],
    feedback_needed:["Logic Loophole"], collab_open:true, demo:true, created_at:"2026-12-09T09:00:00Z"
  },
  {
    id:"demo-frame", user_id:sam.id, creator:sam, title:"Framebook · Design review links",
    tagline:"Clients can annotate a single project without joining the workspace. I’m testing how expired links behave across open tabs.",
    description:"A project owner creates a 24-hour review link. The viewer fetches a preview and streams comment updates. Owners can revoke access before expiry.",
    live_demo_url:null, thumbnail_url:null, tech_stack:["React","Next.js","Supabase"],
    feedback_needed:["Security Gap","UI Suggestion"], collab_open:false, demo:true, created_at:"2026-12-08T09:00:00Z"
  },
];

export const scenarios = [
  ["UX Friction","A missed ticket disappears from the student view. Keep it visible with a recovery action until the office closes.","I’ll add a restore action and keep the original number in the activity log."],
  ["Architecture Tip","Two reviewers can approve the same receipt. Save the approval and ledger entry together, with a unique receipt reference.","I’ll make the receipt ID unique and test two approvals in parallel."],
  ["Scale Bottleneck","A slow destination can occupy every worker. Limit concurrent deliveries per destination and add jitter to retries.","I’ll cap each destination at four workers and compare queue delay under load."],
  ["Security Loophole","An open review tab can retain a subscription after revocation. Recheck membership when the stream reconnects and close revoked sessions.","I’ll cover revocation in the two-tab test and invalidate the preview cache too."],
];

demos.forEach((system,index) => {
  const [tag, finding, reply] = scenarios[index];
  const author = [eli,maya,sam,nina][index];
  const category = (["UI Suggestion","Logic Loophole","Logic Loophole","Security Gap"] as const)[index];
  const root = system.id + "-review";
  system.loophole_count = category === "UI Suggestion" ? 0 : 1;
  system.feedback = [
    {id:root, user_id:author.id, author, category, content:"["+tag+"] "+finding, is_verified:true, created_at:system.created_at},
    {id:root+"-reply", user_id:system.user_id, author:system.creator, category, content:"[reply:"+root+"] "+reply, is_verified:false, created_at:system.created_at},
  ];
});
