import { coast, coastExit, circle, deck } from "./coast";
import {
  gardenStreet,
  airportOffset,
  block,
  bridgeCenter,
  bridgeHalf,
  roadLink,
  street,
  terminalZ,
} from "./city";
import { buildDistricts, type Planting } from "./landmarks";
import { grassTexture, pavingTexture } from "./facade-art";
import * as THREE from "three";
import { stops } from "./dispatch";
import { plantTrees } from "./trees";
import { fleet, fleetSpec } from "./sedan";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { batchStaticWorld } from "./scene-batching";
import { SIDEWALK_WIDTH, WORLD_CONFIG, worldMapBounds } from "./config";
import { randRange, seededRng } from "./math";
import { makeAabbCollider } from "./collision";
import type { Collider, RoadTile, SidewalkNode, WorldBuildResult } from "./types";

type WorldZone = "downtown" | "residential" | "park" | "airport" | "waterfront";

interface TileConnectivity {
  N: boolean;
  E: boolean;
  S: boolean;
  W: boolean;
}

interface TileMeta {
  gx: number;
  gz: number;
  key: string;
  zone: WorldZone;
  road: boolean;
  isRunway: boolean;
}

function tileKey(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

function zoneFor(gx: number, gz: number): WorldZone {
  const kind = block(gx, gz);
  if (gz * WORLD_CONFIG.tileSize <= terminalZ && kind !== "~") return "airport";
  if ("PS~=".includes(kind)) return "waterfront";
  if (kind === "G") return "park";
  return kind === "D" ? "downtown" : "residential";
}

function connectivityFor({ gx, gz }: Pick<TileMeta, "gx" | "gz">): TileConnectivity {
  return {
    N: roadLink(gx, gz, gx, gz - 1),
    E: roadLink(gx, gz, gx + 1, gz),
    S: roadLink(gx, gz, gx, gz + 1),
    W: coastExit(gx, gz) || roadLink(gx, gz, gx - 1, gz),
  };
}

function classifyTile(connectivity: TileConnectivity, isRunway: boolean): RoadTile["tileType"] {
  if (isRunway) {
    return "runway";
  }

  const count = [connectivity.N, connectivity.E, connectivity.S, connectivity.W].filter(Boolean).length;

  if (count >= 4) {
    return "cross";
  }
  if (count === 3) {
    return "t-junction";
  }
  if (count === 2) {
    const straight = (connectivity.N && connectivity.S) || (connectivity.E && connectivity.W);
    return straight ? "straight" : "corner";
  }
  return "straight";
}

function pedestrianCrossing(tile: Pick<TileMeta, "gx" | "gz">) {
  const { gx, gz } = tile;
  if (
    block(gx, gz) !== "#" ||
    (gx + gz) % 3 !== 0 ||
    stops.some(({ center }) => center.x === gx * 24 && center.z === gz * 24)
  )
    return false;
  const { N, E, S, W } = connectivityFor(tile);
  return (N && S && !E && !W) || (E && W && !N && !S);
}

function shouldBeBoulevard(tile: TileMeta): boolean {
  return tile.gx === 0 || tile.gz === 0 || tile.gz === -4 || block(tile.gx, tile.gz) === "=";
}

function createRoadTiles(): { tiles: RoadTile[]; tileMeta: TileMeta[] } {
  const tiles: RoadTile[] = [];
  const tileMeta: TileMeta[] = [];

  for (let gz = -WORLD_CONFIG.gridHalf; gz <= WORLD_CONFIG.gridHalf; gz += 1) {
    for (let gx = -WORLD_CONFIG.gridHalf; gx <= WORLD_CONFIG.gridHalf; gx += 1) {
      const zone = zoneFor(gx, gz);
      const isRunway = block(gx, gz) === "R";
      const road = street(gx, gz);
      const meta: TileMeta = { gx, gz, key: tileKey(gx, gz), zone, road, isRunway };
      tileMeta.push(meta);
    }
  }

  for (const meta of tileMeta) {
    if (!meta.road) {
      continue;
    }

    const connectivity = connectivityFor(meta);
    let tileType = classifyTile(connectivity, meta.isRunway);
    if (shouldBeBoulevard(meta) && !meta.isRunway) {
      tileType = "boulevard";
    }

    tiles.push({
      id: meta.key,
      gx: meta.gx,
      gz: meta.gz,
      tileType,
      laneCount: tileType === "boulevard" || tileType === "runway" ? 4 : 2,
      speedLimit: tileType === "runway" ? 80 : tileType === "boulevard" ? 50 : 36,
      isRunway: meta.isRunway,
      sidewalks: !meta.isRunway,
    });
  }

  return { tiles, tileMeta };
}

function toWorld(gx: number, gz: number): THREE.Vector3 {
  return new THREE.Vector3(gx * WORLD_CONFIG.tileSize, 0, gz * WORLD_CONFIG.tileSize);
}

function roadMaterials() {
  return {
    asphalt: new THREE.MeshStandardMaterial({ color: "#484949", roughness: 0.9, metalness: 0.05 }),
    laneWhite: new THREE.MeshStandardMaterial({
      color: "#f5f7fb",
      roughness: 0.35,
      emissive: "#c9d4e5",
      emissiveIntensity: 0.05,
    }),
    laneYellow: new THREE.MeshStandardMaterial({
      color: "#f3bf4d",
      roughness: 0.35,
      emissive: "#7d5d12",
      emissiveIntensity: 0.1,
    }),
    crosswalk: new THREE.MeshStandardMaterial({ color: "#f8f3e3", roughness: 0.45 }),
    sidewalk: new THREE.MeshStandardMaterial({ color: "#e6d2c6", roughness: 0.84, map: pavingTexture() }),
  };
}

function addRoadVisuals(
  scene: THREE.Scene | THREE.Group,
  roadTiles: RoadTile[],
  colliders: Collider[],
  pickupAnchors: THREE.Vector3[],
): void {
  const mats = roadMaterials();
  mats.asphalt.name = "asphalt";
  mats.sidewalk.name = "paving";
  for (const paint of [mats.laneWhite, mats.laneYellow, mats.crosswalk]) paint.name = "marking";
  const tileSize = WORLD_CONFIG.tileSize;
  const roadHalf = tileSize / 2;
  const roadLookup = new Set(roadTiles.map((tile) => tile.id));

  const addLine = (x: number, z: number, w: number, d: number, material: THREE.Material): void => {
    const line = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, d), material);
    line.position.set(x, 0.12, z);
    line.receiveShadow = true;
    scene.add(line);
  };

  // World-space joints keep paving continuous through corners and into the plazas.
  const pave = (mesh: THREE.Mesh): void => {
    const position = mesh.geometry.getAttribute("position");
    const uv = mesh.geometry.getAttribute("uv");
    for (let i = 0; i < position.count; i += 1) {
      uv.setXY(i, (position.getX(i) + mesh.position.x) / 4, -(position.getZ(i) + mesh.position.z) / 4);
    }
  };

  for (const tile of roadTiles) {
    const center = toWorld(tile.gx, tile.gz);
    const sidewalkWidth = tile.isRunway ? 0 : SIDEWALK_WIDTH;
    const { N: northRoad, S: southRoad, E: eastRoad, W: westRoad } = connectivityFor(tile);

    const road = new THREE.Mesh(new THREE.BoxGeometry(tileSize + 0.1, 0.14, tileSize + 0.1), mats.asphalt);
    road.position.set(center.x, 0.07, center.z);
    road.receiveShadow = true;
    scene.add(road);

    if (tile.sidewalks) {
      const overlap = 0.4;

      const addSidewalkEdge = (axis: "x" | "z", side: number, perpStart: boolean, perpEnd: boolean): void => {
        let lo = -roadHalf - overlap;
        let hi = roadHalf + overlap;
        if (perpStart) lo = -roadHalf + sidewalkWidth;
        if (perpEnd) hi = roadHalf - sidewalkWidth;
        const span = hi - lo;
        if (span <= 0) return;
        const mid = (lo + hi) / 2;
        const w = axis === "x" ? span : sidewalkWidth + 0.2;
        const d = axis === "z" ? span : sidewalkWidth + 0.2;
        const ox = axis === "x" ? mid : side;
        const oz = axis === "z" ? mid : side;
        const ramp = pedestrianCrossing(tile) && Math.abs(mid) < 0.01;
        const geometry = new THREE.BoxGeometry(
          w,
          0.18,
          d,
          ramp && axis === "x" ? 16 : 1,
          1,
          ramp && axis === "z" ? 16 : 1,
        );
        if (ramp) {
          const vertices = geometry.getAttribute("position");
          for (let i = 0; i < vertices.count; i++) {
            const along = axis === "x" ? vertices.getX(i) : vertices.getZ(i);
            const across = axis === "x" ? vertices.getZ(i) : vertices.getX(i);
            if (vertices.getY(i) > 0 && across * side < 0 && Math.abs(along) < 2) vertices.setY(i, -0.012);
          }
          geometry.computeVertexNormals();
        }
        const mesh = new THREE.Mesh(geometry, mats.sidewalk);
        mesh.position.set(center.x + ox, 0.16, center.z + oz);
        pave(mesh);
        mesh.receiveShadow = true;
        scene.add(mesh);
      };

      if (!northRoad) addSidewalkEdge("x", -roadHalf + sidewalkWidth / 2, westRoad, eastRoad);
      if (!southRoad) addSidewalkEdge("x", roadHalf - sidewalkWidth / 2, westRoad, eastRoad);
      if (!westRoad) addSidewalkEdge("z", -roadHalf + sidewalkWidth / 2, northRoad, southRoad);
      if (!eastRoad) addSidewalkEdge("z", roadHalf - sidewalkWidth / 2, northRoad, southRoad);

      // Curb colliders at outer sidewalk edges to prevent driving onto grass
      const curbHeight = 0.5;
      const curbThickness = 0.6;
      if (!northRoad) {
        colliders.push(
          makeAabbCollider(
            `curb-n-${tile.gx},${tile.gz}`,
            "prop",
            "residential",
            new THREE.Vector3(center.x, curbHeight / 2, center.z - roadHalf),
            new THREE.Vector3(roadHalf, curbHeight / 2, curbThickness / 2),
            true,
          ),
        );
      }
      if (!southRoad) {
        colliders.push(
          makeAabbCollider(
            `curb-s-${tile.gx},${tile.gz}`,
            "prop",
            "residential",
            new THREE.Vector3(center.x, curbHeight / 2, center.z + roadHalf),
            new THREE.Vector3(roadHalf, curbHeight / 2, curbThickness / 2),
            true,
          ),
        );
      }
      if (!westRoad) {
        colliders.push(
          makeAabbCollider(
            `curb-w-${tile.gx},${tile.gz}`,
            "prop",
            "residential",
            new THREE.Vector3(center.x - roadHalf, curbHeight / 2, center.z),
            new THREE.Vector3(curbThickness / 2, curbHeight / 2, roadHalf),
            true,
          ),
        );
      }
      if (!eastRoad) {
        colliders.push(
          makeAabbCollider(
            `curb-e-${tile.gx},${tile.gz}`,
            "prop",
            "residential",
            new THREE.Vector3(center.x + roadHalf, curbHeight / 2, center.z),
            new THREE.Vector3(curbThickness / 2, curbHeight / 2, roadHalf),
            true,
          ),
        );
      }

      const cornerFillers = [
        {
          enabled: !northRoad && !westRoad,
          x: -roadHalf + sidewalkWidth / 2,
          z: -roadHalf + sidewalkWidth / 2,
        },
        {
          enabled: !northRoad && !eastRoad,
          x: roadHalf - sidewalkWidth / 2,
          z: -roadHalf + sidewalkWidth / 2,
        },
        {
          enabled: !southRoad && !westRoad,
          x: -roadHalf + sidewalkWidth / 2,
          z: roadHalf - sidewalkWidth / 2,
        },
        {
          enabled: !southRoad && !eastRoad,
          x: roadHalf - sidewalkWidth / 2,
          z: roadHalf - sidewalkWidth / 2,
        },
      ];

      cornerFillers.forEach((corner) => {
        if (!corner.enabled) {
          return;
        }
        const filler = new THREE.Mesh(
          new THREE.BoxGeometry(sidewalkWidth + 0.3, 0.19, sidewalkWidth + 0.3),
          mats.sidewalk,
        );
        filler.position.set(center.x + corner.x, 0.16, center.z + corner.z);
        pave(filler);
        filler.receiveShadow = true;
        scene.add(filler);
      });

      // Rounded curb corner caps to remove diagonal gaps at road turns/intersections.
      const cornerRadius = sidewalkWidth + 0.24;
      const makeCornerCap = (cx: number, cz: number, thetaStart: number, enabled: boolean): void => {
        if (!enabled) {
          return;
        }
        const cap = new THREE.Mesh(
          new THREE.CylinderGeometry(cornerRadius, cornerRadius, 0.18, 18, 1, false, thetaStart, Math.PI / 2),
          mats.sidewalk,
        );
        cap.position.set(cx, 0.16, cz);
        pave(cap);
        cap.receiveShadow = true;
        scene.add(cap);
      };

      makeCornerCap(center.x - roadHalf, center.z - roadHalf, 0, !northRoad && !westRoad);
      makeCornerCap(center.x + roadHalf, center.z - roadHalf, Math.PI * 1.5, !northRoad && !eastRoad);
      makeCornerCap(center.x + roadHalf, center.z + roadHalf, Math.PI, !southRoad && !eastRoad);
      makeCornerCap(center.x - roadHalf, center.z + roadHalf, Math.PI * 0.5, !southRoad && !westRoad);

      // Blocks meet an intersection diagonally. Round the kerb there so each
      // sidewalk continues around its corner instead of leaving a notch.
      for (const [dx, dz, theta] of [
        [-1, -1, 0],
        [1, -1, Math.PI * 1.5],
        [1, 1, Math.PI],
        [-1, 1, Math.PI * 0.5],
      ] as const) {
        const open = (dx < 0 ? westRoad : eastRoad) && (dz < 0 ? northRoad : southRoad);
        const diagonal = roadLookup.has(tileKey(tile.gx + dx, tile.gz + dz));
        makeCornerCap(
          center.x + dx * roadHalf,
          center.z + dz * roadHalf,
          theta,
          open && !diagonal && "DHOG".includes(block(tile.gx + dx, tile.gz + dz)),
        );
      }

      // Transition corner fills for mixed corners (one side road, one side sidewalk).
      // Square filler patches where the clipped sidewalk edge stops at a road opening.
      const transitionCorners = [
        {
          enabled: !northRoad && westRoad,
          x: -roadHalf + sidewalkWidth / 2,
          z: -roadHalf + sidewalkWidth / 2,
        },
        {
          enabled: !northRoad && eastRoad,
          x: roadHalf - sidewalkWidth / 2,
          z: -roadHalf + sidewalkWidth / 2,
        },
        {
          enabled: !southRoad && westRoad,
          x: -roadHalf + sidewalkWidth / 2,
          z: roadHalf - sidewalkWidth / 2,
        },
        { enabled: !southRoad && eastRoad, x: roadHalf - sidewalkWidth / 2, z: roadHalf - sidewalkWidth / 2 },
        {
          enabled: !westRoad && northRoad,
          x: -roadHalf + sidewalkWidth / 2,
          z: -roadHalf + sidewalkWidth / 2,
        },
        {
          enabled: !westRoad && southRoad,
          x: -roadHalf + sidewalkWidth / 2,
          z: roadHalf - sidewalkWidth / 2,
        },
        {
          enabled: !eastRoad && northRoad,
          x: roadHalf - sidewalkWidth / 2,
          z: -roadHalf + sidewalkWidth / 2,
        },
        { enabled: !eastRoad && southRoad, x: roadHalf - sidewalkWidth / 2, z: roadHalf - sidewalkWidth / 2 },
      ];
      const placedTransitions = new Set<string>();

      transitionCorners.forEach((tc) => {
        if (!tc.enabled) return;
        const key = `${tc.x},${tc.z}`;
        if (placedTransitions.has(key)) return;
        placedTransitions.add(key);
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(sidewalkWidth + 0.3, 0.19, sidewalkWidth + 0.3),
          mats.sidewalk,
        );
        mesh.position.set(center.x + tc.x, 0.16, center.z + tc.z);
        pave(mesh);
        mesh.receiveShadow = true;
        scene.add(mesh);
      });

      const anchorOffset = tileSize / 2 - 5;
      if (!northRoad) {
        pickupAnchors.push(new THREE.Vector3(center.x, 1, center.z - anchorOffset));
      }
      if (!southRoad) {
        pickupAnchors.push(new THREE.Vector3(center.x, 1, center.z + anchorOffset));
      }
      if (!eastRoad) {
        pickupAnchors.push(new THREE.Vector3(center.x + anchorOffset, 1, center.z));
      }
      if (!westRoad) {
        pickupAnchors.push(new THREE.Vector3(center.x - anchorOffset, 1, center.z));
      }
    }

    if (tile.tileType === "runway") {
      if (tile.gx === 0) {
        for (const z of [-6, 6])
          if (center.z === airportOffset - 192 || Math.sign(z) === -Math.sign(center.z - airportOffset + 192))
            addLine(0, center.z + z, 0.38, 6, mats.laneWhite);
        for (const sign of [-1, 1]) {
          addLine(sign * 14, center.z, 0.28, 24, mats.laneWhite);
          if (center.z === airportOffset - 216 || center.z === airportOffset - 168) {
            const end = center.z === airportOffset - 216 ? -1 : 1;
            for (let x = 2; x <= 11; x += 2) addLine(sign * x, center.z + end * 8, 1.1, 6, mats.laneWhite);
          }
        }
      } else {
        const x = Math.sign(center.x);
        addLine(x * 32, center.z, 0.2, 24, mats.laneYellow);
        for (let z = -10; z <= 10; z += 5) addLine(x * 28, center.z + z, 0.14, 2.5, mats.laneYellow);
      }
      continue;
    }

    // Service anchors: place on roadside edges near sidewalks so pickups aren't in traffic
    const sideOffset = WORLD_CONFIG.tileSize / 2 - 3;
    const verticalFlow = northRoad && southRoad;
    const horizontalFlow = eastRoad && westRoad;
    if (verticalFlow && !horizontalFlow) {
      pickupAnchors.push(new THREE.Vector3(center.x - sideOffset, 1, center.z));
      pickupAnchors.push(new THREE.Vector3(center.x + sideOffset, 1, center.z));
    } else if (horizontalFlow && !verticalFlow) {
      pickupAnchors.push(new THREE.Vector3(center.x, 1, center.z - sideOffset));
      pickupAnchors.push(new THREE.Vector3(center.x, 1, center.z + sideOffset));
    } else {
      // Intersection: place at corners, not center
      pickupAnchors.push(new THREE.Vector3(center.x - sideOffset, 1, center.z - sideOffset));
      pickupAnchors.push(new THREE.Vector3(center.x + sideOffset, 1, center.z + sideOffset));
    }

    if (pedestrianCrossing(tile)) {
      for (let i = -6; i <= 6; i++) {
        if (verticalFlow) addLine(center.x + i * 1.27, center.z, 0.57, 2.53, mats.crosswalk);
        else addLine(center.x, center.z + i * 1.27, 2.53, 0.57, mats.crosswalk);
      }
    }
    // Bend the center stripe around two-way corners, including both terminal turns.
    if (northRoad !== southRoad && eastRoad !== westRoad) {
      const sx = eastRoad ? 1 : -1,
        sz = southRoad ? 1 : -1;
      const geometry = new THREE.RingGeometry(11.88, 12.12, 20, 1, 0, Math.PI / 2);
      geometry.rotateX(-Math.PI / 2);
      const stripe = new THREE.Mesh(geometry, mats.laneWhite);
      stripe.rotation.y = Math.atan2(sz, -sx) - Math.PI / 4;
      stripe.position.set(center.x + sx * 12, 0.2, center.z + sz * 12);
      stripe.receiveShadow = true;
      scene.add(stripe);
      continue;
    }
    if (Number(northRoad) + Number(southRoad) + Number(eastRoad) + Number(westRoad) >= 3) {
      for (const side of [-1, 1]) {
        for (let stripe = -7; stripe <= 7; stripe += 1.4) {
          if (side < 0 ? northRoad : southRoad)
            addLine(center.x + stripe, center.z + side * 10, 0.72, 2.35, mats.crosswalk);
          if (side < 0 ? westRoad : eastRoad)
            addLine(center.x + side * 10, center.z + stripe, 2.35, 0.72, mats.crosswalk);
        }
      }
      continue;
    }
    if (verticalFlow || horizontalFlow) {
      for (const sign of [-1, 1]) {
        for (let d = -9; d <= 9; d += 6) {
          const offset = sign * 4.12;
          if (verticalFlow) addLine(center.x + offset, center.z + d, 0.12, 2.2, mats.crosswalk);
          else addLine(center.x + d, center.z + offset, 2.2, 0.12, mats.crosswalk);
        }
      }
    }
    if (tile.tileType === "boulevard") {
      const boulevardVertical = verticalFlow || (!horizontalFlow && (northRoad || southRoad));
      if (boulevardVertical) {
        addLine(center.x - 0.36, center.z, 0.2, tileSize, mats.laneYellow);
        addLine(center.x + 0.36, center.z, 0.2, tileSize, mats.laneYellow);
      } else {
        addLine(center.x, center.z - 0.36, tileSize, 0.2, mats.laneYellow);
        addLine(center.x, center.z + 0.36, tileSize, 0.2, mats.laneYellow);
      }
      continue;
    }

    if (verticalFlow && !horizontalFlow) {
      addLine(center.x, center.z, 0.24, tileSize, mats.laneWhite);
    } else if (horizontalFlow && !verticalFlow) {
      addLine(center.x, center.z, tileSize, 0.24, mats.laneWhite);
    }
  }
}

