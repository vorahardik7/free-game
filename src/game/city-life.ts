import * as T from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { Masonry } from "./masonry";
import type { CityArt } from "./facade-art";
import { hull } from "./places";
import { bridgeCenter } from "./city";
import { actor } from "./people";
import { seededRng } from "./math";

export function movingLandmarks(scene: T.Object3D, art: CityArt) {
  const ferry = new Masonry(art);
  hull(ferry, 16, 4.9, 1.08, "#105478");
  ferry.box("metal", "#f3e7ce", 0, 1.08, -0.8, 4.2, 1.74, 10.9);
  ferry.box("metal", "#1c3946", 0, 1.64, -0.8, 4.24, 0.92, 10.96);
  ferry.box("metal", "#fcad3c", 0, 2.79, -0.8, 4.6, 0.23, 11.2);
  for (const s of [-1, 1])
    for (let j = -6; j < 5; j++) ferry.box("metal", "#d9ddcf", 2.14 * s, 1.6, j, 0.08, 1, 0.094);
  for (const z of [-6, 4]) ferry.drum("glow", "#ffce85", 0, 3, z, 0.12, 0.22, 6);
  const boat = ferry.build();
  const wake = new T.Mesh(
    new T.PlaneGeometry(12, 17).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time: { value: 0 } },
      vertexShader: `varying vec2 coord;void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform float time;varying vec2 coord;
      void main(){
        float u=abs(coord.x-.5),v=coord.y;
        float n=sin(121.*u+time*3.)*sin(91.*v-time*4.);
        float foam=1.-smoothstep(.012,.09,abs(u-.09-v*.33+n*.021));
        foam+=.34*(1.-smoothstep(.04,.22,u));
        gl_FragColor=vec4(.8,.95,.98,foam*(1.-v)*(.45+n*.16));}`,
    }),
  );
  wake.position.set(0, 0.23, -15.5);
  wake.name = "Prop wash";
  boat.add(wake);
  boat.name = "Bay ferry";
  scene.add(boat);

  const ride = new Masonry(art);
  ride.drum("metal", "#cd4940", 0, 0, 0, 5.9, 0.47, 36);
  ride.drum("metal", "#efb846", 0, 0.47, 0, 0.9, 5.1, 16);
  for (let i = 0; i < 16; i++)
    ride.at(0, 0, 0, (i * Math.PI) / 8, () => {
      const c = i % 2 ? "#fff1ca" : "#c04437";
      ride.lathe(
        "plaster",
        c,
        0,
        5,
        0,
        [
          [6.4, 0],
          [0.12, 2.6],
        ],
        2,
        0,
        Math.PI / 8,
      );
      ride.drum("metal", "#ffb846", 4.4, 0.45, 0, 0.074, 4.7, 7);
      ride.box("glow", "#ffde98", 6.25, 4.9, 0, 0.24, 0.24, 0.24);
      const y = 1.28 + 0.22 * Math.sin(i * 2);
      ride.bush(c, 4.4, y, 0, 0.36, 0.44, 0.81);
      ride.beam("plaster", c, [4.4, y, 0.48], [4.4, y + 0.71, 0.88], 0.32);
      ride.bush(c, 4.4, y + 0.71, 1, 0.21, 0.24, 0.36);
      for (const s of [-1, 1]) ride.beam("plaster", c, [4.4, y, s * 0.38], [4.4, y - 0.58, s * 0.68], 0.15);
    });
  const carousel = ride.build();
  carousel.name = "Pier carousel";
  carousel.position.set(12, 0.1, 154);
  scene.add(carousel);
}

function marquees(scene: T.Scene) {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 224;
  const brush = canvas.getContext("2d")!;
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const sign = new T.MeshBasicMaterial({ map, toneMapped: false });
  const board = new T.PlaneGeometry(13.2, 3.85);
  for (const [x, y, z, angle] of [
    [-23, 10.8, 13.35, Math.PI],
    [23, 11.3, 13.35, Math.PI],
    [23, 10.7, 58.65, 0],
    [-23, 10.7, 58.65, 0],
  ]) {
    const panel = new T.Mesh(board, sign);
    panel.position.set(x, y, z);
    panel.rotation.y = angle;
    scene.add(panel);
  }
  let last = -1;
  return (time: number) => {
    const frame = Math.floor(time * 8);
    if (last === frame) return;
    last = frame;
    const [brand, tag, dark, ink] = [
      ["SUNSET PIER", "CAROUSEL   /   DINING   /   MARINA", "#162d4e", "#ffc164"],
      ["PACIFIC AIR", "FLY FROM SKYPORT", "#0a494f", "#a7f1dc"],
      ["THE AVALON", "LIVE JAZZ    EVERY FRIDAY", "#54203a", "#ffd8ae"],
    ][Math.floor(time / 7) % 3];
    brush.fillStyle = dark;
    brush.fillRect(0, 0, 768, 224);
    brush.fillStyle = ink;
    brush.beginPath();
    brush.arc(128, 102, 71, 0, 2 * Math.PI);
    brush.fill();
    brush.lineWidth = 8;
    brush.strokeStyle = dark;
    for (let row = 0; row < 7; row++) {
      brush.beginPath();
      for (let x = 44; x < 215; x++) brush.lineTo(x, 104 + row * 13 + Math.sin(x / 24 - time * 1.5) * 6);
      brush.stroke();
    }
    brush.font = "900 65px sans-serif";
    brush.fillText(brand, 235, 110, 500);
    brush.font = "600 23px sans-serif";
    brush.fillText(tag, 239, 161, 485);
    brush.strokeStyle = ink;
    brush.lineWidth = 3;
    brush.strokeRect(9, 9, 750, 206);
    map.needsUpdate = true;
  };
}

