import { grade, roadHeight } from "./coast";
import { createPlaneModel } from "./aircraft";
import * as THREE from "three";
import { createSedan } from "./sedan";
import { advanceWheels, type WheelRig } from "./wheels";
import { PLAYER_RADIUS, WORLD_CONFIG } from "./config";
import { SpatialHash, resolveMotion } from "./collision";
import { clamp } from "./math";
import { canPlaneTakeoff } from "./sim-rules";
import type { VehicleId, VehicleState } from "./types";

export interface VehicleInput {
  throttle: number;
  steer: number;
  ascend: number;
  descend: number;
  boost: boolean;
  brake?: boolean;
  wet?: number;
  handling?: number;
  power?: number;
}

export interface VehicleVisuals {
  groups: Record<VehicleId, THREE.Group>;
  planePropeller: THREE.Mesh;
  propellerDisc: THREE.Object3D;
  cabWheels: WheelRig[];
  sprungBody: THREE.Group;
  paint: THREE.MeshStandardMaterial;
  brakeLights: THREE.MeshStandardMaterial;
  reverseLights: THREE.MeshStandardMaterial;
  exhaust: THREE.Group;
  lastWheelPosition: THREE.Vector3 | null;
  lastWheelVehicle: VehicleId;
}

export interface VehicleUpdateResult {
  impactSeverity: number;
  collided: boolean;
  onRunway: boolean;
}

const BASE_FORWARD = new THREE.Vector3(0, 0, 1);

const carConfig = {
  cab: { maxForward: 22, maxReverse: 14, accel: 14, reverseAccel: 18, drag: 0.955, turnRate: 1.45 },
};

const planeConfig = {
  groundMaxForward: 42,
  groundReverse: 7,
  minAirSpeed: 12,
  maxAirSpeed: 54,
  accel: 22,
  dragGround: 0.965,
  dragAir: 0.996,
  turnGround: 1.38,
  turnAir: 1.8,
  climbRate: 12,
  gravity: 4.8,
};

export function createVehicleVisuals(scene: THREE.Scene): VehicleVisuals {
  const cab = createSedan();
  // Pitch and roll move the coachwork, while all four tire patches stay grounded.
  const sprungBody = new THREE.Group();
  const steering = new Set(cab.wheels.map((w) => w.steering));
  for (const child of [...cab.group.children]) {
    if (!(child instanceof THREE.Group && steering.has(child))) sprungBody.add(child);
  }
  cab.group.add(sprungBody);
  const plane = createPlaneModel();

  cab.group.castShadow = true;
  plane.group.castShadow = true;

  scene.add(cab.group, plane.group);
  plane.group.visible = false;

  return {
    groups: {
      cab: cab.group,
      plane: plane.group,
    },
    planePropeller: plane.propeller,
    propellerDisc: plane.propeller.getObjectByName("propeller-disc")!,
    cabWheels: cab.wheels,
    sprungBody,
    paint: cab.paint,
    exhaust: cab.exhaust,
    brakeLights: cab.brakeLights,
    reverseLights: cab.reverseLights,
    lastWheelPosition: null,
    lastWheelVehicle: "cab",
  };
}

export function createInitialVehicleState(): VehicleState {
  return {
    id: "cab",
    mode: "ground",
    position: new THREE.Vector3(0, 1, 0),
    heading: 0,
    speed: 0,
    verticalSpeed: 0,
    rollDistance: 0,
    lastImpact: 0,
    steering: 0,
    slip: 0,
    pitch: 0,
    pitchRate: 0,
  };
}

export function switchVehicle(state: VehicleState, visuals: VehicleVisuals, next: VehicleId): void {
  if (state.id === next) {
    return;
  }

  state.id = next;
  visuals.groups.cab.visible = next === "cab";
  visuals.groups.plane.visible = next === "plane";

  if (next === "plane") {
    state.mode = "ground";
    state.position.y = 1 + roadHeight(state.position.x, state.position.z);
    state.rollDistance = 0;
    state.verticalSpeed = 0;
    state.speed = clamp(state.speed, 0, planeConfig.groundMaxForward);
  } else {
    state.mode = "ground";
    state.position.y = 1 + roadHeight(state.position.x, state.position.z);
    state.verticalSpeed = 0;
    state.rollDistance = 0;
    state.speed = clamp(state.speed, -carConfig.cab.maxReverse, carConfig.cab.maxForward);
  }
}

function onRunway(
  position: THREE.Vector3,
  runwayBounds: { minX: number; maxX: number; minZ: number; maxZ: number },
): boolean {
  return (
    position.x >= runwayBounds.minX &&
    position.x <= runwayBounds.maxX &&
    position.z >= runwayBounds.minZ &&
    position.z <= runwayBounds.maxZ
  );
}