function addNature(scene: THREE.Scene | THREE.Group, plantings: Planting[], colliders: Collider[]): void {
  const positions: Record<Planting["kind"], THREE.Vector3[]> = { oak: [], pine: [], canopy: [], palm: [] };
  plantings.forEach(({ kind, x, z }, i) => {
    positions[kind].push(new THREE.Vector3(x, 0, z));
    colliders.push(
      makeAabbCollider(
        `tree-${kind}-${i}`,
        "tree",
        zoneFor(Math.round(x / WORLD_CONFIG.tileSize), Math.round(z / WORLD_CONFIG.tileSize)),
        new THREE.Vector3(x, 2, z),
        new THREE.Vector3(0.8, 2.2, 0.8),
        true,
      ),
    );
  });
  // Palms frame Central Avenue and the promenade beyond it.
  for (const side of [-1, 1]) {
    for (const z of [21, 37, 56, 74, 88, 104])
      positions.palm.push(new THREE.Vector3(side * 10.95, 0, z + side * 1.6));
  }
  for (const x of [-192, -168, -120, -96, -48, -24, 48, 72, 96, 120, 168, 192]) {
    positions.palm.push(new THREE.Vector3(x, 0, 136.6));
  }
  plantTrees(scene, positions);
}

function addParkedCars(scene: THREE.Scene | THREE.Group, roadTiles: RoadTile[], colliders: Collider[]): void {
  const rng = seededRng(33781);
  const carPositions: { pos: THREE.Vector3; angle: number; colorIdx: number }[] = [];
  const CAR_COLORS = [
    "#892432",
    "#315478",
    "#31534b",
    "#c8b59e",
    "#40434a",
    "#e2e8f0",
    "#1e293b",
    "#829ba4",
    "#c96136",
    "#cbcbd0",
  ];

  for (const tile of roadTiles) {
    if (
      gardenStreet(tile.gx, tile.gz) ||
      pedestrianCrossing(tile) ||
      tile.tileType !== "straight" ||
      tile.gz * WORLD_CONFIG.tileSize <= terminalZ
    )
      continue;

    const center = toWorld(tile.gx, tile.gz);
    const { N: northRoad, S: southRoad, E: eastRoad, W: westRoad } = connectivityFor(tile);

    // Place cars along edges that border non-road tiles
    const laneEdge = WORLD_CONFIG.tileSize / 2 - 4.5;
    const verticalFlow = northRoad && southRoad;
    const horizontalFlow = eastRoad && westRoad;

    if (verticalFlow && !horizontalFlow) {
      // Cars parked along east/west edges
      if (!eastRoad && rng() < 0.45) {
        const z = center.z + randRange(rng, -6, 6);
        carPositions.push({
          pos: new THREE.Vector3(center.x + laneEdge, 0, z),
          angle: Math.PI / 2,
          colorIdx: Math.floor(rng() * CAR_COLORS.length),
        });
      } else {
        rng();
        rng();
      }
      if (!westRoad && rng() < 0.45) {
        const z = center.z + randRange(rng, -6, 6);
        carPositions.push({
          pos: new THREE.Vector3(center.x - laneEdge, 0, z),
          angle: -Math.PI / 2,
          colorIdx: Math.floor(rng() * CAR_COLORS.length),
        });
      } else {
        rng();
        rng();
      }
    } else if (horizontalFlow && !verticalFlow) {
      if (!northRoad && rng() < 0.45) {
        const x = center.x + randRange(rng, -6, 6);
        carPositions.push({
          pos: new THREE.Vector3(x, 0, center.z - laneEdge),
          angle: 0,
          colorIdx: Math.floor(rng() * CAR_COLORS.length),
        });
      } else {
        rng();
        rng();
      }
      if (!southRoad && rng() < 0.45) {
        const x = center.x + randRange(rng, -6, 6);
        carPositions.push({
          pos: new THREE.Vector3(x, 0, center.z + laneEdge),
          angle: Math.PI,
          colorIdx: Math.floor(rng() * CAR_COLORS.length),
        });
      } else {
        rng();
        rng();
      }
    } else {
      rng();
      rng();
      rng();
      rng(); // consume for determinism
    }
  }

  for (let i = carPositions.length - 1; i >= 0; i--) {
    const { pos } = carPositions[i];
    // Keep the signed curb lane open between the intersection and its stops.
    if (
      stops.some(({ bay, normal }) => {
        const dx = pos.x - bay.x,
          dz = pos.z - bay.z;
        return Math.abs(dx * normal.x + dz * normal.z) < 3 && Math.abs(dx * normal.z - dz * normal.x) < 120;
      })
    )
      carPositions.splice(i, 1);
  }
  if (carPositions.length === 0) return;

  const place = fleet(scene, carPositions.length, true);
  carPositions.forEach((car, idx) => {
    const renderAngle = car.angle + Math.PI;
    place(idx, car.pos, renderAngle, new THREE.Color(CAR_COLORS[car.colorIdx]));
    // Collider for parked car
    const spec = fleetSpec(idx, true);
    const halfW = (spec.length * spec.scale) / 2;
    const halfD = (spec.width * spec.scale) / 2;
    const cosA = Math.cos(renderAngle);
    const sinA = Math.sin(renderAngle);
    const extentX = Math.abs(cosA) * halfW + Math.abs(sinA) * halfD;
    const extentZ = Math.abs(sinA) * halfW + Math.abs(cosA) * halfD;
    colliders.push(
      makeAabbCollider(
        `parked-car-${idx}`,
        "prop",
        "residential",
        new THREE.Vector3(car.pos.x, 0.6, car.pos.z),
        new THREE.Vector3(extentX, 0.6, extentZ),
        true,
      ),
    );
  });
}

