import { shopCell, type ShopKind, type WindowKind } from "./facade-art";
import type { Masonry } from "./masonry";

// Each builder works in a lot frame: the facade stands on z = 0 facing +z, the
// plot is `w` wide around x = 0 and runs back to z = -d.

export type Edge = "street" | "yard" | "party";
export interface Lot {
  w: number;
  d: number;
  left: Edge;
  right: Edge;
  back: Edge;
}
export interface Site {
  k: Masonry;
  rng: () => number;
  /** Register a solid volume in the current frame. Upper tiers sit inside a base. */
  solid: (x0: number, x1: number, z0: number, z1: number, height: number, from?: number) => void;
  tree: (kind: "oak" | "pine" | "canopy" | "palm", x: number, z: number) => void;
}
export interface Shop {
  name: string;
  kind: ShopKind;
  awning: string;
}
export interface Look {
  wall: string;
  trim: string;
  accent: string;
  neon?: string;
  glass?: string;
}
export type Builder = (site: Site, lot: Lot, look: Look) => void;

export const INK = "#2b2842";
const GRANITE = "#5d5468";
const ROOF = "#b5a49c";
export const CREAM = "#fff0d6";
const GROUND = 4.8;

export const shop = (name: string, kind: ShopKind, awning: string): Shop => ({ name, kind, awning });

interface Skin {
  bay: number;
  pier: number;
  /** Portion of each storey taken by solid wall below the glass. */
  solid: number;
  pierOut?: number;
  bandOut?: number;
  brow?: number;
  window: WindowKind;
  lit?: number;
  wall: string;
  band: string;
  trim: string;
  glass?: string;
}

type Outline = { x: number; z: number; edge: Edge | "curve" }[];

/** A plot footprint, optionally with a rounded street corner. */
function outline(
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  lot: Pick<Lot, "left" | "right" | "back">,
  round = 0,
  corner: "left" | "right" | null = null,
) {
  const points: Outline = [];
  const arc = (cx: number, cz: number, from: number, after: Edge) => {
    const steps = 5;
    for (let i = 0; i <= steps; i++) {
      const a = from + (i / steps) * (Math.PI / 2);
      points.push({
        x: cx + Math.sin(a) * round,
        z: cz + Math.cos(a) * round,
        edge: i === steps ? after : "curve",
      });
    }
  };
  if (corner === "left") arc(x0 + round, z1 - round, -Math.PI / 2, "street");
  else points.push({ x: x0, z: z1, edge: "street" });
  if (corner === "right") arc(x1 - round, z1 - round, 0, lot.right);
  else points.push({ x: x1, z: z1, edge: lot.right });
  points.push({ x: x1, z: z0, edge: lot.back }, { x: x0, z: z0, edge: lot.left });
  return points;
}
function walk(
  k: Masonry,
  points: Outline,
  draw: (edge: Edge | "curve", width: number, miter: number) => void,
) {
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    const width = Math.hypot(q.x - p.x, q.z - p.z);
    if (width < 0.01) return;
    const yaw = Math.atan2(-(q.z - p.z), q.x - p.x);
    k.at((p.x + q.x) / 2, 0, (p.z + q.z) / 2, yaw, () => draw(p.edge, width, p.edge === "curve" ? 0.16 : 1));
  });
}
function band(k: Masonry, points: Outline, color: string, y: number, h: number, out: number, deep = 0.35) {
  walk(k, points, (_, w, miter) =>
    k.box("plaster", color, 0, y, (out - deep) / 2, w + 2 * out * miter, h, out + deep, "b"),
  );
}
function cap(k: Masonry, points: Outline, y: number, color = ROOF) {
  k.poly(
    "plaster",
    color,
    points.map((p) => [p.x, y, p.z]),
  );
}

/** Recessed glazing behind real piers and floor bands. */
function skin({ k, rng }: Site, width: number, y: number, floors: number, fh: number, s: Skin) {
  const bays = Math.max(1, Math.round(width / s.bay)),
    bw = width / bays,
    sill = fh * s.solid;
  for (let f = 0; f < floors; f++) {
    const base = y + f * fh;
    for (let b = 0; b < bays; b++)
      k.window(
        s.window,
        rng() < (s.lit ?? 0.2),
        rng,
        -width / 2 + (b + 0.5) * bw,
        base + sill,
        -0.3,
        bw,
        fh - sill,
        s.glass,
      );
    k.box(
      "plaster",
      s.band,
      0,
      base,
      ((s.bandOut ?? 0) - 0.32) / 2,
      width,
      sill,
      0.32 + (s.bandOut ?? 0),
      "blr",
    );
    // Deep loggias on long residential facades. Keep shopfronts and corners clear.
    if (s.window === "deco" && width > 11 && f > 0 && f < 6 && s.pier < 1) {
      for (const side of [-1, 1]) {
        const px = side * width * 0.305,
          w = Math.min(4.15, width * 0.28);
        k.box("plaster", s.trim, px, base + 0.09, 0.61, w, 0.18, 1.57);
        k.box("metal", INK, px, base + 1.24, 1.34, w, 0.082, 0.079);
        for (let j = 0; j <= 8; j++)
          k.box("metal", INK, px + w * (j / 8 - 0.5), base + 0.22, 1.34, 0.044, 1.04, 0.044);
        for (const end of [-1, 1])
          k.box("metal", INK, px + (end * w) / 2, base + 1.24, 0.64, 0.08, 0.077, 1.42);
        if (f % 2 === 0) {
          k.box("plaster", "#b66543", px, base + 0.25, 1, 1.5, 0.38, 0.47);
          for (let n = -1; n <= 1; n++) k.bush("#557438", px + n * 0.44, base + 0.71, 1, 0.37, 0.31, 0.29);
        }
      }
    }
    if (s.brow) k.box("plaster", s.trim, 0, base + fh - 0.06, s.brow / 2, width + 0.1, 0.16, s.brow, "b");
  }
  const out = s.pierOut ?? 0.1;
  if (s.pier)
    for (let b = 0; b <= bays; b++) {
      const end = b === 0 ? s.pier / 2 : b === bays ? -s.pier / 2 : 0;
      k.box(
        "plaster",
        s.wall,
        -width / 2 + b * bw + end,
        y,
        (out - 0.32) / 2,
        s.pier,
        floors * fh,
        0.32 + out,
        "bd",
      );
    }
}
/** Full building shell. Party walls stay blank, yards get a simpler elevation. */
function shell(site: Site, points: Outline, y: number, floors: number, fh: number, s: Skin) {
  const { k } = site;
  walk(k, points, (edge, w) => {
    if (edge === "party") k.panel("plaster", s.wall, 0, y, 0, w, floors * fh);
    else if (edge === "curve") skin(site, w, y, floors, fh, { ...s, bay: w, pier: 0.12, pierOut: 0.02 });
    else if (edge === "yard")
      skin(site, w, y, floors, fh, {
        ...s,
        bay: Math.max(4, s.bay),
        pier: Math.max(1.6, s.pier),
        brow: 0,
        pierOut: 0.06,
        bandOut: 0,
      });
    else skin(site, w, y, floors, fh, s);
  });
}
function parapet(k: Masonry, points: Outline, y: number, h: number, wall: string, trim: string) {
  walk(k, points, (_, w) => {
    k.box("plaster", wall, 0, y, -0.17, w, h, 0.34, "d");
    k.box("plaster", trim, 0, y + h, -0.14, w + 0.16, 0.18, 0.6);
  });
}

