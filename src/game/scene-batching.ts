import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** Merge static geometry by material and neighborhood, retaining useful frustum culling. */
export function batchStaticWorld(root: THREE.Group): void {
  root.updateMatrixWorld(true);
  const buckets = new Map<string, { material: THREE.Material; geometries: THREE.BufferGeometry[]; shadow: boolean }>();
  const originals: THREE.Mesh[] = [];
  const originalGeometries = new Set<THREE.BufferGeometry>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh || Array.isArray(object.material)) return;
    const material = object.material;
    if (material.transparent) return;
    const position = new THREE.Vector3().setFromMatrixPosition(object.matrixWorld);
    const key = `${material.uuid}:${Math.floor(position.x / 72)}:${Math.floor(position.z / 72)}:${object.castShadow}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { material, geometries: [], shadow: object.castShadow };
      buckets.set(key, bucket);
    }
    const geometry = object.geometry.clone().applyMatrix4(object.matrixWorld);
    bucket.geometries.push(geometry);
    originals.push(object);
    originalGeometries.add(object.geometry);
  });
  for (const bucket of buckets.values()) {
    const geometry = mergeGeometries(bucket.geometries);
    if (!geometry) throw new Error("Static world geometry could not be merged");
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, bucket.material);
    mesh.castShadow = bucket.shadow;
    mesh.receiveShadow = true;
    root.add(mesh);
    bucket.geometries.forEach((part) => part.dispose());
  }
  originals.forEach((mesh) => mesh.removeFromParent());
  originalGeometries.forEach((geometry) => geometry.dispose());
}