function addProps(scene: THREE.Scene | THREE.Group, roadTiles: RoadTile[], colliders: Collider[]): void {
  const rng = seededRng(99231);
  const lampPositions: THREE.Vector3[] = [];

  for (const tile of roadTiles) {
    if (!tile.sidewalks || block(tile.gx, tile.gz) === "=") {
      continue;
    }

    const c = toWorld(tile.gx, tile.gz);
    const offset = WORLD_CONFIG.tileSize / 2 - 2.5;
    const { N: northRoad, S: southRoad, E: eastRoad, W: westRoad } = connectivityFor(tile);
    const sidewalkSpots: THREE.Vector3[] = [];
    if (!northRoad) sidewalkSpots.push(new THREE.Vector3(c.x, 0, c.z - offset));
    if (!southRoad) sidewalkSpots.push(new THREE.Vector3(c.x, 0, c.z + offset));
    if (!eastRoad) sidewalkSpots.push(new THREE.Vector3(c.x + offset, 0, c.z));
    if (!westRoad) sidewalkSpots.push(new THREE.Vector3(c.x - offset, 0, c.z));
    if (sidewalkSpots.length === 0) {
      continue;
    }

    if (rng() < 0.8) {
      lampPositions.push(sidewalkSpots[Math.floor(rng() * sidewalkSpots.length)]!.clone());
      if (rng() < 0.3 && sidewalkSpots.length > 1) {
        lampPositions.push(sidewalkSpots[Math.floor(rng() * sidewalkSpots.length)]!.clone());
      }
    }
  }

  for (const p of lampPositions) {
    if (stops.some(({ walk }) => Math.hypot(p.x - walk.x, p.z - walk.z) < 2)) {
      if (Math.abs(p.x % 24) > 1) p.z += 5;
      else p.x += 5;
    }
  }
  if (lampPositions.length > 0) {
    // Twin-globe deco standards: fluted base, cross arm and two lanterns.
    const part = (geometry: THREE.BufferGeometry, x: number, y: number) => geometry.translate(x, y, 0);
    const poleGeo = mergeGeometries([
      part(new THREE.CylinderGeometry(0.2, 0.28, 0.6, 8), 0, -2),
      part(new THREE.CylinderGeometry(0.07, 0.12, 4.6, 8), 0, 0.1),
      part(new THREE.BoxGeometry(1.25, 0.09, 0.09), 0, 2),
      part(new THREE.CylinderGeometry(0.02, 0.1, 0.5, 8), 0, 2.6),
    ]);
    const glowGeo = mergeGeometries([
      part(new THREE.SphereGeometry(0.25, 10, 8), -0.58, -0.12),
      part(new THREE.SphereGeometry(0.25, 10, 8), 0.58, -0.12),
    ]);
    const poleMat = new THREE.MeshStandardMaterial({ color: "#37415c", roughness: 0.65, metalness: 0.35 });
    const glowMat = new THREE.MeshStandardMaterial({
      color: "#fef3c7",
      emissive: "#f59e0b",
      emissiveIntensity: 0.8,
    });

    const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampPositions.length);
    const glows = new THREE.InstancedMesh(glowGeo, glowMat, lampPositions.length);
    glows.name = "street lanterns";
    poles.castShadow = true;
    glows.castShadow = false;

    const m = new THREE.Matrix4();
    lampPositions.forEach((pos, idx) => {
      m.makeTranslation(pos.x, 2.3, pos.z);
      poles.setMatrixAt(idx, m);
      m.makeTranslation(pos.x, 4.7, pos.z);
      glows.setMatrixAt(idx, m);

      colliders.push(
        makeAabbCollider(
          `lamp-${idx}`,
          "prop",
          pos.z <= terminalZ ? "airport" : "residential",
          new THREE.Vector3(pos.x, 2.3, pos.z),
          new THREE.Vector3(0.28, 2.3, 0.28),
          false,
        ),
      );
    });
    poles.instanceMatrix.needsUpdate = true;
    glows.instanceMatrix.needsUpdate = true;
    scene.add(poles, glows);
  }
}

