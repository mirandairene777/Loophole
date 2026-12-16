const ranks = [
  { minimum: 250, name: "System Architect", color: "architect" },
  { minimum: 100, name: "Loophole Specialist", color: "specialist" },
  { minimum: 30, name: "Bug Hunter", color: "hunter" },
] as const;

export function getHunterRank(points: number) {
  return ranks.find((rank) => points >= rank.minimum) ??
    { minimum: 0, name: "Developer", color: "rookie" } as const;
}

export function displayHandle(name?: string | null) {
  return name?.split("@")[0].replace(/[-_][0-9a-f]{5,}$/i, "").replace(/^[a-f0-9-]{16,}$/i, "developer") || "developer";
}