function updateGroundVehicle(
  state: VehicleState,
  input: VehicleInput,
  dt: number,
  hash: SpatialHash,
): VehicleUpdateResult {
  const conf = carConfig.cab;
  const boostMul = input.boost ? 1.7 : 1;
  const before = state.speed;
  const wet = input.wet ?? 0;
  const maxForward = conf.maxForward * boostMul * (input.power ?? 1);
  const isReversing = input.throttle < 0;
  const accel = isReversing ? conf.reverseAccel : conf.accel * (input.power ?? 1) * (input.boost ? 1.45 : 1);
  const opposing = state.speed * input.throttle < 0;
  state.speed += input.throttle * (opposing ? 32 : accel) * dt;

  const accelerating = Math.abs(input.throttle) >= 0.01;
  if (input.brake) {
    const amount = 38 * (1 - wet * 0.14) * dt;
    state.speed = Math.sign(state.speed) * Math.max(0, Math.abs(state.speed) - amount);
  } else if (!accelerating) {
    state.speed *= Math.exp(-1.25 * dt);
    if (Math.abs(state.speed) < 0.35) state.speed = 0;
  }

  // Ease out of boost instead of snapping back to cruise speed.
  state.speed = clamp(state.speed, -conf.maxReverse * boostMul, Math.max(maxForward, before - 18 * dt));
  const speed = Math.abs(state.speed);
  state.steering = THREE.MathUtils.damp(state.steering, input.steer, input.steer ? 12 : 17, dt);
  const handbrake = input.brake && speed > 8 && Math.abs(input.steer) > 0.4;
  const yaw =
    ((state.steering * conf.turnRate * Math.min(speed / 5, 1)) / (1 + speed / 48)) *
    (input.handling ?? 1) *
    (handbrake ? 1.62 : 1);
  state.heading += yaw * dt * Math.sign(state.speed);
  const slipGoal = -yaw * Math.min(1, speed / 18) * (handbrake ? 0.53 : 0.052 + wet * 0.12);
  state.slip = THREE.MathUtils.damp(state.slip, slipGoal, handbrake ? 9 : 6 - wet * 2, dt);
  const direction = state.heading + state.slip * Math.sign(state.speed);
  const delta = new THREE.Vector3(
    Math.sin(direction) * state.speed * dt,
    0,
    Math.cos(direction) * state.speed * dt,
  );
  // Damped suspension response, independent of render frame rate.
  const target = clamp(((before - state.speed) / dt) * 0.0016, -0.05, 0.066);
  state.pitchRate += ((target - state.pitch) * 160 - 18 * state.pitchRate) * dt;
  state.pitch += state.pitchRate * dt;
  const result = resolveMotion(
    state.position,
    delta,
    PLAYER_RADIUS.cab,
    hash,
    ({ aabb }) => aabb.minY <= state.position.y + 1.3 && aabb.maxY >= state.position.y - 1.1,
  );
  state.position.copy(result.position);
  state.position.y = 1 + roadHeight(state.position.x, state.position.z);

  state.position.x = clamp(state.position.x, -WORLD_CONFIG.worldLimit, WORLD_CONFIG.worldLimit);
  state.position.z = clamp(state.position.z, -WORLD_CONFIG.worldLimit, WORLD_CONFIG.worldLimit);

  const impactSpeed = Math.abs(state.speed);
  if (result.hit) {
    // Keep a little drive so a curb tap cannot pin the cab at rest.
    state.speed *= Math.max(accelerating ? 0.28 : 0, 1 - result.blockedRatio);
  }
  const impactSeverity = result.hit ? clamp((result.blockedRatio * impactSpeed) / 20, 0, 0.8) : 0;
  state.lastImpact = impactSeverity;

  return {
    impactSeverity,
    collided: result.hit,
    onRunway: false,
  };
}