function createSidewalkGraph(tileMeta: TileMeta[], roadSet: Set<string>): SidewalkNode[] {
  const tileSize = WORLD_CONFIG.tileSize;
  const roadHalf = tileSize / 2;
  const side = roadHalf - SIDEWALK_WIDTH / 2;
  const along = tileSize * 0.28;
  const nodes: SidewalkNode[] = [];
  const byKey = new Map<string, SidewalkNode>();

  const snap = (value: number) => Math.round(value * 4) / 4;
  const keyOf = (x: number, z: number) => `${snap(x)},${snap(z)}`;

  const addNode = (x: number, z: number, crosswalk = false): SidewalkNode => {
    const key = keyOf(x, z);
    const existing = byKey.get(key);
    if (existing) {
      existing.crosswalk = existing.crosswalk || crosswalk;
      return existing;
    }
    const node: SidewalkNode = {
      id: nodes.length,
      position: new THREE.Vector3(x, 0, z),
      neighbors: [],
      crosswalk,
    };
    nodes.push(node);
    byKey.set(key, node);
    return node;
  };

  const link = (a: SidewalkNode, b: SidewalkNode): void => {
    if (a.id === b.id) return;
    if (!a.neighbors.includes(b.id)) a.neighbors.push(b.id);
    if (!b.neighbors.includes(a.id)) b.neighbors.push(a.id);
  };

  const chain = (strip: SidewalkNode[]): void => {
    for (let i = 0; i < strip.length - 1; i += 1) link(strip[i]!, strip[i + 1]!);
  };

  for (const tile of tileMeta) {
    if (!roadSet.has(tile.key) || tile.isRunway) continue;
    const center = toWorld(tile.gx, tile.gz);
    const { N: northRoad, S: southRoad, E: eastRoad, W: westRoad } = connectivityFor(tile);
    // Route walkers inside the bridge tower footings.
    const walkOffset = tile.gx === -5 && block(tile.gx, tile.gz) === "=" ? 9.1 : side;

    if (!northRoad)
      chain([
        addNode(center.x - along, center.z - side),
        addNode(center.x, center.z - side),
        addNode(center.x + along, center.z - side),
      ]);
    if (!southRoad)
      chain([
        addNode(center.x - along, center.z + side),
        addNode(center.x, center.z + side),
        addNode(center.x + along, center.z + side),
      ]);
    if (!westRoad)
      chain([
        addNode(center.x - walkOffset, center.z - along),
        addNode(center.x - walkOffset, center.z),
        addNode(center.x - walkOffset, center.z + along),
      ]);
    if (!eastRoad)
      chain([
        addNode(center.x + walkOffset, center.z - along),
        addNode(center.x + walkOffset, center.z),
        addNode(center.x + walkOffset, center.z + along),
      ]);

    if (!northRoad && !westRoad)
      link(addNode(center.x - along, center.z - side), addNode(center.x - walkOffset, center.z - along));
    if (!northRoad && !eastRoad)
      link(addNode(center.x + along, center.z - side), addNode(center.x + walkOffset, center.z - along));
    if (!southRoad && !westRoad)
      link(addNode(center.x - along, center.z + side), addNode(center.x - walkOffset, center.z + along));
    if (!southRoad && !eastRoad)
      link(addNode(center.x + along, center.z + side), addNode(center.x + walkOffset, center.z + along));

    // Never mark a crossing through a passenger door or across a bridge.
    if (!pedestrianCrossing(tile)) continue;
    if (!westRoad && !eastRoad && (northRoad || southRoad)) {
      link(addNode(center.x - side, center.z, true), addNode(center.x + side, center.z, true));
    }
    if (!northRoad && !southRoad && (eastRoad || westRoad)) {
      link(addNode(center.x, center.z - side, true), addNode(center.x, center.z + side, true));
    }
  }

  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = i + 1; j < nodes.length; j += 1) {
      const gap = nodes[i]!.position.distanceTo(nodes[j]!.position);
      if (gap > 0.5 && gap < 12) link(nodes[i]!, nodes[j]!);
    }
  }

  return nodes;
}

