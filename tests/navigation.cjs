const { test } = require('node:test');
const assert = require('node:assert/strict');
const { toRadar, clampRadarMarker } = require('../node_modules/.cache/game-tests/navigation.js');
const { worldMapBounds, WORLD_CONFIG } = require('../node_modules/.cache/game-tests/config.js');

const player = { x: 0, z: 0 };

test('heading-up radar puts forward up and the vehicle right on the right', () => {
  const ahead = toRadar({ x: 0, z: 10 }, player, 0);
  assert.ok(Math.abs(ahead.x) < 1e-9);
  assert.ok(ahead.y < 0, 'forward should draw toward the top of the canvas');

  const right = toRadar({ x: -10, z: 0 }, player, 0);
  assert.ok(right.x > 0, 'starboard should draw to the right');
  assert.ok(Math.abs(right.y) < 1e-9);

  const leftTurn = toRadar({ x: 10, z: 0 }, player, Math.PI / 2);
  assert.ok(leftTurn.y < 0, 'a point that was left becomes forward after a left turn');
});

test('north stays behind the player when heading south', () => {
  const north = toRadar({ x: 0, z: -1 }, player, 0);
  assert.ok(north.y > 0);
  const marker = clampRadarMarker(north.x * 20, north.y * 20, 10);
  assert.equal(marker.offscreen, true);
});

test('minimap world bounds cover every grid tile', () => {
  const { min, span, max } = worldMapBounds();
  const tile = WORLD_CONFIG.tileSize;
  const half = WORLD_CONFIG.gridHalf;
  assert.equal(min, -half * tile - tile / 2);
  assert.equal(span, (half * 2 + 1) * tile);
  assert.equal(max, min + span);
  assert.ok(min < -half * tile);
  assert.ok(max > half * tile);
});

const { scoreFare, fares, inBay } = require('../node_modules/.cache/game-tests/dispatch.js');
const { createRoadRouter } = require('../node_modules/.cache/game-tests/navigation.js');

test('a clean ride raises the bonus up to five, while a collision breaks the chain', () => {
  const first = scoreFare(72, 6, 1, 0);
  assert.equal(first.chain, 1);
  assert.equal(scoreFare(72, 6, 1, 5).payout, first.payout + 40);
  assert.ok(scoreFare(72, 35, 1, 0).payout < first.payout);
  assert.equal(scoreFare(72, 6, .7, 4).chain, 0);
});

test('each pickup and dropoff can be reached by road, including the next loop', () => {
  const THREE = require('three');
  const { createWorld } = require('../node_modules/.cache/game-tests/world.js');
  const { roadTiles, colliders } = createWorld(new THREE.Scene());
  const route = createRoadRouter(roadTiles);
  let from = { x: 0, z: 0 };
  for (const fare of [...fares, fares[0]]) {
    for (const stop of [fare.pickup, fare.drop]) {
      const {bay,center,walk,normal}=stop;
      const path = route(from, bay);
      assert.ok(path.length >= 2, fare.name);
      assert.deepEqual(path.at(-2), center);
      assert.equal(inBay(stop,center),false);
      assert.equal(inBay(stop,bay),true);
      assert.equal(inBay(stop,walk),false);
      const adjacent = roadTiles.some(tile=>tile.gx*24===center.x+normal.x*24 && tile.gz*24===center.z+normal.z*24);
      assert.equal(adjacent,false, fare.name+" needs a sidewalk");
      for (const {blocking,aabb:b,id} of colliders) {
        if(!blocking)continue;
        const dx=Math.max(b.minX-bay.x,0,bay.x-b.maxX);
        const dz=Math.max(b.minZ-bay.z,0,bay.z-b.maxZ);
        if (id.startsWith("parked-car")) {
          const across=normal.x ? dx : dz;
          const along=normal.x ? dz : dx;
          assert.ok(across>1.55 || along>110, fare.name+" approach blocked by "+id);
        }
        assert.ok(dx> (normal.x?2.35:5.5) || dz>(normal.z?2.35:5.5),fare.name+" overlaps "+id);
      }
      from = bay;
    }
  }
});