function awning(k: Masonry, color: string, x: number, y: number, w: number) {
  const stripes = Math.max(4, Math.round(w / 0.62)),
    sw = w / stripes;
  for (let i = 0; i < stripes; i++) {
    const x0 = x - w / 2 + i * sw,
      paint = i % 2 ? CREAM : color;
    k.sweep(
      "plaster",
      paint,
      [
        [0.06, y],
        [0.06, y - 0.08],
        [1.42, y - 0.6],
        [1.42, y - 0.52],
      ],
      x0,
      x0 + sw,
    );
    k.box("plaster", paint, x0 + sw / 2, y - 0.84, 1.4, sw, 0.3, 0.05);
  }
}

/** A retail ground floor: stall risers, display windows, recessed doors, named fascia. */
function arcade(site: Site, width: number, height: number, look: Look, shops: Shop[]) {
  const { k, rng } = site;
  const units = Math.max(1, Math.round(width / 6)),
    uw = width / units,
    head = height - 1.25;
  // Neighboring bays belong to one business, with a single name across them.
  const tenants = shops.slice(0, units);
  const tenant = (i: number) => Math.floor((i * tenants.length) / units);
  tenants.forEach((unit, n) => {
    const bays = Array.from({ length: units }, (_, i) => i).filter((i) => tenant(i) === n);
    const x = -width / 2 + (bays[0] + bays.length / 2) * uw,
      span = bays.length * uw - 0.7;
    if (uw < 3) return;
    k.box("plaster", n % 2 ? INK : look.accent, x, head + 0.1, 0.12, span, 0.82, 0.1, "b");
    k.fit(unit.name, x, head + 0.16, 0.19, Math.min(span - 0.5, 7), 0.78, "#fff3cf");
  });
  k.box("plaster", look.wall, 0, head, -0.2, width, 1.25, 0.6, "b");
  k.box("plaster", look.trim, 0, height - 0.22, 0.05, width + 0.1, 0.24, 0.65, "b");
  k.box("plaster", "#443a4b", 0, 0, -0.5, width, 0.12, 0.8, "bd");
  for (let i = 0; i < units; i++) {
    const unit = tenants[tenant(i)],
      x = -width / 2 + (i + 0.5) * uw,
      inner = uw - 0.7;
    const door = Math.min(1.7, inner * 0.34),
      flip = i % 2 ? -1 : 1;
    const show = inner - door,
      sx = x - (flip * door) / 2,
      dx = x + (flip * show) / 2;
    k.box("plaster", GRANITE, sx, 0.1, -0.35, show, 0.55, 0.5, "b");
    k.box("plaster", look.trim, sx, 0.65, -0.28, show, 0.08, 0.5, "b");
    k.shop(unit.kind, sx, 0.72, -0.4, show, head - 0.72);
    k.shop("doors", dx, 0.12, -0.95, door, 2.55);
    k.box("plaster", INK, dx, 2.67, -0.8, door, head - 2.67, 0.3, "b");
    for (const s of [-1, 1])
      k.box("plaster", INK, dx + s * (door / 2 + 0.03), 0.1, -0.65, 0.07, head - 0.1, 0.6, "b");
    k.box("metal", "#f0c35c", dx + 0.16, 1.1, -0.9, 0.05, 0.62, 0.06);
    if (uw > 3) {
      if (unit.name.length % 3 === 0) {
        // Flat steel canopy with a lit edge breaks up the run of fabric awnings.
        k.box("metal", INK, x, head - 0.2, 0.7, inner, 0.16, 1.4);
        k.box("glow", look.neon ?? "#ffd987", x, head - 0.15, 1.42, inner, 0.07, 0.04, "b");
      } else awning(k, unit.awning, x, head + 0.02, inner);
    }
    if (rng() < 0.7 && uw > 4.5) planter(k, sx, 0.62, Math.min(2.2, show - 0.6), rng);
  }
  for (let i = 0; i <= units; i++) {
    const end = i === 0 ? 0.35 : i === units ? -0.35 : 0;
    k.box("plaster", look.trim, -width / 2 + i * uw + end, 0, -0.35, 0.7, head, 0.9, "bd");
    k.box("plaster", GRANITE, -width / 2 + i * uw + end, 0, -0.33, 0.76, 0.5, 0.94, "bd");
  }
}

export function planter(k: Masonry, x: number, z: number, w: number, rng: () => number, color = "#b9745c") {
  k.box("plaster", color, x, 0, z, w, 0.5, 0.5, "d");
  k.box("plaster", "#55393c", x, 0.5, z, w - 0.12, 0.02, 0.38, "dblrf");
  for (let i = 0.2; i < w - 0.1; i += 0.42)
    k.bush(
      rng() < 0.3 ? "#ef6b8d" : rng() < 0.5 ? "#4f9a62" : "#2f7355",
      x - w / 2 + i,
      0.66,
      z,
      0.27,
      0.3 + rng() * 0.16,
      0.24,
    );
}

function rooftop({ k, rng }: Site, x: number, y: number, z: number, w: number, d: number) {
  k.box("plaster", "#cbb8ab", x - w * 0.2, y, z, Math.min(4, w * 0.3), 2.5, Math.min(3.6, d * 0.3));
  for (let i = 0; i < 3; i++) {
    const px = x + w * (0.05 + 0.14 * i),
      pz = z + (rng() - 0.5) * d * 0.4;
    k.box("metal", "#9aa0ad", px, y, pz, 1.5, 0.95, 1.2);
    k.box("metal", INK, px, y + 0.95, pz, 1.1, 0.08, 0.85);
    k.drum("metal", "#545e68", px, y + 1.03, pz, 0.41, 0.073, 12);
    for (let n = -2; n <= 2; n++) k.box("metal", "#b7bec1", px + n * 0.14, y + 1.11, pz, 0.048, 0.03, 0.79);
    if (w > 12 && d > 5) {
      const bx = x - w * 0.29 + i * 2.5,
        bz = z + d * 0.39;
      k.box("plaster", "#c3a493", bx, y + 0.05, bz, 2.28, 0.56, 1.05);
      for (let n = -1; n <= 1; n++)
        k.bush(n === 0 ? "#749144" : "#4b733d", bx + n * 0.64, y + 0.87, bz, 0.56, 0.72, 0.53);
    }
  }
}
export function waterTank(k: Masonry, x: number, y: number, z: number) {
  for (const i of [-1, 1])
    for (const j of [-1, 1])
      k.beam("metal", INK, [x + i * 1.1, y, z + j * 1.1], [x + i * 0.9, y + 2.4, z + j * 0.9], 0.16);
  k.drum("plaster", "#8d5a45", x, y + 2.4, z, 1.5, 2.5, 12);
  k.lathe(
    "plaster",
    "#5c4149",
    x,
    y + 4.9,
    z,
    [
      [1.7, 0],
      [0, 1.2],
    ],
    12,
  );
}

/** Double-sided blade sign bolted to a facade. */
export function blade(k: Masonry, word: string, x: number, y: number, size: number, look: Look) {
  const h = word.length * size + 0.7,
    neon = look.neon ?? "#ff5c96";
  k.box("plaster", INK, x, y, 1.05, 0.34, h, 1.3);
  k.box("plaster", look.accent, x, y + h, 1.05, 0.42, 0.5, 1.0);
  for (const j of [0.12, h - 0.3]) k.box("metal", INK, x, y + j, 0.2, 0.14, 0.14, 0.7);
  for (const s of [-1, 1])
    k.at(x + s * 0.19, 0, 1.05, (s * Math.PI) / 2, () => {
      k.text(word, 0, y + h - 0.3, 0.02, size, CREAM, true);
      for (const e of [-1, 1]) k.box("glow", neon, e * 0.58, y + 0.1, 0.02, 0.06, h - 0.2, 0.05, "b");
    });
  k.box("glow", neon, x, y + 0.1, 1.72, 0.1, h - 0.2, 0.06, "b");
}
/** Rooftop letters on a steel frame. */
export function roofSign(k: Masonry, word: string, y: number, z: number, size: number, neon: string) {
  const w = k.measure(word, size) + 0.6;
  for (let i = 0; i <= 4; i++)
    k.beam(
      "metal",
      INK,
      [-w / 2 + (i * w) / 4, y, z - 0.16],
      [-w / 2 + (i * w) / 4, y + size + 1, z - 0.16],
      0.1,
    );
  for (const h of [0.9, size + 0.8]) k.box("metal", INK, 0, y + h, z - 0.16, w, 0.1, 0.1);
  k.text(word, 0, y + 0.9, z, size, neon);
  k.box("glow", neon, 0, y + 0.7, z, w, 0.09, 0.08);
  k.at(0, 0, z - 0.32, Math.PI, () => k.text(word, 0, y + 0.9, 0, size, neon));
}

