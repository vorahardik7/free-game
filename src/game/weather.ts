import * as THREE from "three";
import { seededRng, smoothstep } from "./math";
export type Weather = "Cycle" | "Morning" | "Sunset" | "Night" | "Rain";

export function createWeather(
  scene: THREE.Scene,
  hemi: THREE.HemisphereLight,
  sun: THREE.DirectionalLight,
  fill: THREE.DirectionalLight,
  cab: THREE.Group,
) {
  const sky = scene.getObjectByName("Sunset City") as THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(1200, 1200, 160, 160),
    new THREE.ShaderMaterial({
      uniforms: {
        reflection: { value: null },
        mirror: { value: new THREE.Matrix4() },
        strength: { value: 0 },
        direction: sky.material.uniforms.direction,
        wet: sky.material.uniforms.wet,
        time: { value: 0 },
        night: { value: 0 },
        mist: { value: scene.fog!.color },
      },
      vertexShader: `varying vec3 world;uniform float time;
      void main(){world=(modelMatrix*vec4(position,1.)).xyz;
        world.y+=.11*sin(world.x*.19+world.z*.11+time*1.1)+.073*sin(world.z*.24-time*.83);gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
      fragmentShader: `uniform sampler2D reflection;uniform float strength;uniform mat4 mirror; varying vec3 world;uniform float time,night,wet;uniform vec3 mist,direction;
      void main(){
        vec2 p=world.xz;
        vec3 view=normalize(cameraPosition-world);
        vec2 slope=vec2(0.);
        float waves=0.;
        vec2 axis=normalize(vec2(.32,1.));
        float freq=.87;
        for(int i=0;i<7;i++){
          float u=dot(p,axis)*freq+time*sqrt(freq*3.)+waves*.58;
          waves+=sin(u)/freq;
          slope+=axis*cos(u)*.052/(1.+length(fwidth(p))*freq);
          axis=mat2(-.42,.9075,-.9075,-.42)*axis;
          freq*=1.83;
        }
        vec3 normal=normalize(vec3(slope.x,1.,slope.y));
        vec3 ray=reflect(-view,normal);
        float fresnel=.055+.87*pow(1.-clamp(dot(normal,view),0.,1.),4.);
        vec3 water=mix(vec3(.009,.112,.129),vec3(.03,.33,.29),1.-smoothstep(155.,180.,p.y));
        vec3 sea=mix(water*(1.-night*.88),mix(mist,vec3(.08,.18,.27)*(1.-night*.82),smoothstep(0.,.6,ray.y)),fresnel);
        vec4 q=mirror*vec4(world,1.);
        vec2 uv=q.xy/max(q.w,.01)*.5+.5;
        vec2 edge=min(uv,1.-uv);
        float coverage=smoothstep(.008,.075,min(edge.x,edge.y));
        if(strength*coverage>.001){
          vec3 reflected=texture2D(reflection,uv+slope*vec2(.083,.17)).rgb;
          sea=mix(sea,reflected,strength*coverage*(.28+.56*fresnel));
        }
        float glint=max(dot(ray,direction),0.);
        sea+=vec3(1.,.73,.42)*(pow(glint,310.)*1.8+.14*pow(glint,37.))*(1.-night*.84)*(1.-wet);
        float surf=(1.-smoothstep(.1,1.2,abs(p.y-157.-waves*.68+sin(p.x*.28))))*step(-228.,p.x)*step(p.x,228.);
        sea+=surf*.47*(1.-night*.74);
        gl_FragColor=vec4(mix(sea,mist,smoothstep(155.,475.-wet*240.,distance(world,cameraPosition))),1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  sea.name = "Pacific";
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -0.65;
  scene.add(sea);
  const asphalt = new Set<THREE.MeshStandardMaterial>();
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh && o.material.name === "asphalt") asphalt.add(o.material);
  });
  const beams = new THREE.SpotLight("#fff4ce", 0, 38, 0.52, 0.72, 1.45);
  beams.position.set(-2.56, 1.18, 0);
  beams.target.position.set(-13, 0, 0);
  cab.add(beams, beams.target);
  const count = 1450;
  const xyz = new Float32Array(count * 6);
  const rng = seededRng(7128);
  for (let i = 0; i < xyz.length; i += 6) {
    xyz[i] = rng() * 48 - 24;
    xyz[i + 1] = rng() * 24;
    xyz[i + 2] = rng() * 48 - 24;
    xyz[i + 3] = xyz[i] + 0.09;
    xyz[i + 5] = xyz[i + 2];
  }
  const geo = new THREE.BufferGeometry(),
    attribute = new THREE.BufferAttribute(xyz, 3);
  geo.setAttribute("position", attribute);
  const rain = new THREE.LineSegments(
    geo,
    new THREE.LineBasicMaterial({ color: "#c2deff", transparent: true, depthWrite: false }),
  );
  rain.frustumCulled = false;
  scene.add(rain);
  const sunset = new THREE.Color("#ffbd91"),
    midnight = new THREE.Color("#283653"),
    morning = new THREE.Color("#c1daea");
  const amber = new THREE.Color("#ffca8a"),
    moon = new THREE.Color("#91b6ec"),
    day = new THREE.Color("#fff0d9");
  const storm = new THREE.Color("#485564"),
    skyBlue = new THREE.Color("#c7dbff"),
    twilight = new THREE.Color("#879bca");
  const sand = new THREE.Color("#b9aa90"),
    shade = new THREE.Color("#504b58");
  let night = 0,
    light = 0,
    wet = 0;
  return (mode: Weather, t: number, dt: number, position: THREE.Vector3) => {
    const daySeconds = 15 * 60;
    const hour = ((t % daySeconds) / daySeconds) * 180;
    const cycle = mode === "Cycle";
    const dusk = smoothstep(22, 58, hour) * (1 - smoothstep(112, 136, hour));
    const dawn = smoothstep(116, 138, hour) * (1 - smoothstep(154, 180, hour));
    const showers = smoothstep(68, 79, hour) * (1 - smoothstep(96, 110, hour));
    const blend = (a: number, b: number) => THREE.MathUtils.damp(a, b, 3, dt);
    night = blend(night, cycle ? dusk : Number(mode === "Night" || mode === "Rain"));
    light = blend(light, cycle ? dawn : Number(mode === "Morning"));
    wet = blend(wet, cycle ? showers : Number(mode === "Rain"));
    sea.material.uniforms.time.value = t;
    sea.material.uniforms.night.value = night;
    sky.material.uniforms.night.value = night;
    sky.material.uniforms.morning.value = light;
    sky.material.uniforms.wet.value = wet;
    sky.material.uniforms.time.value = t;
    const direction = sky.material.uniforms.direction.value as THREE.Vector3;
    direction.set(-0.47 + light * 0.94, 0.225 + light * 0.9 + night * 0.32, 1).normalize();
    sun.target.position.set(position.x, 0, position.z);
    sun.position.copy(sun.target.position).addScaledVector(direction, 165);
    hemi.color.copy(skyBlue).lerp(twilight, night);
    hemi.groundColor.copy(sand).lerp(shade, night);
    scene.fog!.color.copy(sunset).lerp(midnight, night).lerp(morning, light).lerp(storm, wet);
    if (scene.fog instanceof THREE.Fog) scene.fog.far = 485 - wet * 256;
    sun.color.copy(amber).lerp(moon, night).lerp(day, light);
    sun.intensity = 4.8 - night * 3.52 - wet * 0.65;
    hemi.intensity = 1.64 - night * 0.74 + light * 0.22 + wet * 0.32;
    fill.intensity = 0.28 - night * 0.22;
    beams.intensity = night * 105;
    for (const m of asphalt) {
      m.roughness = 0.91 - wet * 0.54;
      m.metalness = 0.02 + wet * 0.06;
    }
    rain.visible = wet > 0.01;
    if (rain.visible) {
      rain.material.opacity = 0.42 * wet;
      rain.position.copy(position);
      for (let i = 0; i < xyz.length; i += 6) {
        xyz[i + 1] = (xyz[i + 1] + 24 - 22 * dt) % 24;
        xyz[i + 4] = xyz[i + 1] - 0.47;
      }
      attribute.needsUpdate = true;
    }
    return wet;
  };
}
