import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const PALETTE = {
  ivory: "#f6f1e7",
  coral: "#f25544",
  coralDeep: "#d93d30",
  navy: "#15253e",
  navyLight: "#21385c",
  carbon: "#222b38",
  chrome: "#d6e0ea",
  rubber: "#181d24",
  sidewall: "#2c3440",
  leather: "#c68b59",
  leatherDark: "#8f5f3a",
  glass: "#16304c",
  navRed: "#ff2a3c",
  navGreen: "#1cf07c",
  navWhite: "#f8fcff",
  landingWarm: "#fff4d2",
  avionicsCyan: "#4be3ff",
} as const;

interface FuselageControlStation {
  x: number;
  y: number;
  rx: number;
  ryTop: number;
  ryBottom: number;
  power: number;
}

interface WingStation {
  leX: number;
  chord: number;
  y: number;
  z: number;
  thickness: number;
  camber: number;
  roll: number;
  twist: number;
  uSpan: number;
}

interface FinStation {
  leX: number;
  chord: number;
  y: number;
  halfThick: number;
  vHeight: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function signedPow(v: number, p: number): number {
  return Math.sign(v) * Math.pow(Math.abs(v), p);
}

/** Smoothly sample a piecewise-defined station array using Catmull-Rom interpolation. */
function sampleStationCurve(
  controls: FuselageControlStation[],
  segments: number,
): FuselageControlStation[] {
  const n = controls.length;
  const result: FuselageControlStation[] = [];
  const catmull = (p0: number, p1: number, p2: number, p3: number, t: number) => {
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      0.5 *
      (2 * p1 +
        (-p0 + p2) * t +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
        (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
    );
  };

  for (let s = 0; s <= segments; s++) {
    const u = (s / segments) * (n - 1);
    const idx = Math.min(Math.floor(u), n - 2);
    const t = u - idx;
    const c0 = controls[Math.max(0, idx - 1)];
    const c1 = controls[idx];
    const c2 = controls[idx + 1];
    const c3 = controls[Math.min(n - 1, idx + 2)];
    result.push({
      x: catmull(c0.x, c1.x, c2.x, c3.x, t),
      y: catmull(c0.y, c1.y, c2.y, c3.y, t),
      rx: Math.max(0.02, catmull(c0.rx, c1.rx, c2.rx, c3.rx, t)),
      ryTop: Math.max(0.02, catmull(c0.ryTop, c1.ryTop, c2.ryTop, c3.ryTop, t)),
      ryBottom: Math.max(0.02, catmull(c0.ryBottom, c1.ryBottom, c2.ryBottom, c3.ryBottom, t)),
      power: clamp(catmull(c0.power, c1.power, c2.power, c3.power, t), 1.85, 2.55),
    });
  }
  return result;
}

/** Normalizes attributes and merges geometries cleanly into a single non-indexed BufferGeometry. */
function mergeParts(
  parts: THREE.BufferGeometry[],
  options: { keepUv?: boolean; keepColor?: boolean } = {},
): THREE.BufferGeometry {
  const { keepUv = false, keepColor = false } = options;
  const prepared: THREE.BufferGeometry[] = [];
  for (const src of parts) {
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (!g.getAttribute("normal")) {
      g.computeVertexNormals();
    }
    if (!keepUv && g.getAttribute("uv")) {
      g.deleteAttribute("uv");
    }
    if (keepUv && !g.getAttribute("uv")) {
      const count = g.getAttribute("position").count;
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (!keepColor && g.getAttribute("color")) {
      g.deleteAttribute("color");
    }
    if (keepColor && !g.getAttribute("color")) {
      const count = g.getAttribute("position").count;
      const arr = new Float32Array(count * 3);
      arr.fill(1);
      g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    }
    prepared.push(g);
    src.dispose();
  }
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) {
    throw new Error("Failed to merge aircraft geometry parts");
  }
  merged.computeBoundingSphere();
  return merged;
}

function paintGeometryVertexColor(geometry: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const count = geometry.getAttribute("position").count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Evaluates a smooth NACA-inspired closed airfoil profile for t in [0, 1].
 *  t: 0 -> 0.5 traverses upper surface TE (+1) to LE (0);
 *  t: 0.5 -> 1.0 traverses lower surface LE (0) back to TE (+1). */
function evalAirfoil(t: number, thicknessRatio: number, camber: number): [number, number] {
  const upper = t <= 0.5;
  const phase = upper ? 1 - t * 2 : (t - 0.5) * 2;
  // Cosine spacing clusters points smoothly around the rounded leading edge.
  const s = 0.5 * (1 - Math.cos(phase * Math.PI));
  const yt =
    5 *
    thicknessRatio *
    (0.2969 * Math.sqrt(Math.max(0, s)) -
      0.126 * s -
      0.3516 * s * s +
      0.2843 * s * s * s -
      0.1032 * s * s * s * s);
  const yc = camber * 4 * s * (1 - s);
  return [s, upper ? yc + yt : yc - yt];
}

/** Creates the tapered lofted fuselage with an integrated recessed cockpit tub and smooth end caps. */
function createFuselageGeometry(): THREE.BufferGeometry {
  const controls: FuselageControlStation[] = [
    { x: -2.74, y: 1.48, rx: 0.27, ryTop: 0.27, ryBottom: 0.27, power: 2.0 },
    { x: -2.6, y: 1.47, rx: 0.44, ryTop: 0.37, ryBottom: 0.38, power: 2.15 },
    { x: -2.3, y: 1.45, rx: 0.57, ryTop: 0.43, ryBottom: 0.46, power: 2.25 },
    { x: -1.85, y: 1.44, rx: 0.65, ryTop: 0.45, ryBottom: 0.49, power: 2.3 },
    { x: -1.38, y: 1.43, rx: 0.7, ryTop: 0.45, ryBottom: 0.5, power: 2.35 },
    { x: -0.9, y: 1.43, rx: 0.73, ryTop: 0.43, ryBottom: 0.5, power: 2.35 },
    { x: -0.38, y: 1.43, rx: 0.73, ryTop: 0.43, ryBottom: 0.49, power: 2.35 },
    { x: 0.16, y: 1.44, rx: 0.67, ryTop: 0.46, ryBottom: 0.47, power: 2.28 },
    { x: 0.72, y: 1.48, rx: 0.57, ryTop: 0.51, ryBottom: 0.43, power: 2.2 },
    { x: 1.32, y: 1.53, rx: 0.45, ryTop: 0.45, ryBottom: 0.37, power: 2.1 },
    { x: 1.92, y: 1.58, rx: 0.33, ryTop: 0.35, ryBottom: 0.29, power: 2.04 },
    { x: 2.48, y: 1.63, rx: 0.22, ryTop: 0.25, ryBottom: 0.21, power: 2.0 },
    { x: 2.94, y: 1.68, rx: 0.125, ryTop: 0.16, ryBottom: 0.135, power: 2.0 },
    { x: 3.18, y: 1.71, rx: 0.055, ryTop: 0.075, ryBottom: 0.065, power: 2.0 },
  ];

  const stations = sampleStationCurve(controls, 24);
  const ringSegs = 24;
  const xMin = stations[0].x;
  const xMax = stations[stations.length - 1].x;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    const u = (st.x - xMin) / (xMax - xMin);
    const exp = 2 / st.power;

    // Smooth cockpit opening recess between windshield base and rear turtledeck.
    const cabinX = smoothstep(-1.34, -1.06, st.x) * (1 - smoothstep(0.28, 0.64, st.x));

    for (let j = 0; j <= ringSegs; j++) {
      const v = j / ringSegs;
      const theta = v * Math.PI * 2;
      const ct = Math.cos(theta);
      const stSin = Math.sin(theta);

      const isTop = -ct > 0;
      const ry = isTop ? st.ryTop : st.ryBottom;
      let y = st.y + signedPow(-ct, exp) * ry;
      let z = signedPow(stSin, exp) * st.rx;

      if (cabinX > 0.001 && isTop) {
        // Recess upper crown smoothly inside the canopy footprint to reveal seats & cockpit.
        const topMask = smoothstep(0.42, 0.78, -ct);
        const depth = cabinX * topMask;
        y = THREE.MathUtils.lerp(y, 1.44, depth * 0.92);
        z *= 1 - depth * 0.14;
      }

      positions.push(st.x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = ringSegs + 1;
  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < ringSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, c, a, c, d);
    }
  }

  // Front firewall cap (-X facing)
  const frontCenterIdx = positions.length / 3;
  positions.push(stations[0].x, stations[0].y, 0);
  uvs.push(0, 0.5);
  for (let j = 0; j < ringSegs; j++) {
    indices.push(frontCenterIdx, j, j + 1);
  }

  // Rear tailcone cap (+X facing)
  const lastRingStart = (stations.length - 1) * stride;
  const rearCenterIdx = positions.length / 3;
  const last = stations[stations.length - 1];
  positions.push(last.x + 0.02, last.y, 0);
  uvs.push(1, 0.5);
  for (let j = 0; j < ringSegs; j++) {
    indices.push(rearCenterIdx, lastRingStart + j + 1, lastRingStart + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Creates a swept, tapered, cambered airfoil wing + blended upturned winglet for one side.
 *  side = 1 is port (+Z), side = -1 is starboard (-Z). */
function createAirfoilWingHalf(
  stations: WingStation[],
  side: 1 | -1,
  profileSegs = 22,
  mapFullSpanUv = true,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    const cosRoll = Math.cos(st.roll);
    const sinRoll = Math.sin(st.roll);
    const cosTwist = Math.cos(st.twist);
    const sinTwist = Math.sin(st.twist);
    // Map port (+Z) to u in [0.5 -> 0.0] and starboard (-Z) to u in [0.5 -> 1.0]
    // so the canvas upper-wing band reads left-to-right from the rear chase view.
    const u = mapFullSpanUv
      ? side === 1
        ? 0.5 - st.uSpan * 0.5
        : 0.5 + st.uSpan * 0.5
      : st.uSpan;

    for (let j = 0; j <= profileSegs; j++) {
      const t = j / profileSegs;
      const [s, ny] = evalAirfoil(t, st.thickness, st.camber);
      const localX = (s - 0.25) * st.chord;
      const localY = ny * st.chord;

      // Apply slight geometric washout twist around quarter-chord.
      const rx = localX * cosTwist + localY * sinTwist;
      const ry = -localX * sinTwist + localY * cosTwist;

      const x = st.leX + 0.25 * st.chord + rx;
      // Rotate profile normal upward/inward smoothly into the blended upturned winglet.
      const y = st.y + ry * cosRoll;
      const z = side * (st.z - ry * sinRoll);

      positions.push(x, y, z);
      uvs.push(u, t);
    }
  }

  const stride = profileSegs + 1;
  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < profileSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      if (side === 1) {
        indices.push(a, d, c, a, c, b);
      } else {
        indices.push(a, b, c, a, c, d);
      }
    }
  }

  // Cap the wingtip cleanly.
  const tipStart = (stations.length - 1) * stride;
  const tip = stations[stations.length - 1];
  const tipCenterIdx = positions.length / 3;
  const tipU = mapFullSpanUv ? (side === 1 ? 0 : 1) : 1;
  positions.push(tip.leX + tip.chord * 0.45, tip.y, side * tip.z);
  uvs.push(tipU, 0.25);

  for (let j = 0; j < profileSegs; j++) {
    if (side === 1) {
      indices.push(tipCenterIdx, tipStart + j, tipStart + j + 1);
    } else {
      indices.push(tipCenterIdx, tipStart + j + 1, tipStart + j);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Creates the swept vertical stabilizer, dorsal fin fillet, and rudder airfoil loft. */
function createVerticalFinGeometry(): THREE.BufferGeometry {
  const stations: FinStation[] = [
    { leX: 1.24, chord: 1.92, y: 1.74, halfThick: 0.085, vHeight: 0.0 },
    { leX: 1.76, chord: 1.46, y: 1.98, halfThick: 0.082, vHeight: 0.14 },
    { leX: 2.08, chord: 1.22, y: 2.28, halfThick: 0.072, vHeight: 0.32 },
    { leX: 2.42, chord: 0.96, y: 2.74, halfThick: 0.058, vHeight: 0.59 },
    { leX: 2.72, chord: 0.72, y: 3.18, halfThick: 0.044, vHeight: 0.85 },
    { leX: 2.86, chord: 0.56, y: 3.36, halfThick: 0.032, vHeight: 0.95 },
    { leX: 2.95, chord: 0.42, y: 3.44, halfThick: 0.016, vHeight: 1.0 },
  ];

  const profileSegs = 20;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    for (let j = 0; j <= profileSegs; j++) {
      const t = j / profileSegs;
      const [s, ny] = evalAirfoil(t, (st.halfThick * 2) / st.chord, 0);
      const x = st.leX + s * st.chord;
      const z = ny * st.chord;
      positions.push(x, st.y, z);
      uvs.push(s, st.vHeight);
    }
  }

  const stride = profileSegs + 1;
  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < profileSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, c, a, c, d);
    }
  }

  // Cap top of fin.
  const topStart = (stations.length - 1) * stride;
  const top = stations[stations.length - 1];
  const topCenter = positions.length / 3;
  positions.push(top.leX + top.chord * 0.48, top.y + 0.015, 0);
  uvs.push(0.5, 1);
  for (let j = 0; j < profileSegs; j++) {
    indices.push(topCenter, topStart + j + 1, topStart + j);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const CANOPY_CONTROLS = [
  { x: -1.46, yBase: 1.84, rx: 0.34, h: 0.03 },
  { x: -1.24, yBase: 1.83, rx: 0.56, h: 0.34 },
  { x: -0.92, yBase: 1.81, rx: 0.65, h: 0.57 },
  { x: -0.48, yBase: 1.8, rx: 0.66, h: 0.65 },
  { x: 0.04, yBase: 1.82, rx: 0.61, h: 0.56 },
  { x: 0.52, yBase: 1.87, rx: 0.48, h: 0.34 },
  { x: 0.94, yBase: 1.93, rx: 0.3, h: 0.11 },
  { x: 1.14, yBase: 1.94, rx: 0.14, h: 0.015 },
];

/** Evaluates a point on the sculpted bubble canopy surface for longitudinal u in [0,1] and arc v in [0,1]. */
function sampleCanopyPoint(u: number, v: number, outwardOffset = 0): THREE.Vector3 {
  const scaled = clamp(u, 0, 1) * (CANOPY_CONTROLS.length - 1);
  const i = Math.min(Math.floor(scaled), CANOPY_CONTROLS.length - 2);
  const t = scaled - i;
  const s = t * t * (3 - 2 * t);
  const a = CANOPY_CONTROLS[i];
  const b = CANOPY_CONTROLS[i + 1];

  const x = THREE.MathUtils.lerp(a.x, b.x, t);
  const yBase = THREE.MathUtils.lerp(a.yBase, b.yBase, s);
  const rx = THREE.MathUtils.lerp(a.rx, b.rx, s) + outwardOffset;
  const h = THREE.MathUtils.lerp(a.h, b.h, s) + outwardOffset;

  // Sweep from port sill (+Z, theta = PI/2 - 0.06) over crown (PI) to starboard sill (3*PI/2 + 0.06).
  const theta = Math.PI * 0.5 - 0.06 + v * (Math.PI + 0.12);
  const up = Math.max(-0.08, -Math.cos(theta));
  const side = Math.sin(theta);
  const y = yBase + (up >= 0 ? Math.pow(up, 0.88) : up) * h;
  const z = signedPow(side, 0.92) * rx;
  return new THREE.Vector3(x, y, z);
}

/** Creates the smooth sculpted bubble canopy dome seated into the cabin sill. */
function createCanopyGlassGeometry(): THREE.BufferGeometry {
  const lenSegs = 16;
  const arcSegs = 14;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= lenSegs; i++) {
    const u = i / lenSegs;
    for (let j = 0; j <= arcSegs; j++) {
      const v = j / arcSegs;
      const p = sampleCanopyPoint(u, v);
      positions.push(p.x, p.y, p.z);
      uvs.push(u, v);
    }
  }

  const stride = arcSegs + 1;
  for (let i = 0; i < lenSegs; i++) {
    for (let j = 0; j < arcSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Creates a streamlined aerodynamic strut leg lofted smoothly between 3D waypoints. */
function createStreamlinedStrutGeometry(
  waypoints: THREE.Vector3[],
  chord: number,
  thickness: number,
  lengthSegs = 10,
  radialSegs = 10,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(waypoints);
  const positions: number[] = [];
  const indices: number[] = [];
  const xAxis = new THREE.Vector3(1, 0, 0);

  for (let i = 0; i <= lengthSegs; i++) {
    const u = i / lengthSegs;
    const center = curve.getPoint(u);
    const tangent = curve.getTangent(u).normalize();
    // Keep strut chord aligned fore-aft along X; thickness orthogonal to tangent and X.
    const sideDir = new THREE.Vector3().crossVectors(tangent, xAxis).normalize();
    const foreDir = new THREE.Vector3().crossVectors(sideDir, tangent).normalize();
    const taper = 1 - u * 0.22;

    for (let j = 0; j <= radialSegs; j++) {
      const theta = (j / radialSegs) * Math.PI * 2;
      const cx = Math.cos(theta) * chord * 0.5 * taper;
      const cz = Math.sin(theta) * thickness * 0.5 * taper;
      const px = center.x + foreDir.x * cx + sideDir.x * cz;
      const py = center.y + foreDir.y * cx + sideDir.y * cz;
      const pz = center.z + foreDir.z * cx + sideDir.z * cz;
      positions.push(px, py, pz);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < lengthSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, d, c, a, c, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Creates an aerodynamic teardrop fairing (wheel pants, wing root fillets, flap track pods). */
function createTeardropGeometry(
  length: number,
  maxWidth: number,
  maxHeight: number,
  segments = 16,
  radial = 14,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const x = (u - 0.34) * length;
    // Blunt nose peaking at u=0.32, tapering smoothly to an aerodynamic point at u=1.
    const profile =
      u < 0.32
        ? Math.pow(Math.sin((u / 0.32) * Math.PI * 0.5), 0.72)
        : Math.pow(1 - (u - 0.32) / 0.68, 0.85);
    const rx = Math.max(0.004, profile * maxWidth * 0.5);
    const ry = Math.max(0.004, profile * maxHeight * 0.5);

    for (let j = 0; j <= radial; j++) {
      const theta = (j / radial) * Math.PI * 2;
      const y = -Math.cos(theta) * ry;
      const z = Math.sin(theta) * rx;
      positions.push(x, y, z);
    }
  }

  const stride = radial + 1;
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, c, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Creates a rounded-profile aircraft tire whose axle runs along local Z and radius equals R. */
function createTireGeometry(radius: number, width: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const innerR = radius * 0.48;
  const halfW = width * 0.5;
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const a = -Math.PI * 0.5 + (i / steps) * Math.PI;
    const r = innerR + (radius - innerR) * Math.pow(Math.cos(a), 0.58);
    const y = Math.sin(a) * halfW;
    pts.push(new THREE.Vector2(r, y));
  }
  const geo = new THREE.LatheGeometry(pts, 20);
  geo.rotateX(Math.PI / 2);
  return geo;
}

/** Creates a 3-blade twisted scimitar-style composite propeller geometry with painted warning tips. */
function createPropellerBladesGeometry(): THREE.BufferGeometry {
  const stations = [
    { r: 0.14, chord: 0.08, thick: 0.62, twist: 0.78, sweep: 0.0 },
    { r: 0.25, chord: 0.145, thick: 0.28, twist: 0.64, sweep: -0.01 },
    { r: 0.44, chord: 0.185, thick: 0.15, twist: 0.46, sweep: -0.025 },
    { r: 0.66, chord: 0.17, thick: 0.11, twist: 0.33, sweep: -0.02 },
    { r: 0.82, chord: 0.135, thick: 0.09, twist: 0.25, sweep: 0.005 },
    { r: 0.91, chord: 0.085, thick: 0.08, twist: 0.21, sweep: 0.028 },
    { r: 0.94, chord: 0.038, thick: 0.08, twist: 0.2, sweep: 0.04 },
  ];

  const profSegs = 14;
  const blades: THREE.BufferGeometry[] = [];
  const colRoot = new THREE.Color("#455164");
  const colCarbon = new THREE.Color(PALETTE.carbon);
  const colIvory = new THREE.Color(PALETTE.ivory);
  const colCoral = new THREE.Color(PALETTE.coral);

  const buildBlade = (): THREE.BufferGeometry => {
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i < stations.length; i++) {
      const st = stations[i];
      const cosB = Math.cos(st.twist);
      const sinB = Math.sin(st.twist);
      const col =
        st.r < 0.22 ? colRoot : st.r < 0.78 ? colCarbon : st.r < 0.85 ? colIvory : colCoral;

      for (let j = 0; j <= profSegs; j++) {
        const t = j / profSegs;
        const [s, ny] = evalAirfoil(t, st.thick, 0.02);
        // Chord runs from LE (-Z) to TE (+Z); camber faces forward (-X).
        const localZ = (s - 0.35) * st.chord + st.sweep;
        const localX = -ny * st.chord;

        const x = localX * cosB - localZ * sinB;
        const z = localX * sinB + localZ * cosB;
        positions.push(x, st.r, z);
        colors.push(col.r, col.g, col.b);
      }
    }

    const stride = profSegs + 1;
    for (let i = 0; i < stations.length - 1; i++) {
      for (let j = 0; j < profSegs; j++) {
        const a = i * stride + j;
        const b = (i + 1) * stride + j;
        const c = (i + 1) * stride + (j + 1);
        const d = i * stride + (j + 1);
        indices.push(a, b, c, a, c, d);
      }
    }

    const tipStart = (stations.length - 1) * stride;
    const tip = stations[stations.length - 1];
    const tipCenter = positions.length / 3;
    positions.push(0, tip.r + 0.008, tip.sweep);
    colors.push(colCoral.r, colCoral.g, colCoral.b);
    for (let j = 0; j < profSegs; j++) {
      indices.push(tipCenter, tipStart + j + 1, tipStart + j);
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  };

  for (let b = 0; b < 3; b++) {
    const blade = buildBlade();
    blade.rotateX((b * Math.PI * 2) / 3);
    blade.translate(-0.14, 0, 0);
    blades.push(blade);
  }

  // Brushed aluminum spinner backing plate & collar flush against cowling nose.
  const collar = new THREE.CylinderGeometry(0.282, 0.282, 0.045, 24);
  collar.rotateZ(Math.PI / 2);
  collar.translate(-0.015, 0, 0);
  paintGeometryVertexColor(collar, PALETTE.chrome);
  blades.push(collar);

  return mergeParts(blades, { keepColor: true });
}

/** Builds a smooth ogive nose spinner cone oriented along -X (tip at x = -0.60, base at x = 0). */
function createSpinnerGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const length = 0.6;
  const baseR = 0.278;
  const segs = 12;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const y = t * length;
    // Smooth tangent ogive nose profile.
    const r = t === 1 ? 0.002 : baseR * Math.pow(1 - t * t, 0.62);
    pts.push(new THREE.Vector2(r, y));
  }
  const geo = new THREE.LatheGeometry(pts, 20);
  geo.rotateZ(Math.PI / 2);
  return geo;
}

/** Procedural coral/ivory/navy fuselage livery texture with side registration & panel accents. */
function createFuselageTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const W = 1024;
  const H = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Warm pearl ivory base
  ctx.fillStyle = PALETTE.ivory;
  ctx.fillRect(0, 0, W, H);

  // Subtle composite gloss shading gradient across upper crown
  const crownGrad = ctx.createLinearGradient(0, 0, 0, H);
  crownGrad.addColorStop(0.0, "#eae3d5");
  crownGrad.addColorStop(0.5, "#fbf8f2");
  crownGrad.addColorStop(1.0, "#eae3d5");
  ctx.fillStyle = crownGrad;
  ctx.fillRect(0, 0, W, H);

  // Helper to paint mirrored flank stripes cleanly on both port (v≈0.25 -> y≈0.75H)
  // and starboard (v≈0.75 -> y≈0.25H), anchored to belly seams (y=H and y=0).
  const drawBellyAndStripes = (mirror: boolean) => {
    ctx.save();
    if (mirror) {
      ctx.translate(0, H);
      ctx.scale(1, -1);
    }

    // Deep aviation navy sculpted belly sweeping upward toward the tailcone.
    ctx.fillStyle = PALETTE.navy;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, H * 0.25);
    ctx.bezierCurveTo(W * 0.78, H * 0.23, W * 0.56, H * 0.16, W * 0.34, H * 0.15);
    ctx.bezierCurveTo(W * 0.18, H * 0.145, W * 0.08, H * 0.17, 0, H * 0.2);
    ctx.closePath();
    ctx.fill();

    // Crisp ivory pinhole separation stripe
    ctx.fillStyle = PALETTE.ivory;
    ctx.beginPath();
    ctx.moveTo(0, H * 0.2);
    ctx.bezierCurveTo(W * 0.12, H * 0.165, W * 0.38, H * 0.155, W * 0.62, H * 0.195);
    ctx.bezierCurveTo(W * 0.78, H * 0.225, W * 0.9, H * 0.26, W, H * 0.275);
    ctx.lineTo(W, H * 0.295);
    ctx.bezierCurveTo(W * 0.88, H * 0.28, W * 0.76, H * 0.245, W * 0.6, H * 0.215);
    ctx.bezierCurveTo(W * 0.38, H * 0.175, W * 0.12, H * 0.185, 0, H * 0.218);
    ctx.closePath();
    ctx.fill();

    // Striking coral racing swoosh flaring cleanly from nose cheek up into the empennage!
    ctx.fillStyle = PALETTE.coral;
    ctx.beginPath();
    ctx.moveTo(0, H * 0.215);
    ctx.bezierCurveTo(W * 0.14, H * 0.185, W * 0.38, H * 0.178, W * 0.62, H * 0.225);
    ctx.bezierCurveTo(W * 0.79, H * 0.26, W * 0.91, H * 0.33, W, H * 0.39);
    ctx.lineTo(W, H * 0.455);
    ctx.bezierCurveTo(W * 0.89, H * 0.4, W * 0.76, H * 0.325, W * 0.58, H * 0.275);
    ctx.bezierCurveTo(W * 0.36, H * 0.22, W * 0.15, H * 0.228, 0, H * 0.272);
    ctx.closePath();
    ctx.fill();

    // Thin navy speed accent pin-stripe floating just above the coral swoosh
    ctx.strokeStyle = PALETTE.navy;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(W * 0.04, H * 0.284);
    ctx.bezierCurveTo(W * 0.26, H * 0.242, W * 0.58, H * 0.278, W * 0.97, H * 0.468);
    ctx.stroke();

    // Cowling cooling gills & subtle fuselage panel seams
    ctx.strokeStyle = "rgba(21, 37, 62, 0.22)";
    ctx.lineWidth = 2.5;
    for (const px of [0.22, 0.48, 0.71, 0.86]) {
      ctx.beginPath();
      ctx.moveTo(W * px, H * 0.08);
      ctx.lineTo(W * px, H * 0.5);
      ctx.stroke();
    }

    // Subtle dark cowling exhaust vent louver near nose
    ctx.fillStyle = "rgba(21, 37, 62, 0.55)";
    for (let k = 0; k < 3; k++) {
      ctx.fillRect(W * (0.145 + k * 0.016), H * 0.175, W * 0.008, H * 0.045);
    }

    ctx.restore();
  };

  // Port side (lower half of canvas) and Starboard side (upper half of canvas)
  drawBellyAndStripes(true);
  drawBellyAndStripes(false);

  // Dorsal spine racing stripe running cleanly down the top centerline (y = 0.5 * H)
  // visible right down the middle in rear chase view!
  ctx.fillStyle = PALETTE.navy;
  ctx.fillRect(W * 0.0, H * 0.486, W * 0.22, H * 0.028);
  ctx.fillStyle = PALETTE.coral;
  ctx.fillRect(W * 0.62, H * 0.491, W * 0.38, H * 0.018);

  // Crisp civil registration "N24SC" on both rear fuselage flanks (centered in the clean ivory band).
  // Port side (+Z): u increases left-to-right, +Y is canvas UP.
  ctx.save();
  ctx.translate(W * 0.69, H * 0.60);
  ctx.transform(1, 0, -0.16, 1, 0, 0);
  ctx.fillStyle = PALETTE.navy;
  ctx.font = "900 40px Arial, Helvetica, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("N24SC", 0, 0);
  ctx.restore();

  // Starboard side (-Z): rotate 180 deg so text reads left-to-right and upright from starboard.
  ctx.save();
  ctx.translate(W * 0.69, H * 0.40);
  ctx.rotate(Math.PI);
  ctx.transform(1, 0, -0.16, 1, 0, 0);
  ctx.fillStyle = PALETTE.navy;
  ctx.font = "900 40px Arial, Helvetica, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("N24SC", 0, 0);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Procedural coral/ivory/navy wing texture with bold rear-chase-visible registration & control seams. */
function createWingTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const W = 1024;
  const H = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Base pearl ivory across upper and lower skins
  ctx.fillStyle = PALETTE.ivory;
  ctx.fillRect(0, 0, W, H);

  // Slightly cooler underside shading (upper half of canvas: v in [0.5, 1.0])
  ctx.fillStyle = "#e8e3da";
  ctx.fillRect(0, 0, W, H * 0.5);

  // Navy leading-edge cuff centered at v = 0.5 (y = 0.5 * H)
  ctx.fillStyle = PALETTE.navy;
  ctx.fillRect(0, H * 0.455, W, H * 0.095);

  // Paint symmetric coral & navy tip graphics onto both upper (y: 0.5H..H) and lower (y: 0..0.5H)
  const drawWingGraphics = (yTop: number, bandH: number, isUpper: boolean) => {
    const drawSide = (isStarboard: boolean) => {
      ctx.save();
      if (isStarboard) {
        ctx.translate(W, 0);
        ctx.scale(-1, 1);
      }
      // Left side of canvas (x: 0..0.5W) represents tip (0) to root (0.5W).
      // Vivid coral winglet & outboard wingtip sweep!
      ctx.fillStyle = PALETTE.coral;
      ctx.beginPath();
      ctx.moveTo(0, yTop);
      ctx.lineTo(W * 0.14, yTop);
      ctx.lineTo(W * 0.185, yTop + bandH);
      ctx.lineTo(0, yTop + bandH);
      ctx.closePath();
      ctx.fill();

      // Dynamic navy diagonal chevron inboard of coral tip
      ctx.fillStyle = PALETTE.navy;
      ctx.beginPath();
      ctx.moveTo(W * 0.155, yTop);
      ctx.lineTo(W * 0.195, yTop);
      ctx.lineTo(W * 0.24, yTop + bandH);
      ctx.lineTo(W * 0.2, yTop + bandH);
      ctx.closePath();
      ctx.fill();

      // Thin coral racing accent stripe running spanwise near leading edge
      ctx.fillStyle = PALETTE.coral;
      const stripeY = isUpper ? yTop + bandH * 0.1 : yTop + bandH * 0.84;
      ctx.fillRect(W * 0.16, stripeY, W * 0.29, bandH * 0.055);

      if (isUpper) {
        // Dark anti-slip wing walk pad near cockpit root
        ctx.fillStyle = "rgba(21, 37, 62, 0.86)";
        ctx.fillRect(W * 0.37, yTop + bandH * 0.28, W * 0.085, bandH * 0.46);
        ctx.strokeStyle = PALETTE.coral;
        ctx.lineWidth = 3;
        ctx.strokeRect(W * 0.37, yTop + bandH * 0.28, W * 0.085, bandH * 0.46);

        // Fuel filler cap ring
        ctx.beginPath();
        ctx.arc(W * 0.28, yTop + bandH * 0.34, 8, 0, Math.PI * 2);
        ctx.fillStyle = PALETTE.chrome;
        ctx.fill();
        ctx.strokeStyle = PALETTE.coral;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      // Crisp flap & aileron hinge seams (near trailing edge)
      const hingeY = isUpper ? yTop + bandH * 0.74 : yTop + bandH * 0.26;
      ctx.strokeStyle = "rgba(21, 37, 62, 0.55)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(W * 0.095, hingeY);
      ctx.lineTo(W * 0.44, hingeY);
      ctx.stroke();

      // Separation cut between flap and aileron + end cuts
      ctx.lineWidth = 3.5;
      for (const cutX of [0.095, 0.255, 0.44]) {
        ctx.beginPath();
        ctx.moveTo(W * cutX, hingeY);
        ctx.lineTo(W * cutX, isUpper ? yTop + bandH : yTop);
        ctx.stroke();
      }

      // Subtle wing rib panel seams
      ctx.strokeStyle = "rgba(21, 37, 62, 0.15)";
      ctx.lineWidth = 2;
      for (const ribX of [0.255, 0.33, 0.41]) {
        ctx.beginPath();
        ctx.moveTo(W * ribX, yTop);
        ctx.lineTo(W * ribX, yTop + bandH);
        ctx.stroke();
      }

      ctx.restore();
    };

    drawSide(false);
    drawSide(true);
  };

  drawWingGraphics(H * 0.5, H * 0.5, true);
  drawWingGraphics(0, H * 0.5, false);

  // Large high-contrast registration "N24SC" across upper port wing (clearly legible from rear chase!).
  ctx.save();
  ctx.translate(W * 0.298, H * 0.725);
  ctx.fillStyle = PALETTE.navy;
  ctx.font = "900 44px Arial, Helvetica, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("N24SC", 0, 0);
  ctx.restore();

  // Matching sunburst racing chevron emblem on upper starboard wing.
  ctx.save();
  ctx.translate(W * 0.702, H * 0.725);
  ctx.fillStyle = PALETTE.coral;
  ctx.beginPath();
  ctx.moveTo(-42, 20);
  ctx.lineTo(24, -22);
  ctx.lineTo(48, -22);
  ctx.lineTo(-18, 20);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PALETTE.navy;
  ctx.beginPath();
  ctx.moveTo(-12, 20);
  ctx.lineTo(54, -22);
  ctx.lineTo(68, -22);
  ctx.lineTo(2, 20);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Procedural striking coral/ivory/navy vertical tail fin livery texture. */
function createTailFinTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const W = 512;
  const H = 512;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Ivory base
  ctx.fillStyle = PALETTE.ivory;
  ctx.fillRect(0, 0, W, H);

  // Deep navy sweeping base slash climbing the leading edge
  ctx.fillStyle = PALETTE.navy;
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(W * 0.72, H);
  ctx.bezierCurveTo(W * 0.45, H * 0.62, W * 0.34, H * 0.32, W * 0.16, 0);
  ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.fill();

  // Striking coral sweeping crest rising dramatically across the upper fin & rudder!
  ctx.fillStyle = PALETTE.coral;
  ctx.beginPath();
  ctx.moveTo(W * 0.18, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W, H * 0.62);
  ctx.bezierCurveTo(W * 0.72, H * 0.56, W * 0.48, H * 0.38, W * 0.18, 0);
  ctx.closePath();
  ctx.fill();

  // Clean ivory divider swoosh separating navy and coral
  ctx.strokeStyle = PALETTE.ivory;
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(W * 0.17, 0);
  ctx.bezierCurveTo(W * 0.44, H * 0.36, W * 0.68, H * 0.56, W, H * 0.64);
  ctx.stroke();

  // Rudder hinge seam + trim tab line
  ctx.strokeStyle = "rgba(21, 37, 62, 0.62)";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(W * 0.66, 0);
  ctx.lineTo(W * 0.66, H);
  ctx.stroke();

  ctx.strokeStyle = "rgba(246, 241, 231, 0.75)";
  ctx.lineWidth = 3;
  ctx.strokeRect(W * 0.76, H * 0.58, W * 0.22, H * 0.2);

  // Crisp tail fin "24" badge near upper rudder
  ctx.fillStyle = PALETTE.ivory;
  ctx.font = "900 72px Arial, Helvetica, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("24", W * 0.68, H * 0.24);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Creates a stylized original single-engine sport touring aircraft ("N24SC").
 * Coordinate conventions:
 * - Nose faces local -X, tail at +X, Y up, port wing +Z, starboard wing -Z
 * - Landing tires rest cleanly at local y = 0
 * - Returned `propeller` mesh spins around its local X axis
 */
export function createPlaneModel(): { group: THREE.Group; propeller: THREE.Mesh } {
  const group = new THREE.Group();
  group.name = "sport-touring-aircraft";

  // --- Shared PBR Materials (clearcoat gelcoat tuned for directional + hemisphere lighting) ---
  const fuselageTex = createFuselageTexture();
  const wingTex = createWingTexture();
  const tailFinTex = createTailFinTexture();

  const fuselageMat = new THREE.MeshPhysicalMaterial({
    color: fuselageTex ? "#ffffff" : PALETTE.ivory,
    map: fuselageTex,
    roughness: 0.28,
    metalness: 0.14,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
  });

  const wingMat = new THREE.MeshPhysicalMaterial({
    color: wingTex ? "#ffffff" : PALETTE.ivory,
    map: wingTex,
    roughness: 0.3,
    metalness: 0.14,
    clearcoat: 0.78,
    clearcoatRoughness: 0.16,
  });

  const tailFinMat = new THREE.MeshPhysicalMaterial({
    color: tailFinTex ? "#ffffff" : PALETTE.coral,
    map: tailFinTex,
    roughness: 0.28,
    metalness: 0.14,
    clearcoat: 0.82,
    clearcoatRoughness: 0.15,
  });

  const ivoryMat = new THREE.MeshPhysicalMaterial({
    color: PALETTE.ivory,
    roughness: 0.28,
    metalness: 0.14,
    clearcoat: 0.82,
    clearcoatRoughness: 0.15,
  });

  const coralMat = new THREE.MeshPhysicalMaterial({
    color: PALETTE.coral,
    emissive: "#52140d",
    emissiveIntensity: 0.1,
    roughness: 0.25,
    metalness: 0.16,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });

  const navyMat = new THREE.MeshPhysicalMaterial({
    color: PALETTE.navy,
    roughness: 0.34,
    metalness: 0.22,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: PALETTE.chrome,
    roughness: 0.22,
    metalness: 0.52,
  });

  const rubberMat = new THREE.MeshStandardMaterial({
    color: PALETTE.rubber,
    roughness: 0.92,
    metalness: 0.05,
  });

  const interiorMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.68,
    metalness: 0.08,
  });

  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: PALETTE.glass,
    emissive: "#0f2744",
    emissiveIntensity: 0.22,
    roughness: 0.07,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });

  const lightEmissiveMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
  });

  // --- Geometry buckets for lean draw count ---
  const ivoryBucket: THREE.BufferGeometry[] = [];
  const coralBucket: THREE.BufferGeometry[] = [];
  const navyBucket: THREE.BufferGeometry[] = [];
  const chromeBucket: THREE.BufferGeometry[] = [];
  const rubberBucket: THREE.BufferGeometry[] = [];
  const interiorBucket: THREE.BufferGeometry[] = [];
  const emissiveBucket: THREE.BufferGeometry[] = [];

  // --- 1. Tapered Lofted Fuselage ---
  const fuselageMesh = new THREE.Mesh(createFuselageGeometry(), fuselageMat);
  fuselageMesh.name = "fuselage";
  group.add(fuselageMesh);

  // --- 2. Main Airfoil Swept/Tapered Wings + Blended Winglets ---
  const wingStations: WingStation[] = [
    { leX: -1.2, chord: 1.56, y: 1.15, z: 0.46, thickness: 0.15, camber: 0.025, roll: 0, twist: 0.02, uSpan: 0.0 },
    { leX: -1.16, chord: 1.44, y: 1.21, z: 1.25, thickness: 0.14, camber: 0.022, roll: 0, twist: 0.012, uSpan: 0.24 },
    { leX: -1.03, chord: 1.2, y: 1.32, z: 2.55, thickness: 0.125, camber: 0.018, roll: 0, twist: 0.0, uSpan: 0.56 },
    { leX: -0.78, chord: 0.84, y: 1.44, z: 3.86, thickness: 0.11, camber: 0.014, roll: 0.02, twist: -0.025, uSpan: 0.85 },
    { leX: -0.68, chord: 0.72, y: 1.5, z: 4.08, thickness: 0.1, camber: 0.01, roll: 0.48, twist: -0.025, uSpan: 0.91 },
    { leX: -0.44, chord: 0.52, y: 1.74, z: 4.24, thickness: 0.09, camber: 0.005, roll: 1.12, twist: -0.015, uSpan: 0.96 },
    { leX: -0.16, chord: 0.33, y: 2.04, z: 4.32, thickness: 0.08, camber: 0.0, roll: 1.32, twist: 0.0, uSpan: 1.0 },
  ];

  const wingsGeo = mergeParts(
    [createAirfoilWingHalf(wingStations, 1, 22, true), createAirfoilWingHalf(wingStations, -1, 22, true)],
    { keepUv: true },
  );
  const wingsMesh = new THREE.Mesh(wingsGeo, wingMat);
  wingsMesh.name = "main-wings";
  group.add(wingsMesh);

  // Wing-to-fuselage aerodynamic root fillets, flap track fairings, and aileron trim details.
  for (const side of [-1, 1] as const) {
    const fillet = createTeardropGeometry(2.05, 0.44, 0.34, 10, 10);
    fillet.translate(-0.28, 1.19, side * 0.66);
    ivoryBucket.push(fillet);

    // Dual flap actuator fairings tucked neatly under each wing (iconic touring detail in rear chase!)
    for (const [fz, fx] of [
      [1.22, 0.2],
      [2.02, 0.16],
    ]) {
      const pod = createTeardropGeometry(0.46, 0.08, 0.09, 8, 6);
      pod.translate(fx, 1.13 + fz * 0.055, side * fz);
      coralBucket.push(pod);
    }

    // Trailing-edge control surface accent strip & crisp static wicks
    const flapTrim = new THREE.BoxGeometry(0.035, 0.024, 1.24);
    flapTrim.rotateY(side * 0.08);
    flapTrim.translate(0.24, 1.24, side * 1.44);
    navyBucket.push(flapTrim);

    const aileronTrim = new THREE.BoxGeometry(0.03, 0.02, 1.44);
    aileronTrim.rotateY(side * 0.14);
    aileronTrim.translate(0.11, 1.38, side * 2.96);
    navyBucket.push(aileronTrim);

    // Wingtip nav-light aerodynamic fairing pod at leading wingtip knuckle
    const navPod = createTeardropGeometry(0.36, 0.12, 0.11, 8, 8);
    navPod.translate(-0.62, 1.48, side * 4.02);
    navyBucket.push(navPod);

    // Wingtip Navigation Light (Port +Z = RED, Starboard -Z = GREEN)
    const navLight = new THREE.SphereGeometry(0.068, 8, 6);
    navLight.scale(1.4, 0.9, 1.1);
    navLight.translate(-0.69, 1.485, side * 4.05);
    paintGeometryVertexColor(navLight, side === 1 ? PALETTE.navRed : PALETTE.navGreen);
    emissiveBucket.push(navLight);

    // Rear-facing white wingtip strobe visible directly from rear chase camera
    const tipStrobe = new THREE.SphereGeometry(0.042, 8, 6);
    tipStrobe.translate(-0.46, 1.49, side * 4.06);
    paintGeometryVertexColor(tipStrobe, PALETTE.navWhite);
    emissiveBucket.push(tipStrobe);

    // Recessed warm-white LED landing/taxi lights on wing leading edges
    const landHousing = new THREE.BoxGeometry(0.12, 0.095, 0.26);
    landHousing.translate(-1.14, 1.23, side * 1.42);
    navyBucket.push(landHousing);

    const landLamp = new THREE.BoxGeometry(0.05, 0.065, 0.21);
    landLamp.translate(-1.185, 1.23, side * 1.42);
    paintGeometryVertexColor(landLamp, PALETTE.landingWarm);
    emissiveBucket.push(landLamp);
  }

  // --- 3. Empennage: Vertical Fin + Horizontal Stabilizer + Ventral Strake ---
  const tailFinMesh = new THREE.Mesh(createVerticalFinGeometry(), tailFinMat);
  tailFinMesh.name = "vertical-fin";
  group.add(tailFinMesh);

  const hStabStations: WingStation[] = [
    { leX: 2.22, chord: 0.86, y: 1.72, z: 0.08, thickness: 0.11, camber: 0.0, roll: 0, twist: 0, uSpan: 0.0 },
    { leX: 2.44, chord: 0.7, y: 1.75, z: 0.82, thickness: 0.1, camber: 0.0, roll: 0, twist: 0, uSpan: 0.55 },
    { leX: 2.66, chord: 0.48, y: 1.79, z: 1.5, thickness: 0.09, camber: 0.0, roll: 0, twist: 0, uSpan: 1.0 },
  ];
  ivoryBucket.push(
    createAirfoilWingHalf(hStabStations, 1, 16, false),
    createAirfoilWingHalf(hStabStations, -1, 16, false),
  );

  // Horizontal stabilizer tip fairings, coral trim caps & elevator hinge strips
  for (const side of [-1, 1] as const) {
    const stabCap = createTeardropGeometry(0.56, 0.11, 0.09, 8, 8);
    stabCap.translate(2.85, 1.79, side * 1.51);
    coralBucket.push(stabCap);

    const elevHinge = new THREE.BoxGeometry(0.03, 0.05, 1.34);
    elevHinge.rotateY(side * -0.04);
    elevHinge.translate(2.85, 1.76, side * 0.8);
    navyBucket.push(elevHinge);

    const stabTrim = new THREE.BoxGeometry(0.11, 0.056, 0.32);
    stabTrim.translate(2.94, 1.78, side * 1.28);
    navyBucket.push(stabTrim);
  }

  // Ventral tail strake (under-tail stabilizer fin — sharpens rear chase silhouette)
  const ventral = new THREE.BoxGeometry(0.86, 0.24, 0.045);
  ventral.rotateZ(0.14);
  ventral.translate(2.58, 1.42, 0);
  navyBucket.push(ventral);

  // Top-of-fin anti-collision beacon & tailcone white navigation strobe
  const beaconBase = new THREE.CylinderGeometry(0.045, 0.06, 0.06, 8);
  beaconBase.translate(3.12, 3.45, 0);
  navyBucket.push(beaconBase);

  const beaconBulb = new THREE.SphereGeometry(0.052, 8, 6);
  beaconBulb.translate(3.12, 3.495, 0);
  paintGeometryVertexColor(beaconBulb, PALETTE.navRed);
  emissiveBucket.push(beaconBulb);

  const tailStrobe = new THREE.SphereGeometry(0.048, 8, 6);
  tailStrobe.translate(3.21, 1.71, 0);
  paintGeometryVertexColor(tailStrobe, PALETTE.navWhite);
  emissiveBucket.push(tailStrobe);

  // Dorsal VHF blade antenna + pitot tube under port wing
  const antenna = new THREE.BoxGeometry(0.2, 0.26, 0.025);
  antenna.rotateZ(-0.26);
  antenna.translate(1.22, 2.08, 0);
  ivoryBucket.push(antenna);

  const pitotStem = new THREE.CylinderGeometry(0.012, 0.014, 0.14, 6);
  pitotStem.translate(-0.78, 1.15, 1.85);
  chromeBucket.push(pitotStem);
  const pitotTube = new THREE.CylinderGeometry(0.01, 0.01, 0.28, 6);
  pitotTube.rotateZ(Math.PI / 2);
  pitotTube.translate(-0.88, 1.09, 1.85);
  chromeBucket.push(pitotTube);

  // --- 4. Nose Cowling Intakes & Twin Exhaust Stacks ---
  for (const side of [-1, 1] as const) {
    // Dark recessed cooling nostril
    const intakeHole = new THREE.CylinderGeometry(0.095, 0.11, 0.12, 12);
    intakeHole.rotateZ(Math.PI / 2);
    intakeHole.scale(1, 0.72, 1.35);
    intakeHole.translate(-2.63, 1.5, side * 0.25);
    navyBucket.push(intakeHole);

    // Sculpted coral intake trim lip
    const intakeLip = new THREE.TorusGeometry(0.11, 0.022, 6, 12);
    intakeLip.rotateY(Math.PI / 2);
    intakeLip.scale(1, 0.72, 1.28);
    intakeLip.translate(-2.67, 1.5, side * 0.25);
    coralBucket.push(intakeLip);

    // Twin brushed-chrome angled exhaust pipes under cowling
    const pipe = new THREE.CylinderGeometry(0.042, 0.046, 0.42, 10);
    pipe.rotateZ(Math.PI * 0.42);
    pipe.translate(-1.82, 0.96, side * 0.22);
    chromeBucket.push(pipe);
  }

  // Lower chin oil-cooler air scoop
  const chinScoop = new THREE.BoxGeometry(0.46, 0.14, 0.3);
  chinScoop.translate(-2.34, 1.05, 0);
  navyBucket.push(chinScoop);

  // --- 5. Cockpit Interior (Seats, Headrests, Glareshield, Avionics, Control Sticks) ---
  // Interior cockpit floor & side console
  const floor = new THREE.BoxGeometry(1.55, 0.08, 1.08);
  floor.translate(-0.42, 1.46, 0);
  paintGeometryVertexColor(floor, PALETTE.navy);
  interiorBucket.push(floor);

  const centerConsole = new THREE.BoxGeometry(1.3, 0.24, 0.14);
  centerConsole.translate(-0.45, 1.58, 0);
  paintGeometryVertexColor(centerConsole, PALETTE.navyLight);
  interiorBucket.push(centerConsole);

  // Sculpted instrument panel & anti-glare glareshield
  const glareshield = new THREE.BoxGeometry(0.46, 0.26, 1.12);
  glareshield.translate(-1.06, 1.82, 0);
  navyBucket.push(glareshield);

  // Dual glowing glass-cockpit PFD/MFD displays visible through the windshield & rear canopy
  for (const side of [-1, 1] as const) {
    const screen = new THREE.BoxGeometry(0.03, 0.14, 0.24);
    screen.translate(-0.83, 1.83, side * 0.28);
    paintGeometryVertexColor(screen, PALETTE.avionicsCyan);
    emissiveBucket.push(screen);

    // Control stick
    const stick = new THREE.CylinderGeometry(0.018, 0.022, 0.28, 8);
    stick.rotateZ(0.2);
    stick.translate(-0.68, 1.66, side * 0.29);
    paintGeometryVertexColor(stick, PALETTE.carbon);
    interiorBucket.push(stick);

    // Side-by-side sculpted touring bucket seat (warm saddle leather + dark bolsters)
    const cushion = new THREE.BoxGeometry(0.42, 0.11, 0.36);
    cushion.translate(-0.44, 1.56, side * 0.29);
    paintGeometryVertexColor(cushion, PALETTE.leather);
    interiorBucket.push(cushion);

    const backrest = new THREE.BoxGeometry(0.12, 0.52, 0.36);
    backrest.rotateZ(-0.24);
    backrest.translate(-0.22, 1.83, side * 0.29);
    paintGeometryVertexColor(backrest, PALETTE.leather);
    interiorBucket.push(backrest);

    // Side bolsters
    for (const bs of [-1, 1] as const) {
      const bolster = new THREE.BoxGeometry(0.14, 0.44, 0.06);
      bolster.rotateZ(-0.24);
      bolster.translate(-0.24, 1.82, side * 0.29 + bs * 0.16);
      paintGeometryVertexColor(bolster, PALETTE.leatherDark);
      interiorBucket.push(bolster);
    }

    // Sculpted headrest clearly visible through the bubble canopy from rear chase!
    const headrest = new THREE.BoxGeometry(0.1, 0.17, 0.22);
    headrest.rotateZ(-0.14);
    headrest.translate(-0.13, 2.15, side * 0.29);
    paintGeometryVertexColor(headrest, PALETTE.leather);
    interiorBucket.push(headrest);

    const headrestPost = new THREE.CylinderGeometry(0.014, 0.014, 0.1, 6);
    headrestPost.translate(-0.14, 2.06, side * 0.29);
    chromeBucket.push(headrestPost);
  }

  // Rear baggage deck shelf
  const rearDeck = new THREE.BoxGeometry(0.46, 0.07, 0.88);
  rearDeck.translate(0.24, 1.68, 0);
  paintGeometryVertexColor(rearDeck, PALETTE.navyLight);
  interiorBucket.push(rearDeck);

  // --- 6. Glass Canopy + Structural Canopy Frame Arches ---
  const canopyMesh = new THREE.Mesh(createCanopyGlassGeometry(), canopyMat);
  canopyMesh.name = "canopy-glass";
  canopyMesh.renderOrder = 2;
  group.add(canopyMesh);

  // Structural canopy bow arches & sill rails sampled directly on the canopy surface for a flush fit.
  const addCanopyArch = (uStart: number, uCrown: number, radius: number) => {
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 12; k++) {
      const v = k / 12;
      const archFactor = Math.sin(v * Math.PI);
      const u = THREE.MathUtils.lerp(uStart, uCrown, archFactor);
      pts.push(sampleCanopyPoint(u, v, 0.008));
    }
    navyBucket.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, radius, 6, false));
  };

  // Forward windshield frame bow & rear cabin roll-bar bow
  addCanopyArch(0.32, 0.4, 0.028);
  addCanopyArch(0.65, 0.59, 0.032);

  // Center overhead canopy spine connecting the two arches cleanly along the crown
  const spinePts: THREE.Vector3[] = [];
  for (let k = 0; k <= 6; k++) {
    const u = THREE.MathUtils.lerp(0.39, 0.61, k / 6);
    spinePts.push(sampleCanopyPoint(u, 0.5, 0.006));
  }
  navyBucket.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spinePts), 8, 0.024, 6, false));

  // Port and starboard curved canopy sill trim rails
  for (const vEdge of [0.02, 0.98]) {
    const sillPts: THREE.Vector3[] = [];
    for (let k = 0; k <= 10; k++) {
      const u = THREE.MathUtils.lerp(0.06, 0.9, k / 10);
      sillPts.push(sampleCanopyPoint(u, vEdge, 0.01));
    }
    navyBucket.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sillPts), 10, 0.026, 6, false));
  }

  // --- 7. Detailed Tricycle Landing Gear (All 3 Tires Touch Exact y = 0.000) ---
  const mainTireR = 0.3;
  const mainTireW = 0.21;
  const mainAxleX = 0.22;
  const mainAxleZ = 1.48;

  for (const side of [-1, 1] as const) {
    // Swept aerodynamic composite landing gear strut emerging cleanly from lower wing root to wheel pant
    const strutPts = [
      new THREE.Vector3(0.08, 1.18, side * 0.88),
      new THREE.Vector3(0.16, 0.72, side * 1.2),
      new THREE.Vector3(mainAxleX, mainTireR + 0.05, side * (mainAxleZ - 0.06)),
    ];
    navyBucket.push(createStreamlinedStrutGeometry(strutPts, 0.17, 0.075, 8, 8));

    // Strut root fairing collar under wing
    const rootCuff = createTeardropGeometry(0.42, 0.18, 0.14, 8, 8);
    rootCuff.translate(0.1, 1.17, side * 0.9);
    ivoryBucket.push(rootCuff);

    // Small pilot boarding step peg behind gear leg
    const step = new THREE.CylinderGeometry(0.016, 0.016, 0.16, 6);
    step.rotateX(Math.PI / 2);
    step.translate(0.32, 0.72, side * 1.18);
    chromeBucket.push(step);

    // Sculpted aerodynamic main wheel pant (ivory shell + coral speed dart)
    const pant = createTeardropGeometry(1.16, 0.33, 0.38, 12, 10);
    pant.translate(mainAxleX + 0.1, mainTireR + 0.055, side * mainAxleZ);
    ivoryBucket.push(pant);

    const pantStripe = createTeardropGeometry(0.92, 0.35, 0.11, 10, 8);
    pantStripe.translate(mainAxleX + 0.14, mainTireR + 0.09, side * mainAxleZ);
    coralBucket.push(pantStripe);

    // Main tire centered at y = mainTireR -> bottom touches exact y = 0.000!
    const tire = createTireGeometry(mainTireR, mainTireW);
    tire.translate(mainAxleX, mainTireR, side * mainAxleZ);
    rubberBucket.push(tire);

    // Alloy hubcap + brake disc visible on inner/lower face
    const hub = new THREE.CylinderGeometry(mainTireR * 0.48, mainTireR * 0.48, mainTireW + 0.03, 14);
    hub.rotateX(Math.PI / 2);
    hub.translate(mainAxleX, mainTireR, side * mainAxleZ);
    chromeBucket.push(hub);
  }

  // Nose landing gear assembly (tricycle configuration, tire bottom at exact y = 0.000)
  const noseTireR = 0.25;
  const noseTireW = 0.18;
  const noseAxleX = -2.1;

  // Upper nose strut fairing sleeve
  const noseUpper = new THREE.CylinderGeometry(0.052, 0.048, 0.46, 10);
  noseUpper.rotateZ(-0.18);
  noseUpper.translate(-2.01, 0.88, 0);
  navyBucket.push(noseUpper);

  // Chrome oleo shock piston
  const noseOleo = new THREE.CylinderGeometry(0.034, 0.034, 0.44, 10);
  noseOleo.rotateZ(-0.18);
  noseOleo.translate(-2.07, 0.52, 0);
  chromeBucket.push(noseOleo);

  // Torque scissor links behind nose oleo
  const scissorTop = new THREE.BoxGeometry(0.14, 0.03, 0.04);
  scissorTop.rotateZ(-0.48);
  scissorTop.translate(-1.98, 0.62, 0);
  chromeBucket.push(scissorTop);
  const scissorBot = new THREE.BoxGeometry(0.14, 0.03, 0.04);
  scissorBot.rotateZ(0.48);
  scissorBot.translate(-1.98, 0.54, 0);
  chromeBucket.push(scissorBot);

  // Drag brace strut
  const dragBrace = new THREE.CylinderGeometry(0.02, 0.02, 0.48, 8);
  dragBrace.rotateZ(0.62);
  dragBrace.translate(-1.88, 0.88, 0);
  navyBucket.push(dragBrace);

  // Streamlined nose wheel pant + coral accent
  const nosePant = createTeardropGeometry(0.92, 0.27, 0.32, 10, 10);
  nosePant.translate(noseAxleX + 0.08, noseTireR + 0.045, 0);
  ivoryBucket.push(nosePant);

  const nosePantStripe = createTeardropGeometry(0.72, 0.285, 0.09, 8, 8);
  nosePantStripe.translate(noseAxleX + 0.11, noseTireR + 0.075, 0);
  coralBucket.push(nosePantStripe);

  // Nose tire centered at y = noseTireR -> bottom touches exact y = 0.000!
  const noseTire = createTireGeometry(noseTireR, noseTireW);
  noseTire.translate(noseAxleX, noseTireR, 0);
  rubberBucket.push(noseTire);

  const noseHub = new THREE.CylinderGeometry(noseTireR * 0.48, noseTireR * 0.48, noseTireW + 0.03, 12);
  noseHub.rotateX(Math.PI / 2);
  noseHub.translate(noseAxleX, noseTireR, 0);
  chromeBucket.push(noseHub);

  // --- 8. Merge Static Buckets into Lean Meshes ---
  const addMerged = (
    name: string,
    parts: THREE.BufferGeometry[],
    material: THREE.Material,
    options?: { keepUv?: boolean; keepColor?: boolean },
    castShadow = true,
  ) => {
    if (parts.length === 0) return;
    const mesh = new THREE.Mesh(mergeParts(parts, options), material);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = castShadow;
    group.add(mesh);
  };

  addMerged("ivory-parts", ivoryBucket, ivoryMat);
  addMerged("coral-parts", coralBucket, coralMat);
  addMerged("navy-parts", navyBucket, navyMat);
  addMerged("chrome-parts", chromeBucket, chromeMat);
  addMerged("rubber-tires", rubberBucket, rubberMat);
  addMerged("cockpit-interior", interiorBucket, interiorMat, { keepColor: true });
  addMerged("aircraft-lights", emissiveBucket, lightEmissiveMat, { keepColor: true }, false);

  // --- 9. Sculpted Spinner & 3-Blade Twisted Propeller (rotates around local X) ---
  const propeller = new THREE.Mesh(createSpinnerGeometry(), coralMat);
  propeller.name = "propeller";
  propeller.position.set(-2.74, 1.48, 0);

  const bladesMesh = new THREE.Mesh(
    createPropellerBladesGeometry(),
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.34,
      metalness: 0.28,
    }),
  );
  bladesMesh.name = "propeller-blades";
  propeller.add(bladesMesh);

  // Subtle translucent prop arc disc aligned with the blade plane for visual cohesion at speed
  const propDiscGeo = new THREE.RingGeometry(0.28, 0.92, 28);
  propDiscGeo.rotateY(Math.PI / 2);
  propDiscGeo.translate(-0.14, 0, 0);
  const propDisc = new THREE.Mesh(
    propDiscGeo,
    new THREE.MeshBasicMaterial({
      color: "#dce8f5",
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  propDisc.name = "propeller-disc";
  propDisc.castShadow = false;
  propDisc.receiveShadow = false;
  propeller.add(propDisc);

  group.add(propeller);

  // Configure shadow flags cleanly (skip shadows on glass, lights, and motion disc)
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const noShadow =
        obj === canopyMesh ||
        obj === propDisc ||
        obj.name === "aircraft-lights";
      obj.castShadow = !noShadow;
      obj.receiveShadow = !noShadow;
    }
  });

  return { group, propeller };
}
