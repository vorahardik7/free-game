import * as T from "three";
import { bridgeCenter, bridgeHalf } from "./city";
import type { Site } from "./buildings";
import { seededRng } from "./math";

// Endpoints meet the outside edges of the two western intersections.
export const coastExit = (gx: number, gz: number) => gx === -8 && (gz === -3 || gz === 2);
export function grade(x: number) {
  return 9 * T.MathUtils.smoothstep(-x, 213, 271);
}
export function deck(x: number, z: number) {
  return Math.abs(x + 120) <= 14
    ? T.MathUtils.clamp((bridgeHalf - Math.abs(z - bridgeCenter)) * 0.1, 0, 4.8)
    : 0;
}
export function roadHeight(x: number, z: number) {
  if (z < -100) return deck(x, z);
  if (x >= -213 || x < -300 || z < -86 || z > 61) return 0;
  // Keep the water inside the loop at sea level.
  return coast.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 13.2 ** 2) ? grade(x) : 0;
}
const curve = new T.CatmullRomCurve3(
  [
    [-204, -72],
    [-228, -72],
    [-256, -75],
    [-276, -65],
    [-284, -47],
    [-284, -26],
    [-284, -12],
    [-284, 4],
    [-274, 28],
    [-249, 43],
    [-225, 48],
    [-204, 48],
  ].map(([x, z]) => new T.Vector3(x, 0, z)),
);
export const coast = curve.getSpacedPoints(112).map(({ x, z }) => ({ x, z }));
export const circle = { x: -284, z: -12 };
export function coastRoute(from: { x: number; z: number }) {
  if (from.x > -204) return [];
  let nearest = -1,
    distance = 14;
  coast.forEach(({ x, z }, i) => {
    const d = Math.hypot(from.x - x, from.z - z);
    if (d < distance) {
      nearest = i;
      distance = d;
    }
  });
  if (nearest < 0) return [];
  const north = nearest <= coast.length / 2;
  const path = north ? coast.slice(0, nearest + 1).reverse() : coast.slice(nearest);
  return path.map(({ x, z }) => {
    const d = Math.abs(z - circle.z);
    // Pass the island on the right, with room to change lanes before it.
    if (x < -270 && d < 18)
      x +=
        (Math.abs(from.z - circle.z) < 12 ? (from.x > circle.x ? 1 : -1) : north ? 1 : -1) *
        7 *
        (1 - T.MathUtils.smoothstep(d, 4, 18));
    return { x, z };
  });
}