function entrance({ k, rng }: Site, w: number, look: Look, name: string, reach = 2.4) {
  const neon = look.neon ?? "#ffd987";
  k.box("paving", "#d88c7c", 0, 0, 1.2, w * 0.62, 0.05, 2.4, "d");
  k.shop("lobby", 0, 0.1, -0.5, w, 3.5);
  k.shop("doors", 0, 0.1, -0.42, 2.6, 2.7);
  k.box("plaster", INK, 0, 2.8, -0.4, 2.8, 0.14, 0.16);
  for (const s of [-1, 1]) {
    k.box("plaster", look.accent, s * (w / 2 - 0.3), 0, 0, 0.6, 3.6, 1.1, "bd");
    k.drum("metal", "#efc56c", s * (w / 2 - 0.7), 0, reach - 0.35, 0.09, 3.6, 8);
    k.drum("plaster", "#b9745c", s * (w / 2 + 0.2), 0, 1.05, 0.42, 0.62, 10, 0.5);
    k.bush("#317657", s * (w / 2 + 0.2), 1.15, 1.05, 0.5, 0.68);
    k.bush(rng() < 0.5 ? "#f27a94" : "#ffb964", s * (w / 2 + 0.2), 1.5, 1.25, 0.28);
  }
  k.box("plaster", look.trim, 0, 3.6, reach / 2, w + 0.5, 0.75, reach);
  k.box("plaster", look.accent, 0, 4.35, reach / 2 - 0.15, w, 0.16, reach - 0.3);
  k.box("glow", neon, 0, 3.66, reach + 0.02, w + 0.5, 0.06, 0.05);
  k.box("glow", neon, 0, 4.24, reach + 0.02, w + 0.5, 0.06, 0.05);
  k.box("glow", "#ffe6ad", 0, 3.57, reach / 2, w * 0.7, 0.04, reach * 0.55);
  k.fit(name, 0, 3.7, reach + 0.04, w, 0.62, "#8f2d4c");
}

/** Run a ground floor around every public edge of an outline. */
function groundFloor(
  site: Site,
  points: Outline,
  height: number,
  look: Look,
  shops: Shop[],
  lobby?: { name: string; w: number; reach?: number },
) {
  const { k } = site;
  let used = 0,
    curve = 0;
  walk(k, points, (edge, w) => {
    if (edge === "party") return k.panel("plaster", look.wall, 0, 0, 0, w, height);
    if (edge === "yard") {
      k.panel("plaster", look.wall, 0, 0, 0, w, height);
      for (let x = -w / 2 + 2.4; x < w / 2 - 1.6; x += 4.4) {
        k.box("plaster", look.trim, x, 1.1, 0.04, 2.2, 2.3, 0.1, "b");
        k.window("sash", site.rng() < 0.3, site.rng, x, 1.22, 0.1, 1.9, 2.06);
      }
      return;
    }
    if (edge === "curve") {
      k.box("plaster", GRANITE, 0, 0, -0.2, w, 0.6, 0.5, "bd");
      const [u0, v0, u1, v1] = shopCell(shops[0].kind);
      const at = (n: number) => u0 + ((u1 - u0) * n) / 5;
      k.panel("shop", "#ffffff", 0, 0.6, -0.2, w, height - 1.7, [at(curve), v0, at(curve + 1), v1]);
      curve++;
      for (const s of [-1, 1])
        k.box("metal", "#e9e2d8", s * (w / 2), 0.6, -0.15, 0.09, height - 1.7, 0.16, "b");
      k.box("plaster", look.accent, 0, height - 1.1, 0.05, w + 0.06, 1.1, 0.7, "b");
      k.box("glow", look.neon ?? "#ffd987", 0, height - 0.5, 0.43, w + 0.1, 0.09, 0.06, "b");
      k.box("plaster", look.trim, 0, height - 1.25, 0.6, w + 0.42, 0.18, 1.2);
      k.box("glow", look.neon ?? "#ffd987", 0, height - 1.2, 1.2, w + 0.42, 0.06, 0.05, "b");
      return;
    }
    if (used === 0 && lobby && w > lobby.w + 4) {
      const wing = (w - lobby.w) / 2;
      const half = Math.ceil(shops.length / 2);
      for (const s of [-1, 1]) {
        const tenants = s < 0 ? shops.slice(0, half) : shops.slice(half);
        k.at(s * (lobby.w / 2 + wing / 2), 0, 0, 0, () =>
          arcade(site, wing, height, look, tenants.length ? tenants : shops),
        );
      }
      used++;
      entrance(site, lobby.w, look, lobby.name, lobby.reach);
      k.box("plaster", look.wall, 0, 3.6, -0.2, lobby.w, height - 3.6, 0.6, "b");
    } else {
      // Side streets list the same tenants from the corner inward.
      arcade(site, w, height, look, used++ % 2 ? [...shops].reverse() : shops);
    }
  });
}

// ---------------------------------------------------------------------------
// Downtown and beachfront types

export interface HotelOptions {
  name: string;
  sign?: string;
  floors: number;
  shops: Shop[];
  corner?: "left" | "right";
  roof?: boolean;
}

