const ranks = [
  { minimum: 250, name: "System Architect", color: "architect" },
  { minimum: 100, name: "Loophole Specialist", color: "specialist" },
  { minimum: 30, name: "Bug Hunter", color: "hunter" },
] as const;

export function getHunterRank(points: number) {
  return ranks.find((rank) => points >= rank.minimum) ??
    { minimum: 0, name: "Rookie Tester", color: "rookie" } as const;
}
