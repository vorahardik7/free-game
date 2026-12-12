import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";

const models = [
  "Female_Alternative",
  "Male_Casual",
  "Female_Dress",
  "Male_LongSleeve",
  "Female_Casual",
  "Male_Suit",
  "Female_TankTop",
  "Male_Shirt",
];
export async function loadPeople() {
  const loader = new GLTFLoader();
  return Promise.all(models.map((name) => loader.loadAsync("/people/" + name + ".glb")));
}

// The supplied GLBs use flat vertex swatches. Sample the dominant shirt swatch
// in bind pose once, then recolor only matching vertices, preserving faces and shoes.
const wardrobes = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry[]>();
const fabrics = ["#49788a", "#984838", "#e2bc78", "#3d665a", "#715776", "#d4c6ad"];
function outfit(source: THREE.BufferGeometry, variant: number) {
  const colors = source.getAttribute("color"),
    points = source.getAttribute("position");
  if (!colors || !variant) return source;
  let options = wardrobes.get(source);
  if (!options) {
    const samples = new Map<number, number>();
    const swatch = (i: number) =>
      Math.round(colors.getX(i) * 255) * 65536 +
      Math.round(colors.getY(i) * 255) * 256 +
      Math.round(colors.getZ(i) * 255);
    for (let i = 0; i < points.count; i++) {
      if (Math.abs(points.getX(i)) > 0.61 || points.getY(i) < 2.5 || points.getY(i) > 3.3) continue;
      const key = swatch(i);
      samples.set(key, (samples.get(key) ?? 0) + 1);
    }
    const shirt = [...samples].sort((a, b) => b[1] - a[1])[0]?.[0];
    options = fabrics.map((fabric) => {
      const next = new THREE.Color(fabric);
      const geometry = source.clone();
      const tint = geometry.getAttribute("color");
      for (let i = 0; i < colors.count; i++) if (swatch(i) === shirt) tint.setXYZ(i, next.r, next.g, next.b);
      return geometry;
    });
    wardrobes.set(source, options);
  }
  return options[(variant - 1) % options.length];
}