/** Ocean-drive streamline: wrapped ribbon glass, eyebrows, stripes and a neon fin. */
export const streamline =
  (o: HotelOptions): Builder =>
  (site, lot, look) => {
    const { k } = site,
      { w, d } = lot,
      fh = 3.5,
      top = GROUND + o.floors * fh,
      neon = look.neon ?? "#ff5c96";
    const body = outline(-w / 2, w / 2, -d, 0, lot, 4.2, o.corner ?? null);
    groundFloor(site, body, GROUND, look, o.shops, { name: o.name, w: Math.min(7, w * 0.4) });
    shell(site, body, GROUND, o.floors, fh, {
      bay: 3,
      pier: 0.5,
      pierOut: 0.02,
      bandOut: 0.1,
      solid: 0.4,
      brow: 0.62,
      window: "deco",
      wall: look.wall,
      band: look.wall,
      trim: look.trim,
      lit: 0.24,
    });
    // Three racing stripes are the streamline signature and make the corner flow.
    for (const i of [0, 1, 2]) band(k, body, look.accent, top + 0.25 + i * 0.34, 0.16, 0.12);
    parapet(k, body, top, 1.25, look.wall, look.trim);
    cap(k, body, top + 0.05);
    // Frontispiece with a stepped crown, off-center when a curved corner balances it.
    const side = o.corner === "left" ? 0.16 : o.corner === "right" ? -0.16 : 0,
      fx = w * side,
      fw = Math.max(3.6, w * 0.22);
    k.box("plaster", look.wall, fx, GROUND, 0, fw, top - GROUND + 2.4, 0.95, "b");
    for (const s of [-1, 0, 1]) {
      k.box(
        "plaster",
        s ? look.trim : look.accent,
        fx + s * fw * 0.3,
        GROUND + 0.5,
        0.56,
        0.42,
        top - GROUND + (s ? 2.6 : 4.2),
        0.42,
        "b",
      );
      if (s) k.box("glow", neon, fx + s * fw * 0.14, GROUND + 0.9, 0.5, 0.09, top - GROUND + 1, 0.07, "b");
    }
    k.box("plaster", look.trim, fx, top + 2.4, -0.1, fw * 0.72, 0.8, 0.9);
    k.box("plaster", look.accent, fx, top + 3.2, -0.1, fw * 0.4, 0.7, 0.8);
    blade(
      k,
      o.sign ?? "HOTEL",
      fx + (o.corner === "left" ? 1 : -1) * (fw / 2 + 0.5),
      GROUND + 0.8,
      Math.min(1.25, (top - GROUND - 1) / (o.sign ?? "HOTEL").length),
      look,
    );
    if (o.roof !== false)
      roofSign(k, o.name, top + 0.6, -d * 0.36, Math.min(2.8, (w - 4) / (o.name.length * 0.46)), neon);
    rooftop(site, 0, top, -d * 0.68, w, d * 0.5);
    if (o.corner) {
      // Rounded corners end in a drum lantern visible straight down the avenue.
      const x = (o.corner === "left" ? -1 : 1) * (w / 2 - 4.2);
      k.drum("plaster", look.wall, x, top, -4.2, 3, 2.6, 20);
      k.drum("plaster", look.accent, x, top + 2.6, -4.2, 3.25, 0.3, 20);
      k.drum("glow", "#ffdf9a", x, top + 2.9, -4.2, 1.7, 1.5, 16);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        k.box(
          "plaster",
          look.trim,
          x + Math.sin(a) * 1.85,
          top + 2.9,
          -4.2 + Math.cos(a) * 1.85,
          0.2,
          1.5,
          0.2,
        );
      }
      k.dome("plaster", look.accent, x, top + 4.4, -4.2, 2.1, 1.1);
      k.drum("metal", INK, x, top + 5.4, -4.2, 0.08, 3.6, 6, 0.03);
    }
    site.solid(-w / 2, w / 2, -d, 0, top + 1.4);
  };

/** Symmetrical deco apartment block: strong piers, ziggurat parapet, colored spandrels. */
export const ziggurat =
  (o: HotelOptions): Builder =>
  (site, lot, look) => {
    const { k } = site,
      { w, d } = lot,
      fh = 3.6,
      main = Math.max(2, o.floors - 2),
      top = GROUND + main * fh;
    const body = outline(-w / 2, w / 2, -d, 0, lot);
    const finish: Skin = {
      bay: 2.9,
      pier: 0.85,
      pierOut: 0.34,
      solid: 0.36,
      window: "deco",
      wall: look.wall,
      band: look.accent,
      trim: look.trim,
    };
    groundFloor(site, body, GROUND, look, o.shops, { name: o.name, w: Math.min(6.4, w * 0.36) });
    shell(site, body, GROUND, main, fh, finish);
    band(k, body, look.trim, GROUND, 0.3, 0.45);
    band(k, body, look.trim, top - 0.2, 0.35, 0.42);
    parapet(k, body, top, 0.9, look.wall, look.trim);
    cap(k, body, top + 0.05);
    const inset = Math.min(2.6, w * 0.13),
      up = o.floors - main,
      crown = top + up * fh;
    const tier = outline(-w / 2 + inset, w / 2 - inset, -d + inset, -inset, {
      left: "street",
      right: "street",
      back: "street",
    });
    shell(site, tier, top, up, fh, { ...finish, bay: 3.1 });
    parapet(k, tier, crown, 0.7, look.wall, look.trim);
    cap(k, tier, crown + 0.05);
    // Pylons and stepped panels make the roofline readable against the sunset.
    for (const s of [-1, 1]) {
      k.box("plaster", look.wall, s * (w / 2 - 1), top, -1, 1.7, 2.1, 1.7);
      k.box("plaster", look.trim, s * (w / 2 - 1), top + 2.1, -1, 1.1, 0.8, 1.1);
    }
    for (const [f, h, color] of [
      [0.52, 1.5, look.wall],
      [0.34, 2.5, look.trim],
      [0.16, 3.7, look.accent],
    ] as const)
      k.box("plaster", color, 0, crown, -inset - 0.3 + f * 0.6, w * f, h, 0.7);
    for (let i = -2; i <= 2; i++)
      k.box(
        "glow",
        look.neon ?? "#ffce7a",
        i * 0.55,
        crown + 0.4,
        -inset + 0.4,
        0.12,
        2.3 - Math.abs(i) * 0.5,
        0.07,
      );
    if (o.sign)
      blade(k, o.sign, -w * 0.24, GROUND + 0.9, Math.min(1.2, (top - GROUND - 1.6) / o.sign.length), look);
    rooftop(site, 0, crown, -d * 0.6, w * 0.7, d * 0.4);
    site.solid(-w / 2, w / 2, -d, 0, top + 1);
    site.solid(-w / 2 + inset, w / 2 - inset, -d + inset, -inset, crown + 1, top + 1);
  };

/** Brick loft: industrial sash, corbelled cornice, fire escape and a water tank. */
export const loft =
  (o: HotelOptions): Builder =>
  (site, lot, look) => {
    const { k } = site,
      { w, d } = lot,
      fh = 4,
      top = GROUND + o.floors * fh;
    const body = outline(-w / 2, w / 2, -d, 0, lot);
    groundFloor(site, body, GROUND, look, o.shops);
    shell(site, body, GROUND, o.floors, fh, {
      bay: 3.7,
      pier: 0.75,
      pierOut: 0.16,
      solid: 0.28,
      window: "loft",
      wall: look.wall,
      band: look.wall,
      trim: look.trim,
      lit: 0.3,
    });
    for (let f = 1; f <= o.floors; f++) band(k, body, look.trim, GROUND + f * fh + fh * 0.2 - fh, 0.16, 0.24);
    band(k, body, look.trim, top, 0.5, 0.75);
    band(k, body, look.accent, top - 0.45, 0.45, 0.34);
    parapet(k, body, top + 0.5, 0.8, look.wall, look.trim);
    cap(k, body, top + 0.06);
    const ex = w * 0.26;
    for (let f = 1; f < o.floors; f++) {
      const y = GROUND + f * fh + 0.7;
      k.box("metal", INK, ex, y, 0.75, 3.1, 0.08, 1);
      k.box("metal", INK, ex, y + 0.95, 1.23, 3.1, 0.06, 0.06);
      for (let i = -3; i <= 3; i++) k.box("metal", INK, ex + i * 0.51, y, 1.23, 0.04, 0.95, 0.04);
      if (f > 1) k.beam("metal", INK, [ex - 1.2, y - fh, 1], [ex + 1.2, y, 1], 0.12);
    }
    waterTank(k, w * 0.22, top, -d * 0.6);
    rooftop(site, -w * 0.15, top, -d * 0.55, w * 0.6, d * 0.5);
    if (o.sign) blade(k, o.sign, -w / 2 + 1, GROUND + 0.8, 1.05, look);
    site.solid(-w / 2, w / 2, -d, 0, top + 1.2);
  };

export type Crown = "beacon" | "copper" | "sail" | "halo";
export interface TowerOptions {
  name: string;
  shops: Shop[];
  podium: number;
  tiers: { floors: number; inset: number }[];
  crown: Crown;
  glass?: boolean;
  /** Shift the shaft within a wide podium. */
  shafts?: { x: number; w: number; tiers: { floors: number; inset: number }[]; crown: Crown }[];
}

