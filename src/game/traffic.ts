import { streetBlades } from "./wayfinding";
import * as THREE from "three";
import { fleet, fleetSpec } from "./sedan";
import { batchStaticWorld } from "./scene-batching";
import { makeAabbCollider } from "./collision";

// Two one-way circuits. Rounded corners keep vehicles within the intersections.
function circuit(side: number) {
  const points = [
    [2, -70],
    [118, -70],
    [118, 118],
    [2, 118],
  ].map(([x, z]) => new THREE.Vector3(x * side, 0, z));
  if (side < 0) points.reverse();
  const path = new THREE.CurvePath<THREE.Vector3>();
  for (let i = 0; i < 4; i++) {
    const a = points[i],
      b = points[(i + 1) % 4],
      c = points[(i + 2) % 4];
    const inset = (a: THREE.Vector3, b: THREE.Vector3) => a.clone().lerp(b, 8 / a.distanceTo(b));
    const end = inset(b, a);
    path.add(new THREE.LineCurve3(inset(a, b), end));
    path.add(new THREE.QuadraticBezierCurve3(end, b, inset(b, c)));
  }
  return path;
}

// The through lanes share a green wave across Central Avenue.
export function signalAt(t: number, horizontal: boolean) {
  const phase = (t + (horizontal ? 8 : 0)) % 16;
  return phase < 5.5 ? "green" : phase < 7 ? "amber" : "red";
}
function signals(scene: THREE.Scene) {
  const hardware = new THREE.Group();
  const label = streetBlades();
  const metal = new THREE.MeshStandardMaterial({ color: "#252237" });
  const bulb = new THREE.CircleGeometry(0.21, 12);
  const lights = [false, true].map((horizontal) => {
    const colors = tints.map((color) => new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    for (const x of [-120, 0, 120])
      for (const side of [-1, 1]) {
        const mast = new THREE.Group();
        mast.position.set(x, 0, 0);
        mast.rotation.y = (horizontal ? Math.PI / 2 : 0) + (side < 0 ? Math.PI : 0);
        hardware.add(mast);
        label(
          mast,
          horizontal ? (x === 0 ? "Central Ave" : x < 0 ? "Market St" : "Studio Row") : "Civic Blvd",
        );
        for (const [x, y, w, h, d] of [
          [10, 3.5, 0.15, 7, 0.15],
          [7, 7, 6.15, 0.15, 0.15],
          [4, 6.07, 0.74, 1.86, 0.45],
        ]) {
          const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), metal);
          mesh.position.set(x, y, 10);
          mast.add(mesh);
        }
        colors.forEach((color, i) => {
          const lens = new THREE.Mesh(bulb, color);
          lens.position.set(4, 6.63 - 0.56 * i, 10.24);
          mast.add(lens);
        });
      }
    return colors;
  });
  scene.add(hardware);
  batchStaticWorld(hardware);
  return (t: number) =>
    lights.forEach((set, i) => {
      const state = signalAt(t, i === 1);
      set.forEach((material, index) =>
        material.color
          .setScalar(["red", "amber", "green"][index] === state ? 1 : 0.045)
          .multiply(tints[index]),
      );
    });
}
const tints = ["#ff3152", "#ffb334", "#36ffae"].map((color) => new THREE.Color(color));

export function createTraffic(scene: THREE.Scene) {
  const showSignals = signals(scene);
  let clock = 0;
  const count = 16;
  const place = fleet(scene, count);
  const paths = [circuit(1), circuit(-1)];
  const cars = Array.from({ length: count }, (_, i) => {
    const route = paths[i % 2],
      length = route.getLength();
    const paint = new THREE.Color(
      ["#e6e5dc", "#284862", "#a22932", "#454750", "#2d645e", "#b86837", "#8b95aa"][i % 7],
    );

    const start = ((i >> 1) * length) / 8 + (i % 2 ? 42 : 6);
    const collider = makeAabbCollider(
      "driver-" + i,
      "prop",
      "residential",
      new THREE.Vector3(),
      new THREE.Vector3(1, 1, 2),
      true,
    );
    const spec = fleetSpec(i);
    return {
      half: (spec.length * spec.scale) / 2,
      width: (spec.width * spec.scale) / 2,
      route,
      length,
      start,
      travel: start,
      speed: 0,
      odometer: 0,
      collider,
      paint,
    };
  });
  return {
    colliders: cars.map((car) => car.collider),
    reset() {
      clock = 0;
      for (const car of cars) Object.assign(car, { travel: car.start, speed: 0, odometer: 0 });
    },
    update(dt: number, player: THREE.Vector3, walkers: readonly { position: THREE.Vector3 }[] = []) {
      clock += dt;
      showSignals(clock);
      cars.forEach((car, i) => {
        const { length, route } = car;
        const pos = route.getPoint(car.travel / length);
        const direction = route
          .getPoint(((car.travel + 0.25) % length) / length)
          .sub(pos)
          .normalize();
        const leader = cars[(i + 2) % count];
        const ahead = (leader.travel - car.travel + length) % length;
        const dx = player.x - pos.x,
          dz = player.z - pos.z;
        const gap = dx * direction.x + dz * direction.z;
        const inLane = player.y < 3 && gap > 0 && Math.abs(dx * direction.z - dz * direction.x) < 2.85;
        const distance = -pos.z * direction.z;
        const stopLine =
          Math.abs(direction.z) > 0.99 && distance > 11 && signalAt(clock, false) !== "green"
            ? distance - 11.8 - car.half
            : Infinity;
        let crossing = Infinity;
        for (const walker of walkers) {
          const x = walker.position.x - pos.x,
            z = walker.position.z - pos.z;
          const along = x * direction.x + z * direction.z;
          if (along > 0 && along < 23 && Math.abs(x * direction.z - z * direction.x) < 2.35)
            crossing = Math.min(crossing, along - car.half - 1.6);
        }
        const clearance = Math.max(
          0,
          Math.min(
            crossing,
            stopLine,
            ahead - car.half - leader.half - 1.6,
            inLane ? gap - Math.max(6, car.half + 3.7) : Infinity,
          ),
        );
        // v² = 2as for a comfortable stop. Cap the step if a cab cuts in.
        const cruise = 9 + (i % 5) * 0.65;
        const target = Math.min(cruise, Math.sqrt(2 * 4 * clearance), clearance * 2);
        const braking = target < car.speed - 0.05 || clearance < 0.4;
        car.speed = THREE.MathUtils.clamp(target, car.speed - 7 * dt, car.speed + 3.2 * dt);
        const step = Math.min(clearance, car.speed * dt);
        place(i, pos, Math.atan2(direction.x, direction.z) + Math.PI / 2, car.paint, car.odometer, braking);
        car.travel = (car.travel + step) % length;
        car.odometer += step;
        const hw = car.width * Math.abs(direction.z) + car.half * Math.abs(direction.x);
        const hd = car.width * Math.abs(direction.x) + car.half * Math.abs(direction.z);
        Object.assign(car.collider.aabb, {
          minX: pos.x - hw,
          maxX: pos.x + hw,
          minZ: pos.z - hd,
          maxZ: pos.z + hd,
          minY: 0,
          maxY: car.half > 3 ? 3 : 2,
        });
      });
    },
  };
}
