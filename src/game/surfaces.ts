import * as T from "three";
import { seededRng } from "./math";
import type { Collider } from "./types";

// One packed tile: aggregate, patches of worn aggregate and broad damp areas.
function stone() {
  const rng = seededRng(4832),
    size = 512;
  const bytes = new Uint8Array(size * size * 4);
  const layers = [4, 8, 16, 32, 64].map((n) => {
    const points = Float32Array.from({ length: n * n }, rng);
    return (x: number, y: number) => {
      const u = (x * n) / size,
        v = (y * n) / size,
        i = Math.floor(u),
        j = Math.floor(v);
      const a = T.MathUtils.smoothstep(u - i, 0, 1),
        b = T.MathUtils.smoothstep(v - j, 0, 1);
      const row = (r: number) => T.MathUtils.lerp(points[r * n + i], points[r * n + ((i + 1) % n)], a);
      return T.MathUtils.lerp(row(j), row((j + 1) % n), b);
    };
  });
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      bytes[i] = rng() * 255;
      bytes[i + 1] = 255 * (0.55 * layers[4](x, y) + 0.25 * layers[3](x, y) + 0.2 * layers[2](x, y));
      bytes[i + 2] = 255 * (0.52 * layers[0](x, y) + 0.3 * layers[1](x, y) + 0.18 * layers[2](x, y));
      bytes[i + 3] = 255;
    }
  const tex = new T.DataTexture(bytes, size, size);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// Soft contact shade is baked once from the same footprints used for driving.
function footprints(colliders: Collider[]) {
  const mask = document.createElement("canvas");
  mask.width = mask.height = 2048;
  const c = mask.getContext("2d")!;
  c.fillStyle = "white";
  c.fillRect(0, 0, 2048, 2048);
  for (const [blur, alpha] of [
    [16, 0.24],
    [4, 0.34],
  ]) {
    c.filter = "blur(" + blur + "px)";
    c.fillStyle = "rgba(0,0,0," + alpha + ")";
    c.beginPath();
    for (const { aabb: b, kind } of colliders) {
      if (b.minY > 0.5 || !["building", "tree", "prop"].includes(kind)) continue;
      c.rect(1024 + 3 * b.minX, 1024 + 3 * b.minZ, 3 * (b.maxX - b.minX), 3 * (b.maxZ - b.minZ));
    }
    c.fill();
  }
  const tex = new T.CanvasTexture(mask);
  tex.flipY = false;
  return tex;
}

