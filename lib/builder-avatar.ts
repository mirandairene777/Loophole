export const avatarIcons = [
  { key: "terminal", label: "Terminal" },
  { key: "bug", label: "Bug" },
  { key: "cpu", label: "CPU" },
  { key: "shield", label: "Shield" },
  { key: "code", label: "Code" },
  { key: "bot", label: "Bot" },
  { key: "rocket", label: "Rocket" },
  { key: "sparkles", label: "Sparkles" },
  { key: "blocks", label: "Blocks" },
  { key: "braces", label: "Braces" },
  { key: "database", label: "Database" },
  { key: "gamepad", label: "Gamepad" },
] as const;

export const avatarColors = [
  { key: "emerald", label: "Emerald", light: "#6ee7b7", dark: "#144333" },
  { key: "blue", label: "Blue", light: "#93c5fd", dark: "#183d6a" },
  { key: "purple", label: "Purple", light: "#d8b4fe", dark: "#432767" },
  { key: "amber", label: "Amber", light: "#fcd34d", dark: "#563d17" },
  { key: "rose", label: "Rose", light: "#fda4af", dark: "#59273c" },
  { key: "cyan", label: "Cyan", light: "#67e8f9", dark: "#154854" },
] as const;

export type AvatarIcon = typeof avatarIcons[number]["key"];
export type AvatarColor = typeof avatarColors[number]["key"];
export type AvatarPreset = { icon: AvatarIcon; color: AvatarColor };
export type AvatarKey = `preset:${AvatarIcon}:${AvatarColor}`;

export function avatarKey({ icon, color }: AvatarPreset): AvatarKey {
  return `preset:${icon}:${color}`;
}

export function parseAvatarPreset(value: unknown): AvatarPreset | null {
  if (typeof value !== "string" || value.length > 24) return null;
  const [prefix, icon, color, extra] = value.split(":");
  if (prefix !== "preset" || extra !== undefined) return null;
  const matchIcon = avatarIcons.find(({ key }) => key === icon);
  const matchColor = avatarColors.find(({ key }) => key === color);
  return matchIcon && matchColor ? { icon: matchIcon.key, color: matchColor.key } : null;
}

export function resolveAvatarPreset(value: string | null | undefined, username: string | null | undefined): AvatarPreset {
  const preset = parseAvatarPreset(value);
  if (preset) return preset;

  let hash = 2166136261;
  for (const character of username?.normalize("NFC").toLowerCase() || "builder") {
    hash = Math.imul(hash ^ character.codePointAt(0)!, 16777619) >>> 0;
  }
  const icon = avatarIcons[hash % avatarIcons.length].key;
  const color = avatarColors[Math.floor(hash / avatarIcons.length) % avatarColors.length].key;
  return { icon, color };
}
