import { movingLandmarks } from "./city-life";
import { cityDetails } from "./places";
import { buildCoast } from "./coast";
import * as THREE from "three";
import { airportOffset } from "./city";
import type { Site } from "./buildings";
import { makeAabbCollider } from "./collision";
import { stops } from "./dispatch";
import { createCityArt } from "./facade-art";
import { Masonry } from "./masonry";
import { seededRng } from "./math";
import {
  buildBridges,
  buildDowntown,
  buildHills,
  buildOldTown,
  buildParks,
  buildSkyport,
  buildWaterfront,
  dressSidewalks,
} from "./neighborhoods";
import type { Collider, ZoneId } from "./types";

export interface Planting {
  kind: "oak" | "pine" | "canopy" | "palm";
  x: number;
  z: number;
}

/** Draw every neighborhood into shared buffers and collect its solids and trees. */
export function buildDistricts(
  root: THREE.Object3D,
  colliders: Collider[],
  zoneAt: (x: number, z: number) => ZoneId,
) {
  const art = createCityArt();
  const k = new Masonry(art);
  const plantings: Planting[] = [];
  const site: Site = {
    k,
    rng: seededRng(4815),
    solid(x0, x1, z0, z1, height, from) {
      const [a, b] = k.world(x0, z0),
        [c, d] = k.world(x1, z1),
        low = from === undefined ? 0 : k.baseline + from,
        high = k.baseline + height;
      const center = new THREE.Vector3((a + c) / 2, (low + high) / 2, (b + d) / 2);
      // Footprints share party walls; a hair of clearance absorbs rounding.
      const half = new THREE.Vector3(
        Math.abs(c - a) / 2 - 0.005,
        (high - low) / 2,
        Math.abs(d - b) / 2 - 0.005,
      );
      // Setback tiers stand above a base footprint, so only aircraft can meet them.
      const kind = from === undefined ? "building" : "barrier";
      colliders.push(
        makeAabbCollider(`${kind}-${colliders.length}`, kind, zoneAt(center.x, center.z), center, half),
      );
    },
    tree(kind, x, z) {
      const [wx, wz] = k.world(x, z);
      plantings.push({ kind, x: wx, z: wz });
    },
  };
  buildDowntown(site);
  buildOldTown(site);
  buildHills(site);
  buildParks(site);
  buildWaterfront(site);
  k.at(0, 0, airportOffset, 0, () => buildSkyport(site));
  buildBridges(site);
  buildCoast(site);
  cityDetails(site);
  dressSidewalks(site, stops);
  // The wheel's supports belong to the deck; its cabins animate separately.
  for (const s of [-1, 1]) {
    for (const dz of [-4, 4])
      k.beam("plaster", "#ffe9c9", [12 + s * 11, 0, 175 + dz], [12, 24, 175 + dz], 0.85);
    k.box("plaster", "#d9564c", 12 + s * 11, 0, 175, 2, 1.2, 10.4);
  }
  k.at(12, 0, 175, 0, () => site.solid(-20, 20, -5, 5, 46));
  // Festoons of bulbs lead from the portal to the wheel.
  for (const z of [141, 150, 159]) {
    for (const s of [-1, 1]) k.box("metal", "#2b2842", 12 + s * 15.5, 0, z, 0.26, 8.2, 0.26);
    for (let i = -12; i <= 12; i++)
      k.box("glow", i % 2 ? "#ffdf8c" : "#ff9eb0", 12 + i * 1.28, 5.9 + i * i * 0.015, z, 0.26, 0.34, 0.26);
  }
  root.add(k.build());
  movingLandmarks(root, art);
  return plantings;
}

export function pierWheel(scene: THREE.Scene) {
  const hub = new THREE.Group();
  hub.position.set(12, 24, 175);
  scene.add(hub);
  const rim = new THREE.MeshBasicMaterial({ color: "#ff5586", toneMapped: false, fog: false });
  const lamp = new THREE.MeshBasicMaterial({ color: "#fff3bb", toneMapped: false, fog: false });
  const glass = new THREE.MeshStandardMaterial({ color: "#292542" });
  const paint = new THREE.MeshStandardMaterial({ color: "#ff4c63" });
  const tire = new THREE.TorusGeometry(20, 0.36, 6, 84);
  for (const z of [-1.6, 1.6]) {
    const hoop = new THREE.Mesh(tire, rim);
    hoop.position.z = z;
    hub.add(hoop);
  }
  const cabins: THREE.Group[] = [];
  const rail = new THREE.BoxGeometry(0.21, 40, 0.2);
  const body = new THREE.BoxGeometry(3.7, 1.4, 3.5);
  const window = new THREE.BoxGeometry(3.2, 1.7, 3.2);
  for (let i = 0; i < 16; i++) {
    const theta = (i * Math.PI) / 8;
    if (i < 8) {
      const bar = new THREE.Mesh(rail, lamp);
      bar.rotation.z = theta;
      hub.add(bar);
    }
    const pod = new THREE.Group();
    pod.position.set(Math.sin(theta) * 20, Math.cos(theta) * 20, 0);
    const seat = new THREE.Mesh(body, i % 2 ? rim : paint);
    seat.position.y = -1.5;
    const top = new THREE.Mesh(body, lamp);
    top.scale.y = 0.25;
    top.position.y = 0.9;
    pod.add(seat, top, new THREE.Mesh(window, glass));
    hub.add(pod);
    cabins.push(pod);
  }
  hub.add(new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 6, 24).rotateX(Math.PI / 2), lamp));
  return (t: number) => {
    hub.rotation.z = t * 0.115;
    for (const c of cabins) c.rotation.z = -hub.rotation.z;
  };
}
