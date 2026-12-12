import { roadHeight } from "./coast";
import * as THREE from "three";
import type { MapPoint } from "./navigation";

// Stamp luminous arrows down the route with one draw call.
export function createGuide(scene: THREE.Scene) {
  const shape = new THREE.Shape();
  shape.moveTo(-0.86, -0.65);
  for (const [x, y] of [
    [0, 0.1],
    [0.86, -0.65],
    [0.86, 0],
    [0, 0.8],
    [-0.86, 0],
  ])
    shape.lineTo(x, y);
  shape.closePath();
  const arrows = new THREE.InstancedMesh(
    new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({
      side: THREE.DoubleSide,
      toneMapped: false,
      transparent: true,
      opacity: 0.86,
    }),
    120,
  );
  arrows.frustumCulled = false;
  scene.add(arrows);
  const stamp = new THREE.Object3D();
  return (route: MapPoint[], riding: boolean) => {
    arrows.material.color.set(riding ? "#ff598a" : "#40ffe4");
    arrows.count = 0;
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1],
        b = route[i];
      const dx = b.x - a.x,
        dz = b.z - a.z;
      const steps = Math.ceil(Math.hypot(dx, dz) / 6);
      stamp.rotation.y = Math.atan2(dx, dz);
      for (let j = 0; j < steps && arrows.count < 120; j++) {
        stamp.position.set(a.x + (dx * j) / steps, 0.26, a.z + (dz * j) / steps);
        stamp.position.y += roadHeight(stamp.position.x, stamp.position.z);
        stamp.updateMatrix();
        arrows.setMatrixAt(arrows.count++, stamp.matrix);
      }
    }
    arrows.instanceMatrix.needsUpdate = true;
  };
}