export function cityLife(scene: T.Scene, assets: GLTF[]) {
  const boat = scene.getObjectByName("Bay ferry")!,
    carousel = scene.getObjectByName("Pier carousel")!;
  const wash = boat.getObjectByName("Prop wash") as T.Mesh<T.PlaneGeometry, T.ShaderMaterial>;
  const boards = marquees(scene);
  const rng = seededRng(339);
  const locals: Array<{ person: ReturnType<typeof actor>; seated: boolean }> = [];
  function local(x: number, z: number, angle: number, seated = false) {
    const person = actor(assets[(locals.length * 3 + 2) % assets.length], rng());
    person.group.position.set(x, seated ? -0.12 : 0.285, z);
    person.group.rotation.y = angle;
    scene.add(person.group);
    locals.push({ person, seated });
  }
  for (const [x, z] of [
    [144, 15.6],
    [151, -47],
    [-84, 33.4],
    [84, 33.4],
    [161, -25],
  ]) {
    for (const s of [-1, 1]) local(x + s * 1.03, z, (-s * Math.PI) / 2, true);
  }
  for (const [x, z] of [
    [-13.55, 27.5],
    [13.5, 42.6],
    [141, 27],
    [157, -43],
    [-83, -35],
  ]) {
    local(x, z - 0.72, 0.24);
    local(x, z + 0.72, Math.PI - 0.26);
  }
  const wing = new T.BufferGeometry();
  wing.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [0, 0, 0, 0, 0, 0.25, 0.58, 0.21, 0.16, 0, 0, 0, 0.58, 0.21, 0.16, 1, -0.04, -0.24],
      3,
    ),
  );
  const flock = new T.InstancedMesh(
    wing,
    new T.MeshBasicMaterial({ color: "#e2ded0", side: T.DoubleSide }),
    64,
  );
  flock.frustumCulled = false;
  const pivot = new T.Object3D();
  scene.add(flock);
  const wind = scene.getObjectByName("palm") as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
  const clock = wind.material.userData.wind;
  const steam = new T.BufferGeometry(),
    vents = [
      [1.18, 52],
      [1.18, -44],
      [-46.82, -44],
      [49.18, 52],
      [121.18, -44],
    ];
  const particles = new Float32Array(vents.length * 18 * 3);
  steam.setAttribute("position", new T.BufferAttribute(particles, 3));
  const plumes = new T.Points(
    steam,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `varying float opacity;
    void main(){
      vec4 pos=modelViewMatrix*vec4(position,1.);
      opacity=.067*(1.-smoothstep(.2,2.2,position.y))*(1.-smoothstep(30.,65.,-pos.z));
      gl_PointSize=clamp((.4+position.y*.45)*500./max(.5,-pos.z),1.,110.);
      gl_Position=projectionMatrix*pos;
    }`,
      fragmentShader: `varying float opacity;
    void main(){ gl_FragColor=vec4(.9,.88,.78,opacity*(1.-smoothstep(.05,.5,length(gl_PointCoord-.5)))); }`,
    }),
  );
  plumes.frustumCulled = false;
  scene.add(plumes);
  return (t: number, dt: number, eye: T.Vector3) => {
    boards(t);
    clock.value = t;
    const a = t * 0.046;
    wash.material.uniforms.time.value = t;
    wash.scale.z = 0.28 + 0.72 * Math.abs(Math.cos(a));
    wash.position.z = -7 - wash.scale.z * 8.5;
    boat.position.set(
      -157 + 116 * Math.sin(a),
      -0.63 + 0.054 * Math.sin(t * 1.7),
      bridgeCenter + 5 * Math.cos(a),
    );
    boat.rotation.set(
      0.01 * Math.cos(t),
      Math.atan2(116 * Math.cos(a), -5 * Math.sin(a)),
      0.018 * Math.sin(t * 1.4),
      "YXZ",
    );
    carousel.rotation.y = t * 0.35;
    locals.forEach(({ person, seated }, i) => {
      person.group.visible = person.group.position.distanceToSquared(eye) < 62 ** 2;
      if (person.group.visible)
        person.animate(
          dt,
          0,
          !seated && Math.sin(t * 0.8 + i * 4) > 0.93,
          seated ? 1 : 0,
          seated ? 0.12 + 0.08 * Math.sin(t + i) : 0,
        );
    });
    for (let i = 0; i < 32; i++) {
      const u = t * 0.15 + i * 2.41,
        r = 13 + (i % 8) * 2;
      pivot.position.set(
        (i < 16 ? -116 : 29) + r * Math.cos(u),
        13 + 0.38 * i + 3 * Math.sin(u * 2),
        (i < 16 ? bridgeCenter : 170) + r * Math.sin(u),
      );
      for (const side of [-1, 1]) {
        pivot.rotation.set(
          0,
          -u,
          side * (0.16 + 0.36 * Math.sin(t * 5 + i) * Math.max(0, Math.sin(u))),
          "YXZ",
        );
        pivot.scale.x = side;
        pivot.updateMatrix();
        flock.setMatrixAt(2 * i + Number(side === 1), pivot.matrix);
      }
    }
    flock.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < particles.length / 3; i++) {
      const [x, z] = vents[Math.floor(i / 18)],
        v = (t * 0.46 + i * 0.31) % 1;
      particles[i * 3] = x + v * (0.58 + Math.sin(i * 31 + t) * 0.37);
      particles[i * 3 + 1] = 0.21 + v * 2.15;
      particles[i * 3 + 2] = z + Math.cos(i * 7 + t) * v * 0.33;
    }
    steam.attributes.position.needsUpdate = true;
  };
}