type XYZ = [number, number, number];
export function buildCoast({ k, solid }: Site) {
  const random = seededRng(234);
  const white = "#f1edcf",
    stone = "#9b9488",
    steel = "#48545a";
  const sections = coast.map(({ x, z }, i) => {
    const tangent = curve.getTangentAt(i / (coast.length - 1));
    const width = 8.5 + 4 * (1 - T.MathUtils.smoothstep(Math.hypot(x + 284, z + 12), 4, 19));
    const p = (offset: number, h = 0): XYZ => {
      const px = x + tangent.z * offset;
      return [px, grade(px) + 0.14 + h, z - tangent.x * offset];
    };
    return { p, width };
  });
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1],
      b = sections[i];
    const { x, z } = coast[i];
    const strip = (u: number, v: number, h: number, color: string) =>
      k.poly("plaster", color, [a.p(u, h), b.p(u, h), b.p(v, h), a.p(v, h)]);
    k.poly("plaster", "#474949", [a.p(-a.width), b.p(-b.width), b.p(b.width), a.p(a.width)]);
    for (const s of [-1, 1]) {
      const l = a.p(a.width * s),
        r = b.p(b.width * s);
      k.poly("plaster", stone, [l, r, b.p(b.width * s, -1.2), a.p(a.width * s, -1.2)]);
      const post = b.p(b.width * s, 1);
      k.beam("metal", steel, a.p(a.width * s, 1), post, 0.22);
      k.beam("plaster", stone, l, r, 0.45);
      if (i % 2 === 0) k.beam("metal", steel, r, post, 0.16);
      if (i % 4 === 0) k.box("glow", white, post[0], post[1], post[2], 0.17, 0.13, 0.16);
      solid(
        Math.min(l[0], r[0]) - 0.12,
        Math.max(l[0], r[0]) + 0.12,
        Math.min(l[2], r[2]) - 0.12,
        Math.max(l[2], r[2]) + 0.12,
        Math.max(l[1], r[1]) + 1.1,
        0,
      );
      k.beam("plaster", white, a.p((a.width - 0.85) * s, 0.04), b.p((b.width - 0.85) * s, 0.04), 0.105);
      if (Math.hypot(x + 284, z + 12) > 16) strip(s * 0.13, s * 0.27, 0.03, "#edb859");
      if (i % 8 === 0 && grade(x) > 1) {
        const [px, py, pz] = b.p(5 * s);
        k.drum("plaster", stone, px, -2, pz, 1.14, py + 1.5, 12);
        k.drum("plaster", "#bcb3a2", px, py - 1.6, pz, 1.65, 1.3, 12);
      }
    }
  }
  // A colonnaded rock gallery through the northern headland.
  k.at(-284, 9.14, -38, 0, () => {
    for (const s of [-1, 1]) {
      k.box("plaster", "#746e62", s * 10, -11, 0, 3, 19, 18);
      for (let z = -9; z <= 9; z += 3) {
        k.box("plaster", stone, s * 8.36, 0, z, 0.56, 6.8, 0.65);
        k.beam("plaster", stone, [s * 8.4, 5.35, z], [s * 5.8, 7.7, z], 0.76);
        k.box("glow", "#fff0bc", s * 4, 7.26, z, 0.3, 0.12, 1.7);
      }
      for (let i = 0; i < 16; i++)
        k.bush(
          i % 2 ? "#716c5e" : "#91836c",
          s * (13 + random() * 5),
          -5,
          random() * 19 - 10,
          4,
          10 + random() * 6,
          5,
        );
    }
    k.box("plaster", "#625f59", 0, 7.45, 0, 23, 1.8, 19);
    solid(-11.5, 11.5, -9.5, 9.5, 12, 7.45);
    for (let i = 0; i < 25; i++)
      k.bush(
        i % 3 ? "#666b46" : "#998773",
        random() * 24 - 12,
        9.2,
        random() * 14 - 7,
        4,
        1 + random() * 3,
        3,
      );
  });
  k.at(circle.x, 9.14, circle.z, 0, () => {
    k.drum("plaster", white, 0, 0, 0, 4, 0.34, 40);
    k.drum("foliage", "#395536", 0, 0.34, 0, 3.75, 0.14, 40);
    for (let i = 0; i < 36; i++) {
      const t = (i * Math.PI) / 18;
      k.bush(i % 3 ? "#e99c4a" : "#d96558", 3.2 * Math.cos(t), 0.54, 3.2 * Math.sin(t), 0.34, 0.29, 0.34);
      k.at(0, 0, 0, t, () => k.floor("plaster", white, 0, 0.03, 5, 0.54, 0.14));
    }
    k.drum("metal", "#457b70", 0, 0.43, 0, 1.04, 6, 8, 0.18);
    k.drum("glow", "#ffda8d", 0, 6.43, 0, 0.35, 0.47, 8);
    for (let i = 0; i < 8; i++) {
      const z = i - 3.5,
        w = Math.sqrt(16 - z * z);
      solid(-w, w, z - 0.5, z + 0.5, Math.abs(z) < 1 ? 7 : 0.72, 0);
    }
  });
  // Rocky bluffs, villas and an ocean-facing observation terrace.
  for (let i = 0; i < 38; i++) {
    const x = -238 - random() * 17,
      z = -48 + random() * 72;
    k.bush(i % 3 ? "#8b806d" : "#646843", x, -2, z, 7, 6 + random() * 7, 7);
  }
  for (const z of [-36, -14, 8])
    k.at(-245, 0, z, -Math.PI / 2, () => {
      k.box("plaster", stone, 0, -2, 0, 19, 13, 20);
      k.box("foliage", "#5f844a", 0, 11, 0, 19, 0.2, 20);
      for (let f = 0; f < 2; f++) {
        k.box("plaster", "#f3e1c6", 0, 11.2 + f * 3.6, -f * 1.8, 14, 3.6, 10);
        k.box("plaster", white, 0, 14.6 + f * 3.6, 1 - f * 1.8, 15, 0.34, 13);
        for (let i = -2; i <= 2; i++)
          k.window("pane", i % 2 === 0, random, i * 2.6, 11.52 + f * 3.6, 5.02 - f * 1.8, 2.48, 2.88);
      }
      k.floor("water", "#57bbc1", 0, 11.42, 7.7, 11, 3.4);
      solid(-9.5, 9.5, -10, 10, 18.6, 0);
    });
  k.at(-253, grade(-253), -85, 0, () => {
    k.box("plaster", stone, 0, -9, 0, 15, 9, 5);
    k.box("metal", steel, 0, 1, -2.4, 15, 0.1, 0.12);
    for (let i = -7; i <= 7; i++) k.box("metal", steel, i, 0, -2.4, 0.08, 1, 0.08);
    for (const x of [-4, 4]) {
      k.drum("metal", steel, x, 0, 0, 0.16, 1.4, 8);
      k.box("metal", "#d7decc", x, 1.4, 0, 0.64, 0.4, 0.85);
    }
  });
}
