import { ShieldCheck } from "lucide-react";
import { getHunterRank } from "@/utils/ranks";

export default function HunterBadge({ points }: { points: number }) {
  const rank = getHunterRank(points);
  return <span className={"chip rank-" + rank.color}><ShieldCheck size={14} aria-hidden="true" />{rank.name}</span>;
}
