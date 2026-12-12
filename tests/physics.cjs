const { test } = require('node:test');
const assert = require('node:assert/strict');
const THREE = require('three');
const { SpatialHash, resolveMotion, makeAabbCollider } = require('../node_modules/.cache/game-tests/collision.js');
const { createInitialVehicleState, updateVehiclePhysics } = require('../node_modules/.cache/game-tests/vehicles.js');
const { createWorld } = require('../node_modules/.cache/game-tests/world.js');
const empty = new SpatialHash(24);
const runway = { minX: -10, maxX: 10, minZ: -200, maxZ: -100 };
const input = { throttle: 0, steer: 0, ascend: 0, descend: 0, boost: false };
const wall = (height = 50) => makeAabbCollider('wall', 'building', 'downtown', new THREE.Vector3(0, height / 2, 10), new THREE.Vector3(20, height / 2, 1));
function hashWith(collider) { const hash = new SpatialHash(24); hash.insert(collider); return hash; }

test('deep overlap resolves outside a building, including zero movement', () => {
  const c = wall();
  const result = resolveMotion(new THREE.Vector3(0, 1, 10), new THREE.Vector3(), 1, hashWith(c));
  assert.ok(result.position.z <= 8 || result.position.z >= 12);
});
test('fast movement cannot tunnel through a thin wall', () => {
  const result = resolveMotion(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 100), 1, hashWith(wall()));
  assert.ok(result.hit);
  assert.ok(result.position.z <= 8.001);
});
test('glancing contact preserves motion along a wall', () => {
  const result = resolveMotion(new THREE.Vector3(0, 1, 7), new THREE.Vector3(8, 0, 5), 1, hashWith(wall()));
  assert.ok(result.position.x > 7.5);
  assert.ok(result.position.z <= 8.001);
});
test('rotated collider ejects a deeply overlapping vehicle', () => {
  const c = wall();
  c.obb = { centerX: 0, centerZ: 10, halfX: 6, halfZ: 2, angle: Math.PI / 4, minY: 0, maxY: 50 };
  const result = resolveMotion(new THREE.Vector3(0, 1, 10), new THREE.Vector3(), 1, hashWith(c));
  const localZ = -result.position.x * Math.sin(c.obb.angle) + (result.position.z - 10) * Math.cos(c.obb.angle);
  assert.ok(Math.abs(localZ) >= 2.999);
});
test('cab does not rotate while stationary', () => {
  const state = createInitialVehicleState();
  updateVehiclePhysics(state, { ...input, steer: 1 }, 1 / 60, empty, runway);
  assert.equal(state.heading, 0);
});
test('coasting is consistent at 30, 60 and 120 simulation updates per second', () => {
  const speeds = [30, 60, 120].map((hz) => {
    const state = createInitialVehicleState(); state.speed = 20;
    for (let i = 0; i < hz; i++) updateVehiclePhysics(state, input, 1 / hz, empty, runway);
    return state.speed;
  });
  assert.ok(Math.max(...speeds) - Math.min(...speeds) < 0.001);
});
test('brake stops cab without reversing it', () => {
  const state = createInitialVehicleState(); state.speed = 20;
  for (let i = 0; i < 120; i++) updateVehiclePhysics(state, { ...input, brake: true }, 1 / 120, empty, runway);
  assert.equal(state.speed, 0);
  assert.ok(state.position.z < 6);
});
test('aircraft collides with tall buildings above the former altitude cutoff', () => {
  const state = createInitialVehicleState(); state.id = 'plane'; state.mode = 'airborne'; state.position.y = 25; state.speed = 35;
  const hash = hashWith(wall());
  let hit = false;
  for (let i = 0; i < 120; i++) hit = updateVehiclePhysics(state, { ...input, throttle: 1 }, 1 / 120, hash, runway).collided || hit;
  assert.ok(hit); assert.ok(state.position.z < 9);
});
test('aircraft can pass above a building', () => {
  const state = createInitialVehicleState(); state.id = 'plane'; state.mode = 'airborne'; state.position.y = 60; state.speed = 35;
  const hash = hashWith(wall());
  for (let i = 0; i < 120; i++) assert.equal(updateVehiclePhysics(state, input, 1 / 120, hash, runway).collided, false);
  assert.ok(state.position.z > 11);
});
test('city stays batched and building footprints remain separated', () => {
  const scene = new THREE.Scene(); const world = createWorld(scene);
  let meshes = 0; scene.traverse((o) => { if (o.isMesh) meshes++; });
  assert.ok(meshes < 1800, `Unexpected static mesh count: ${meshes}`);
  const buildings = world.colliders.filter((c) => c.kind === 'building');
  for (let i = 0; i < buildings.length; i++) {
    for (let j = i + 1; j < buildings.length; j++) {
      const a = buildings[i].aabb, b = buildings[j].aabb;
      assert.ok(a.maxX <= b.minX || b.maxX <= a.minX || a.maxZ <= b.minZ || b.maxZ <= a.minZ, 'Building lots overlap');
    }
  }
  console.log(`City: ${buildings.length} buildings, ${meshes} static meshes`);
});
test('sidewalk nodes sit outside buildings and stay connected', () => {
  const scene = new THREE.Scene();
  const world = createWorld(scene);
  assert.ok(world.sidewalkNodes.length > 80, `too few sidewalk nodes: ${world.sidewalkNodes.length}`);
  const buildings = world.colliders.filter((c) => c.kind === 'building');
  for (const node of world.sidewalkNodes) {
    assert.ok(node.neighbors.length > 0, `disconnected sidewalk node ${node.id}`);
    for (const building of buildings) {
      const inside =
        node.position.x >= building.aabb.minX &&
        node.position.x <= building.aabb.maxX &&
        node.position.z >= building.aabb.minZ &&
        node.position.z <= building.aabb.maxZ;
      assert.equal(inside, false, `sidewalk node ${node.id} is inside ${building.id}`);
    }
  }
});
test('forward cab travel spins the tire around its axle', () => {
  const { createWheelRig, advanceWheels } = require('../node_modules/.cache/game-tests/wheels.js');
  const rig = createWheelRig(0.5, 0.3, true);
  const spokes = rig.rotor.children.filter((child) => child.geometry?.type === 'BoxGeometry');
  assert.equal(spokes.length, 5);
  assert.ok(Math.abs(spokes[1].rotation.z - (Math.PI * 2 / 5)) < 1e-6);
  advanceWheels([rig], 0.5, 0, 1 / 60);
  assert.ok(rig.rotor.rotation.z > 0.9);
});
test('cab can pull away from a complete stop', () => {
  const state = createInitialVehicleState();
  for (let i = 0; i < 30; i++) updateVehiclePhysics(state, { ...input, throttle: 1 }, 1 / 120, empty, runway);
  assert.ok(state.speed > 2, `stuck at rest: ${state.speed}`);
  assert.ok(state.position.z > 0.2);
});