// Only nearby walkers get a skeleton. Clones share the GLB geometry and material.
export function actor(asset: GLTF, seed: number, variant = 0) {
  const group = clone(asset.scene);
  const mixer = new THREE.AnimationMixer(group);
  const actions = ["Idle", "Walk", "Run"].map((name) =>
    mixer.clipAction(asset.animations.find((a) => a.name.endsWith("_" + name))!),
  );
  group.scale.setScalar(0.4);
  group.traverse((child) => {
    if ("isSkinnedMesh" in child && child.isSkinnedMesh) {
      const mesh = child as THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      mesh.geometry = outfit(mesh.geometry, variant);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      mesh.material.vertexColors = true;
      mesh.material.roughness = 0.84;
      mesh.material.metalness = 0;
      mesh.material.color.setScalar(1.6);
    }
  });
  // Blend weights continuously. Repeated short stops must never reset the
  // walk cycle or leave the skeleton partly in its bind pose.
  actions.forEach((action, i) => action.setEffectiveWeight(i === 0 ? 1 : 0).play());
  mixer.setTime(seed * 3);
  const torso = group.getObjectByName("Abdomen")!;
  const thighs = ["UpperLegR", "UpperLegL"].map((name) => group.getObjectByName(name)!);
  const shins = ["LowerLegR", "LowerLegL"].map((name) => group.getObjectByName(name)!);
  const arm = group.getObjectByName("UpperArmR")!;
  const lift = new THREE.Quaternion(),
    axis = new THREE.Vector3(0, 0, 1);
  const elbow = group.getObjectByName("LowerArmR")!;
  const forearmAxis = new THREE.Vector3(),
    local = new THREE.Quaternion();
  const joints = [arm, elbow, torso, ...thighs, ...shins];
  const original = joints.map((j) => j.quaternion.clone());
  const bend = new THREE.Quaternion(),
    lateral = new THREE.Vector3(1, 0, 0);
  let wave = 0;
  return {
    group,
    animate(dt: number, speed: number, hail = false, seated = 0, lean = 0) {
      const run = THREE.MathUtils.smoothstep(speed, 1.92, 2.52);
      const idle = 1 - THREE.MathUtils.smoothstep(speed, 0.03, 0.6);
      const weights = [idle, 1 - idle - run, run];
      actions.forEach((action, i) => {
        action.setEffectiveWeight(THREE.MathUtils.damp(action.weight, weights[i], 16, dt));
        action.timeScale = i === 0 ? 1 : THREE.MathUtils.clamp(speed / (i === 1 ? 1.48 : 3.25), 0.55, 1.6);
      });
      // Restore unmodified clip samples before the mixer's change detection.
      joints.forEach((j, i) => j.quaternion.copy(original[i]));
      mixer.update(dt);
      joints.forEach((j, i) => original[i].copy(j.quaternion));
      wave = THREE.MathUtils.damp(wave, hail ? 1 : 0, 10, dt);
      if (wave > 0.001) {
        arm.quaternion.premultiply(lift.setFromAxisAngle(axis, -wave * 1.95));
        forearmAxis.copy(axis).applyQuaternion(local.copy(arm.quaternion).invert());
        elbow.quaternion.premultiply(
          lift.setFromAxisAngle(forearmAxis, -wave * (1.06 + 0.32 * Math.sin(mixer.time * 6))),
        );
      }
      if (seated || lean) {
        torso.quaternion.premultiply(bend.setFromAxisAngle(lateral, 0.64 * lean));
        for (const thigh of thighs)
          thigh.quaternion.premultiply(bend.setFromAxisAngle(lateral, -1.42 * seated));
        for (const shin of shins) shin.quaternion.premultiply(bend.setFromAxisAngle(lateral, 1.42 * seated));
      }
    },
  };
}

export function riders(scene: THREE.Scene, assets: GLTF[]) {
  const group = new THREE.Group();
  const roster = assets.map((asset, i) => actor(asset, i));
  for (const person of roster) group.add(person.group);
  scene.add(group);
  return {
    group,
    // Transfer the live skeleton, including its current footfall, to the street.
    release(index: number, spare: ReturnType<typeof actor>) {
      const person = roster[index];
      scene.attach(person.group);
      person.group.rotation.set(0, group.rotation.y, 0);
      spare.group.visible = false;
      spare.group.position.set(0, 0, 0);
      spare.group.rotation.set(0, 0, 0);
      group.add(spare.group);
      roster[index] = { group: spare.group, animate: spare.animate };
      return person;
    },
    update(index: number, dt: number, speed: number, hail: boolean, seated = 0, lean = 0) {
      const person = roster[index % roster.length];
      for (const p of roster) p.group.visible = person === p;
      person.animate(dt, speed, hail, seated, lean);
    },
  };
}

// One draw for soft contact shadows, including on devices that reduce sun shadows.
export function footShadows(scene: THREE.Scene, capacity: number) {
  const pixels = new Uint8Array(32 * 32 * 4);
  for (let i = 0; i < 1024; i++) {
    const radius = Math.hypot((i % 32) - 15.5, Math.floor(i / 32) - 15.5) / 16;
    pixels.set([255, 255, 255, Math.round(150 * Math.max(0, 1 - radius) ** 1.5)], 4 * i);
  }
  const texture = new THREE.DataTexture(pixels, 32, 32);
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const mesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1.15, 0.84).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: texture, color: "#21142e", transparent: true, depthWrite: false }),
    capacity,
  );
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  const matrix = new THREE.Matrix4();
  return {
    reset() {
      mesh.count = 0;
    },
    add(p: THREE.Vector3) {
      matrix.makeTranslation(p.x, p.y + 0.016, p.z);
      mesh.setMatrixAt(mesh.count++, matrix);
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
