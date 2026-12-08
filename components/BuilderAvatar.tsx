import {
  Blocks, Bot, Braces, Bug, Code2, Cpu, Database, Gamepad2,
  Rocket, Shield, Sparkles, Terminal, type LucideIcon,
} from "lucide-react";
import { avatarColors, resolveAvatarPreset, type AvatarIcon } from "@/lib/builder-avatar";
import type { Profile } from "@/lib/systems";

const icons: Record<AvatarIcon, LucideIcon> = {
  terminal: Terminal,
  bug: Bug,
  cpu: Cpu,
  shield: Shield,
  code: Code2,
  bot: Bot,
  rocket: Rocket,
  sparkles: Sparkles,
  blocks: Blocks,
  braces: Braces,
  database: Database,
  gamepad: Gamepad2,
};

export default function BuilderAvatar({ profile, size = 39 }: {
  profile: Pick<Profile, "avatar_url" | "username"> | null;
  size?: number;
}) {
  const preset = resolveAvatarPreset(profile?.avatar_url, profile?.username);
  const Icon = icons[preset.icon];
  const color = avatarColors.find(({ key }) => key === preset.color) ?? avatarColors[0];
  return (
    <span className="builder-avatar" aria-hidden="true" style={{
      width: size, height: size, color: color.light, borderColor: color.dark,
      background: `linear-gradient(145deg, ${color.dark}, #0d1117 115%)`,
    }}>
      <Icon size={Math.round(size * 0.56)} strokeWidth={1.8} />
    </span>
  );
}