test("rain extends stopping distance and boost decays gradually",()=>{
  function brake(wet){
    const car=createInitialVehicleState();
    car.speed=22;
    for(let i=0;i<120;i++)updateVehiclePhysics(car,{...input,wet,brake:true},1/120,empty,runway);
    assert.equal(car.speed,0);
    return car.position.z;
  }
  assert.ok(brake(1)>brake(0));
  const car=createInitialVehicleState();
  car.speed=35;
  updateVehiclePhysics(car,{...input,throttle:1},1/120,empty,runway);
  assert.ok(car.speed<35&&car.speed>34);
});

test("garage kits change acceleration and turn response",()=>{
  const {builds}=require("../node_modules/.cache/game-tests/dispatch.js");
  const [classic,sprint,rally]=builds.map(({power,handling})=>{
    const car=createInitialVehicleState();
    for(let i=0;i<90;i++)updateVehiclePhysics(car,{...input,power,handling,throttle:1,steer:1},1/120,empty,runway);
    return car;
  });
  assert.ok(sprint.speed>classic.speed);
  assert.ok(rally.heading>classic.heading);
});

test("both curb sides have a continuous door path and an open sill during entry",()=>{
  const {boardingPath}=require('../node_modules/.cache/game-tests/boarding.js');
  const {fares}=require('../node_modules/.cache/game-tests/dispatch.js');
  for(const fare of fares)for(const stop of [fare.pickup,fare.drop]){
    const {normal,bay}=stop;
    for(const side of [-1,1]){
      const h=Math.atan2(-normal.z*side,normal.x*side);
      const origin=new THREE.Vector3(bay.x,1,bay.z);
      const path=boardingPath(origin,h,stop);
      assert.equal(path.side,side);
      const start=path.sample(0,false),end=path.sample(path.duration,false);
      assert.equal(start.door,0);
      assert.equal(end.door,0);
      assert.equal(end.seated,1);
      assert.ok(start.position.distanceTo(path.curb)<1e-5);
      let last=start.position;
      for(let i=0;i<=120;i++){
        const t=i/120*path.duration;
        const entry=path.sample(t,false);
        const exit=path.sample(path.duration-t,true);
        assert.ok(entry.position.distanceTo(exit.position)<1e-5);
        assert.ok(last.distanceTo(entry.position)<.06);
        const lateral=(entry.position.x-origin.x)*normal.x+(entry.position.z-origin.z)*normal.z;
        if(lateral>.85&&lateral<1.6)assert.ok(entry.door>.99);
        last=entry.position;
      }
    }
  }
});

