import { coastRoute } from "./coast";
import { roadLink } from "./city";
import { WORLD_CONFIG } from "./config";
import type { RoadTile } from "./types";

export interface MapPoint {
  x: number;
  z: number;
}
export interface NavigationFrame {
  player: MapPoint;
  target: MapPoint;
  heading: number;
  speed: number;
  airborne: boolean;
  hasPassenger: boolean;
  route: MapPoint[];
}

/**
 * Heading-up radar in canvas space (+x right, +y down).
 * Forward is up, the vehicle's right is right. Pair with scale(-zoom, -zoom) then rotate(heading).
 */
export function toRadar(point: MapPoint, player: MapPoint, heading: number): { x: number; y: number } {
  const dx = point.x - player.x;
  const dz = point.z - player.z;
  return {
    x: -dx * Math.cos(heading) + dz * Math.sin(heading),
    y: -dx * Math.sin(heading) - dz * Math.cos(heading),
  };
}

export function clampRadarMarker(
  x: number,
  y: number,
  radius: number,
): { x: number; y: number; offscreen: boolean } {
  const length = Math.hypot(x, y);
  const scale = length > radius ? radius / length : 1;
  return { x: x * scale, y: y * scale, offscreen: length > radius };
}

export function createRoadRouter(tiles: RoadTile[]): (from: MapPoint, to: MapPoint) => MapPoint[] {
  const tileSize = WORLD_CONFIG.tileSize;
  const byKey = new Map(tiles.map((tile) => [`${tile.gx},${tile.gz}`, tile]));
  const nearest = (point: MapPoint) => {
    let best = tiles[0];
    let distance = Infinity;
    for (const tile of tiles) {
      const d = (tile.gx * tileSize - point.x) ** 2 + (tile.gz * tileSize - point.z) ** 2;
      if (d < distance) {
        distance = d;
        best = tile;
      }
    }
    return best;
  };
  return (from, to) => {
    const approach = coastRoute(from);
    const start = nearest(approach.at(-1) ?? from),
      goal = nearest(to);
    if (!start || !goal) return [];
    const key = (tile: RoadTile) => `${tile.gx},${tile.gz}`;
    const startKey = key(start),
      goalKey = key(goal);
    const previous = new Map<string, string | null>([[startKey, null]]);
    const queue = [start];
    for (let i = 0; i < queue.length; i += 1) {
      const tile = queue[i]!;
      if (key(tile) === goalKey) break;
      for (const [dx, dz] of [
        [0, 1],
        [1, 0],
        [0, -1],
        [-1, 0],
      ]) {
        const neighborKey = `${tile.gx + dx!},${tile.gz + dz!}`;
        const neighbor = byKey.get(neighborKey);
        if (!neighbor || previous.has(neighborKey)) continue;
        if (!roadLink(tile.gx, tile.gz, neighbor.gx, neighbor.gz)) continue;
        previous.set(neighborKey, key(tile));
        queue.push(neighbor);
      }
    }
    if (!previous.has(goalKey)) return [];
    const route: MapPoint[] = [];
    let cursor: string | null = goalKey;
    while (cursor !== null) {
      const tile = byKey.get(cursor)!;
      route.push({ x: tile.gx * tileSize, z: tile.gz * tileSize });
      cursor = previous.get(cursor) ?? null;
    }
    route.reverse();
    route.push({ ...to });
    return approach.concat(route);
  };
}

// Route points are ordered from the nearest junction to the curb. Project
// onto the first link so passing a junction never adds distance behind us.
export function guidance(player: MapPoint, heading: number, route: MapPoint[]) {
  let distance = 0,
    turn = "";
  let bearing = heading;
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1],
      b = route[i];
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    if (length < 0.01) continue;
    const next = Math.atan2(dx, dz);
    const change = Math.atan2(Math.sin(next - bearing), Math.cos(next - bearing));
    if (!turn && Math.abs(change) > 0.86) {
      const instruction = Math.abs(change) > 2.48 ? "Turn around" : change > 0 ? "Turn left" : "Turn right";
      turn = instruction + (distance > 12 ? " in " + Math.round(distance * 3.4) + " m" : "");
    }
    if (i === 1) {
      const projection = Math.max(
        0,
        Math.min(1, ((player.x - a.x) * dx + (player.z - a.z) * dz) / (length * length)),
      );
      distance +=
        Math.hypot(a.x + dx * projection - player.x, a.z + dz * projection - player.z) +
        (1 - projection) * length;
    } else distance += length;
    bearing = next;
  }
  return { distance, turn };
}