test('the traffic circuit leaves the first curb lane clear',()=>{
  const THREE = require('three');
  const { createTraffic } = require('../node_modules/.cache/game-tests/traffic.js');
  const { SpatialHash } = require('../node_modules/.cache/game-tests/collision.js');
  const traffic = createTraffic(new THREE.Scene());
  const hash = new SpatialHash(24);
  hash.moving = traffic.colliders;
  const p = new THREE.Vector3(-5.9,1,0);
  for(let i=0;i<720;i++){
    p.z=(i%96);
    traffic.update(.1,p);
    assert.equal(hash.query(p,1.55).length,0);
  }
});

test("every street and runway connects to downtown, including each bridge",()=>{
  const {city,roadLink}=require("../node_modules/.cache/game-tests/city.js");
  const {gridHalf:h}=WORLD_CONFIG;
  assert.equal(city.length,2*h+1);
  assert.ok(city.every(row=>row.length===city.length));
  const visited=new Set(["0,0"]),queue=[[0,0]];
  for(const [x,z] of queue){
    for(const [a,b] of [[x+1,z],[x-1,z],[x,z+1],[x,z-1]]){
      const id=a+","+b;
      if(!roadLink(x,z,a,b)||visited.has(id))continue;
      queue.push([a,b]);visited.add(id);
    }
  }
  assert.equal(visited.size,city.join("").match(/[#=R]/g).length);
  const channel = city.filter(row => row.includes("="));
  assert.equal(channel.length, 5);
  for (const row of channel) {
    assert.deepEqual([...row].flatMap((ch, i) => ch === "=" ? [i - h] : []), [-5, 0, 5]);
  }
  const { terminalZ } = require("../node_modules/.cache/game-tests/city.js");
  for (let z = -h; z < terminalZ / WORLD_CONFIG.tileSize; z++)
    assert.ok(!city[z + h].includes("#"), "public road enters the hangar apron");
});

test("passenger bonuses enforce precision, deadline, impact and speed limits",()=>{
  const {requests,challenge}=require("../node_modules/.cache/game-tests/dispatch.js");
  assert.equal(fares.length,requests.length);
  requests.forEach((request,i)=>{
    assert.equal(challenge(i,1,1,40,true).met,true);
    assert.equal(challenge(i,46,.8,65,false).met,false);
  });
  assert.equal(challenge(1,25,1,80,false).met,true);
  assert.equal(challenge(1,25.1,1,80,false).met,false);
  assert.equal(challenge(3,1,1,60,true).met,false);
});

test("cross traffic never gets a conflicting signal, even during amber",()=>{
  const {signalAt}=require("../node_modules/.cache/game-tests/traffic.js");
  for(let t=0;t<32;t+=.125){
    assert.ok(signalAt(t,true)==="red"||signalAt(t,false)==="red");
  }
});

test('turn prompts use the driving perspective and exclude travelled distance',()=>{
 const {guidance}=require('../node_modules/.cache/game-tests/navigation.js');
 const path=[{x:0,z:0},{x:0,z:24},{x:24,z:24}];
 assert.deepEqual(guidance({x:0,z:4},0,path),{turn:"Turn left in 68 m",distance:44});
 assert.equal(guidance({x:0,z:4},Math.PI,path).turn,"Turn around");
 assert.equal(guidance({x:0,z:4},0,[...path.slice(0,2),{x:-24,z:24}]).turn,"Turn right in 68 m");
});

test('airport routing uses the marked center entrance from either side of the runway', () => {
  const THREE = require('three');
  const { createWorld } = require('../node_modules/.cache/game-tests/world.js');
  const { terminalZ } = require('../node_modules/.cache/game-tests/city.js');
  const world = createWorld(new THREE.Scene());
  const route = createRoadRouter(world.roadTiles);
  for (const side of [-1, 1]) {
    const path = route({x: side * 24, z: terminalZ - 24}, {x: side * 72, z: terminalZ});
    assert.deepEqual(path.slice(1, 3), [{x: 0, z: terminalZ - 24}, {x: 0, z: terminalZ}]);
    const curb = world.colliders.find(c => c.id === 'curb-n-' + side + ',' + terminalZ / 24);
    assert.ok(curb);
  }
});