test("pedestrians recover a lost sidewalk path without teleporting",()=>{
  const {createPedestrianAgentForTest,updatePedestrianForTest}=require('../node_modules/.cache/game-tests/pedestrians.js');
  const a=createPedestrianAgentForTest("walk",new THREE.Vector3(21,0,0));
  const nodes=[0,5].map((x,id)=>({id,neighbors:[1-id],position:new THREE.Vector3(x,0,0),crosswalk:false}));
  a.targetNode=1;
  for(let i=0;i<90;i++){
    const before=a.position.clone();
    updatePedestrianForTest(a,nodes,1/30,new THREE.Vector3(50,1,0),new THREE.Vector3(0,0,1),0);
    assert.ok(a.position.distanceTo(before)<=a.speed/30+.0001);
  }
  assert.ok(a.position.x<18);
});

test("all rider rigs transfer to the sidewalk with the same mesh and a stable pose",async()=>{
  const fs=require("node:fs");
  const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
  const {actor,riders}=require("../node_modules/.cache/game-tests/people.js");
  const {createPedestrianSystem}=require("../node_modules/.cache/game-tests/pedestrians.js");
  const loader=new GLTFLoader();
  const assets=await Promise.all(fs.readdirSync("public/people").filter(name=>name.endsWith(".glb")).map(name=>{
    const bytes=fs.readFileSync("public/people/"+name);
    return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),"");
  }));
  assert.equal(assets.length,8);
  const scene=new THREE.Scene();
  const passengers=riders(scene,assets);
  const nodes=[0,6].map((x,id)=>({id,neighbors:[1-id],position:new THREE.Vector3(x,0,0),crosswalk:false}));
  const walkers=createPedestrianSystem(scene,nodes,0,empty,assets);
  passengers.group.position.set(1,.25,0);
  passengers.group.rotation.y=1.2;
  for(let i=0;i<assets.length;i++){
    const model=actor(assets[i],0);
    const head=model.group.getObjectByName("Head");
    const prev=head.getWorldPosition(new THREE.Vector3());
    for(let frame=0;frame<120;frame++){
      model.animate(1/60,frame<60?0:frame%4===0?0:1.4,frame<60);
      const next=head.getWorldPosition(new THREE.Vector3());
      assert.ok(next.distanceTo(prev)<.12,"pose jumped during an interrupted step");
      prev.copy(next);
    }
    passengers.update(i,.016,1.4,false);
    const mesh=passengers.group.children.find(o=>o.visible);
    const foot=mesh.getObjectByName("FootR");
    const before=foot.getWorldPosition(new THREE.Vector3());
    walkers.joinSidewalk(i,passengers.group.position,passengers);
    assert.equal(mesh.parent,scene);
    assert.ok(foot.getWorldPosition(new THREE.Vector3()).distanceTo(before)<1e-5);
  }
});

test("Skyport aircraft stays grounded on its tires and spins its propeller independently",()=>{
  const {createVehicleVisuals,applyVehicleVisuals,switchVehicle}=require('../node_modules/.cache/game-tests/vehicles.js');
  const parts=createVehicleVisuals(new THREE.Scene());
  const state=createInitialVehicleState();
  switchVehicle(state,parts,"plane");
  const bounds=new THREE.Box3().setFromObject(parts.groups.plane,true);
  assert.ok(Math.abs(bounds.min.y)<.01);
  assert.ok(bounds.max.z-bounds.min.z>8);
  assert.ok(parts.planePropeller.position.x<-2);
  applyVehicleVisuals(state,parts,0,0);
  assert.equal(parts.propellerDisc.visible,false);
  state.speed=15;
  applyVehicleVisuals(state,parts,1/60,0);
  assert.ok(parts.planePropeller.rotation.x>0);
  assert.equal(parts.propellerDisc.visible,true);
  assert.equal(parts.groups.plane.rotation.x,0);
});