function crownFor(site: Site, kind: Crown, w: number, d: number, y: number, look: Look) {
  const { k } = site,
    neon = look.neon ?? "#ffd27d";
  if (kind === "beacon") {
    let size = Math.min(w, d) * 0.86,
      base = y;
    for (let i = 0; i < 3; i++) {
      k.box("plaster", i % 2 ? look.accent : look.trim, 0, base, 0, size, 2.5, size);
      for (const [x, z] of [
        [0, 1],
        [0, -1],
        [1, 0],
        [-1, 0],
      ] as const)
        for (const t of [-0.26, 0, 0.26])
          k.box(
            "glow",
            neon,
            x ? (x * size) / 2 : t * size,
            base + 0.35,
            z ? (z * size) / 2 : t * size,
            x ? 0.12 : 0.22,
            1.8,
            z ? 0.12 : 0.22,
          );
      base += 2.5;
      size *= 0.68;
    }
    k.lathe(
      "metal",
      "#f3cd7a",
      0,
      base,
      0,
      [
        [0.9, 0],
        [0.45, 2],
        [0.28, 6],
        [0.06, 10],
      ],
      8,
    );
    k.drum("glow", "#ff4365", 0, base + 10, 0, 0.22, 0.4, 8);
  } else if (kind === "copper") {
    k.hip("metal", "#4fa890", 0, y, 0, w + 0.6, d + 0.6, 8);
    k.drum("plaster", look.trim, 0, y + 6.6, 0, 1.5, 2.6, 8);
    k.drum("glow", "#ffe3a2", 0, y + 7.5, 0, 1.56, 1.1, 8);
    k.lathe(
      "metal",
      "#4fa890",
      0,
      y + 9.2,
      0,
      [
        [1.9, 0],
        [0.4, 1.8],
        [0.05, 5],
      ],
      8,
    );
    for (const i of [-1, 1])
      for (const j of [-1, 1])
        k.lathe(
          "metal",
          "#f3cd7a",
          (i * w) / 2,
          y,
          (j * d) / 2,
          [
            [0.55, 0],
            [0.4, 1.3],
            [0, 2.6],
          ],
          6,
        );
  } else if (kind === "sail") {
    k.sweep(
      "metal",
      look.accent,
      [
        [d / 2, y],
        [-d / 2, y],
        [-d / 2, y + 7],
      ],
      -w / 2,
      w / 2,
    );
    k.box("glow", neon, 0, y + 7, -d / 2, w, 0.16, 0.16);
    for (const s of [-1, 1])
      k.beam("glow", neon, [(s * w) / 2, y + 0.05, d / 2], [(s * w) / 2, y + 7, -d / 2], 0.14);
  } else {
    for (const s of [-1, 1]) {
      k.box("glow", neon, 0, y + 1.6, (s * d) / 2, w + 0.4, 0.18, 0.16);
      k.box("glow", neon, (s * w) / 2, y + 1.6, 0, 0.16, 0.18, d + 0.4);
      for (const t of [-1, 1])
        k.box("metal", "#e7e3ee", (s * w) / 2 - s * 0.3, y, (t * d) / 2 - t * 0.3, 0.5, 4.2, 0.5);
    }
    k.box("metal", "#e7e3ee", 0, y + 4.2, 0, w + 0.8, 0.35, d + 0.8);
    k.box("plaster", "#8f89a4", 0, y, 0, w * 0.5, 3, d * 0.5);
  }
}

function shaft(
  site: Site,
  w: number,
  d: number,
  y: number,
  tiers: TowerOptions["tiers"],
  crown: Crown,
  look: Look,
  glass: boolean,
) {
  const { k } = site,
    fh = glass ? 3.7 : 3.9;
  let cw = w,
    cd = d;
  for (const tier of tiers) {
    cw -= tier.inset * 2;
    cd -= tier.inset * 2;
    const body = outline(-cw / 2, cw / 2, -cd / 2, cd / 2, {
      left: "street",
      right: "street",
      back: "street",
    });
    shell(
      site,
      body,
      y,
      tier.floors,
      fh,
      glass
        ? {
            bay: 2.5,
            pier: 0.16,
            pierOut: 0.2,
            solid: 0.15,
            window: "pane",
            wall: look.trim,
            band: look.wall,
            trim: look.trim,
            glass: look.glass,
            lit: 0.16,
          }
        : {
            bay: 2.7,
            pier: 0.9,
            pierOut: 0.42,
            solid: 0.34,
            window: "sash",
            wall: look.wall,
            band: look.accent,
            trim: look.trim,
            glass: look.glass,
            lit: 0.22,
          },
    );
    const top = y + tier.floors * fh;
    cap(k, body, top + 0.03);
    if (glass) band(k, body, look.trim, top - 0.1, 0.5, 0.3);
    else {
      band(k, body, look.trim, top - 0.35, 0.7, 0.5);
      // Every setback carries corner buttresses, so the silhouette tapers in steps.
      for (const i of [-1, 1])
        for (const j of [-1, 1]) {
          k.box("plaster", look.wall, i * (cw / 2 - 0.8), top, j * (cd / 2 - 0.8), 1.5, 1.8, 1.5);
          k.box("plaster", look.trim, i * (cw / 2 - 0.8), top + 1.8, j * (cd / 2 - 0.8), 0.9, 0.8, 0.9);
        }
    }
    site.solid(-cw / 2, cw / 2, -cd / 2, cd / 2, top + 0.4, y);
    y = top;
  }
  crownFor(site, crown, cw, cd, y, look);
}

/** A tower rising from a retail podium that keeps the street wall continuous. */
export const tower =
  (o: TowerOptions): Builder =>
  (site, lot, look) => {
    const { k, rng } = site,
      { w, d } = lot,
      fh = 4,
      top = 5.2 + (o.podium - 1) * fh;
    const base = outline(-w / 2, w / 2, -d, 0, lot);
    groundFloor(site, base, 5.2, look, o.shops, { name: o.name, w: Math.min(8, w * 0.34) });
    shell(site, base, 5.2, o.podium - 1, fh, {
      bay: 3.4,
      pier: 0.8,
      pierOut: 0.3,
      solid: 0.3,
      window: o.glass ? "pane" : "deco",
      wall: look.wall,
      band: o.glass ? look.trim : look.accent,
      trim: look.trim,
      lit: 0.32,
    });
    band(k, base, look.trim, top, 0.45, 0.5);
    parapet(k, base, top + 0.45, 0.65, look.wall, look.trim);
    cap(k, base, top + 0.06, "#c8ab98");
    for (let x = -w / 2 + 1.6; x < w / 2 - 1; x += 2.1)
      k.bush(rng() < 0.4 ? "#5f9d59" : "#2f7154", x, top + 1, -0.9, 0.9, 0.6 + rng() * 0.5, 0.6);
    site.solid(-w / 2, w / 2, -d, 0, top + 1);
    for (const s of o.shafts ?? [{ x: 0, w: w - 4, tiers: o.tiers, crown: o.crown }])
      k.at(s.x, 0, -d / 2 - 0.4, 0, () => shaft(site, s.w, d - 3.4, top, s.tiers, s.crown, look, !!o.glass));
  };

