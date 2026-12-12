// Each row is one block, north to south. Streets, routing, zoning and the atlas
// all read this plan. ~ sea, = bridge, R runway, A airport, G greenbelt,
// D downtown, H hills, O old town, P pier, S sand, # street.
import { WORLD_CONFIG } from "./config";

const extraRows = WORLD_CONFIG.gridHalf - 9;
const ocean = "~".repeat(extraRows);
export const airportOffset = -extraRows * WORLD_CONFIG.tileSize;
export const terminalZ = -144 + airportOffset;
export const bridgeCenter = (-96 + terminalZ) / 2;
export const bridgeHalf = -108 - bridgeCenter;
export const city = [
  "~~~AAAAARRRAAAAA~~~",
  "~~~AAAAARRRAAAAA~~~",
  "~~~AAAAARRRAAAAA~~~",
  "~~~A###########A~~~",
  ...Array<string>(extraRows + 1).fill("~~~~=~~~~=~~~~=~~~~"),
  "HHHH#DDDD#DDDD#OOOO",
  "H#################O",
  "H#HH#DD#D#D#DD#OO#O",
  "H#HH#DD#D#D#DD#OO#O",
  "H#################O",
  "H#HH#DD#D#D#DD#OO#O",
  "H##H#GG#D#D#GG####O",
  "HH#H####G#G#GG#OO#O",
  "HH#H#GGGG#G#GG#OO#O",
  "HH################O",
  "SSSSSSSSSPPSSSSSSSS",
  "~~~~~~~~~PP~~~~~~~~",
  "~~~~~~~~~PP~~~~~~~~",
  "~~~~~~~~~~~~~~~~~~~",
  ...Array<string>(extraRows).fill("~".repeat(19)),
].map((row) => ocean + row + ocean);
export const block = (x: number, z: number) =>
  city[z + WORLD_CONFIG.gridHalf]?.[x + WORLD_CONFIG.gridHalf] ?? "~";
export const street = (x: number, z: number) => "#=R".includes(block(x, z));
// The central service entrance is the only gap in the terminal curb.
export function roadLink(x: number, z: number, nx: number, nz: number) {
  if (Math.abs(x - nx) + Math.abs(z - nz) !== 1 || !street(x, z) || !street(nx, nz)) return false;
  return (block(x, z) === "R") === (block(nx, nz) === "R") || (x === 0 && nx === 0);
}

// Curb extensions leave the two through lanes open and keep the plaza taxi bay clear.
export function gardenStreet(gx: number, gz: number) {
  return gx === 8 && [-2, -1, 3, 4].includes(gz);
}
export const districts = [
  { name: "Golden Gate", x: -120, z: bridgeCenter },
  { name: "Skyport", x: 0, z: -185 + airportOffset },
  { name: "Coast Rd", x: -273, z: 12 },
  { name: "Cypress Hills", x: -162, z: -23 },
  { name: "Downtown", x: 0, z: -32 },
  { name: "Old Town", x: 164, z: -26 },
  { name: "Palm Park", x: -57, z: 82 },
  { name: "Sunset Pier", x: 12, z: 175 },
];
export function district(x: number, z: number) {
  if (Math.abs(x + 120) <= 12 && Math.abs(z - bridgeCenter) <= bridgeHalf) return "Golden Gate";
  if (z < bridgeCenter - bridgeHalf) return "Skyport";
  if (z >= 110) return "Sunset Pier";
  if (x < -204) return "Coast Road";
  if (x < -112) return "Cypress Hills";
  if (x > 112) return "Old Town";
  return z >= 62 ? "Palm Park" : "Downtown";
}