function makeGround(scene: THREE.Scene | THREE.Group): void {
  const grass = grassTexture();
  const plane = (width: number, height: number, x: number, y: number, z: number, color: string) => {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshStandardMaterial({
        name: z < 0 ? "apron" : "grass",
        color,
        roughness: 0.92,
        map: z < 0 ? null : grass,
      }),
    );
    const uv = ground.geometry.getAttribute("uv");
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, (uv.getX(i) * width) / 9, (uv.getY(i) * height) / 9);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(x, y, z);
    ground.receiveShadow = true;
    scene.add(ground);
  };
  plane(456, 240, 0, 0, 12, "#798b58");
  plane(312, 96, 0, 0, -180 + airportOffset, "#858583");
}

function createDebugObjects(
  scene: THREE.Scene | THREE.Group,
  colliders: Collider[],
  nodes: SidewalkNode[],
): THREE.Object3D[] {
  const debugObjects: THREE.Object3D[] = [];

  colliders.forEach((collider) => {
    const center = new THREE.Vector3(
      (collider.aabb.minX + collider.aabb.maxX) / 2,
      (collider.aabb.minY + collider.aabb.maxY) / 2,
      (collider.aabb.minZ + collider.aabb.maxZ) / 2,
    );
    const size = new THREE.Vector3(
      collider.aabb.maxX - collider.aabb.minX,
      collider.aabb.maxY - collider.aabb.minY,
      collider.aabb.maxZ - collider.aabb.minZ,
    );
    const helper = new THREE.Mesh(
      new THREE.BoxGeometry(size.x, size.y, size.z),
      new THREE.MeshBasicMaterial({ color: "#f43f5e", wireframe: true, transparent: true, opacity: 0.45 }),
    );
    helper.position.copy(center);
    helper.visible = false;
    scene.add(helper);
    debugObjects.push(helper);
  });

  nodes.forEach((node) => {
    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.33, 8, 8),
      new THREE.MeshBasicMaterial({
        color: node.crosswalk ? "#facc15" : "#22d3ee",
        transparent: true,
        opacity: 0.85,
      }),
    );
    marker.position.copy(node.position);
    marker.position.y = 0.35;
    marker.visible = false;
    scene.add(marker);
    debugObjects.push(marker);
  });

  return debugObjects;
}

