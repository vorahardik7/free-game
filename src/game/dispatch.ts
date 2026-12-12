import { terminalZ } from "./city";

export const SHIFT_SECONDS = 180;
export type DriveMode = "shift" | "cruise";

// The tile center anchors the road graph. The outward normal points to the sidewalk.
export function stop(x: number, z: number, nx: number, nz: number) {
  return {
    center: { x, z },
    normal: { x: nx, z: nz },
    bay: { x: x + nx * 5.9, z: z + nz * 5.9 },
    walk: { x: x + nx * 9.3, z: z + nz * 9.3 },
  };
}
export type Stop = ReturnType<typeof stop>;
export function inBay(stop: Stop, position: { x: number; z: number }) {
  const dx = position.x - stop.bay.x,
    dz = position.z - stop.bay.z;
  const n = stop.normal;
  return Math.abs(dx * n.x + dz * n.z) <= 2.35 && Math.abs(dx * n.z - dz * n.x) <= 5.5;
}
export const fares = [
  { name: "Mia", from: "Central Ave", to: "Palm Park", pickup: stop(0, 48, -1, 0), drop: stop(0, 96, -1, 0) },
  {
    name: "Leo",
    from: "Pier East",
    to: "Sunset Plaza",
    pickup: stop(72, 120, 0, 1),
    drop: stop(120, 24, 1, 0),
  },
  {
    name: "June",
    from: "Studio Row",
    to: "West Market",
    pickup: stop(120, -48, 1, 0),
    drop: stop(-72, -72, 0, -1),
  },
  {
    name: "Kai",
    from: "Market St",
    to: "Garden Gate",
    pickup: stop(-120, -48, -1, 0),
    drop: stop(-120, 96, -1, 0),
  },
  {
    name: "Ivy",
    from: "Pier West",
    to: "City Hall",
    pickup: stop(-48, 120, 0, 1),
    drop: stop(0, -48, 1, 0),
  },
  {
    name: "Sol",
    from: "North Loop",
    to: "Central Square",
    pickup: stop(72, -72, 0, 1),
    drop: stop(24, 0, 0, -1),
  },
  { name: "Zoe", from: "Old Town", to: "Skyport", pickup: stop(192, 24, 1, 0), drop: stop(72, terminalZ, 0, -1) },
  {
    name: "Max",
    from: "Arrivals",
    to: "Cypress Hills",
    pickup: stop(-72, terminalZ, 0, -1),
    drop: stop(-192, -24, -1, 0),
  },
] as const;
export const stops = fares.flatMap((job) => [job.pickup, job.drop]);

export function scoreFare(distance: number, seconds: number, comfort: number, streak: number) {
  const base = Math.round(15 + distance * 0.2);
  const tip = Math.round(Math.max(0, 30 - seconds * 0.7) * comfort);
  const chain = comfort >= 0.9 ? Math.min(streak + 1, 5) : 0;
  return { chain, payout: Math.round(base * comfort) + tip + chain * 10 };
}

export const paints = [
  { name: "Classic", color: "#ffbd0c", unlock: 0 },
  { name: "Lagoon", color: "#18ffde", unlock: 50 },
  { name: "Flamingo", color: "#ff3474", unlock: 150 },
  { name: "Ultraviolet", color: "#9966ff", unlock: 300 },
];

export const requests = [
  { line: "Just in time for the sunset!", kind: "precise", bonus: 10 },
  { line: "Curtain’s up in 25 seconds!", kind: "rush", bonus: 30 },
  { line: "Careful, I’m carrying a wedding cake.", kind: "smooth", bonus: 45 },
  { line: "Mind taking it slow? I get carsick.", kind: "cruise", bonus: 50 },
  { line: "My gallery opens in 30 seconds.", kind: "rush", bonus: 35 },
  { line: "No dents, please. This is a VIP ride.", kind: "smooth", bonus: 40 },
  { line: "Last call for my flight!", kind: "rush", bonus: 65 },
  { line: "Let’s keep it under 60 mph.", kind: "cruise", bonus: 55 },
] as const;
export function challenge(index: number, elapsed: number, comfort: number, peak: number, precise: boolean) {
  const { kind, bonus } = requests[index];
  const limit = index === 1 ? 25 : index === 4 ? 30 : 45;
  const [goal, met] =
    kind === "rush"
      ? [Math.max(0, Math.ceil(limit - elapsed)) + "s left", elapsed <= limit]
      : kind === "cruise"
        ? ["Stay below 60 mph", peak < 60]
        : kind === "smooth"
          ? ["No collisions", comfort === 1]
          : ["Perfect pickup", precise];
  return { goal, met, bonus };
}

export const builds = [
  { name: "Classic", unlock: 0, power: 1, handling: 1, description: "Balanced street cab" },
  { name: "Sprint", unlock: 60, power: 1.22, handling: 0.94, description: "22% more power · wider turns" },
  { name: "Rally", unlock: 180, power: 1.09, handling: 1.32, description: "Quick steering · extra power" },
];
