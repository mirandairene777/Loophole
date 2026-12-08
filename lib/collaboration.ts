import type { Profile } from "./systems";

export const collabRoles = ["Frontend", "Backend", "UI/UX", "QA Tester"] as const;
export type CollabStatus = "pending" | "accepted" | "declined";
export type CollabRequest = {
  id: string;
  sender_id: string;
  role_offered: typeof collabRoles[number];
  message: string;
  contact_link: string | null;
  status: CollabStatus;
  created_at: string;
  sender: Profile | null;
};
export type VoteSummary = { count: number; voted: boolean };

export const collabTopic = (userId: string, systemId: string) => "loophole:collab:" + userId + ":" + systemId;
export const votesTopic = (systemId: string) => "loophole:votes:" + systemId;