/** The picture palace: blank curved fly tower, bulb-lit marquee and a huge blade. */
export const cinema =
  (name: string): Builder =>
  (site, lot, look) => {
    const { k } = site,
      { w, d } = lot,
      top = 15;
    const body = outline(-w / 2, w / 2, -d, 0, lot);
    walk(k, body, (edge, width) => {
      if (edge !== "street" || width < w - 1) k.panel("plaster", look.wall, 0, 0, 0, width, top);
    });
    // Fluted facade steps toward the center.
    for (let i = -5; i <= 5; i++) {
      const h = top + 4.5 - Math.abs(i) * 0.8;
      k.box(
        "plaster",
        i % 2 ? look.wall : look.trim,
        (i * w) / 11,
        4.6,
        -0.6 + (5 - Math.abs(i)) * 0.07,
        w / 11,
        h - 4.6,
        1.2,
      );
      k.box("plaster", look.accent, (i * w) / 11, h, -0.5 + (5 - Math.abs(i)) * 0.07, w / 11, 0.35, 1.3);
      if (Math.abs(i) === 3 || Math.abs(i) === 4)
        k.box("glow", look.neon ?? "#ff5c96", (i * w) / 11, 6.4, 0.25, 0.12, h - 8, 0.08);
    }
    k.shop("cinema", -w * 0.3, 0.1, -0.5, w * 0.36, 4.5);
    k.shop("cinema", w * 0.3, 0.1, -0.5, w * 0.36, 4.5);
    k.shop("doors", 0, 0.1, -1.1, w * 0.26, 4.5);
    k.box("plaster", look.accent, 0, 0, -0.4, 3, 2.6, 1.1, "bd");
    k.shop("bank", 0, 1, 0.17, 2.4, 1.4);
    for (const s of [-1, 1]) k.box("plaster", look.trim, (s * w) / 2 - s * 0.6, 0, -0.3, 1.2, 4.6, 1.1, "bd");
    // Wraparound marquee with a letterboard face.
    const mw = w * 0.82;
    k.box("plaster", INK, 0, 3.75, 1, mw, 2, 2.3);
    k.box("plaster", "#fff4d8", 0, 4, 2.17, mw - 0.6, 1.5, 0.06, "b");
    k.fit("NOW SHOWING", 0, 4.72, 2.22, mw - 2, 0.72, "#d93650");
    k.fit("LAST CAB TO PARADISE", 0, 4.02, 2.22, mw - 1.4, 0.72, "#2b2842");
    for (let i = 0; i <= mw / 0.62; i++)
      for (const y of [3.72, 5.66])
        k.box("glow", "#ffe29a", -mw / 2 + i * 0.62, y, 2.16, 0.2, 0.16, 0.14, "b");
    k.box("glow", "#ffeab8", 0, 3.72, 1, mw - 1, 0.04, 1.7);
    k.at(0, 0, 0.2, 0, () => blade(k, name, 0, 6.2, 1.5, look));
    cap(k, body, top);
    k.box("plaster", look.wall, 0, top, -d * 0.62, w * 0.7, 4.5, d * 0.6);
    k.box("plaster", look.trim, 0, top + 4.5, -d * 0.62, w * 0.74, 0.4, d * 0.64);
    site.solid(-w / 2, w / 2, -d, 0, top + 1);
  };

/** West Market: a barrel-vaulted hall with glazed arches and produce stands. */
export const marketHall =
  (name: string): Builder =>
  (site, lot, look) => {
    const { k, rng } = site,
      { w, d } = lot,
      wall = 6.4,
      rise = 5.4,
      bays = 5,
      bw = (w - 2) / bays;
    for (const s of [-1, 1])
      k.at((s * w) / 2, 0, -d / 2, (s * Math.PI) / 2, () => k.panel("plaster", look.wall, 0, 0, 0, d, wall));
    k.at(0, 0, -d, Math.PI, () => k.panel("plaster", look.wall, 0, 0, 0, w, wall));
    for (let i = 0; i < bays; i++) {
      const x = -w / 2 + 1 + (i + 0.5) * bw;
      k.arch(look.wall, x, 0, 0, bw, wall, bw * 0.78, 2.9, 1);
      k.shop(i === 2 ? "doors" : i % 2 ? "grocer" : "florist", x, 0, -1, bw * 0.84, 3.4);
      k.window("loft", true, rng, x, 3.4, -1, bw * 0.84, 2.2);
      if (i !== 2) {
        awning(k, i % 2 ? "#3d9a80" : "#e2604f", x, 3.5, bw * 0.7);
        for (let j = -2; j <= 2; j++) {
          k.box("plaster", "#9a6443", x + j * 0.75, 0.2, 0.75, 0.68, 0.62, 0.75);
          k.bush(
            ["#ef5647", "#f6a037", "#8fb84d", "#f4d352", "#a84f78"][j + 2],
            x + j * 0.75,
            0.86,
            0.75,
            0.32,
            0.18,
            0.34,
          );
        }
      }
    }
    for (const s of [-1, 1]) {
      k.box("plaster", look.trim, s * (w / 2 - 0.7), 0, -0.4, 1.7, wall + 5, 1.9, "bd");
      k.dome("metal", "#4fa890", s * (w / 2 - 0.7), wall + 5, -0.4, 1.1, 1.6, 10);
      k.drum("metal", "#f3cd7a", s * (w / 2 - 0.7), wall + 6.5, -0.4, 0.07, 1.6, 6);
    }
    k.box("plaster", look.trim, 0, wall, -0.3, w, 0.5, 1.4);
    const steps = 14,
      r = w / 2 - 1.5;
    const at = (i: number): [number, number] => [
      -Math.cos((i * Math.PI) / steps) * r,
      Math.sin((i * Math.PI) / steps) * rise,
    ];
    for (let i = 0; i < steps; i++) {
      const [x0, y0] = at(i),
        [x1, y1] = at(i + 1),
        base = wall + 0.5;
      k.poly("metal", i % 2 ? "#4fa890" : "#57b59b", [
        [x0, base + y0, 0],
        [x1, base + y1, 0],
        [x1, base + y1, -d],
        [x0, base + y0, -d],
      ]);
      const tint = "#fff1d5";
      // The fanlight follows the vault exactly.
      k.poly(
        "room",
        tint,
        [
          [0, base, -0.5],
          [x1, base + y1, -0.5],
          [x0, base + y0, -0.5],
        ],
        [
          [0.7, 0.2],
          [0.72, 0.22],
          [0.68, 0.22],
        ],
      );
      k.poly("plaster", look.wall, [
        [0, base, -d],
        [x0, base + y0, -d],
        [x1, base + y1, -d],
      ]);
      k.beam("plaster", look.trim, [x0, base + y0, 0], [x1, base + y1, 0], 0.5);
      if (i % 2) k.beam("plaster", look.trim, [0, base, -0.3], [x0, base + y0, -0.3], 0.18);
    }
    k.box("plaster", INK, 0, wall + 0.6, 0.1, 13, 1.7, 0.3);
    k.fit(name, 0, wall + 0.7, 0.28, 12.2, 1.5, "#ffe3a2");
    k.box("glow", "#ff9b5e", 0, wall + 0.56, 0.3, 13, 0.08, 0.06);
    site.solid(-w / 2, w / 2, -d, 0, wall + rise);
  };