export function createWorld(scene: THREE.Scene | THREE.Group, debug = false): WorldBuildResult {
  const colliders: Collider[] = [];
  const pickupAnchors: THREE.Vector3[] = [];
  const occluders: THREE.Object3D[] = [];

  const staticWorld = new THREE.Group();
  staticWorld.name = "City neighborhoods";
  scene.add(staticWorld);
  makeGround(staticWorld);

  const { tiles: roadTiles, tileMeta } = createRoadTiles();
  const roadSet = new Set(roadTiles.map((tile) => tile.id));

  addRoadVisuals(staticWorld, roadTiles, colliders, pickupAnchors);
  const plantings = buildDistricts(scene, colliders, (x, z) =>
    zoneFor(Math.round(x / WORLD_CONFIG.tileSize), Math.round(z / WORLD_CONFIG.tileSize)),
  );
  addNature(staticWorld, plantings, colliders);
  addProps(staticWorld, roadTiles, colliders);
  addParkedCars(staticWorld, roadTiles, colliders);

  // Lift both the roadway and architecture with the same profile as the suspension.
  scene.traverse((mesh) => {
    if (
      !(mesh instanceof THREE.Mesh) ||
      mesh instanceof THREE.InstancedMesh ||
      !["asphalt", "paving", "marking", "metal", "plaster", "glow", "letters"].includes(mesh.material.name)
    )
      return;
    const p = mesh.geometry.getAttribute("position");
    let changed = false;
    for (let i = 0; i < p.count; i++) {
      const lift = deck(p.getX(i) + mesh.position.x, p.getZ(i) + mesh.position.z);
      if (lift > 0) {
        p.setY(i, p.getY(i) + lift);
        changed = true;
      }
    }
    if (changed) {
      mesh.geometry.computeBoundingSphere();
      mesh.geometry.computeVertexNormals();
    }
  });
  for (const { aabb: b } of colliders) {
    const x = (b.minX + b.maxX) / 2,
      lift = deck(x, (b.minZ + b.maxZ) / 2);
    if (!lift) continue;
    b.maxY += lift;
    if (b.minY > 0) b.minY += lift;
  }

  // Camera uses simple collision proxies, not every window in the city.
  const proxyGeometry = new THREE.BoxGeometry(1, 1, 1);
  const proxyMaterial = new THREE.MeshBasicMaterial();
  for (const collider of colliders) {
    if (collider.kind !== "building") continue;
    const b = collider.aabb;
    const proxy = new THREE.Mesh(proxyGeometry, proxyMaterial);
    proxy.position.set((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2);
    proxy.scale.set(b.maxX - b.minX, b.maxY - b.minY, b.maxZ - b.minZ);
    proxy.updateMatrixWorld();
    occluders.push(proxy);
  }
  batchStaticWorld(staticWorld);
  // Proxies are CPU-only raycast geometry; GPU allocation is never needed.
  proxyGeometry.dispose();
  proxyMaterial.dispose();

  const sidewalkNodes = createSidewalkGraph(tileMeta, roadSet);

  const runwayTiles = roadTiles.filter((tile) => tile.isRunway);
  const runwayXs = runwayTiles.map((tile) => tile.gx * WORLD_CONFIG.tileSize);
  const runwayZs = runwayTiles.map((tile) => tile.gz * WORLD_CONFIG.tileSize);
  const runwayBounds = {
    minX: Math.min(...runwayXs) - WORLD_CONFIG.tileSize / 2,
    maxX: Math.max(...runwayXs) + WORLD_CONFIG.tileSize / 2,
    minZ: Math.min(...runwayZs) - WORLD_CONFIG.tileSize / 2,
    maxZ: Math.max(...runwayZs) + WORLD_CONFIG.tileSize / 2,
  };

  const debugObjects = debug ? createDebugObjects(scene, colliders, sidewalkNodes) : [];
  debugObjects.forEach((obj) => {
    obj.visible = debug;
  });

  return {
    colliders,
    roadTiles,
    tileMeta,
    pickupAnchors,
    sidewalkNodes,
    runwayBounds,
    occluders,
    debugObjects,
  };
}

export function generateMinimapDataUrl(
  roadTiles: RoadTile[],
  tileMeta: { gx: number; gz: number; key: string; zone: string }[],
): string {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  const { min: worldMin, span: worldSpan } = worldMapBounds();

  const toCanvas = (worldVal: number): number => {
    return ((worldVal - worldMin) / worldSpan) * size;
  };

  const tilePixelSize = (WORLD_CONFIG.tileSize / worldSpan) * size;

  ctx.fillStyle = "#173352";
  ctx.fillRect(0, 0, size, size);
  const colors: Record<string, string> = {
    D: "#544974",
    O: "#865361",
    H: "#3b6168",
    G: "#377364",
    S: "#e4b682",
    P: "#b07367",
    A: "#545972",
    R: "#73748c",
  };
  for (const tile of tileMeta) {
    const kind = block(tile.gx, tile.gz);
    if (kind === "~" || kind === "=") continue;
    const x = toCanvas(tile.gx * 24) - tilePixelSize / 2,
      y = toCanvas(tile.gz * 24) - tilePixelSize / 2;
    ctx.fillStyle = colors[kind] ?? "#363754";
    ctx.fillRect(x, y, tilePixelSize + 1, tilePixelSize + 1);
    if ("HDO".includes(kind)) {
      ctx.fillStyle = "#16182d4a";
      for (const i of [0.08, 0.54])
        for (const j of [0.08, 0.54])
          ctx.fillRect(
            x + tilePixelSize * i,
            y + tilePixelSize * j,
            tilePixelSize * 0.38,
            tilePixelSize * 0.38,
          );
    }
    if (kind === "R") {
      ctx.fillStyle = "#eee6cf";
      ctx.fillRect(x + tilePixelSize * 0.47, y + 5, 3, tilePixelSize - 10);
    }
  }
  for (const width of [13, 8]) {
    ctx.lineCap = "round";
    for (const t of roadTiles) {
      if (t.isRunway) continue;
      const x = toCanvas(t.gx * 24),
        y = toCanvas(t.gz * 24);
      ctx.strokeStyle = width === 13 ? "#292341" : t.tileType === "boulevard" ? "#ffe0a0" : "#c9bfd1";
      ctx.lineWidth = (tilePixelSize * width) / 24;
      for (const [dx, dz] of [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ]) {
        if (!roadLink(t.gx, t.gz, t.gx + dx, t.gz + dz)) continue;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + dx * tilePixelSize * 0.55, y + dz * tilePixelSize * 0.55);
        ctx.stroke();
      }
    }
  }
  ctx.lineJoin = "round";
  for (const [width, color] of [
    [13, "#292341"],
    [8, "#ffe0a0"],
  ] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = (tilePixelSize * width) / 24;
    ctx.beginPath();
    ctx.moveTo(toCanvas(-192), toCanvas(-72));
    for (const p of coast) ctx.lineTo(toCanvas(p.x), toCanvas(p.z));
    ctx.lineTo(toCanvas(-192), toCanvas(48));
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(toCanvas(circle.x), toCanvas(circle.z), tilePixelSize / 3, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "#377364";
  ctx.beginPath();
  ctx.arc(toCanvas(circle.x), toCanvas(circle.z), tilePixelSize / 6, 0, Math.PI * 2);
  ctx.fill();
  // International orange marks the western suspension bridge on both maps.
  ctx.fillStyle = "#ff7547";
  for (const side of [-1, 1]) {
    ctx.fillRect(
      toCanvas(-120 + side * 6) - 2,
      toCanvas(bridgeCenter - bridgeHalf),
      4,
      (tilePixelSize * bridgeHalf) / 12,
    );
    ctx.fillRect(
      toCanvas(-128),
      toCanvas(bridgeCenter + side * bridgeHalf * 0.6) - 2,
      (tilePixelSize * 2) / 3,
      4,
    );
  }
  return canvas.toDataURL();
}

export function isPointOnRunway(
  position: THREE.Vector3,
  runwayBounds: WorldBuildResult["runwayBounds"],
): boolean {
  return (
    position.x >= runwayBounds.minX &&
    position.x <= runwayBounds.maxX &&
    position.z >= runwayBounds.minZ &&
    position.z <= runwayBounds.maxZ
  );
}