test('cab body and hinged doors lean together while tires stay on the road', () => {
  const { createVehicleVisuals, applyVehicleVisuals } = require('../node_modules/.cache/game-tests/vehicles.js');
  const visuals = createVehicleVisuals(new THREE.Scene());
  const car = createInitialVehicleState();
  car.pitch = 0.05;
  car.steering = 1;
  car.speed = 20;
  applyVehicleVisuals(car, visuals, 1, 1);
  assert.equal(visuals.sprungBody.rotation.z, car.pitch);
  assert.ok(visuals.sprungBody.rotation.x < 0);
  for (const side of [-1, 1]) {
    const door = visuals.sprungBody.getObjectByName('door' + side);
    const hinge = door.getWorldPosition(new THREE.Vector3());
    door.rotation.y = -side;
    assert.ok(door.getWorldPosition(new THREE.Vector3()).distanceTo(hinge) < 1e-6);
  }
  assert.equal(visuals.reverseLights.emissiveIntensity, 0);
  car.speed = -4;
  applyVehicleVisuals(car, visuals, 2, 0);
  assert.ok(visuals.reverseLights.emissiveIntensity > 1);
  assert.equal(visuals.cabWheels.length, 4);
  for (const wheel of visuals.cabWheels) {
    const center = wheel.steering.getWorldPosition(new THREE.Vector3());
    assert.ok(Math.abs(center.y - wheel.radius - 0.141) < 0.001);
  }
});

test('both traffic body styles produce finite panel geometry', () => {
  const { createSedan } = require('../node_modules/.cache/game-tests/sedan.js');
  for (const estate of [false, true]) {
    const { group } = createSedan(false, estate);
    const bounds = new THREE.Box3().setFromObject(group);
    assert.ok(bounds.max.x - bounds.min.x > 4);
    group.traverse(item => {
      if (item.isMesh) assert.ok(item.geometry.attributes.position.array.every(Number.isFinite));
    });
  }
});

test('all three bridges have open driving lanes and the center flight path clears the spans', () => {
  const world = createWorld(new THREE.Scene());
  const hash = new SpatialHash(24);
  hash.bulkInsert(world.colliders);
  const { terminalZ } = require('../node_modules/.cache/game-tests/city.js');
  const cross = (x, height, radius) => resolveMotion(
    new THREE.Vector3(x, height, terminalZ), new THREE.Vector3(0, 0, -96 - terminalZ), radius, hash,
    ({aabb}) => aabb.minY <= height + 1 && aabb.maxY >= height - 1
  );
  for (const x of [-120, 0, 120]) {
    for (const dir of [-1, 1]) {
      for (const lane of [-3, 3]) {
        const cab = createInitialVehicleState();
        cab.position.set(x + lane, 1, dir === 1 ? terminalZ : -96);
        cab.heading = dir === 1 ? 0 : Math.PI;
        const end = dir === 1 ? -96 : terminalZ;
        for (let i = 0; i < 1200 && (end - cab.position.z) * dir > 0; i++) {
          const result = updateVehiclePhysics(cab, {...input, throttle: 1}, 1/120, hash, world.runwayBounds);
          assert.equal(result.collided, false, "blocked at " + cab.position.toArray());
        }
        assert.ok((cab.position.z - end) * dir >= 0);
      }
    }
  }
  assert.equal(cross(-120, 9, 2).hit, true);
  assert.equal(cross(-120, 33, 2).hit, true);
  assert.equal(cross(-120, 42, 2).hit, false);
  assert.equal(cross(0, 9, 4.4).hit, false);
});

test('first camera update starts at the settled pose for cab and Skyport', () => {
  const { createCameraController } = require('../node_modules/.cache/game-tests/camera.js');
  const { airportOffset } = require('../node_modules/.cache/game-tests/city.js');
  for (const id of ['cab', 'plane']) {
    const state = createInitialVehicleState();
    state.id = id;
    state.position.set(-5.9, 1, id === 'cab' ? 0 : airportOffset - 215);
    const camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 900);
    const controller = createCameraController(camera, []);
    controller.update(state, 1 / 120);
    const initial = camera.clone();
    for (let i = 0; i < 60; i++) controller.update(state, 1 / 60);
    assert.ok(initial.position.distanceTo(camera.position) < 1e-6);
    assert.ok(initial.quaternion.angleTo(camera.quaternion) < 1e-6);
    assert.equal(initial.fov, camera.fov);
  }
});

