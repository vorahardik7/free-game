import * as THREE from "three";
import {
  glyphCell,
  shopCell,
  windowCell,
  type CityArt,
  type Finish,
  type ShopKind,
  type WindowKind,
} from "./facade-art";

type Vec = [number, number, number];
type Point = [number, number];
interface Bucket {
  finish: Finish;
  x: number;
  z: number;
  position: number[];
  normal: number[];
  uv: number[];
  color: number[];
  index: number[];
}

const CHUNK = 96;
const repeat: Partial<Record<Finish, number>> = { paving: 1 / 4, mosaic: 1 / 8, tiles: 1 / 2.4 };
const shadowless = new Set<Finish>(["glow", "letters", "paving", "mosaic", "water"]);

/**
 * Writes architecture straight into merged, vertex-colored buffers.
 *
 * All drawing happens in a local frame: +x runs along a facade, +y is up and +z
 * points at the street. `y` is always the underside of a piece, which keeps
 * floors stacked without half-height arithmetic.
 */
export class Masonry {
  private buckets = new Map<string, Bucket>();
  private colors = new Map<string, THREE.Color>();
  private blobs = [0, 1].map((detail) => new THREE.IcosahedronGeometry(1, detail).getAttribute("position"));
  private ox = 0;
  private oy = 0;
  private oz = 0;
  private yaw = 0;
  private cos = 1;
  private sin = 0;

  constructor(private art: CityArt) {}

  at(x: number, y: number, z: number, yaw: number, draw: () => void) {
    const { ox, oy, oz, yaw: turn, cos, sin } = this;
    this.ox = ox + x * cos + z * sin;
    this.oy = oy + y;
    this.oz = oz - x * sin + z * cos;
    this.yaw = turn + yaw;
    this.cos = Math.cos(this.yaw);
    this.sin = Math.sin(this.yaw);
    draw();
    Object.assign(this, { ox, oy, oz, yaw: turn, cos, sin });
  }

  world(x: number, z: number): Point {
    return [this.ox + x * this.cos + z * this.sin, this.oz - x * this.sin + z * this.cos];
  }
  get baseline() {
    return this.oy;
  }

  private paint(color: string) {
    let value = this.colors.get(color);
    if (!value) this.colors.set(color, (value = new THREE.Color(color)));
    return value;
  }

