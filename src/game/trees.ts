import * as THREE from "three";
import { seededRng } from "./math";

type Species = "oak" | "canopy" | "pine" | "palm";
const V = THREE.Vector3;
const tau = 2 * Math.PI;

// Build one vertex-colored mesh per species. Each frond has a curved midrib
// with overlapping tapered pinnae on both sides, rather than a solid fan.
function tree(kind: Species) {
  const rand = seededRng(432 + kind.charCodeAt(1));
  const positions: number[] = [],
    colors: number[] = [];
  function face(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, color: THREE.Color) {
    positions.push(...a.toArray(), ...b.toArray(), ...c.toArray());
    for (let i = 0; i < 3; i++) colors.push(color.r, color.g, color.b);
  }
  function stem(a: THREE.Vector3, b: THREE.Vector3, r1: number, r2: number, color: THREE.Color, sides = 7) {
    const axis = b.clone().sub(a).normalize();
    const u = new V().crossVectors(axis, new V(0, 0, 1)).normalize();
    const v = new V().crossVectors(axis, u);
    const at = (n: number) =>
      u
        .clone()
        .multiplyScalar(Math.cos((tau * n) / sides))
        .addScaledVector(v, Math.sin((tau * n) / sides));
    for (let i = 0; i < sides; i++) {
      const p = at(i),
        q = at(i + 1);
      const l = a.clone().addScaledVector(p, r1),
        r = a.clone().addScaledVector(q, r1);
      const top = b.clone().addScaledVector(p, r2),
        tip = b.clone().addScaledVector(q, r2);
      face(l, r, top, color);
      face(r, tip, top, color);
    }
  }
  const bark = new THREE.Color("#79523e");
  if (kind === "palm") {
    const trunk = (t: number) => new V(0.85 * t * t, 8 * t, 0.24 * Math.sin(t * 3));
    for (let i = 0; i < 23; i++) {
      const t = i / 23,
        r = 0.16 + 0.16 * Math.exp(-t * 8) + 0.07 * t * t;
      stem(trunk(t), trunk((i + 1) / 23), r, r + 0.03, bark.clone().multiplyScalar(0.75 + rand() * 0.46));
    }
    const crown = trunk(1);
    for (let i = 0; i < 15; i++) {
      const theta = i * 2.4,
        pitch = i / 14;
      const reach = 2.5 + 1.6 * Math.sin(pitch * 3) + rand() * 0.45;
      const dir = new V(Math.cos(theta), 0, Math.sin(theta)),
        side = new V(-dir.z, 0, dir.x);
      const rib = (t: number) =>
        crown
          .clone()
          .addScaledVector(dir, t * reach)
          .addScaledVector(side, 0.42 * t * t)
          .add(new V(0, (1.6 + pitch * 3.5) * t - (4.25 - pitch * 1.5) * t * t, 0));
      const tint = new THREE.Color("#16564d").lerp(new THREE.Color("#87b646"), pitch * 0.75);
      for (let j = 0; j < 5; j++)
        stem(rib(j / 5), rib((j + 1) / 5), 0.066 - 0.011 * j, 0.055 - 0.011 * j, tint, 3);
      for (const sign of [-1, 1]) {
        for (let j = 1; j < 19; j++) {
          const t = j / 20,
            w = Math.sin(t * 3.14) ** 0.6 * (0.51 + rand() * 0.24);
          const base = rib(t - 0.05),
            next = rib(t + 0.025);
          const tip = rib(t + 0.11).addScaledVector(side, sign * w);
          tip.y -= w * (0.46 + rand() * 0.58);
          const edge = tip.clone().addScaledVector(dir, -0.12);
          const shade = tint.clone().multiplyScalar(0.68 + rand() * 0.53);
          face(base, next, tip, shade);
          face(base, tip, edge, shade);
        }
      }
    }
  } else {
    const pine = kind === "pine";
    stem(new V(), new V(0.12, pine ? 6 : 4, 0), 0.33, 0.1, bark);
    const green = new THREE.Color(kind === "oak" ? "#466e32" : pine ? "#254f39" : "#708c36");
    const hull = new THREE.IcosahedronGeometry(1, 1);
    const vertices = hull.getAttribute("position");
    for (let i = 0; i < (pine ? 7 : 11); i++) {
      const a = i * 2.4,
        radius = pine ? 0 : 1.9 * (1 - i / 12);
      const p = new V(Math.sin(a) * radius, pine ? 2 + i * 0.78 : 3.1 + i * 0.3, Math.cos(a) * radius);
      if (!pine) stem(new V(0, p.y * 0.52, 0), p, 0.15, 0.06, bark, 5);
      const size = pine ? 2 - i * 0.235 : 1.16 + rand() * 0.6;
      const shade = green.clone().multiplyScalar(0.55 + i * 0.061 + rand() * 0.15);
      const point = (n: number) => {
        const v = new V().fromBufferAttribute(vertices, n);
        const taper = pine ? 1 - v.y * 0.8 : 1;
        const bulge = 1 + 0.13 * Math.sin(v.x * 19 + i) * Math.cos(v.z * 12 + v.y * 6);
        return v
          .multiplyScalar(bulge)
          .multiply(new V(size * taper, pine ? 1.1 : 1.46, size * taper))
          .add(p);
      };
      for (let j = 0; j < vertices.count; j += 3) {
        const a = point(j),
          b = point(j + 1),
          c = point(j + 2);
        face(a, b, c, shade.clone().multiplyScalar(0.83 + rand() * 0.28));
        // Uneven sprays of outer leaves break up the outline of each crown.
        const start = a.clone().lerp(b, 0.5);
        const tip = start
          .clone()
          .sub(p)
          .normalize()
          .multiplyScalar(0.2 + rand() * 0.27)
          .add(start);
        tip.y -= pine ? 0.36 : 0.14;
        face(start.clone().lerp(c, 0.55), a, tip, shade.clone().multiplyScalar(0.8 + rand() * 0.57));
      }
    }
    hull.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export function plantTrees(scene: THREE.Object3D, positions: Record<Species, THREE.Vector3[]>) {
  const rand = seededRng(260);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.92 });
  const wind = { value: 0 };
  mat.userData.wind = wind;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = wind;
    shader.vertexShader =
      "uniform float breeze;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      float phase=dot(instanceMatrix[3].xz,vec2(.15,.27));
      float bend=smoothstep(1.7,8.,position.y);
      transformed.x+=bend*(.19*sin(phase+breeze*1.54)+.065*sin(phase*3.+breeze*3.+position.z));
      transformed.z+=bend*.092*cos(phase+breeze*1.2+position.x*.8);
    `,
      );
  };
  for (const species of Object.keys(positions) as Species[]) {
    const points = positions[species];
    if (!points.length) continue;
    const batch = new THREE.InstancedMesh(tree(species), mat, points.length);
    const model = new THREE.Object3D();
    points.forEach((point, i) => {
      model.position.copy(point);
      model.scale.setScalar(0.83 + 0.36 * rand());
      model.scale.y *= 0.92 + 0.24 * rand();
      model.rotation.y = rand() * tau;
      model.updateMatrix();
      batch.setMatrixAt(i, model.matrix);
      batch.setColorAt(i, new THREE.Color().setHSL(0.14 + rand() * 0.28, 0.25, 0.78 + rand() * 0.18));
    });
    batch.name = species;
    batch.castShadow = batch.receiveShadow = true;
    scene.add(batch);
  }
}