test('every public street segment has a passable central corridor', () => {
  const world = createWorld(new THREE.Scene());
  const hash = new SpatialHash(24);
  hash.bulkInsert(world.colliders);
  const { roadLink } = require('../node_modules/.cache/game-tests/city.js');
  for (const { gx, gz, isRunway } of world.roadTiles) {
    if (isRunway) continue;
    for (const [dx, dz] of [[1,0],[0,1]]) {
      if (!roadLink(gx, gz, gx + dx, gz + dz)) continue;
      const start = new THREE.Vector3(gx * 24, 1, gz * 24);
      const delta = new THREE.Vector3(dx * 24, 0, dz * 24);
      const result = resolveMotion(start, delta, 3.5, hash, c => c.aabb.minY <= 2.3);
      assert.equal(result.hit, false, 'obstruction near ' + start.toArray());
    }
  }
});

test('traffic rolls away progressively and stops behind a stationary cab', () => {
  const { createTraffic } = require('../node_modules/.cache/game-tests/traffic.js');
  const traffic = createTraffic(new THREE.Scene());
  const player = new THREE.Vector3(45, 1, -70);
  const first = traffic.colliders[0].aabb;
  const x = () => (first.minX + first.maxX) / 2;
  traffic.update(0, player);
  const start = x();
  for (let i = 0; i < 60; i++) traffic.update(1/60, player);
  assert.ok(x() > start + 1 && x() < start + 2);
  for (let i = 0; i < 480; i++) traffic.update(1/60, player);
  assert.ok(player.x - x() >= 5.99 && player.x - x() < 6.1);
});

test('Coast Road fits a cab around either side of the island, through the gallery and back to town', () => {
  const {coast,roadHeight,circle,coastRoute}=require('../node_modules/.cache/game-tests/coast.js');
  const scene = new THREE.Scene();
  const world=createWorld(scene);
  const hash=new SpatialHash(24);
  hash.bulkInsert(world.colliders);
  for (const side of [-1,1]) {
    const points=[{x:-192,z:-72},...coast.map(({x,z})=>({
      x:x+(x < -270 ? side*7*(1-THREE.MathUtils.smoothstep(Math.abs(z-circle.z),4,18)):0),z
    })),{x:-192,z:48}];
    if(side>0) points.reverse();
    const cab=createInitialVehicleState();
    cab.position.set(points[0].x,1,points[0].z);
    let peak=0;
    for (const {x,z} of points.slice(1)) {
      const delta=new THREE.Vector3(x,0,z).sub(cab.position).setY(0);
      const steps=Math.ceil(delta.length()/.15);
      cab.heading=Math.atan2(delta.x,delta.z);
      for(let n=0;n<steps;n++){
        cab.speed=delta.length()*120/steps;
        const result=updateVehiclePhysics(cab,{...input,throttle:1},1/120,hash,world.runwayBounds);
        assert.equal(result.collided,false,'cab blocked at '+cab.position.toArray());
        peak=Math.max(peak,cab.position.y);
        assert.ok(Math.abs(cab.position.y-1-roadHeight(cab.position.x,cab.position.z))<1e-6);
      }
      assert.ok(Math.hypot(cab.position.x-x,cab.position.z-z)<.1);
    }
    assert.ok(peak>=9.99);
    assert.equal(cab.position.y,1);
    const path=coastRoute({x:circle.x+side*7,z:circle.z});
    assert.ok(path.length>25);
    assert.ok(path.every(p=>Math.hypot(p.x-circle.x,p.z-circle.z)>5.55));
  }
});

test('traffic dimensions, moving wheels and per-instance stop lamps cover the full fleet', () => {
  const { fleetSpec,fleet }=require('../node_modules/.cache/game-tests/sedan.js');
  const scene=new THREE.Scene();
  const place=fleet(scene,16);
  const variants=new Set();
  for(let i=0;i<16;i++){
    const spec=fleetSpec(i);
    variants.add(spec.kind);
    place(i,new THREE.Vector3(10*i,0,0),0,new THREE.Color('#ccab33'),i,i>=8);
  }
  assert.equal(variants.size,7);
  assert.ok(fleetSpec(7).length>fleetSpec(1).length*1.5);
  let lenses=0;
  scene.traverse(mesh=>{
    if(!mesh.isInstancedMesh) return;
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
    if(!mesh.material.isMeshBasicMaterial || !mesh.instanceColor) return;
    const a=new THREE.Color(),b=new THREE.Color();
    mesh.getColorAt(0,a);mesh.getColorAt(mesh.count-1,b);
    assert.ok(b.r>a.r);
    lenses++;
  });
  assert.equal(lenses,7);
});
