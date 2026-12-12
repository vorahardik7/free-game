import { roadHeight } from "./coast";
import * as THREE from "three";
import { actor, footShadows, type riders } from "./people";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { choose, randRange, seededRng } from "./math";
import { shouldPedestrianDodge } from "./sim-rules";
import { resolveMotion, type SpatialHash } from "./collision";
import type { PedestrianAgent, PedestrianState, SidewalkNode } from "./types";

export interface PedestrianSystem {
  agents: PedestrianAgent[];
  joinSidewalk: (index: number, position: THREE.Vector3, passengers: ReturnType<typeof riders>) => void;
  resetRiders: () => void;
  update: (
    dt: number,
    playerPosition: THREE.Vector3,
    playerForward: THREE.Vector3,
    playerSpeed: number,
  ) => void;
}

function nearestNode(nodes: SidewalkNode[], point: THREE.Vector3): SidewalkNode | undefined {
  let best: SidewalkNode | undefined;
  let bestDist = Infinity;
  for (const node of nodes) {
    const d = (node.position.x - point.x) ** 2 + (node.position.z - point.z) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = node;
    }
  }
  return best;
}

function updatePedestrianState(
  agent: PedestrianAgent,
  nodes: SidewalkNode[],
  rng: () => number,
  dt: number,
  playerPosition: THREE.Vector3,
  playerForward: THREE.Vector3,
  playerSpeed: number,
  hash?: SpatialHash,
  neighbors?: Map<number, PedestrianAgent[]>,
): void {
  agent.active = true;
  agent.fadeTimer = 0;
  if (agent.state === "fade") agent.state = "walk";
  const target = nodes[agent.targetNode];
  const current = nodes[agent.currentNode];
  if (!target || !current) {
    agent.velocity.set(0, 0, 0);
    return;
  }
  const stray = Math.min(
    agent.position.distanceTo(current.position),
    agent.position.distanceTo(target.position),
  );
  if (stray > 14 && current !== target) {
    const safe = nearestNode(nodes, agent.position) ?? current;
    // Rejoin on foot, even after a collision or a long detour.
    agent.currentNode = safe.id;
    agent.targetNode = safe.id;
    agent.velocity.set(0, 0, 0);
    return;
  }
  const toPlayer = agent.position.clone().sub(playerPosition);
  const distance = toPlayer.length();
  const approach = distance > 0.001 ? playerForward.dot(toPlayer) / distance : 1;
  agent.dodgeTimer = Math.max(0, agent.dodgeTimer - dt);
  if (agent.state === "dodge" && agent.dodgeTimer === 0) agent.state = "walk";
  const lateral = Math.abs(playerForward.z * toPlayer.x - playerForward.x * toPlayer.z);
  if (playerPosition.y < 3 && lateral < 2 && playerSpeed > 2.4 && shouldPedestrianDodge(distance, approach)) {
    agent.state = "dodge";
    agent.dodgeTimer = 0.55;
    agent.waitTimer = 0;
  }
  if (agent.waitTimer > 0) {
    agent.waitTimer = Math.max(0, agent.waitTimer - dt);
    agent.state = "wait";
    agent.velocity.set(0, 0, 0);
    return;
  }
  const direction = target.position.clone().sub(agent.position);
  direction.y = 0;
  const remaining = direction.length();
  if (remaining < 0.2) {
    const previous = agent.currentNode;
    agent.currentNode = agent.targetNode;
    const options = target.neighbors.filter((id) => id !== previous && nodes[id]);
    // Prefer following the block to doubling back through a shorter link.
    const straight = options.filter((id) => {
      const next = nodes[id].position,
        here = target.position,
        last = current.position;
      return (next.x - here.x) * (here.x - last.x) + (next.z - here.z) * (here.z - last.z) > 0;
    });
    const candidates = straight.length && rng() < 0.77 ? straight : options;
    agent.targetNode = candidates.length ? choose(rng, candidates) : (target.neighbors[0] ?? target.id);
    if (target.crosswalk && rng() < 0.28) agent.waitTimer = randRange(rng, 0.35, 1);
    return;
  }
  // Yield at the curb when a vehicle is already in the crossing.
  if (
    target.crosswalk &&
    current.crosswalk &&
    remaining > 17 &&
    ((playerPosition.y < 3 && distance < 16) ||
      hash?.moving.some(({ aabb: b }) => {
        const dx = (b.minX + b.maxX) / 2 - current.position.x,
          dz = (b.minZ + b.maxZ) / 2 - current.position.z;
        return Math.hypot(dx, dz) < 19;
      }))
  ) {
    agent.waitTimer = 0.32;
    agent.velocity.set(0, 0, 0);
    return;
  }
  direction.normalize();
  let speed = agent.speed;
  if (agent.state === "dodge") {
    const side = new THREE.Vector3(-playerForward.z, 0, playerForward.x);
    side.multiplyScalar(side.dot(toPlayer) >= 0 ? 1 : -1);
    direction.addScaledVector(side, 1.3).normalize();
    speed *= 1.65;
  } else {
    agent.state = "walk";
  }
  // Separate passing walkers gradually and slow behind a person in the same lane.
  if (neighbors) {
    const cx = Math.floor(agent.position.x / 2),
      cz = Math.floor(agent.position.z / 2);
    let sidestep = 0;
    for (let x = cx - 1; x <= cx + 1; x++)
      for (let z = cz - 1; z <= cz + 1; z++) {
        const cell = neighbors.get(x * 1024 + z);
        if (!cell) continue;
        for (const other of cell) {
          if (other === agent) continue;
          const dx = other.position.x - agent.position.x,
            dz = other.position.z - agent.position.z;
          const ahead = dx * direction.x + dz * direction.z;
          const across = dx * direction.z - dz * direction.x;
          if (ahead < -0.12 || ahead > 1.6 || Math.abs(across) > 0.78) continue;
          const passing = other.velocity.dot(direction) < 0.1;
          const strength = (1.6 - ahead) * (0.78 - Math.abs(across));
          if (passing) sidestep += (across < -0.055 ? 1 : -1) * strength * 1.85;
          else if (ahead > 0) speed *= THREE.MathUtils.clamp(ahead - 0.25, 0.1, 1);
        }
      }
    const turn = THREE.MathUtils.clamp(sidestep, -1.1, 1.1);
    direction.set(direction.x + direction.z * turn, 0, direction.z - direction.x * turn).normalize();
  }
  const delta = direction.multiplyScalar(Math.min(speed * dt, remaining));
  // Keep a little space around a parked car while the passenger steps out.
  if (playerSpeed < 1.5 && distance < 3.25 && playerPosition.y < 3 && delta.dot(toPlayer) < 0) {
    agent.velocity.set(0, 0, 0);
    agent.state = "wait";
    return;
  }
  const previous = agent.position.clone();
  if (hash) {
    const result = resolveMotion(
      agent.position,
      delta,
      0.28,
      hash,
      (collider) =>
        (collider.kind === "building" || collider.kind === "tree" || collider.kind === "prop") &&
        collider.aabb.maxY > 0.6,
    );
    // Vehicle collision separation can be metres in a frame. Limit corrections
    // to a human stride, and turn back along the real edge if blocked.
    const movement = result.position
      .sub(previous)
      .setY(0)
      .clampLength(0, speed * dt);
    agent.position.add(movement);
    agent.position.y = 0;
    if (result.hit && result.blockedRatio > 0.75) {
      agent.targetNode = current.id;
      agent.currentNode = target.id;
      agent.waitTimer = 0.35;
    }
  } else {
    agent.position.add(delta);
  }
  agent.velocity.copy(agent.position).sub(previous).divideScalar(Math.max(dt, 0.0001));
  agent.bobPhase += agent.velocity.length() * dt * 7;
}

