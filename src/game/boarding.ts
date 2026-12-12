import * as THREE from "three";
import type { Stop } from "./dispatch";
import { smoothstep } from "./math";

// The same path runs backwards on exit. The rider rounds the trailing
// edge of the door before stepping across the sill and turning to sit.
export function boardingPath(origin: THREE.Vector3, heading: number, stop: Stop) {
  const forward = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
  const outward = new THREE.Vector3(forward.z, 0, -forward.x);
  const side = outward.x * stop.normal.x + outward.z * stop.normal.z >= 0 ? 1 : -1;
  outward.multiplyScalar(side);
  const at = (rear: number, offset: number, y: number) =>
    origin.clone().addScaledVector(forward, -rear).addScaledVector(outward, offset).setY(y);
  const curb = new THREE.Vector3(stop.walk.x, 0.26, stop.walk.z);
  const corner = at(1.07, 2.47, 0.16);
  const step = at(0.62, 1.53, 0.12);
  const seat = at(0.54, 0.55, 0.11);
  const walk = Math.max(0.42, curb.distanceTo(corner) / 1.82);
  const duration = walk + 1.52;
  const direction = corner.clone().sub(curb);
  const approach = Math.atan2(direction.x, direction.z);
  const facing = heading - (side * Math.PI) / 2;
  const blendAngle = (a: number, b: number, k: number) =>
    a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
  function sample(time: number, exit: boolean) {
    const t = exit ? duration - time : time;
    const u = t - walk;
    const door = smoothstep(-0.45, 0.09, u) * (1 - smoothstep(1.06, 1.52, u));
    const seated = smoothstep(0.59, 1.12, u);
    const position = curb.clone().lerp(corner, Math.min(1, t / walk));
    if (u > 0) position.lerpVectors(corner, step, Math.min(1, u / 0.53));
    if (u > 0.53) position.lerpVectors(step, seat, smoothstep(0.53, 1.13, u));
    const yaw = blendAngle(approach, facing, smoothstep(-0.24, 0.2, u)) + (exit ? Math.PI : 0);
    return {
      position,
      door,
      seated,
      lean: smoothstep(0.25, 0.66, u) * (1 - smoothstep(0.81, 1.14, u)),
      heading: blendAngle(yaw, heading, seated),
      speed: (u < 0 ? curb.distanceTo(corner) / walk : 1.78) * (1 - smoothstep(0.36, 0.72, u)),
    };
  }
  return { curb, side, duration, sample };
}
