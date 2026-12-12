import { lacquer } from "./reflections";
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createWheelRig, type WheelRig } from "./wheels";

type Point = [number, number, number];
const { sin, cos, PI } = Math;
const lerp = T.MathUtils.lerp;

// Join the panels on each moving part separately so that hinges, suspension,
// brake lamps and paint remain independent without drawing every trim piece.
function batch(group: T.Group) {
  const buckets = new Map<T.Material, T.BufferGeometry[]>();
  for (const item of [...group.children]) {
    if (!(item instanceof T.Mesh)) continue;
    item.updateMatrix();
    const geo = item.geometry.index ? item.geometry.toNonIndexed() : item.geometry;
    geo.deleteAttribute("uv");
    geo.applyMatrix4(item.matrix);
    if (!buckets.has(item.material)) buckets.set(item.material, []);
    buckets.get(item.material)!.push(geo);
    group.remove(item);
  }
  for (const [material, parts] of buckets) {
    const mesh = new T.Mesh(mergeGeometries(parts)!, material);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
}

export function createSedan(
  taxi = true,
  estate = false,
  style: Body = estate ? "estate" : "sedan",
  parked = false,
) {
  const group = new T.Group();
  const shell = new T.Group();
  group.add(shell);
  const wheels: WheelRig[] = [];
  const finish = (color: string, metalness: number, roughness: number) =>
    new T.MeshStandardMaterial({ color, metalness, roughness, side: T.DoubleSide });
  const paint = new T.MeshPhysicalMaterial({
    color: taxi ? "#ffbd0c" : "#ffffff",
    roughness: 0.29,
    metalness: 0.24,
    clearcoat: 0.92,
    clearcoatRoughness: 0.14,
    side: T.DoubleSide,
  });
  const glass = finish("#192934", 0.32, 0.14);
  lacquer(paint, false, taxi);
  lacquer(glass, true, taxi);
  glass.transparent = true;
  glass.opacity = parked ? 0.76 : 0.43;
  glass.depthWrite = false;
  glass.forceSinglePass = true;
  const black = finish("#12151b", 0.08, 0.53),
    chrome = finish("#bac6d1", 0.58, 0.21);
  const red = finish("#620716", 0.22, 0.21);
  const brakeLights = finish("#bd0018", 0.05, 0.19);
  brakeLights.emissive.set("#ff0013");
  const lamp = finish("#d4e4fb", 0.19, 0.18);
  lamp.emissive.set("#ffefcb");
  if (!taxi) lamp.emissiveIntensity = 0.15;
  const reverseLights = taxi ? finish("#bcc5cf", 0.2, 0.28) : chrome;
  if (taxi) {
    reverseLights.emissive.set("#fff6da");
    reverseLights.emissiveIntensity = 0;
  }
  const tire = finish("#16171c", 0.02, 0.84);
  const detail = taxi ? 2 : 1;
  function box(
    parent: T.Group,
    mat: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0.012,
  ) {
    const mesh = new T.Mesh(taxi ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  function patch(
    parent: T.Group,
    mat: T.Material,
    n: number,
    m: number,
    point: (u: number, v: number) => Point,
  ) {
    const xyz: number[] = [],
      indices: number[] = [];
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= m; j++) {
        xyz.push(...point(i / n, j / m));
        if (i < n && j < m) {
          const a = i * (m + 1) + j,
            b = a + m + 1;
          indices.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    parent.add(new T.Mesh(geo, mat));
  }
  function line(parent: T.Group, mat: T.Material, r: number, points: Point[]) {
    const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
    parent.add(
      new T.Mesh(new T.TubeGeometry(curve, Math.max(2, points.length * detail), r, taxi ? 6 : 4, false), mat),
    );
  }
  const width = (x: number) =>
    1.053 +
    0.049 * Math.exp(-((Math.abs(x) - 1.55) ** 2) / 0.27) -
    0.145 * Math.max(0, Math.abs(x) - 1.99) ** 2 * 3.1;
  const belt = (x: number) =>
    1.131 + 0.031 * x + 0.028 * Math.cos(x * 2.85) - 0.205 * Math.max(0, -x - 1.64) ** 2;
  const lip = (x: number) => Math.abs(Math.abs(x) - 1.52);
  const arch = (x: number) => (lip(x) < 0.501 ? 0.44 + Math.sqrt(0.501 ** 2 - lip(x) ** 2) : 0.228);
  const flare = (x: number) => Math.max(0, 1 - lip(x) / 0.65) * 0.034;
  const split = [
    -2.302, -2.28, -2.022, -2.02, -1.52, -1.02, -1.018, -0.13, 0.925, 1.018, 1.02, 1.52, 2.02, 2.022, 2.302,
  ];
  const doorStart = -0.13,
    doorEnd = 0.925;
  // Roof profile, with a longer rear sweep for the estate.
  const low = (x: number) => belt(x) + 0.007;
  const roof = (x: number) =>
    1.825 +
    (style === "suv" ? 0.21 : style === "coupe" ? -0.19 : 0) -
    0.082 * (x - 0.1) ** 2 +
    (estate ? 0.09 + 0.052 * x * x : 0);
  const frontTop = -0.665,
    rearTop = estate ? 1.72 : 0.97,
    back = estate ? 2.23 : 1.834;
  const roofWidth = (x: number) => 0.795 - 0.048 * (x - 0.1) ** 2 + (estate ? 0.04 * x * x : 0);
  const grid = (n: number, f: (v: number) => Point) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
  const endX = (sign: number, z: number) => sign * (2.556 - 0.117 * z * z - 0.137 * z ** 6);
  // Rounded ends of the bonnet and deck, defined by transverse sections.
  for (const side of [-1, 1]) {
    const door = new T.Group();
    if (taxi) {
      door.name = "door" + side;
      group.add(door);
    }
    const owner = (x: number) => (taxi && x >= doorStart && x < doorEnd ? door : shell);
    const contour = (x: number, f: number): Point => {
      const [y, w] = [
        [arch(x), -0.043],
        [lerp(arch(x), belt(x), 0.14), -0.008],
        [lerp(arch(x), belt(x), 0.62), 0.009],
        [lerp(arch(x), belt(x), 0.86), 0.023],
        [belt(x) - 0.034, 0.016],
        [belt(x), -0.014],
        [belt(x) + 0.016, -0.091],
      ][f];
      return [x, y, side * (width(x) + w + flare(x))];
    };
    for (let i = 1; i < split.length; i++) {
      const a = split[i - 1],
        b = split[i],
        body = owner((a + b) / 2);
      const count = b - a > 0.3 ? 7 * detail : 2;
      patch(body, paint, count, 6, (u, v) => contour(lerp(a, b, u), Math.round(v * 6)));
      if (taxi && a >= -1.02 && b <= 1.02) {
        line(
          body,
          black,
          0.012,
          grid(6, (t) => {
            const x = lerp(a, b, t);
            return [x, 0.975 + 0.024 * x, side * (width(x) + 0.026)];
          }),
        );
      }
    }
    for (const wheelX of [-1.52, 1.52]) {
      const rim = (v: number, r: number): Point => {
        const x = wheelX + r * cos(v * PI);
        return [x, 0.44 + r * sin(v * PI), side * (width(x) + flare(x) - 0.005)];
      };
      patch(shell, paint, 16 * detail, 2, (u, v) => rim(u, 0.502 + v * 0.042));
      patch(shell, black, 16 * detail, 1, (u, v) => {
        const p = rim(u, 0.503);
        p[2] -= v * side * 0.33;
        return p;
      });
      if (taxi)
        line(
          shell,
          black,
          0.012,
          grid(18, (t) => rim(t, 0.499)),
        );
      const z = side * 0.951;
      if (taxi) {
        const liner = new T.Mesh(new T.CircleGeometry(0.5, 24), black);
        liner.position.set(wheelX, 0.44, side * 0.772);
        shell.add(liner);
        const rig = createWheelRig(0.432, 0.288, wheelX < 0);
        wheels.push(rig);
        rig.steering.position.set(wheelX, 0.44, z);
        group.add(rig.steering);
      } else {
        for (const [radius, depth, mat] of [
          [0.433, 0.285, tire],
          [0.282, 0.294, chrome],
          [0.218, 0.303, black],
          [0.113, 0.307, chrome],
        ] as const) {
          const wheel = new T.Mesh(new T.CylinderGeometry(radius, radius, depth, 18).rotateX(PI / 2), mat);
          wheel.position.set(wheelX, 0.44, z);
          shell.add(wheel);
        }
      }
    }
    box(shell, black, 0, 0.248, side * 1.012, 2.064, 0.125, 0.1, 0.045);
    box(shell, chrome, 0, 0.272, side * 1.07, 1.98, 0.029, 0.019);
    // Raked side glass with separate moving door sections.
    for (const [a, b, c, d] of [
      [-1.48, -0.13, frontTop, -0.13],
      [-0.13, 0.925, -0.13, 0.925],
      [0.925, back, 0.925, Math.max(0.965, rearTop)],
    ]) {
      const body = owner(a);
      const windowPoint = (u: number, v: number): Point => {
        const x = lerp(lerp(a, b, u), lerp(c, d, u), v);
        return [x, lerp(low(x), roof(x), v), side * lerp(0.979, roofWidth(x), v ** 1.35)];
      };
      patch(body, glass, 4 * detail, 6, (u, v) => windowPoint(a > 0.9 && !estate ? u * 0.18 : u, v));
      line(
        body,
        chrome,
        0.017,
        grid(5, (t) => windowPoint(t, 0)),
      );
      line(
        body,
        black,
        0.023,
        grid(5, (t) => windowPoint(t, 1)),
      );
      line(
        body,
        black,
        0.036,
        grid(4, (t) => windowPoint(0, t)),
      );

      if (a > 0.9 && !estate) patch(body, paint, 5, 6, (u, v) => windowPoint(0.18 + 0.82 * u, v));
    }
    for (const x of [-0.13, 0.925]) {
      line(
        shell,
        black,
        0.009,
        grid(5, (t) => [x, 0.31 + 0.8 * t, side * (width(x) + 0.016)]),
      );
      if (taxi) box(shell, black, x, 0.721, side * 0.933, 0.035, 0.84, 0.21);
    }
    for (const x of [-0.358, 0.701]) {
      box(owner(x), black, x, 1.045 + 0.028 * x, side * (width(x) + 0.02), 0.26, 0.054, 0.023);
      box(owner(x), chrome, x, 1.056 + 0.028 * x, side * (width(x) + 0.043), 0.21, 0.028, 0.042);
    }
    box(shell, black, -1.13, 1.185, side * 1.054, 0.122, 0.073, 0.23);
    box(shell, paint, -1.146, 1.248, side * 1.194, 0.19, 0.133, 0.265, 0.062);
    box(shell, chrome, -1.046, 1.246, side * 1.197, 0.015, 0.09, 0.208);
    if (taxi) {
      for (let k = 0; k < 18; k++) {
        const x = -0.13 + (k - 8.5) * 0.105;
        box(
          owner(x),
          black,
          x,
          0.858 + 0.025 * x + (k % 2) * 0.073,
          side * (width(x) + 0.025),
          0.103,
          0.071,
          0.012,
          0,
        );
      }
      box(door, black, 0.398, 0.71, side * 0.977, 1.01, 0.77, 0.075, 0.03);
      box(door, black, 0.383, 0.845, side * 0.914, 0.49, 0.082, 0.105);
      batch(door);
      door.position.set(doorStart, 0, side * 1.04);
      for (const child of door.children) child.position.sub(door.position);
    }
  }
  // Windscreens crown at their centers and seat within painted surrounds.
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -1.48 : back,
      x1 = s < 0 ? frontTop : rearTop;
    const pane = (u: number, v: number): Point => {
      const z = u * 2 - 1,
        x = lerp(x0, x1, v);
      return [
        x + s * (0.158 * (1 - z * z) * (1 - v) + 0.046 * sin(PI * v)),
        lerp(low(x0), roof(x1), v) + 0.053 * (1 - z * z) + 0.023 * sin(PI * v),
        z * lerp(0.979, roofWidth(x1), v ** 1.35),
      ];
    };
    patch(shell, glass, 10 * detail, 8, pane);
    if (s === -1 && taxi) {
      for (const start of [0.08, 0.48]) {
        const wiper = (u: number, v: number): Point => {
          const p = pane(u, v);
          p[0] -= 0.013;
          p[1] += 0.012;
          return p;
        };
        line(
          shell,
          black,
          0.012,
          grid(8, (t) => wiper(start + 0.404 * t, 0.074 + t * 0.048)),
        );
        line(shell, black, 0.014, [wiper(start + 0.34, 0), wiper(start + 0.2, 0.098)]);
      }
    }
    if (s === 1 && taxi) {
      const traces = finish("#3e3431", 0.28, 0.62);
      for (let i = 1; i < 12; i++) {
        const v = i / 12;
        patch(shell, traces, 16, 1, (u, t) => {
          const p = pane(0.027 + 0.946 * u, v + t * 0.005);
          p[0] += 0.006;
          p[1] += 0.005;
          return p;
        });
      }
      line(
        shell,
        brakeLights,
        0.021,
        grid(8, (t) => {
          const p = pane(0.34 + 0.32 * t, 0.055);
          p[0] += 0.009;
          return p;
        }),
      );
    }
    line(
      shell,
      black,
      0.023,
      grid(10, (t) => pane(t, 0)),
    );
    for (const edge of [0, 1])
      line(
        shell,
        paint,
        0.046,
        grid(8, (t) => pane(edge, t)),
      );
    line(
      shell,
      paint,
      0.038,
      grid(10, (t) => pane(t, 1)),
    );
    patch(shell, paint, 10 * detail, 6, (u, v) => {
      const z = u * 2 - 1,
        p = pane(u, 0),
        x = lerp(p[0], endX(s, z), v);
      const crown = lerp(p[1], belt(x) + 0.014 + 0.052 * (1 - z * z), v) + 0.028 * sin(v * PI);
      const edge = T.MathUtils.smoothstep(Math.abs(z), 0.65, 1);
      return [x, lerp(crown, belt(x) + 0.012, edge), z * lerp(0.979, width(x) - 0.034, v)];
    });
    // Carry the hood shoulder all the way into the lamp corners.
    for (const side of [-1, 1]) {
      patch(shell, paint, 16, 2, (u, v) => {
        const x = lerp(x0, endX(s, 1), u);
        return [
          x,
          belt(x) + 0.012 + v * 0.004,
          side * lerp(lerp(0.979, width(x) - 0.034, u), width(x) + flare(x) - 0.01, v),
        ];
      });
      patch(shell, paint, 6, 3, (u, v) => {
        const x = endX(s, 1) - s * (1 - v) * 0.102;
        return [x, lerp(0.23, 0.69, u), side * lerp(width(x) - 0.02, width(2.302), v)];
      });
    }
    // Fascia curves wrap around the corners instead of ending in flat blocks.
    patch(shell, paint, 16 * detail, 6, (u, v) => {
      const z = u * 2 - 1,
        x = endX(s, z);
      const [y, offset] = [
        [0.234, -0.085],
        [0.345, -0.012],
        [0.526, 0.012],
        [0.68, -0.023],
        [belt(x) - 0.128, -0.017],
        [belt(x), -0.012],
        [belt(x) + 0.014 + 0.052 * (1 - z * z), 0],
      ][Math.round(v * 6)];
      return [x + s * offset, y, z * width(x)];
    });
  }
  patch(shell, paint, 12 * detail, 12, (u, v) => {
    const x = lerp(frontTop, rearTop, u),
      z = v * 2 - 1;
    return [x, roof(x) + 0.054 * (1 - z * z), roofWidth(x) * z];
  });
  if (!parked) driver(shell, -0.42, style === "coupe" ? 0.84 : 1.01, 0.47, black);
  box(shell, black, -1.13, 1.046, 0, 0.52, 0.186, 1.84, 0.05);
  if (!taxi)
    for (const s of [-1, 1]) {
      box(shell, black, -0.174, 0.97, s * 0.47, 0.17, 0.84, 0.75);
      box(shell, black, 0.68, 0.948, s * 0.47, 0.21, 0.75, 0.75);
      if (style === "suv") {
        box(shell, black, 0, 0.34, s * 1.049, 2.1, 0.19, 0.15);
        box(shell, chrome, 0, 0.28, s * 1.13, 1.98, 0.06, 0.13);
      }
      if (style === "coupe") box(shell, black, 2.17, 1.31, s * 0.71, 0.14, 0.18, 0.085);
    }
  if (style === "coupe") box(shell, paint, 2.17, 1.42, 0, 0.31, 0.072, 2.08);
  if (estate) {
    for (const side of [-1, 1]) {
      const rail = (x: number): Point => [x, roof(x) + 0.102, side * 0.64];
      line(
        shell,
        chrome,
        0.032,
        grid(10, (t) => rail(-0.49 + t * 2.06)),
      );
      for (const x of [-0.49, 0.54, 1.57])
        box(shell, black, x, roof(x) + 0.055, side * 0.64, 0.16, 0.105, 0.09);
    }
    box(shell, paint, 1.78, roof(rearTop), 0, 0.23, 0.072, 1.54);
  }
  box(shell, black, 0, 0.274, 0, 4.83, 0.114, 1.72);
  if (taxi) {
    const leather = finish("#473338", 0.08, 0.67);
    box(shell, leather, 0.603, 0.785, 0, 0.575, 0.23, 1.82, 0.088);
    box(shell, leather, 0.856, 1.119, 0, 0.166, 0.582, 1.82, 0.073);
    for (const s of [-1, 1]) {
      box(shell, leather, 0.844, 1.504, s * 0.511, 0.168, 0.217, 0.36, 0.05);
      box(shell, black, -0.151, 1.02, s * 0.49, 0.13, 0.948, 0.835, 0.052);
    }
  }
  // Sculpted rear light housings with dual LED ribbons and inset plate.
  function endPanel(
    s: number,
    mat: T.Material,
    z0: number,
    z1: number,
    y: number,
    h: number,
    offset: number,
    rise = 0,
  ) {
    patch(shell, mat, 10 * detail, 2, (u, v) => {
      const z = lerp(z0, z1, u);
      return [endX(s, z) + s * offset, y + rise * u * u + h * (v - 0.5), z];
    });
  }
  endPanel(1, black, -0.996, 0.996, 0.971, 0.24, 0.006);
  endPanel(1, brakeLights, -0.51, 0.51, 0.989, 0.022, 0.017);
  endPanel(1, black, -0.93, 0.93, 0.353, 0.143, 0.015);
  endPanel(-1, black, -0.908, 0.908, 0.45, 0.239, 0.031);
  endPanel(-1, black, -0.59, 0.59, 0.743, 0.162, 0.036);
  for (const s of [-1, 1]) {
    endPanel(1, red, s * 0.449, s * 0.987, 0.973, 0.195, 0.017, 0.028);
    for (const y of [0.942, 1.012]) endPanel(1, brakeLights, s * 0.483, s * 0.956, y, 0.033, 0.025, 0.027);
    endPanel(1, reverseLights, s * 0.488, s * 0.656, 0.899, 0.025, 0.027);
    endPanel(1, red, s * 0.74, s * 0.9, 0.511, 0.041, 0.027);
    endPanel(-1, black, s * 0.475, s * 0.983, 0.783, 0.192, 0.034, 0.058);
    endPanel(-1, lamp, s * 0.512, s * 0.944, 0.81, 0.046, 0.045, 0.051);
    endPanel(-1, lamp, s * 0.593, s * 0.89, 0.738, 0.033, 0.046, 0.056);
    if (taxi) {
      for (const x of [-1, 1]) {
        const ring = new T.Mesh(new T.TorusGeometry(0.074, 0.012, 8, 28).rotateY(PI / 2), chrome);
        ring.position.set(2.563, 0.341, s * 0.744 + x * 0.082);
        shell.add(ring);
        const pipe = new T.Mesh(new T.CylinderGeometry(0.071, 0.071, 0.18, 18).rotateZ(PI / 2), black);
        pipe.position.set(2.473, 0.341, ring.position.z);
        shell.add(pipe);
      }
    }
  }
  for (let i = 0; i < 4; i++) endPanel(-1, chrome, -0.66, 0.66, 0.369 + i * 0.052, 0.009, 0.036);
  box(shell, black, 2.554, 0.736, 0, 0.026, 0.247, 0.71, 0.01);
  endPanel(1, black, -0.95, 0.95, 0.339, 0.14, 0.018);
  if (taxi) {
    endPanel(1, black, -0.575, 0.575, 0.61, 0.009, 0.012);
    endPanel(1, chrome, -0.715, 0.715, 0.468, 0.014, 0.035);
    for (const side of [-1, 1]) {
      line(
        shell,
        black,
        0.007,
        grid(10, (t) => [endX(1, side * 0.575) + 0.012, 0.61 + t * 0.277, side * 0.575]),
      );
      box(shell, chrome, 2.495, 0.793, side * 0.698, 0.028, 0.029, 0.172);
    }
    for (let i = -2; i <= 2; i++) box(shell, black, 2.551, 0.284, i * 0.216, 0.161, 0.095, 0.022);
  }
  box(shell, chrome, 2.567, 0.736, 0, 0.021, 0.198, 0.639);
  box(shell, chrome, 2.578, 1.023, 0, 0.03, 0.076, 0.097).rotation.x = PI / 4;

  if (taxi) {
    box(shell, black, -2.58, 0.631, 0, 0.033, 0.214, 0.656);
    box(shell, chrome, -2.599, 0.636, 0, 0.015, 0.177, 0.59);
    box(shell, black, 0, 1.89, 0, 0.43, 0.072, 1.015, 0.034);
    box(shell, finish("#ffca46", 0.12, 0.33), 0, 2.019, 0, 0.372, 0.259, 0.933, 0.055);
    if (typeof document !== "undefined") {
      function badge(text: string, x: number, y: number, w: number, h: number, bg: string, flip = false) {
        const canvas = document.createElement("canvas");
        canvas.width = 384;
        canvas.height = 112;
        const ctx = canvas.getContext("2d")!;
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, 384, 112);
        ctx.fillStyle = "#141720";
        ctx.font = "900 97px Arial";
        ctx.textAlign = "center";
        ctx.fillText(text, 192, 91, 349);
        const map = new T.CanvasTexture(canvas);
        map.colorSpace = T.SRGBColorSpace;
        map.anisotropy = 4;
        const label = new T.Mesh(
          new T.PlaneGeometry(w, h),
          new T.MeshBasicMaterial({ map, toneMapped: false }),
        );
        label.position.set(x, y, 0);
        label.rotation.y = flip ? -PI / 2 : PI / 2;
        group.add(label);
      }
      badge("T A X I", 0.188, 2.02, 0.815, 0.2, "#ffeaaa");
      badge("T A X I", -0.188, 2.02, 0.815, 0.2, "#ffeaaa", true);
      badge("SUN-01", -2.608, 0.636, 0.56, 0.158, "#ffeabf", true);
      badge("SUN-01", 2.58, 0.736, 0.596, 0.171, "#ffefc4");
    }
  }
  batch(shell);
  const exhaust = new T.Group();
  if (taxi) {
    const sport = new T.Group(),
      rally = new T.Group();
    sport.name = "Sprint";
    rally.name = "Rally";
    group.add(sport, rally, exhaust);
    box(sport, black, 2.295, 1.484, 0, 0.27, 0.073, 2.131, 0.033);
    box(sport, black, -2.41, 0.241, 0, 0.359, 0.068, 1.935);
    for (const side of [-1, 1]) {
      box(sport, black, 2.292, 1.321, side * 0.736, 0.154, 0.326, 0.056);
      box(sport, black, 0, 0.238, side * 1.064, 2.018, 0.083, 0.126);
      box(rally, chrome, 0, 0.249, side * 1.066, 2.032, 0.094, 0.123);
      box(rally, black, 0.35, 1.889, side * 0.456, 0.14, 0.113, 0.85);
      for (const z of [0.22, 0.66]) {
        const light = new T.Mesh(new T.CylinderGeometry(0.139, 0.139, 0.19, 16).rotateZ(PI / 2), lamp);
        light.position.set(0.311, 2.056, side * z);
        rally.add(light);
      }
      const jet = new T.Mesh(
        new T.ConeGeometry(0.104, 1.56, 12).rotateZ(-PI / 2),
        new T.MeshBasicMaterial({ color: "#69ddff" }),
      );
      jet.position.set(0.78, 0, side * 0.744);
      exhaust.add(jet);
    }
    exhaust.position.set(2.54, 0.34, 0);
    sport.visible = rally.visible = exhaust.visible = false;
  }
  return { group, wheels, paint, brakeLights, reverseLights, exhaust, shell };
}

const models = ["sedan", "suv", "coupe", "pickup", "estate", "van", "sedan", "bus"] as const;
type Body = (typeof models)[number];

export function fleetSpec(i: number, parked = false) {
  const model = models[i % models.length];
  const kind = parked && model === "bus" ? "estate" : model;
  const scale = parked ? 0.78 : 0.86;
  const length = kind === "bus" ? 9.4 : kind === "van" ? 5.8 : kind === "pickup" ? 5.56 : 5.2;
  const width = kind === "bus" ? 2.56 : kind === "van" ? 2.32 : 2.2;
  const axle = kind === "bus" ? 2.94 : kind === "van" ? 1.88 : kind === "pickup" ? 1.78 : 1.52;
  return { kind, scale, length, width, axle };
}

// Commercial models share glass, trim and lighting batches, with a different
// wheelbase, overhang, cabin and roofline for each silhouette.
function utility(spec: ReturnType<typeof fleetSpec>, parked: boolean) {
  const { kind, length, width, axle } = spec;
  const shell = new T.Group();
  const bus = kind === "bus",
    pickup = kind === "pickup";
  const paint = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0.28 });
  lacquer(paint, false, false);
  const glass = new T.MeshStandardMaterial({
    color: "#304454",
    transparent: true,
    opacity: 0.54,
    depthWrite: false,
  });
  lacquer(glass, true, false);
  const rubber = new T.MeshStandardMaterial({ color: "#191c21", roughness: 0.8 });
  const trim = new T.MeshStandardMaterial({ color: "#a1a8a7", metalness: 0.55 });
  const white = new T.MeshStandardMaterial({ color: "#ece7d7", roughness: 0.45 });
  const lamp = new T.MeshBasicMaterial({ color: "#fff0d2" });
  const brakeLights = new T.MeshBasicMaterial({ color: "#ff392f" });
  function box(mat: T.Material, x: number, y: number, z: number, w: number, h: number, d: number, r = 0) {
    const part = new T.Mesh(r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d), mat);
    part.position.set(x, y, z);
    shell.add(part);
    return part;
  }
  const end = length / 2,
    side = width / 2,
    roof = bus ? 3.25 : pickup ? 2.1 : 2.76;
  const front = -end + (bus ? 0.12 : pickup ? 1.43 : 0.78),
    rear = pickup ? 0.5 : end - 0.11;
  box(rubber, 0, 0.53, 0, length - 0.2, 0.43, width - 0.38, 0.08);
  box(paint, 0, 0.97, 0, length, 0.81, width - 0.13, 0.14);
  box(bus ? white : paint, (front + rear) / 2, roof - 0.09, 0, rear - front + 0.1, 0.21, width - 0.16, 0.085);
  const incline = bus ? 0.055 : 0.38;
  box(glass, front + incline / 2, (roof + 1.25) / 2, 0, 0.056, roof - 1.26, width - 0.28).rotation.z =
    -Math.atan2(incline, roof - 1.3);
  box(rubber, front + 0.17, 1.35, 0, 0.44, 0.15, width - 0.3);
  box(rubber, -end - 0.01, 0.96, 0, 0.07, 0.38, width * 0.48);
  for (let i = 0; i < 3; i++) box(trim, -end - 0.05, 0.84 + i * 0.11, 0, 0.03, 0.023, width * 0.44);
  box(pickup ? glass : paint, rear, (roof + 1.26) / 2, 0, 0.11, roof - 1.28, width - 0.18);
  if (pickup) {
    box(rubber, 1.62, 1.385, 0, 2.03, 0.054, width - 0.38);
    box(paint, end - 0.11, 1.43, 0, 0.16, 0.19, width - 0.14);
  } else {
    box(white, 0.46, roof + 0.11, 0, 1.72, 0.25, 1.37, 0.08);
    for (let j = 0; j < 9; j++) box(rubber, j * 0.16 - 0.19, roof + 0.24, 0, 0.08, 0.02, 1);
    box(trim, end - 0.045, 1.84, 0, 0.03, 0.97, 0.06);
  }
  if (!parked) driver(shell, front + 0.84, bus ? 1.12 : 0.87, 0.47, rubber);
  for (const s of [-1, 1]) {
    box(trim, end * s, 0.56, 0, 0.16, 0.18, width - 0.18, 0.044);
    box(lamp, -end, 1.03, s * (side - 0.39), 0.077, 0.2, 0.42);
    box(brakeLights, end, 1.05, s * (side - 0.26), 0.074, 0.49, 0.22);
    if (s === 1) box(trim, end + 0.032, 0.84, 0, 0.04, 0.22, 0.65);
    box(rubber, front + 0.05, 1.64, s * (side + 0.045), 0.18, 0.25, 0.28, 0.045);
    const z = s * (side - 0.107);
    const count = bus ? 7 : 1;
    const w = bus ? (rear - front) / count : pickup ? rear - front : 1.6;
    for (let i = 0; i < count; i++) {
      const x = front + i * w;
      if (i !== 0) box(rubber, x + w / 2, (roof + 1.24) / 2, z, w - 0.045, roof - 1.32, 0.051);
      box(glass, x + w / 2, (roof + 1.37) / 2, z + s * 0.039, w - 0.11, roof - 1.65, 0.038);
      if (i === 0) {
        // Leave the driver visible through the front side windows.
        box(paint, x + incline * 0.5, (roof + 1.28) / 2, z, 0.106, roof - 1.19, 0.119).rotation.z =
          -Math.atan2(incline, roof - 1.3);
      }
      box(paint, x + w - 0.044, (roof + 1.28) / 2, z, 0.115, roof - 1.25, 0.11);
    }
    if (kind === "van") {
      box(white, 0.87, 2, z, 3.86, 1.39, 0.115, 0.04);
      for (let j = 0; j < 3; j++)
        box(paint, 0.52 + j * 0.45, 2, z + s * 0.062, 0.32, 0.61, 0.04).rotation.z = -0.4;
    }
    if (bus) {
      box(white, 0, 1.16, s * (side - 0.048), length - 0.24, 0.22, 0.05);
      for (const x of [-1.54, 1.12]) box(rubber, x, 1.54, s * (side - 0.039), 0.86, 2.15, 0.068);
      for (let i = 0; i < 5; i++) box(lamp, -end + 0.088, roof - 0.17, (i - 2) * 0.47, 0.075, 0.078, 0.18);
    }
    if (pickup) box(paint, 1.6, 1.43, z, 2.14, 0.2, 0.16);
    for (const a of [-axle, axle]) {
      for (const [radius, depth, mat] of [
        [0.49, 0.32, rubber],
        [0.29, 0.34, trim],
        [0.22, 0.36, rubber],
      ] as const) {
        const wheel = new T.Mesh(new T.CylinderGeometry(radius, radius, depth, 20).rotateX(PI / 2), mat);
        wheel.position.set(a, 0.49, s * (side - 0.142));
        shell.add(wheel);
      }
    }
  }
  batch(shell);
  return { shell, paint, brakeLights };
}