export function createPedestrianSystem(
  scene: THREE.Scene,
  nodes: SidewalkNode[],
  cap: number,
  hash: SpatialHash,
  assets: GLTF[],
): PedestrianSystem {
  const rng = seededRng(44091);
  const agents: PedestrianAgent[] = [];
  const pool = Array.from({ length: 64 }, (_, i) => {
    const person = actor(assets[i % assets.length], rng(), Math.floor(i / assets.length));
    person.group.visible = false;
    scene.add(person.group);
    return { ...person, id: -1, skin: i % assets.length };
  });
  for (let i = 0; i < cap && nodes.length; i++) {
    const n = choose(rng, nodes);
    const target = nodes[choose(rng, n.neighbors)] ?? n;
    const agent = createPedestrianAgentForTest("walk", n.position.clone().lerp(target.position, rng()));
    Object.assign(agent, {
      id: i,
      currentNode: n.id,
      targetNode: target.id,
      speed: randRange(rng, 1, 1.55),
      bodyScale: randRange(rng, 0.91, 1.07),
    });
    agents.push(agent);
  }
  // Riders keep their clothes and join the sidewalk graph after leaving the car.
  const arrivals = assets.map((asset, i) => {
    const person = actor(asset, i);
    person.group.visible = false;
    scene.add(person.group);
    return { ...person, id: cap + i, skin: i };
  });
  const shadows = footShadows(scene, pool.length + arrivals.length);
  const visible = new Map<number, (typeof pool)[number]>();
  return {
    agents,
    resetRiders() {
      agents.splice(cap);
      for (const person of arrivals) {
        visible.delete(person.id);
        person.group.visible = false;
      }
    },
    joinSidewalk(index, position, passengers) {
      const node = nearestNode(nodes, position);
      if (!node) return;
      const id = cap + index;
      const arrival = arrivals[index];
      Object.assign(arrival, passengers.release(index, arrival));
      visible.set(id, arrival);
      let agent = agents.find((a) => a.id === id);
      if (!agent) {
        agent = createPedestrianAgentForTest("walk", position.clone());
        agents.push(agent);
      }
      agent.position.copy(position).setY(0);
      Object.assign(agent, { id, currentNode: node.id, targetNode: node.id, speed: 1.4, waitTimer: 0 });
    },
    update(dt, player, forward, speed) {
      const cells = new Map<number, PedestrianAgent[]>();
      for (const agent of agents) {
        const key = Math.floor(agent.position.x / 2) * 1024 + Math.floor(agent.position.z / 2);
        const bucket = cells.get(key);
        if (bucket) bucket.push(agent);
        else cells.set(key, [agent]);
      }
      for (const agent of agents)
        updatePedestrianState(agent, nodes, rng, dt, player, forward, speed, hash, cells);
      // Keep a walker's outfit and animation slot through small camera movements.
      const priority = (a: PedestrianAgent) =>
        a.position.distanceToSquared(player) * (visible.has(a.id) ? 0.78 : 1);
      const slots = new Array(assets.length).fill(0);
      const nearby = agents
        .filter((a) => priority(a) < 86 ** 2)
        .sort((a, b) => priority(a) - priority(b))
        .filter((a) => a.id >= cap || slots[a.id % assets.length]++ < pool.length / assets.length);
      const active = new Set(nearby.map((a) => a.id));
      for (const [id, p] of visible)
        if (!active.has(id)) {
          visible.delete(id);
          if (id < cap) p.id = -1;
          p.group.visible = false;
        }
      shadows.reset();
      for (const a of nearby) {
        let p = visible.get(a.id);
        const heading = Math.atan2(a.velocity.x, a.velocity.z);
        if (!p) {
          p =
            a.id >= cap
              ? arrivals[a.id - cap]
              : pool.find((item) => item.id < 0 && item.skin === a.id % assets.length)!;
          p.id = a.id;
          visible.set(a.id, p);
          p.group.rotation.y = heading;
          p.group.visible = true;
          p.group.scale.setScalar(0.4 * a.bodyScale);
        }
        const body = p.group;
        body.position.copy(a.position);
        const from = nodes[a.currentNode],
          to = nodes[a.targetNode];
        const crossing =
          from.crosswalk && to.crosswalk && from.position.distanceToSquared(to.position) > 17 ** 2;
        const edge = Math.min(a.position.distanceTo(from.position), a.position.distanceTo(to.position));
        body.position.y =
          roadHeight(body.position.x, body.position.z) +
          0.25 -
          (crossing ? 0.155 * THREE.MathUtils.smoothstep(edge, 1.3, 2.1) : 0);
        shadows.add(body.position);
        const gait = a.velocity.length();
        if (gait > 0.05)
          body.rotation.y +=
            Math.atan2(Math.sin(heading - body.rotation.y), Math.cos(heading - body.rotation.y)) *
            (1 - Math.exp(-10 * dt));
        p.animate(dt, gait);
      }
    },
  };
}
export function createPedestrianAgentForTest(
  state: PedestrianState,
  position: THREE.Vector3,
): PedestrianAgent {
  return {
    id: 0,
    state,
    position,
    velocity: new THREE.Vector3(),
    targetNode: 0,
    currentNode: 0,
    fadeTimer: 0,
    waitTimer: 0,
    dodgeTimer: 0,
    bobPhase: 0,
    speed: 1.5,
    active: true,
    bodyScale: 1,
    shoulderScale: 1,
    headScale: 1,
    styleSeed: 0,
    hasHat: false,
    hasBag: false,
    hasJacket: false,
    hasHair: true,
    bodyColorIndex: 0,
    bagColorIndex: 0,
    hatColorIndex: 0,
    jacketColorIndex: 0,
    skinToneIndex: 0,
  };
}

export function updatePedestrianForTest(
  agent: PedestrianAgent,
  nodes: SidewalkNode[],
  dt: number,
  playerPosition: THREE.Vector3,
  playerForward: THREE.Vector3,
  playerSpeed: number,
): void {
  const rng = seededRng(1234);
  updatePedestrianState(agent, nodes, rng, dt, playerPosition, playerForward, playerSpeed);
}
