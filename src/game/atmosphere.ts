import * as THREE from "three";
import { seededRng } from "./math";

export function addAtmosphere(scene: THREE.Scene): void {
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(700, 32, 20),
    new THREE.ShaderMaterial({
      uniforms: {
        mist: { value: scene.fog!.color },
        night: { value: 0 },
        morning: { value: 0 },
        direction: { value: new THREE.Vector3() },
        wet: { value: 0 },
        time: { value: 0 },
      },
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 vDirection;
      void main() { vDirection = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); }`,
      fragmentShader: `uniform vec3 mist,direction; uniform float night,morning,wet,time; varying vec3 vDirection;
      float cloudNoise(vec2 p) {
        vec2 q=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        vec4 seed=dot(q,vec2(17.1,75.3))+vec4(0.,17.1,75.3,92.4);
        vec4 n=fract(sin(seed)*4375.);
        return mix(mix(n.x,n.y,f.x),mix(n.z,n.w,f.x),f.y);
      }
      void main() {
        vec3 d=normalize(vDirection);
        float h=max(d.y,0.), r=length(d-direction);
        vec3 high=mix(vec3(.055,.19,.41),vec3(.035,.24,.56),morning);
        high=mix(high,vec3(.002,.006,.024),night);
        vec3 sky=mix(mist,high,1.-exp(-4.3*h));
        vec3 light=mix(vec3(1.,.46,.17),vec3(1.,.92,.78),morning);
        light=mix(light,vec3(.24,.38,.68),night);
        float belt=exp(-pow(abs(h-.105)*7.,2.));
        sky+=vec3(.34,.061,.038)*belt*(1.-morning)*(1.-night);
        sky+=light*(.86*exp(-r*4.6)+.64*exp(-r*21.))*(1.-.78*night);
        sky+=vec3(.65,.8,1.)*night*smoothstep(.976,.999,cloudNoise(d.xz*650.))*smoothstep(.12,.42,h);
        sky+=light*(1.-smoothstep(.022,.024,r))*(7.-5.*night);
        vec2 uv=d.xz/max(.025,h+.068)*vec2(.86,1.6)+time*vec2(.005,.001);
        float n=0., a=.5;
        for(int i=0;i<5;i++){
          n+=a*cloudNoise(uv); uv=mat2(1.68,-1.21,1.21,1.68)*uv; a*=.51;
        }
        float density=smoothstep(.46-.24*wet,.76,n)*smoothstep(.01,.14,h);
        vec3 shade=mix(vec3(.42,.43,.52),vec3(.04,.054,.088),night);
        vec3 cloud=mix(light*1.45,shade,smoothstep(.51,.8,n));
        cloud*=1.-night*.79;
        cloud+=light*exp(-r*2.8)*smoothstep(.2,.65,density)*(1.-density)*1.8;
        sky=mix(sky,cloud,density);
        sky=mix(sky,vec3(.056,.074,.1)*(.55+n),wet*.87);
        gl_FragColor=vec4(mix(mist,sky,smoothstep(-.035,.052,d.y)),1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  sky.name = "Sunset City";
  sky.frustumCulled = false;
  scene.add(sky);

  // A continuous eroded headland around the bay. Leave a gap for the shipping channel.
  const rng = seededRng(140);
  const ridgeHaze = new THREE.Color("#8798a9");
  for (let band = 0; band < 3; band++) {
    const geo = new THREE.PlaneGeometry(1, 1, 384, 30);
    const points = geo.attributes.position,
      colors = [];
    for (let i = 0; i < points.count; i++) {
      const t = (points.getX(i) + 0.5) * 5.63 + 0.92;
      const v = points.getY(i) + 0.5;
      const radius =
        Math.max(310, -390 * Math.cos(t), 270 / Math.max(Math.abs(Math.sin(t)), Math.abs(Math.cos(t)))) +
        band * 78 +
        v * 149 +
        11 * Math.sin(t * 14);
      const ridge =
        32 + 12 * Math.sin(t * 7 + band) + 6 * Math.cos(t * 19 + v * 3) + 3 * Math.sin(t * 41 - v * 6);
      const y =
        -6 + Math.sin(v * Math.PI) ** 1.6 * (ridge + band * 39 + rng() * 2 + 2 * Math.cos(t * 88 + 3 * v));
      points.setXYZ(i, Math.sin(t) * radius, y, Math.cos(t) * radius);
      const c = new THREE.Color("#425c50").lerp(
        new THREE.Color("#938974"),
        Math.min(1, Math.max(0, y / 81 + rng() * 0.13)),
      );
      c.lerp(ridgeHaze, band * 0.19);
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 });
    mat.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        "#include <fog_fragment>",
        `
        #include <fog_fragment>
        gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,.22+.32*smoothstep(60.,270.,vFogDepth));`,
      );
    };
    const hills = new THREE.Mesh(geo, mat);
    scene.add(hills);
  }
}