function driver(shell: T.Group, x: number, base: number, z: number, black: T.Material) {
  const skin = new T.MeshStandardMaterial({ color: "#aa7251", roughness: 0.8 });
  for (const [y, w, h, d, mat] of [
    [0.18, 0.32, 0.57, 0.49, black],
    [0.55, 0.29, 0.36, 0.28, skin],
    [0.66, 0.31, 0.18, 0.3, black],
  ] as const) {
    const part = new T.Mesh(new T.SphereGeometry(0.5, 10, 7), mat);
    part.scale.set(w, h, d);
    part.position.set(x, base + y, z);
    shell.add(part);
  }
  for (const s of [-1, 1]) {
    const arm = new T.Mesh(new T.CylinderGeometry(0.055, 0.071, 0.47, 7).rotateZ(Math.PI / 2), black);
    arm.position.set(x - 0.22, base + 0.29, z + s * 0.17);
    shell.add(arm);
  }
  const steering = new T.Mesh(new T.TorusGeometry(0.18, 0.019, 5, 14).rotateY(1.23), black);
  steering.position.set(x - 0.46, base + 0.27, z);
  shell.add(steering);
}

// Each body style shares a single set of draw calls across its fleet.
export function fleet(scene: T.Object3D, count: number, parked = false) {
  const specs = Array.from({ length: count }, (_, i) => fleetSpec(i, parked));
  const kinds = [...new Set(specs.map((spec) => spec.kind))];
  const styles = kinds.map((kind) => {
    const matches = specs.filter((s) => s.kind === kind);
    const { shell, paint, brakeLights } =
      kind === "van" || kind === "pickup" || kind === "bus"
        ? utility(matches[0], parked)
        : createSedan(false, kind === "suv" || kind === "estate", kind, parked);
    // Instance colors let cars in a shared batch brake independently.
    const lenses = new T.MeshBasicMaterial({ toneMapped: false, side: T.DoubleSide });
    const occlusion = new T.Mesh(
      new T.PlaneGeometry(matches[0].length, matches[0].width).rotateX(-PI / 2),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader: `varying vec2 coord;
        void main(){coord=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec2 coord;
        void main(){gl_FragColor=vec4(.015,.008,.026,.64*(1.-smoothstep(.57,1.,max(abs(coord.x),abs(coord.y)))));}`,
      }),
    );
    occlusion.geometry.translate(0, 0.052, 0);
    shell.add(occlusion);
    return shell.children.map((child) => {
      const part = child as T.Mesh<T.BufferGeometry, T.Material>;
      const mesh = new T.InstancedMesh(
        part.geometry,
        part.material === brakeLights ? lenses : part.material,
        matches.length,
      );
      mesh.count = 0;
      mesh.castShadow = mesh.receiveShadow = part !== occlusion;
      mesh.frustumCulled = parked;
      scene.add(mesh);
      return { mesh, painted: part.material === paint, tail: part.material === brakeLights };
    });
  });
  const spill = parked
    ? null
    : new T.InstancedMesh(
        new T.PlaneGeometry(2.9, 3.8).rotateX(-PI / 2),
        new T.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: T.AdditiveBlending,
          vertexShader: `varying vec2 coord;
      void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
          fragmentShader: `varying vec2 coord;
      void main(){vec2 p=coord*2.-1.;p.x=abs(p.x)-.43;
        gl_FragColor=vec4(1.,.036,.003,.52*(1.-smoothstep(.03,.69,length(p))));}`,
        }),
        count,
      );
  if (spill) {
    spill.frustumCulled = false;
    scene.add(spill);
  }
  const slots = specs.map(({ kind }, i) => ({
    parts: styles[kinds.indexOf(kind)],
    index: specs.slice(0, i).filter((s) => s.kind === kind).length,
  }));
  // One wheel batch per fleet. The rim rolls independently of the body.
  const spoke = new T.BoxGeometry(0.046, 0.19, 0.025).translate(0, 0.155, 0);
  const alloy = mergeGeometries(Array.from({ length: 7 }, (_, j) => spoke.clone().rotateZ((j * 2 * PI) / 7)));
  const rims = new T.InstancedMesh(
    alloy,
    new T.MeshStandardMaterial({
      color: "#ced3d7",
      metalness: 0.45,
      roughness: 0.3,
    }),
    count * 4,
  );
  rims.frustumCulled = parked;
  scene.add(rims);
  const transform = new T.Object3D(),
    hub = new T.Matrix4();
  const off = new T.Color("#66121b"),
    tailLight = new T.Color("#bc1b26"),
    stop = new T.Color("#ff4934");
  return (i: number, pos: T.Vector3, yaw: number, color: T.Color, travel = 0, braking = false) => {
    transform.position.copy(pos);
    transform.position.y = 0.141;
    transform.rotation.y = yaw;
    const { scale, axle: wheelbase, width } = specs[i];
    transform.scale.setScalar(scale);
    transform.updateMatrix();
    if (spill) {
      if (braking) hub.makeTranslation(specs[i].length / 2 + 0.69, 0.091, 0).premultiply(transform.matrix);
      else hub.makeScale(0, 0, 0);
      spill.setMatrixAt(i, hub);
      spill.instanceMatrix.needsUpdate = true;
    }
    const { index, parts } = slots[i];
    const commercial = wheelbase > 1.6;
    let wheel = i * 4;
    for (const axle of [-wheelbase, wheelbase])
      for (const side of [-1, 1]) {
        hub
          .makeRotationZ(travel / ((commercial ? 0.49 : 0.433) * scale))
          .setPosition(axle, commercial ? 0.49 : 0.44, side * (commercial ? width / 2 + 0.046 : 1.109));
        rims.setMatrixAt(wheel++, hub.premultiply(transform.matrix));
      }
    rims.instanceMatrix.needsUpdate = true;
    for (const { mesh, painted, tail } of parts) {
      mesh.count = Math.max(mesh.count, index + 1);
      mesh.setMatrixAt(index, transform.matrix);
      mesh.instanceMatrix.needsUpdate = true;
      if (painted || tail) {
        mesh.setColorAt(index, painted ? color : parked ? off : braking ? stop : tailLight);
        mesh.instanceColor!.needsUpdate = true;
      }
    }
  };
}