/** City Hall: colonnade, broad steps and a domed clock tower. */
export const cityHall: Builder = (site, lot, look) => {
  const { k } = site,
    { w, d } = lot,
    h = 11;
  const body = outline(-w / 2, w / 2, -d, -3.2, { left: "street", right: "street", back: "street" });
  shell(site, body, 1.2, 2, 4.9, {
    bay: 3.4,
    pier: 1.1,
    pierOut: 0.24,
    solid: 0.26,
    window: "sash",
    wall: look.wall,
    band: look.wall,
    trim: look.trim,
    lit: 0.4,
  });
  band(k, body, GRANITE, 0, 1.2, 0.35);
  band(k, body, look.trim, h, 0.9, 0.6);
  cap(k, body, h + 0.9);
  for (let i = 0; i < 4; i++)
    k.box("paving", "#e9ddd0", 0, i * 0.3, -1.4 - i * 0.3, w * 0.74, 0.3, 4 - i * 0.6, "d");
  for (let i = 0; i < 6; i++) {
    const x = (i / 5 - 0.5) * w * 0.66;
    k.box("plaster", look.trim, x, 1.2, -1.9, 1.15, 0.4, 1.15);
    k.lathe(
      "plaster",
      look.trim,
      x,
      1.6,
      -1.9,
      [
        [0.48, 0],
        [0.4, 6.6],
      ],
      12,
    );
    k.box("plaster", look.trim, x, 8.2, -1.9, 1.15, 0.45, 1.15);
  }
  const pw = w * 0.76;
  k.box("plaster", look.trim, 0, 8.65, -2, pw, 1.4, 2.7);
  k.fit("CITY HALL", 0, 8.75, -0.62, pw - 3, 1.15, "#7d4f63");
  k.extrude(
    "plaster",
    look.wall,
    [
      [-pw / 2 - 0.3, 10.05],
      [pw / 2 + 0.3, 10.05],
      [0, 13.6],
    ],
    -3.4,
    -0.6,
  );
  k.sweep(
    "plaster",
    look.trim,
    [
      [-0.5, 10],
      [-3.4, 10],
      [-3.4, 10.2],
      [-0.5, 10.2],
    ],
    -pw / 2 - 0.4,
    pw / 2 + 0.4,
  );
  k.at(0, 0, -d * 0.58, 0, () => {
    k.box("plaster", look.wall, 0, h + 0.9, 0, 7.6, 9, 7.6);
    k.box("plaster", look.trim, 0, h + 9.9, 0, 8.6, 0.7, 8.6);
    for (let s = 0; s < 4; s++)
      k.at(0, 0, 0, (s * Math.PI) / 2, () => {
        k.box("plaster", look.accent, 0, h + 4, 3.85, 4.6, 4.6, 0.16, "b");
        k.box("glow", "#fff2cc", 0, h + 4.5, 3.95, 3.6, 3.6, 0.08, "b");
        for (let n = 0; n < 12; n++) {
          const a = (n * Math.PI) / 6;
          k.box("plaster", INK, Math.sin(a) * 1.5, h + 6.22 + Math.cos(a) * 1.5, 4.02, 0.16, 0.18, 0.05, "b");
        }
        k.box("plaster", INK, 0, h + 6.3, 4.04, 0.14, 1.35, 0.05, "b");
        k.box("plaster", INK, 0.45, h + 6.25, 4.04, 1, 0.14, 0.05, "b");
      });
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) * Math.PI) / 4;
      k.drum("plaster", look.trim, Math.sin(a) * 2.9, h + 10.6, Math.cos(a) * 2.9, 0.3, 3.4, 8);
    }
    k.drum("glow", "#ffe0a0", 0, h + 10.6, 0, 1.6, 3.2, 12);
    k.drum("plaster", look.trim, 0, h + 14, 0, 3.6, 0.5, 20);
    k.dome("metal", "#4fa890", 0, h + 14.5, 0, 3.3, 3.8, 20);
    k.lathe(
      "metal",
      "#f3cd7a",
      0,
      h + 18.2,
      0,
      [
        [0.6, 0],
        [0.3, 1.4],
        [0.05, 4.4],
      ],
      8,
    );
  });
  site.solid(-w / 2, w / 2, -d, -0.2, h + 1);
  site.solid(-3.8, 3.8, -d * 0.58 - 3.8, -d * 0.58 + 3.8, h + 18, h + 1);
};

// ---------------------------------------------------------------------------
// Old Town

const TERRACOTTA = ["#d4734f", "#c9654a", "#dd8257"];

export function tileRoof(
  { k, rng }: Site,
  w: number,
  d: number,
  y: number,
  rise: number,
  wall: string,
  hang = 0.7,
) {
  const tone = TERRACOTTA[Math.floor(rng() * 3)],
    mid = -d / 2;
  k.sweep(
    "plaster",
    wall,
    [
      [0, y],
      [mid, y + rise],
      [-d, y],
    ],
    -w / 2 + 0.02,
    w / 2 - 0.02,
  );
  const drop = (hang * rise) / (d / 2);
  k.sweep(
    "tiles",
    tone,
    [
      [hang, y - drop],
      [hang, y - drop + 0.24],
      [mid, y + rise + 0.24],
      [mid, y + rise],
    ],
    -w / 2,
    w / 2,
  );
  k.sweep(
    "tiles",
    tone,
    [
      [mid, y + rise],
      [mid, y + rise + 0.24],
      [-d - hang, y - drop + 0.24],
      [-d - hang, y - drop],
    ],
    -w / 2,
    w / 2,
  );
  k.box("tiles", tone, 0, y + rise + 0.1, mid, w, 0.3, 0.45);
  for (let x = -w / 2 + 0.4; x < w / 2; x += 0.9)
    k.box("plaster", "#6a4038", x, y - 0.32, hang / 2, 0.16, 0.18, hang + 0.2);
}

export interface CasaOptions {
  floors: number;
  arcade?: boolean;
  shop: Shop;
  neighbor?: Shop;
  roof?: "tile" | "parapet";
}
/** Spanish-colonial townhouse with an optional walk-through loggia. */
export const casa =
  (o: CasaOptions): Builder =>
  (site, lot, look) => {
    const { k, rng } = site,
      { w, d } = lot,
      h = 4.4,
      fh = 3.5,
      top = h + o.floors * fh;
    const body = outline(-w / 2, w / 2, -d, 0, lot);
    if (o.arcade) {
      const bays = Math.max(2, Math.round(w / 3.3)),
        bw = w / bays,
        deep = 2.6;
      for (let i = 0; i < bays; i++) {
        const x = -w / 2 + (i + 0.5) * bw;
        k.arch(look.wall, x, 0, 0, bw, h, bw * 0.72, 2.2, 0.55);
        k.shop(i === bays >> 1 ? "doors" : o.shop.kind, x, 0.1, -deep, bw, h - 0.8);
        k.box("glow", "#ffd58f", x, 3.1, -1.5, 0.28, 0.42, 0.28);
      }
      k.box("plaster", "#8f5f52", 0, h - 0.3, -deep / 2 - 0.2, w, 0.2, deep, "t");
      k.floor("paving", "#d99577", 0, 0.03, -deep / 2, w, deep);
      for (const s of [-1, 1])
        k.at((s * w) / 2, 0, -deep / 2, (-s * Math.PI) / 2, () =>
          k.panel("plaster", look.wall, 0, 0, 0.02, deep, h),
        );
      walk(k, body, (edge, width) => {
        if (edge !== "street") k.panel("plaster", look.wall, 0, 0, 0, width, h);
      });
      for (const [s, edge] of [
        [-1, lot.left],
        [1, lot.right],
      ] as const)
        if (edge === "street")
          k.at((s * w) / 2, 0, -d / 2 - deep / 2, (s * Math.PI) / 2, () =>
            arcade(site, d - deep, h, look, [o.neighbor ?? o.shop]),
          );
      k.box("plaster", look.accent, 0, 3.72, 0.06, Math.min(w * 0.72, 7), 0.62, 0.1, "b");
      k.fit(o.shop.name, 0, 3.74, 0.13, Math.min(w * 0.66, 6.4), 0.58, "#fff0cb");
    } else groundFloor(site, body, h, look, o.neighbor ? [o.shop, o.neighbor] : [o.shop]);
    shell(site, body, h, o.floors, fh, {
      bay: 3.1,
      pier: 1.65,
      pierOut: 0,
      solid: 0.3,
      window: "french",
      wall: look.wall,
      band: look.wall,
      trim: look.trim,
      lit: 0.3,
    });
    band(k, body, look.trim, h - 0.02, 0.2, 0.22);
    // Shutters and wrought-iron balconies belong to the openings, not the wall.
    const bays = Math.max(1, Math.round(w / 3.1)),
      bw = w / bays;
    for (let f = 0; f < o.floors; f++)
      for (let b = 0; b < bays; b++) {
        const x = -w / 2 + (b + 0.5) * bw,
          y = h + f * fh + fh * 0.3,
          ow = bw - 1.65;
        for (const s of [-1, 1])
          k.box("plaster", look.accent, x + s * (ow / 2 + 0.36), y, 0.07, 0.66, fh * 0.64, 0.1, "b");
        if ((b + f) % 2 === 0) {
          k.box("plaster", look.trim, x, y - 0.24, 0.5, ow + 1.2, 0.16, 1.05);
          k.box("metal", INK, x, y + 0.75, 0.98, ow + 1.2, 0.06, 0.06);
          for (let i = 0; i <= 8; i++)
            k.box("metal", INK, x - (ow + 1.1) / 2 + (i * (ow + 1.1)) / 8, y - 0.1, 0.98, 0.04, 0.85, 0.04);
          if (rng() < 0.65)
            for (let i = -1; i <= 1; i++)
              k.bush(["#ef5f85", "#f7a35c", "#4d925d"][i + 1], x + i * 0.5, y + 0.2, 0.9, 0.32, 0.28, 0.26);
        } else {
          k.box("plaster", "#a65f4b", x, y - 0.2, 0.2, ow + 0.3, 0.24, 0.3);
          k.bush("#4d925d", x, y + 0.14, 0.22, ow / 2, 0.2, 0.2);
        }
      }
    if (o.roof === "parapet") {
      parapet(k, body, top, 0.7, look.wall, look.trim);
      cap(k, body, top + 0.05);
      k.extrude(
        "plaster",
        look.wall,
        [
          [-w * 0.3, top + 0.7],
          [w * 0.3, top + 0.7],
          [w * 0.2, top + 1.7],
          [0, top + 2.3],
          [-w * 0.2, top + 1.7],
        ],
        -0.4,
        0,
      );
    } else tileRoof(site, w, d, top, Math.min(2.8, d * 0.2), look.wall);
    site.solid(-w / 2, w / 2, -d, 0, top + (o.roof === "parapet" ? 1 : 2.6));
  };

