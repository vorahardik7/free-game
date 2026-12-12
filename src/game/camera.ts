import * as THREE from "three";
import type { VehicleState } from "./types";
import { clamp } from "./math";

interface CameraRigState {
  velocity: THREE.Vector3;
  lookVelocity: THREE.Vector3;
  lookTarget: THREE.Vector3;
}

export interface CameraController {
  update: (state: VehicleState, dt: number, curb?: number) => void;
}

const UP = new THREE.Vector3(0, 1, 0);

function damping(
  current: THREE.Vector3,
  target: THREE.Vector3,
  velocity: THREE.Vector3,
  smoothTime: number,
  dt: number,
): THREE.Vector3 {
  const omega = 2 / Math.max(0.0001, smoothTime);
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);

  const change = current.clone().sub(target);
  const temp = velocity.clone().addScaledVector(change, omega).multiplyScalar(dt);
  velocity.sub(temp.clone().multiplyScalar(omega)).multiplyScalar(exp);

  return target.clone().add(change.add(temp).multiplyScalar(exp));
}

export function createCameraController(
  camera: THREE.PerspectiveCamera,
  occluders: THREE.Object3D[],
): CameraController {
  let initialized = false;
  const raycaster = new THREE.Raycaster();
  const rig: CameraRigState = {
    velocity: new THREE.Vector3(),
    lookVelocity: new THREE.Vector3(),
    lookTarget: new THREE.Vector3(0, 1, 0),
  };

  return {
    update(state, dt, curb = 0) {
      const speed = Math.abs(state.speed);
      const isPlane = state.id === "plane";
      const offset = isPlane
        ? new THREE.Vector3(0, 5.45, -13.8)
        : new THREE.Vector3(0, 3.55, camera.aspect < 0.8 ? -11.6 : -8.45);

      if (isPlane && state.mode === "airborne") {
        offset.y = 6.5;
        offset.z = -15.8;
      }

      if (isPlane) {
        // Three-quarter view on the apron, smoothly tracking behind on the roll.
        const parked = state.mode === "airborne" ? 0 : 1 - THREE.MathUtils.smoothstep(speed, 0, 12);
        offset.lerp(new THREE.Vector3(8.4, 4.1, -7.1), parked);
        offset.multiplyScalar(Math.max(1, 1.04 / camera.aspect));
      }
      const pace = THREE.MathUtils.smoothstep(speed, 3, 34);
      if (!isPlane) {
        offset.z -= 1.55 * pace;
        offset.y += 0.38 * pace - state.pitch * 3;
        offset.x -= state.steering * pace * 0.92;
      }
      if (curb && !isPlane && camera.aspect > 0.9) offset.set(curb * 4.4, 2.8, -6.6);
      offset.applyAxisAngle(UP, state.heading);

      const desired = state.position.clone().add(offset);
      const look = state.position.clone();
      look.y += isPlane ? 2.15 : 1.62;
      if (!isPlane && !curb) {
        look.add(
          new THREE.Vector3(state.steering * 1.3 * pace, 0, 2.4 * pace).applyAxisAngle(UP, state.heading),
        );
      }

      if (curb && !isPlane && camera.aspect > 0.9) {
        look.add(new THREE.Vector3(curb * 1.2, -1.05, 0).applyAxisAngle(UP, state.heading));
      }
      const rayDirection = desired.clone().sub(look);
      const desiredDistance = rayDirection.length();
      rayDirection.normalize();
      raycaster.set(look, rayDirection);
      raycaster.far = desiredDistance;

      const hits = raycaster.intersectObjects(occluders, true);
      if (hits.length > 0) {
        const hitDist = Math.max(0.8, hits[0].distance - 1.2);
        desired.copy(look.clone().add(rayDirection.multiplyScalar(hitDist)));
      }

      const fovTarget = isPlane ? 55 + clamp(speed * 0.26, 0, 13) : 58 + clamp(speed * 0.8, 0, 14);
      if (!initialized) {
        camera.position.copy(desired);
        rig.lookTarget.copy(look);
        camera.fov = fovTarget;
        initialized = true;
      }
      const smoothTime = curb ? 0.36 : isPlane ? 0.13 : 0.16;
      const smoothedPos = damping(camera.position, desired, rig.velocity, smoothTime, dt);
      camera.position.copy(smoothedPos);
      // Pull in immediately; only ease back out after the obstruction clears.
      if (hits.length > 0) {
        camera.position.copy(desired);
        rig.velocity.set(0, 0, 0);
      }

      const lookSmoothTime = isPlane ? 0.16 : 0.1;
      rig.lookTarget = damping(rig.lookTarget, look, rig.lookVelocity, lookSmoothTime, dt);
      camera.lookAt(rig.lookTarget);

      camera.fov = THREE.MathUtils.lerp(camera.fov, fovTarget, 1 - Math.exp(-5 * dt));
      camera.updateProjectionMatrix();
    },
  };
}
