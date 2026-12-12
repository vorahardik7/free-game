import type { WorldConfig } from "./types";

export const WORLD_CONFIG: WorldConfig = {
  tileSize: 24,
  gridHalf: 13,
  pedestrianCap: 280,
  runwayTakeoffSpeed: 16,
  runwayRollDistance: 16,
  worldLimit: 336,
};

export const SIDEWALK_WIDTH = 3.4;

export function worldMapBounds(): { min: number; span: number; max: number } {
  const span = (WORLD_CONFIG.gridHalf * 2 + 1) * WORLD_CONFIG.tileSize;
  const min = -WORLD_CONFIG.gridHalf * WORLD_CONFIG.tileSize - WORLD_CONFIG.tileSize / 2;
  return { min, span, max: min + span };
}

export const HUD_TICK_MS = 100;

export const SAFE_FLIGHT_ALTITUDE = 8;

export const PLAYER_RADIUS = {
  cab: 1.55,
  planeGround: 2.1,
  planeAir: 2.5,
};