export function citySurfaces(scene: T.Scene, colliders: Collider[], renderer: T.WebGLRenderer) {
  const grain = stone(),
    occlusion = footprints(colliders);
  const reflected = new T.WebGLRenderTarget(640, 360);
  const mirror = new T.PerspectiveCamera(),
    projection = new T.Matrix4();
  const wet = { value: 0 },
    light = { value: 1 };
  const sea = scene.getObjectByName("Pacific") as T.Mesh<T.PlaneGeometry, T.ShaderMaterial>;
  const ocean = sea.material.uniforms;
  ocean.reflection.value = reflected.texture;
  ocean.mirror.value = projection;
  const clock = { value: 0 };
  const roads: T.Mesh[] = [];
  const materials = new Set<T.MeshStandardMaterial>();
  scene.traverse((o) => {
    if (!(o instanceof T.Mesh) || !(o.material instanceof T.MeshStandardMaterial)) return;
    const m = o.material;
    if (m.name === "asphalt") roads.push(o);
    if (
      [
        "plaster",
        "paving",
        "mosaic",
        "tiles",
        "metal",
        "grass",
        "apron",
        "window",
        "room",
        "shop",
        "asphalt",
        "marking",
        "water",
      ].includes(m.name)
    )
      materials.add(m);
  });
  for (const m of materials) {
    const road = m.name === "asphalt",
      glass = ["room", "window", "shop", "water"].includes(m.name);
    const ground = ["grass", "apron", "paving", "mosaic", "marking"].includes(m.name) || road;
    m.customProgramCacheKey = () => "surface-" + m.name;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, {
        aggregate: { value: grain },
        contactMask: { value: occlusion },
        rainAmount: wet,
        puddleTime: clock,
        daylight: light,
        reflectedStreet: { value: reflected.texture },
        mirrorProjection: { value: projection },
      });
      s.vertexShader =
        "varying vec3 surfacePoint;\n" +
        s.vertexShader.replace(
          "#include <project_vertex>",
          `
        surfacePoint=(modelMatrix*vec4(transformed,1.)).xyz;
        #include <project_vertex>`,
        );
      s.fragmentShader =
        `varying vec3 surfacePoint;
        uniform sampler2D aggregate,contactMask,reflectedStreet;
        uniform float rainAmount,daylight,puddleTime;
        uniform mat4 mirrorProjection;
      ` +
        s.fragmentShader.replace(
          "#include <opaque_fragment>",
          `
        vec3 p=surfacePoint;
        vec3 wn=inverseTransformDirection(normal,viewMatrix);
        float rim=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
        ${
          glass
            ? `
          vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
          vec3 reflectedSky=mix(vec3(.032,.046,.057),vec3(.47,.62,.79),smoothstep(-.03,.38,ray.y));
          outgoingLight+=daylight*reflectedSky*(.11+.62*rim*rim);
        `
            : `
          vec2 uv=abs(wn.y)>.65?p.xz:vec2(abs(wn.x)>.65?p.z:p.x,p.y);
          vec3 grit=texture2D(aggregate,uv/6.3).rgb-.5;
          float stain=texture2D(aggregate,uv/32.).b-.5;
          outgoingLight*=1.+dot(grit,${road ? "vec3(.62,.27,.13)" : "vec3(.21,.12,.075)"})+stain*.19;
          ${
            ground
              ? `
            outgoingLight*=texture2D(contactMask,p.xz*3./2048.+.5).r;
            outgoingLight*=1.-.18*rainAmount;
          `
              : `outgoingLight*=mix(.66,1.,smoothstep(.16,2.,p.y));`
          }
          ${
            road
              ? `
            if(rainAmount>.01){
              vec4 q=mirrorProjection*vec4(p,1.);
              vec2 screen=q.xy/max(.001,q.w)*.5+.5;
              vec2 border=min(screen,1.-screen);
              float coverage=smoothstep(0.,.045,min(border.x,border.y));
              float pool=smoothstep(-.23,.18,stain+grit.b*.65+grit.g*.16);
              vec2 offset=grit.rg*vec2(.014,.067)*(1.-pool*.85);
              vec2 drops=p.xz*1.8;
              float age=fract(puddleTime*1.45+fract(sin(dot(floor(drops),vec2(41.,18.)))*514.));
              vec2 ripple=fract(drops)-.5;
              float ring=1.-smoothstep(.015,.068,abs(length(ripple)-age*.46));
              offset+=ripple*.029*ring*(1.-age)*pool;
              outgoingLight+=vec3(.07,.085,.1)*ring*(1.-age)*pool*rainAmount;
              vec3 image=texture2D(reflectedStreet,screen+offset).rgb;
              outgoingLight=mix(outgoingLight,image,coverage*rainAmount*(.07+.63*pow(rim,2.))*(.35+pool*.65));
            }
          `
              : ""
          }
        `
        }
        #include <opaque_fragment>`,
        );
    };
  }

  const look = new T.Vector3(),
    clip = new T.Vector4(),
    q = new T.Vector4(),
    plane = new T.Plane();
  let frame = 0,
    ready = false;
  return {
    dispose() {
      grain.dispose();
      occlusion.dispose();
      reflected.dispose();
    },
    update(camera: T.PerspectiveCamera, rain: number, slow: boolean) {
      light.value = Math.min(1, 0.16 + scene.fog!.color.g * 2);
      // The main view creates the shadow textures on its first draw.
      if (!ready) {
        ready = true;
        return;
      }
      clock.value = sea.material.uniforms.time.value;
      const water = rain <= 0.01;
      const nearSea =
        camera.position.z < -62 ||
        camera.position.z > 92 ||
        Math.abs(camera.position.x) > 170 ||
        camera.position.y > 12;
      if (water && !nearSea) {
        ocean.strength.value = 0;
        wet.value = 0;
        return;
      }
      if (frame++ % (slow ? 5 : 2) && ocean.strength.value > 0 === water) return;
      wet.value = water ? 0 : rain;
      ocean.strength.value = water ? 1 : 0;
      const level = water ? -0.65 : 0.14;
      // Reflect the view in the street and clip below the pavement. Reproject
      // with the capture matrix so the image stays anchored between updates.
      mirror.copy(camera, false);
      mirror.layers.disable(2);
      mirror.position.y = 2 * level - camera.position.y;
      camera.getWorldDirection(look);
      look.y *= -1;
      mirror.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      mirror.up.y *= -1;
      mirror.lookAt(look.add(mirror.position));
      mirror.updateMatrixWorld();
      projection.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
      plane.normal.set(0, 1, 0);
      plane.constant = -level - 0.04;
      plane.applyMatrix4(mirror.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const e = mirror.projectionMatrix.elements;
      q.set(Math.sign(clip.x) / e[0], Math.sign(clip.y) / e[5], -1, (1 + e[10]) / e[14]);
      clip.multiplyScalar(2 / clip.dot(q));
      e[2] = clip.x;
      e[6] = clip.y;
      e[10] = clip.z + 1;
      e[14] = clip.w;
      const { autoUpdate, needsUpdate } = renderer.shadowMap,
        previous = renderer.getRenderTarget();
      try {
        renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
        sea.visible = false;
        for (const road of roads) road.visible = false;
        renderer.setRenderTarget(reflected);
        renderer.render(scene, mirror);
      } finally {
        renderer.setRenderTarget(previous);
        sea.visible = true;
        for (const road of roads) road.visible = true;
        Object.assign(renderer.shadowMap, { autoUpdate, needsUpdate });
      }
    },
  };
}