function updatePlane(
  state: VehicleState,
  input: VehicleInput,
  dt: number,
  hash: SpatialHash,
  runwayBounds: { minX: number; maxX: number; minZ: number; maxZ: number },
): VehicleUpdateResult {
  const beforeSpeed = Math.abs(state.speed);
  let collided = false;

  const nowOnRunway = onRunway(state.position, runwayBounds);

  if (state.mode !== "airborne") {
    const groundBoost = input.boost ? 1.28 : 1;
    state.speed += input.throttle * planeConfig.accel * groundBoost * dt;
    if ((state.speed > 0.5 && input.throttle < -0.1) || (state.speed < -0.5 && input.throttle > 0.1)) {
      state.speed *= Math.pow(0.84, dt * 60);
    }
    if (Math.abs(input.throttle) < 0.01) {
      state.speed *= Math.pow(planeConfig.dragGround, dt * 60);
    }
    if (input.brake) state.speed = Math.sign(state.speed) * Math.max(0, Math.abs(state.speed) - 38 * dt);
    state.speed = clamp(
      state.speed,
      -planeConfig.groundReverse,
      planeConfig.groundMaxForward * (input.boost ? 1.22 : 1),
    );

    const speedRatio = Math.abs(state.speed) / planeConfig.groundMaxForward;
    const steerInfluence = speedRatio < 0.04 ? 0 : clamp(speedRatio, 0.18, 1);
    const steerDirection = state.speed >= 0 ? 1 : -1;
    state.heading += input.steer * planeConfig.turnGround * dt * steerInfluence * steerDirection;
    const groundDelta = new THREE.Vector3(
      Math.sin(state.heading) * state.speed * dt,
      0,
      Math.cos(state.heading) * state.speed * dt,
    );
    const resolve = resolveMotion(
      state.position,
      groundDelta,
      PLAYER_RADIUS.planeGround,
      hash,
      ({ aabb }) => aabb.minY <= state.position.y + 3 && aabb.maxY >= state.position.y - 1.1,
    );
    state.position.copy(resolve.position);
    state.position.y = 1 + roadHeight(state.position.x, state.position.z);

    if (resolve.hit) {
      collided = true;
      state.speed *= 1 - resolve.blockedRatio;
    }

    if (nowOnRunway && input.throttle > 0.05 && state.speed > 2) {
      state.rollDistance += Math.abs(state.speed * dt);
      if (state.speed > planeConfig.minAirSpeed) {
        state.mode = "takeoff-roll";
      }
    } else if (!nowOnRunway) {
      state.mode = "ground";
      state.rollDistance = 0;
    }

    if (
      canPlaneTakeoff(
        nowOnRunway,
        state.speed,
        state.rollDistance,
        WORLD_CONFIG.runwayTakeoffSpeed,
        WORLD_CONFIG.runwayRollDistance,
      )
    ) {
      state.mode = "airborne";
      state.position.y = 2.2;
      state.verticalSpeed = 5.6;
      state.rollDistance = 0;
    }

    // Arcade assist: Q should always let the player fly without strict runway gating.
    if (state.mode !== "airborne" && input.ascend > 0.2 && state.speed > 2) {
      state.mode = "airborne";
      state.position.y += 1.05;
      state.verticalSpeed = 2.6;
      state.rollDistance = 0;
      state.speed = Math.max(state.speed, planeConfig.minAirSpeed);
    }
  } else {
    state.speed += input.throttle * planeConfig.accel * (input.boost ? 1.2 : 1) * dt;
    state.speed *= Math.pow(planeConfig.dragAir, dt * 60);
    state.speed = clamp(
      state.speed,
      planeConfig.minAirSpeed,
      planeConfig.maxAirSpeed * (input.boost ? 1.22 : 1),
    );

    state.heading += input.steer * planeConfig.turnAir * dt;
    const lift = clamp((state.speed - 14) * 0.22, 0.2, 5.4);
    const verticalTarget = input.ascend > 0.2 ? 6.4 + lift * 0.45 : input.descend > 0.2 ? -5.8 : 0;
    const smoothing = 1 - Math.exp(-dt * 3.2);
    state.verticalSpeed = THREE.MathUtils.lerp(state.verticalSpeed, verticalTarget, smoothing);
    state.verticalSpeed -= planeConfig.gravity * dt * 0.1;
    state.verticalSpeed = clamp(state.verticalSpeed, -7, 10);

    const airDelta = new THREE.Vector3(
      Math.sin(state.heading) * state.speed * dt,
      0,
      Math.cos(state.heading) * state.speed * dt,
    );
    const airResult = resolveMotion(
      state.position,
      airDelta,
      PLAYER_RADIUS.planeAir,
      hash,
      (collider) =>
        state.position.y - 1.4 <= collider.aabb.maxY && state.position.y + 1.4 >= collider.aabb.minY,
    );
    state.position.copy(airResult.position);
    if (airResult.hit) {
      collided = true;
      state.speed *= Math.max(0.35, 1 - airResult.blockedRatio);
    }
    const nextY = state.position.y + state.verticalSpeed * dt;
    // Swept vertical contact catches a descending plane crossing a rooftop.
    const terrain = 1 + roadHeight(state.position.x, state.position.z);
    let floor = terrain;
    for (const collider of hash.query(state.position, PLAYER_RADIUS.planeAir)) {
      if (!collider.blocking) continue;
      const b = collider.aabb;
      const dx = state.position.x - clamp(state.position.x, b.minX, b.maxX);
      const dz = state.position.z - clamp(state.position.z, b.minZ, b.maxZ);
      if (dx * dx + dz * dz > PLAYER_RADIUS.planeAir ** 2) continue;
      if (state.position.y >= b.maxY + 1.4 && nextY < b.maxY + 1.4) floor = Math.max(floor, b.maxY + 1.4);
    }
    state.position.y = Math.max(floor, nextY);
    if (floor > terrain) {
      state.verticalSpeed = Math.max(0, state.verticalSpeed);
      collided = true;
    }

    // Smooth touchdown: gradually reduce vertical speed as we approach ground
    if (state.position.y < terrain + 2.5 && state.verticalSpeed < 0) {
      const groundProximity = clamp((terrain + 2.5 - state.position.y) / 2.5, 0, 1);
      state.verticalSpeed *= 1 - groundProximity * 0.15;
    }
    if (state.position.y < terrain + 0.1) {
      state.position.y = terrain;
      state.mode = "landing-roll";
      state.verticalSpeed = 0;
      state.speed = Math.max(state.speed, 13);
    }
  }

  if (state.mode === "landing-roll" && state.speed < 9.5) {
    state.mode = "ground";
  }

  state.position.x = clamp(state.position.x, -WORLD_CONFIG.worldLimit, WORLD_CONFIG.worldLimit);
  state.position.z = clamp(state.position.z, -WORLD_CONFIG.worldLimit, WORLD_CONFIG.worldLimit);
  state.position.y = clamp(state.position.y, 1, 70);

  const afterSpeed = Math.abs(state.speed);
  const impactSeverity = collided ? clamp(0.25 + Math.abs(beforeSpeed - afterSpeed) * 0.08, 0.25, 0.75) : 0;
  state.lastImpact = impactSeverity;

  return {
    impactSeverity,
    collided,
    onRunway: nowOnRunway,
  };
}