  /** A convex polygon, counter-clockwise when seen from outside. */
  poly(finish: Finish, color: string, points: Vec[], uvs?: Point[], normals?: Vec[]) {
    const [a, b, c] = points;
    const u: Vec = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      v: Vec = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let flat: Vec = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const length = Math.hypot(...flat);
    if (length < 1e-9) return;
    flat = [flat[0] / length, flat[1] / length, flat[2] / length];
    const [wx, wz] = this.world(a[0], a[2]);
    const cx = Math.floor(wx / CHUNK),
      cz = Math.floor(wz / CHUNK),
      key = `${finish}:${cx}:${cz}`;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = {
        finish,
        x: (cx + 0.5) * CHUNK,
        z: (cz + 0.5) * CHUNK,
        position: [],
        normal: [],
        uv: [],
        color: [],
        index: [],
      };
      this.buckets.set(key, bucket);
    }
    const base = bucket.position.length / 3;
    const { r, g, b: blue } = this.paint(color);
    const scale = repeat[finish] ?? 0;
    // Project repeating materials from world space, so joints line up between plots.
    const flatTop = Math.abs(flat[1]) > 0.999;
    const n: Point = [flat[0] * this.cos + flat[2] * this.sin, -flat[0] * this.sin + flat[2] * this.cos];
    const run = Math.hypot(n[0], n[1]) || 1;
    const tx = flatTop ? 1 : n[1] / run,
      tz = flatTop ? 0 : -n[0] / run;
    points.forEach((p, i) => {
      const [x, z] = this.world(p[0], p[2]);
      const y = p[1] + this.oy;
      bucket.position.push(x - bucket.x, y, z - bucket.z);
      const m = normals?.[i] ?? flat;
      bucket.normal.push(m[0] * this.cos + m[2] * this.sin, m[1], -m[0] * this.sin + m[2] * this.cos);
      bucket.color.push(r, g, blue);
      if (uvs) bucket.uv.push(uvs[i][0], uvs[i][1]);
      else if (!scale) bucket.uv.push(0, 0);
      else if (flatTop) bucket.uv.push(x * scale, -z * scale);
      else {
        const slope = Math.hypot(flat[0], flat[2]);
        bucket.uv.push((x * tx + z * tz) * scale, (slope > 0.2 ? y / slope : y) * scale);
      }
    });
    for (let i = 2; i < points.length; i++) bucket.index.push(base, base + i - 1, base + i);
  }

  /** Set `skip` to faces nobody can see: f(ront) b(ack) l(eft) r(ight) t(op) d(own). */
  box(
    finish: Finish,
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    skip = "",
  ) {
    const x0 = x - w / 2,
      x1 = x + w / 2,
      z0 = z - d / 2,
      z1 = z + d / 2,
      top = y + h;
    const face = (id: string, points: Vec[]) => {
      if (!skip.includes(id)) this.poly(finish, color, points);
    };
    face("f", [
      [x0, y, z1],
      [x1, y, z1],
      [x1, top, z1],
      [x0, top, z1],
    ]);
    face("r", [
      [x1, y, z1],
      [x1, y, z0],
      [x1, top, z0],
      [x1, top, z1],
    ]);
    face("b", [
      [x1, y, z0],
      [x0, y, z0],
      [x0, top, z0],
      [x1, top, z0],
    ]);
    face("l", [
      [x0, y, z0],
      [x0, y, z1],
      [x0, top, z1],
      [x0, top, z0],
    ]);
    face("t", [
      [x0, top, z1],
      [x1, top, z1],
      [x1, top, z0],
      [x0, top, z0],
    ]);
    if (y + this.oy > 1)
      face("d", [
        [x0, y, z0],
        [x1, y, z0],
        [x1, y, z1],
        [x0, y, z1],
      ]);
  }

  /** An upright panel facing the street. */
  panel(finish: Finish, color: string, x: number, y: number, z: number, w: number, h: number, uv?: number[]) {
    const x0 = x - w / 2,
      x1 = x + w / 2;
    this.poly(
      finish,
      color,
      [
        [x0, y, z],
        [x1, y, z],
        [x1, y + h, z],
        [x0, y + h, z],
      ],
      uv && [
        [uv[0], uv[1]],
        [uv[2], uv[1]],
        [uv[2], uv[3]],
        [uv[0], uv[3]],
      ],
    );
  }
  window(
    kind: WindowKind,
    lit: boolean,
    rng: () => number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    tint = "#ffffff",
  ) {
    this.panel(lit ? "room" : "window", tint, x, y, z, w, h, windowCell(kind, lit, rng));
  }
  shop(kind: ShopKind, x: number, y: number, z: number, w: number, h: number) {
    this.panel("shop", "#ffffff", x, y, z, w, h, shopCell(kind));
  }
  floor(finish: Finish, color: string, x: number, y: number, z: number, w: number, d: number) {
    this.poly(finish, color, [
      [x - w / 2, y, z + d / 2],
      [x + w / 2, y, z + d / 2],
      [x + w / 2, y, z - d / 2],
      [x - w / 2, y, z - d / 2],
    ]);
  }

  /** Extrude a convex x/y profile between two depths. Either winding works. */
  extrude(finish: Finish, color: string, profile: Point[], z0: number, z1: number) {
    const area = profile.reduce((sum, [x, y], i) => {
      const [u, v] = profile[(i + 1) % profile.length];
      return sum + x * v - u * y;
    }, 0);
    const shape = area < 0 ? [...profile].reverse() : profile;
    this.poly(
      finish,
      color,
      shape.map(([x, y]) => [x, y, z1]),
    );
    this.poly(finish, color, shape.map(([x, y]): Vec => [x, y, z0]).reverse());
    shape.forEach(([x, y], i) => {
      const [u, v] = shape[(i + 1) % shape.length];
      this.poly(finish, color, [
        [x, y, z0],
        [u, v, z0],
        [u, v, z1],
        [x, y, z1],
      ]);
    });
  }
  /** Extrude a convex z/y cross-section sideways, as used by awnings and roofs. */
  sweep(finish: Finish, color: string, shape: Point[], x0: number, x1: number) {
    this.at(0, 0, 0, -Math.PI / 2, () => this.extrude(finish, color, shape, -x1, -x0));
  }

  /** Revolve a radius/height profile. Segments shade smoothly around the axis. */
  lathe(
    finish: Finish,
    color: string,
    x: number,
    y: number,
    z: number,
    profile: Point[],
    sides = 12,
    start = 0,
    length = Math.PI * 2,
  ) {
    for (let j = 0; j + 1 < profile.length; j++) {
      const [r0, y0] = profile[j],
        [r1, y1] = profile[j + 1];
      const rise = y1 - y0,
        inset = r0 - r1,
        slant = Math.hypot(rise, inset) || 1;
      for (let i = 0; i < sides; i++) {
        const spot = (n: number, r: number, h: number): Vec => {
          const a = start + (length * n) / sides;
          return [x + Math.sin(a) * r, y + h, z + Math.cos(a) * r];
        };
        const lean = (n: number): Vec => {
          const a = start + (length * n) / sides;
          return [(Math.sin(a) * rise) / slant, inset / slant, (Math.cos(a) * rise) / slant];
        };
        const points = [spot(i, r0, y0), spot(i + 1, r0, y0), spot(i + 1, r1, y1), spot(i, r1, y1)],
          normals = [lean(i), lean(i + 1), lean(i + 1), lean(i)];
        if (r0 < 1e-4)
          this.poly(finish, color, [points[0], points[2], points[3]], undefined, [
            normals[0],
            normals[2],
            normals[3],
          ]);
        else if (r1 < 1e-4) this.poly(finish, color, points.slice(0, 3), undefined, normals.slice(0, 3));
        else this.poly(finish, color, points, undefined, normals);
      }
    }
  }
  drum(
    finish: Finish,
    color: string,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    sides = 12,
    top = r,
  ) {
    this.lathe(
      finish,
      color,
      x,
      y,
      z,
      [
        [r, 0],
        [top, h],
        [0, h],
      ],
      sides,
    );
  }
  dome(finish: Finish, color: string, x: number, y: number, z: number, r: number, h = r, sides = 16) {
    const profile = Array.from({ length: 7 }, (_, i): Point => [
      r * Math.cos((i * Math.PI) / 12),
      h * Math.sin((i * Math.PI) / 12),
    ]);
    profile[6][0] = 0;
    this.lathe(finish, color, x, y, z, profile, sides);
  }
  hip(finish: Finish, color: string, x: number, y: number, z: number, w: number, d: number, h: number) {
    const a = w / 2,
      b = d / 2,
      ridge = Math.max(0, (w - d) / 2),
      spine = Math.max(0, (d - w) / 2);
    const L: Vec = [x - ridge, y + h, z + spine],
      R: Vec = [x + ridge, y + h, z + spine],
      l: Vec = [x - ridge, y + h, z - spine],
      r: Vec = [x + ridge, y + h, z - spine];
    const trim = (points: Vec[]) =>
      points.filter(
        (p, i) => points.findIndex((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-5) === i,
      );
    this.poly(finish, color, trim([[x - a, y, z + b], [x + a, y, z + b], R, L]));
    this.poly(finish, color, trim([[x + a, y, z + b], [x + a, y, z - b], r, R]));
    this.poly(finish, color, trim([[x + a, y, z - b], [x - a, y, z - b], l, r]));
    this.poly(finish, color, trim([[x - a, y, z - b], [x - a, y, z + b], L, l]));
    this.poly("plaster", "#8b6a62", [
      [x - a, y, z - b],
      [x + a, y, z - b],
      [x + a, y, z + b],
      [x - a, y, z + b],
    ]);
  }

  /** A wall bay with a round-headed opening; the jambs give the wall real depth. */
  arch(
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    opening: number,
    spring: number,
    depth = 0.5,
  ) {
    const r = opening / 2,
      steps = 8,
      side = (w - opening) / 2;
    this.box("plaster", color, x - r - side / 2, y, z - depth / 2, side, h, depth, "b");
    this.box("plaster", color, x + r + side / 2, y, z - depth / 2, side, h, depth, "b");
    for (let i = 0; i < steps; i++) {
      const a = Math.PI - (i * Math.PI) / steps,
        b = Math.PI - ((i + 1) * Math.PI) / steps;
      const p: Point = [x + Math.cos(a) * r, y + spring + Math.sin(a) * r],
        q: Point = [x + Math.cos(b) * r, y + spring + Math.sin(b) * r];
      this.poly("plaster", color, [
        [p[0], p[1], z],
        [q[0], q[1], z],
        [q[0], y + h, z],
        [p[0], y + h, z],
      ]);
      this.poly("plaster", color, [
        [p[0], p[1], z - depth],
        [q[0], q[1], z - depth],
        [q[0], q[1], z],
        [p[0], p[1], z],
      ]);
    }
  }

  beam(finish: Finish, color: string, a: Vec, b: Vec, size: number) {
    const from = new THREE.Vector3(...a),
      to = new THREE.Vector3(...b);
    const axis = to.clone().sub(from).normalize();
    const side = new THREE.Vector3(0, 1, 0).cross(axis);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize().multiplyScalar(size / 2);
    const up = axis
      .clone()
      .cross(side)
      .normalize()
      .multiplyScalar(size / 2);
    const ring = [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ].map(([s, t]) => side.clone().multiplyScalar(s).addScaledVector(up, t));
    for (let i = 0; i < 4; i++) {
      const p = ring[i],
        q = ring[(i + 1) % 4];
      this.poly(finish, color, [
        from.clone().add(p).toArray(),
        from.clone().add(q).toArray(),
        to.clone().add(q).toArray(),
        to.clone().add(p).toArray(),
      ]);
    }
  }

  bush(color: string, x: number, y: number, z: number, rx: number, ry = rx, rz = rx) {
    // Flowers and planters only need twenty faces; canopies get eighty.
    const blob = this.blobs[rx > 0.6 ? 1 : 0];
    for (let i = 0; i < blob.count; i += 3)
      this.poly(
        "foliage",
        color,
        [0, 1, 2].map((n): Vec => [
          x + blob.getX(i + n) * rx,
          y + blob.getY(i + n) * ry,
          z + blob.getZ(i + n) * rz,
        ]),
      );
  }

  measure(text: string, size: number) {
    return [...text].reduce(
      (sum, letter) => sum + (this.art.advance[letter] ?? (letter === " " ? 0.28 : 0.5)) * size,
      0,
    );
  }
  /** Centered lettering. Vertical text reads downward from `y`. */
  text(text: string, x: number, y: number, z: number, size: number, color: string, vertical = false) {
    let pen = vertical ? y : x - this.measure(text, size) / 2;
    for (const letter of text) {
      const advance = (this.art.advance[letter] ?? (letter === " " ? 0.28 : 0.5)) * size;
      const uv = glyphCell(letter);
      if (vertical) {
        pen -= letter === " " ? size * 0.5 : size;
        if (uv) this.panel("letters", color, x, pen, z, size, size, uv);
      } else {
        if (uv) this.panel("letters", color, pen + advance / 2, y, z, size, size, uv);
        pen += advance;
      }
    }
  }
  /** Scale lettering down when a name is longer than its board. */
  fit(text: string, x: number, y: number, z: number, width: number, size: number, color: string) {
    const scale = Math.min(1, width / this.measure(text, size));
    this.text(text, x, y + (size * (1 - scale)) / 2, z, size * scale, color);
  }

  build() {
    const group = new THREE.Group();
    group.name = "Sunset City architecture";
    for (const b of this.buckets.values()) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(b.position, 3));
      geometry.setAttribute("normal", new THREE.Float32BufferAttribute(b.normal, 3));
      geometry.setAttribute("uv", new THREE.Float32BufferAttribute(b.uv, 2));
      geometry.setAttribute("color", new THREE.Float32BufferAttribute(b.color, 3));
      geometry.setIndex(b.index);
      geometry.computeBoundingSphere();
      const mesh = new THREE.Mesh(geometry, this.art.materials[b.finish]);
      mesh.name = b.finish;
      mesh.position.set(b.x, 0, b.z);
      mesh.castShadow = !shadowless.has(b.finish);
      mesh.receiveShadow = !["glow", "letters"].includes(b.finish);
      group.add(mesh);
    }
    this.buckets.clear();
    return group;
  }
}