/** Mission church with twin shoulders and an open bell stage. */
export const mission: Builder = (site, lot, look) => {
  const { k, rng } = site,
    { w, d } = lot,
    nave = w - 6.6,
    h = 9;
  k.at(3.3, 0, 0, 0, () => {
    k.box("plaster", look.wall, 0, 0, -d / 2 - 0.3, nave, h, d - 0.6, "dt");
    k.extrude(
      "plaster",
      look.wall,
      [
        [-nave / 2, h],
        [nave / 2, h],
        [nave / 2, h + 1.2],
        [nave * 0.16, h + 4.2],
        [0, h + 5],
        [-nave * 0.16, h + 4.2],
        [-nave / 2, h + 1.2],
      ],
      -0.7,
      0,
    );
    k.extrude(
      "tiles",
      TERRACOTTA[1],
      [
        [-nave / 2 - 0.5, h],
        [nave / 2 + 0.5, h],
        [0, h + 3.4],
      ],
      -d,
      -0.7,
    );
    k.arch(look.trim, 0, 0, 0.35, 4.6, 5.6, 2.8, 2.9, 0.5);
    k.shop("doors", 0, 0, 0.02, 2.9, 3.2);
    k.panel("room", "#ffd59a", 0, 3.2, 0.02, 2.9, 1.2, [0.66, 0.9, 0.7, 0.93]);
    k.at(0, 8, 0.02, 0, () => {
      // Rose window.
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6,
          b = ((i + 1) * Math.PI) / 6;
        k.poly("glow", ["#ff8f6a", "#ffd27c", "#59c8c0"][i % 3], [
          [0, 0, 0],
          [Math.cos(a) * 1.3, Math.sin(a) * 1.3, 0],
          [Math.cos(b) * 1.3, Math.sin(b) * 1.3, 0],
        ]);
        k.beam(
          "plaster",
          look.trim,
          [Math.cos(a) * 1.4, Math.sin(a) * 1.4, 0.05],
          [Math.cos(b) * 1.4, Math.sin(b) * 1.4, 0.05],
          0.26,
        );
      }
    });
    for (const s of [-1, 1])
      for (let i = 0; i < 4; i++)
        k.at((s * nave) / 2, 0, -3 - (i * (d - 5)) / 4, (s * Math.PI) / 2, () => {
          k.box("plaster", look.trim, 0, 3, 0, 1.5, 3.6, 0.16, "b");
          k.window("french", rng() < 0.6, rng, 0, 3.15, 0.1, 1.15, 3.3);
        });
  });
  // The garden front faces its own street with a blind arcade and buttresses.
  k.at(0, 0, -d, Math.PI, () => {
    const bays = 5,
      bw = w / bays;
    for (let i = 0; i < bays; i++) {
      const x = -w / 2 + (i + 0.5) * bw;
      k.arch(look.trim, x, 0, 0.75, bw, 4.4, bw * 0.7, 2.1, 0.55);
      k.panel("plaster", i % 2 ? "#e98f75" : "#f4c272", x, 0, 0.12, bw, 4.1);
      k.box("plaster", "#a65f4b", x, 0.45, 0.5, bw * 0.6, 0.14, 0.5);
      k.bush("#4d925d", x, 0.9, 0.35, 0.9, 0.5, 0.24);
      k.box("glow", "#ffd58f", x, 3, 0.3, 0.24, 0.36, 0.2);
    }
    k.sweep(
      "tiles",
      TERRACOTTA[1],
      [
        [1.2, 4.1],
        [1.2, 4.35],
        [0, 5.3],
        [0, 5.05],
      ],
      -w / 2,
      w / 2,
    );
    k.box("plaster", look.wall, 0, 0, -0.1, w, 5.2, 0.4, "b");
    for (const x of [-3.2, 0, 3.2]) {
      k.box("plaster", look.trim, x - 3.3, 5.9, 0.35, 1.5, 2.6, 0.14, "b");
      k.window("french", true, rng, x - 3.3, 6.05, 0.43, 1.1, 2.3);
    }
  });
  k.at(-w / 2 + 3.1, 0, -3.1, 0, () => {
    k.box("plaster", look.wall, 0, 0, 0, 6, 14, 6, "dt");
    for (const y of [5, 13.4]) k.box("plaster", look.trim, 0, y, 0, 6.6, 0.6, 6.6);
    for (let s = 0; s < 4; s++)
      k.at(0, 0, 0, (s * Math.PI) / 2, () => {
        k.arch(look.wall, 0, 14, 2.6, 5.2, 4.6, 2.5, 2.1, 0.7);
        k.box("plaster", look.trim, 0, 8, 2.98, 1.6, 3, 0.14, "b");
        k.window("sash", true, rng, 0, 8.2, 3.08, 1.2, 2.6);
      });
    k.lathe(
      "metal",
      "#e6b865",
      0,
      15.2,
      0,
      [
        [1, 0],
        [0.75, 0.5],
        [0.5, 1.3],
        [0, 1.5],
      ],
      12,
    );
    k.box("plaster", look.trim, 0, 18.6, 0, 6.2, 0.5, 6.2);
    k.lathe(
      "tiles",
      TERRACOTTA[0],
      0,
      19.1,
      0,
      [
        [3, 0],
        [2.4, 1.6],
        [0.5, 3.4],
        [0, 3.6],
      ],
      8,
    );
    k.box("metal", "#f3cd7a", 0, 22.6, 0, 0.14, 1.8, 0.14);
    k.box("metal", "#f3cd7a", 0, 23.5, 0, 0.9, 0.14, 0.14);
  });
  site.solid(-w / 2, w / 2, -d, 0, h + 3);
  site.solid(-w / 2, -w / 2 + 6.2, -6.2, 0, 22, h + 3);
};