export function updateVehiclePhysics(
  state: VehicleState,
  input: VehicleInput,
  dt: number,
  hash: SpatialHash,
  runwayBounds: { minX: number; maxX: number; minZ: number; maxZ: number },
): VehicleUpdateResult {
  if (state.id === "plane") {
    return updatePlane(state, input, dt, hash, runwayBounds);
  }
  return updateGroundVehicle(state, input, dt, hash);
}

export function applyVehicleVisuals(
  state: VehicleState,
  visuals: VehicleVisuals,
  timeSec: number,
  steer: number,
  dt = 1 / 60,
): void {
  const active = visuals.groups[state.id];
  active.position.copy(state.position);
  active.position.y -= 0.95;
  active.rotation.order = "YXZ";
  active.rotation.y = state.heading + Math.PI / 2;
  const blend = 1 - Math.exp(-8 * dt);

  if (state.id === "plane") {
    active.rotation.z = THREE.MathUtils.lerp(active.rotation.z, -state.verticalSpeed * 0.035, blend);
    active.rotation.x = THREE.MathUtils.lerp(
      active.rotation.x,
      state.mode === "airborne" ? -steer * 0.36 : 0,
      blend,
    );
    visuals.propellerDisc.visible = Math.abs(state.speed) > 6;
    visuals.planePropeller.rotation.x += Math.min(Math.abs(state.speed) * 12, 75) * dt;
  } else {
    active.position.y += 0.083;
    const slope = state.position.y > 1 ? (grade(state.position.x + 1) - grade(state.position.x - 1)) / 2 : 0;
    const rise =
      (roadHeight(state.position.x, state.position.z + 1) -
        roadHeight(state.position.x, state.position.z - 1)) /
      2;
    const c = Math.cos(active.rotation.y),
      s = Math.sin(active.rotation.y);
    active.rotation.z = Math.atan(slope * c - rise * s);
    active.rotation.x = -Math.atan(slope * s + rise * c);
    visuals.reverseLights.emissiveIntensity = state.speed < -0.1 ? 2.2 : 0;
    const body = visuals.sprungBody;
    body.rotation.z = state.pitch;
    body.rotation.x = THREE.MathUtils.lerp(
      body.rotation.x,
      -state.steering * Math.min(Math.abs(state.speed) / 22, 1) * 0.075,
      blend,
    );
    body.position.y = Math.sin(timeSec * 11) * Math.min(Math.abs(state.speed) * 0.001, 0.018);
    const previous = visuals.lastWheelPosition;
    const traveled = previous ? Math.hypot(state.position.x - previous.x, state.position.z - previous.z) : 0;
    // Distance comes from resolved movement, so blocked wheels stop and recovery never spins them.
    const distance =
      visuals.lastWheelVehicle === "cab" && traveled <= Math.abs(state.speed) * dt + 0.5
        ? traveled * Math.sign(state.speed)
        : 0;
    advanceWheels(visuals.cabWheels, distance, state.steering, dt);
  }
  visuals.lastWheelPosition ??= new THREE.Vector3();
  visuals.lastWheelPosition.copy(state.position);
  visuals.lastWheelVehicle = state.id;
}

export function getVehicleForward(state: VehicleState): THREE.Vector3 {
  return BASE_FORWARD.clone()
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), state.heading)
    .normalize();
}
