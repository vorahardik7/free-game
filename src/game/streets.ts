import { roadHeight } from "./coast";
import * as THREE from "three";

// Moving light on the street: lantern pools, night windows and the cab's shadow.
// Signs, shopfronts and furniture are architecture and live in neighborhoods.ts.
export function dressStreets(scene: THREE.Scene) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "#fff");
  gradient.addColorStop(0.32, "#ffffff65");
  gradient.addColorStop(1, "#ffffff00");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const halo = new THREE.CanvasTexture(canvas);

  const spots: { x: number; z: number; w: number; d: number; color: string }[] = [];
  // Lanterns pool warm light beneath each real lamp.
  const lanterns = scene.getObjectByName("street lanterns");
  if (lanterns instanceof THREE.InstancedMesh) {
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < lanterns.count; i++) {
      lanterns.getMatrixAt(i, matrix);
      spots.push({ x: matrix.elements[12], z: matrix.elements[14], w: 11, d: 11, color: "#ffb45e" });
    }
  }
  // Billboards face the viewing camera, including on reflections, in one draw.
  const glints = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(4, 4),
    new THREE.MeshBasicMaterial({
      map: halo,
      color: "#ffd693",
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
    spots.length,
  );
  glints.material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <project_vertex>",
      `
      vec4 mvPosition=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
      mvPosition.xy+=position.xy;
      gl_Position=projectionMatrix*mvPosition;
    `,
    );
  };
  spots.forEach(({ x, z }, i) => glints.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 4.57, z)));
  scene.add(glints);
  // Hotel neon spills onto the pavement along Central Avenue.
  for (const [i, color] of ["#ff5c8f", "#58d8ff", "#ffb04d", "#4dfbe0", "#ff6bb0", "#c78bff"].entries())
    spots.push({ x: i % 2 ? -10.5 : 10.5, z: 17 + i * 7.6, w: 12, d: 15, color });
  const pools = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: halo,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.2,
      toneMapped: false,
      fog: false,
    }),
    spots.length,
  );
  const model = new THREE.Object3D();
  spots.forEach((spot, i) => {
    model.position.set(spot.x, 0.285, spot.z);
    model.scale.set(spot.w, 1, spot.d);
    model.updateMatrix();
    pools.setMatrixAt(i, model.matrix);
    pools.setColorAt(i, new THREE.Color(spot.color));
  });
  pools.name = "street light pools";
  scene.add(pools);

  // Rooms and shop displays brighten as the weather system darkens the mist.
  const interiors = new Map<THREE.MeshStandardMaterial, number>();
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshStandardMaterial)) return;
    if (["room", "shop"].includes(object.material.name))
      interiors.set(object.material, object.material.emissiveIntensity);
  });

  // A broad core under the chassis tapers out just beyond each tire.
  const mask = document.createElement("canvas");
  mask.width = mask.height = 128;
  const brush = mask.getContext("2d")!;
  brush.filter = "blur(6px)";
  brush.fillStyle = "#fff";
  brush.fillRect(20, 15, 88, 98);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.48, 6.68),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(mask),
      transparent: true,
      opacity: 0.8,
      color: 0x000000,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);
  const spill = new THREE.MeshBasicMaterial({
    map: halo,
    color: 0xff2614,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const tail = new THREE.Group();
  for (const x of [-0.77, 0.77]) {
    const reflection = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 2.35), spill);
    reflection.rotation.x = -Math.PI / 2;
    reflection.position.x = x;
    reflection.renderOrder = 1;
    tail.add(reflection);
  }
  scene.add(tail);
  return (position: THREE.Vector3, heading: number, cab: boolean, braking: boolean, wet: number) => {
    const height = roadHeight(position.x, position.z);
    shadow.position.set(position.x, height + 0.24, position.z);
    const dx = (roadHeight(position.x + 1, position.z) - roadHeight(position.x - 1, position.z)) / 2;
    const dz = (roadHeight(position.x, position.z + 1) - roadHeight(position.x, position.z - 1)) / 2;
    shadow.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(-dx, 1, -dz).normalize(),
    );
    shadow.rotateZ(heading);
    shadow.visible = position.y < height + 2;
    const mist = scene.fog?.color;
    const dark = mist ? 1 - THREE.MathUtils.smoothstep(mist.g, 0.05, 0.3) : 0;
    spill.opacity = (braking ? 0.36 : 0.07) * dark + (braking ? 0.22 : 0.1) * wet;
    tail.visible = cab && spill.opacity > 0.005;
    tail.position.set(
      position.x - 2.95 * Math.sin(heading),
      height + 0.21,
      position.z - 2.95 * Math.cos(heading),
    );
    tail.position.y = roadHeight(tail.position.x, tail.position.z) + 0.21;
    tail.quaternion.copy(shadow.quaternion);
    tail.rotateX(Math.PI / 2);
    tail.scale.z = 1 + wet * 0.55;
    glints.material.opacity = 0.035 + 0.48 * dark;
    pools.material.opacity = 0.06 + dark * 0.26;
    for (const [material, base] of interiors) material.emissiveIntensity = base * (0.75 + dark * 0.75);
  };
}
