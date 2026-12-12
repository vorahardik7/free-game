import * as T from "three";
import { seededRng } from "./math";
import { bridgeCenter } from "./city";

// Only the chase lens gets droplets. Cubemaps, the garage and water reflections
// use other cameras and must stay free of screen-space effects.
export function weatherLens(scene: T.Scene, camera: T.PerspectiveCamera) {
  const time = { value: 0 },
    wet = { value: 0 },
    ratio = { value: 1 };
  const overlay = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: { time, wet, ratio },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      vertexShader: `varying vec2 coord;
    void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `varying vec2 coord;
    uniform float time,wet,ratio;
    float hash(vec2 p){return fract(sin(dot(p,vec2(93.73,15.17)))*4367.13);}
    void main(){
      vec2 uv=(coord-.5)*vec2(ratio,1.);
      vec2 p=uv*21.;
      p.y+=time*.68;
      vec2 id=floor(p);
      float seed=hash(id);
      vec2 q=fract(p)-.5+vec2(seed-.5,sin(seed*87.+time)*.4)*.51;
      q.y*=.75;
      float radius=.042+.115*hash(id+9.);
      float d=length(q)/radius;
      float mask=(1.-smoothstep(.81,1.,d))*smoothstep(.47,.76,seed);
      float shine=pow(max(0.,1.-length(q/radius-vec2(-.28,.44))*1.9),2.);
      float edge=smoothstep(.22,.55,length(coord-.5));
      gl_FragColor=vec4(mix(vec3(.04,.065,.1),vec3(.86,.92,1.),shine+smoothstep(.56,.85,d)*.43),
        wet*mask*(.11+.89*edge)*(.32+shine*.61));
    }`,
    }),
  );
  overlay.frustumCulled = false;
  overlay.renderOrder = 2000;
  overlay.layers.set(2);
  camera.layers.enable(2);
  scene.add(overlay);
  const rng = seededRng(308);
  const mist = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      uniforms: { mistColor: { value: scene.fog!.color }, time, wet },
      transparent: true,
      depthWrite: false,
      vertexShader: `uniform float time;varying vec2 coord; varying float fade;
    void main(){
      vec4 center=instanceMatrix*vec4(0.,0.,0.,1.);
      center.x+=11.*sin(time*.069+center.z);
      vec4 eye=modelViewMatrix*center;
      fade=smoothstep(9.,55.,-eye.z)*(1.-smoothstep(195.,350.,-eye.z));
      eye.xy+=position.xy*vec2(instanceMatrix[0].x,instanceMatrix[1].y);
      gl_Position=projectionMatrix*eye;
      coord=uv;
    }`,
      fragmentShader: `uniform vec3 mistColor;uniform float time,wet;varying vec2 coord;varying float fade;
    void main(){
      vec2 p=coord-.5;
      p.y+=.05*sin(p.x*17.+time*.24)+.034*sin(p.x*34.-time*.38);
      float opacity=1.-smoothstep(.02,.49,length(p));
      gl_FragColor=vec4(mistColor,fade*opacity*(.12+.14*wet));
      #include <colorspace_fragment>
    }`,
    }),
    24,
  );
  for (let i = 0; i < 24; i++)
    mist.setMatrixAt(
      i,
      new T.Matrix4()
        .makeScale(54 + rng() * 65, 7 + rng() * 15, 1)
        .setPosition(-235 + rng() * 210, 2 + rng() * 10, bridgeCenter + rng() * 92 - 46),
    );
  mist.frustumCulled = false;
  scene.add(mist);
  return (t: number, rain: number) => {
    time.value = t;
    wet.value = rain;
    ratio.value = camera.aspect;
    overlay.visible = rain > 0.01;
  };
}
