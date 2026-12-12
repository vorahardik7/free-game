import * as THREE from "three";

export interface WheelRig {
  steering: THREE.Group;
  rotor: THREE.Group;
  radius: number;
  front: boolean;
}

const AXLE = new THREE.Vector3(0, 0, 1);

/** Model forward is -X; every wheel's axle is local Z. Steering and spin have separate pivots. */
export function createWheelRig(radius: number, thickness: number, front: boolean): WheelRig {
  const steering = new THREE.Group();
  const rotor = new THREE.Group();
  const rubber = new THREE.MeshStandardMaterial({ color: "#14181b", roughness: 0.98 });
  const sidewall = new THREE.MeshStandardMaterial({ color: "#2b3337", roughness: 0.88 });
  const alloy = new THREE.MeshStandardMaterial({ color: "#b7c2c6", roughness: 0.32, metalness: 0.32 });
  const well = new THREE.MeshStandardMaterial({ color: "#3e484e", roughness: 0.55, metalness: 0.4 });

  const disc = (r: number, depth: number, material: THREE.Material, segments = 24) => {
    const geometry = new THREE.CylinderGeometry(r, r, depth, segments);
    geometry.rotateX(Math.PI / 2);
    return new THREE.Mesh(geometry, material);
  };

  // The tire is a turned profile with shoulders, bead and three tread channels.
  const wall = thickness / 2;
  const profile = [
    [0.68, -1],
    [0.86, -1.02],
    [0.958, -0.94],
    [0.993, -0.76],
    [1, -0.56],
    [0.97, -0.53],
    [0.97, -0.48],
    [1, -0.45],
    [1, -0.055],
    [0.97, -0.035],
    [0.97, 0.035],
    [1, 0.055],
    [1, 0.45],
    [0.97, 0.48],
    [0.97, 0.53],
    [1, 0.56],
    [0.993, 0.76],
    [0.958, 0.94],
    [0.86, 1.02],
    [0.68, 1],
  ].map(([r, z]) => new THREE.Vector2(radius * r, wall * z));
  const tire = new THREE.LatheGeometry(profile, 48).rotateX(Math.PI / 2);
  rubber.side = THREE.DoubleSide;
  rotor.add(new THREE.Mesh(tire, rubber));
  rotor.add(disc(radius * 0.7, thickness * 0.9, sidewall, 40));
  rotor.add(disc(radius * 0.57, thickness * 0.93, well, 40));
  rotor.add(disc(radius * 0.167, thickness + 0.048, alloy, 24));
  rotor.add(disc(radius * 0.099, thickness + 0.054, rubber, 24));
  for (const sign of [-1, 1]) {
    const lip = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.665, 0.017, 8, 44), alloy);
    lip.position.z = sign * wall;
    rotor.add(lip);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.79, 0.004, 6, 44), sidewall);
    ring.position.z = sign * (wall + 0.002);
    rotor.add(ring);
    const caliper = new THREE.Mesh(
      new THREE.BoxGeometry(0.081, 0.172, 0.035),
      new THREE.MeshStandardMaterial({ color: "#9a2724", roughness: 0.35 }),
    );
    caliper.position.set(0.183, 0, sign * (wall - 0.007));
    steering.add(caliper);
  }
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(radius * 0.102, radius * 0.53, thickness + 0.033),
      alloy,
    );
    spoke.geometry.translate(0, radius * 0.395, 0);
    spoke.rotation.z = (i * Math.PI * 2) / 5;
    rotor.add(spoke);
    const fork = new THREE.Mesh(new THREE.BoxGeometry(0.022, radius * 0.412, thickness + 0.022), alloy);
    fork.geometry.rotateZ(0.34);
    fork.position.set(-0.035, 0.197, 0);
    spoke.add(fork);
    const lug = disc(radius * 0.021, thickness + 0.055, well, 8);
    lug.position.y = 0.056;
    spoke.add(lug);
  }

  steering.add(rotor);
  steering.name = front ? "front-wheel-steering" : "rear-wheel-steering";
  rotor.name = "wheel-rotor";
  rotor.traverse((object) => {
    if (object instanceof THREE.Mesh) object.castShadow = true;
  });
  return { steering, rotor, radius, front };
}

export function advanceWheels(wheels: WheelRig[], distance: number, steer: number, dt: number): void {
  const blend = 1 - Math.exp(-12 * dt);
  for (const wheel of wheels) {
    wheel.rotor.rotateOnAxis(AXLE, distance / wheel.radius);
    wheel.steering.rotation.y = THREE.MathUtils.lerp(
      wheel.steering.rotation.y,
      wheel.front ? steer * 0.35 : 0,
      blend,
    );
  }
}
