import * as T from "three";

// Polished surfaces get a sky gradient in the garage and on distant vehicles.
// On the player cab the skylight is supplemented by the surrounding buildings.
export function lacquer(material: T.MeshStandardMaterial, glass: boolean, live: boolean) {
  const probe = { value: null as T.CubeTexture | null };
  const amount = { value: 0 };
  material.userData.reflection = { probe, amount };
  material.customProgramCacheKey = () => "car-finish-" + Number(glass) + "-" + Number(live);
  material.onBeforeCompile = (shader) => {
    if (live) {
      shader.uniforms.streetCube = probe;
      shader.uniforms.streetBlend = amount;
      shader.fragmentShader =
        "uniform samplerCube streetCube; uniform float streetBlend;\n" + shader.fragmentShader;
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `
     vec3 ray = inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
     float rim = pow(1.0-clamp(dot(normalize(vViewPosition),normal),0.0,1.0),3.0);
     vec3 skyLight = mix(vec3(.028,.034,.06),vec3(.38,.53,.75),smoothstep(-.08,.33,ray.y));
     skyLight+=vec3(.6,.54,.47)*exp(-pow(abs(ray.y-.23)*10.,2.));
     ${live ? `skyLight=mix(skyLight,textureCube(streetCube,ray).rgb,streetBlend);` : ""}
     outgoingLight += skyLight * ${glass ? "vec3(.14,.19,.23)*(.54+rim)" : "(.032+.19*rim)"};
     #include <opaque_fragment>
   `,
    );
  };
}

export function cityReflections(scene: T.Scene, cab: T.Group, renderer: T.WebGLRenderer) {
  const target = new T.WebGLCubeRenderTarget(128, { generateMipmaps: false, minFilter: T.LinearFilter });
  const rig = new T.CubeCamera(2.85, 180, target);
  rig.coordinateSystem = renderer.coordinateSystem;
  rig.updateCoordinateSystem();
  const blends = new Set<{ value: number }>();
  cab.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    const layer = o.material.userData.reflection;
    if (layer) {
      layer.probe.value = target.texture;
      blends.add(layer.amount);
    }
  });
  let frame = 0,
    face = 0;

  const set = (value: number) => blends.forEach((b) => (b.value = value));
  return {
    studio: () => set(0),
    dispose: () => target.dispose(),
    prime() {
      while (face < 6 && cab.visible) this.update(false);
    },
    update(slow: boolean) {
      if (!cab.visible) return;
      if (face >= 6) {
        set(0.85);
        if (++frame % (slow ? 6 : 2)) return;
      }
      // Stagger six views and reuse the main camera's shadow map.
      const automatic = renderer.shadowMap.autoUpdate,
        dirty = renderer.shadowMap.needsUpdate;
      renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
      cab.visible = false;
      rig.position.copy(cab.position);
      rig.position.y += 1.35;
      rig.updateMatrixWorld(true);
      const index = face++ % 6;
      renderer.setRenderTarget(target, index);
      renderer.render(scene, rig.children[index] as T.Camera);
      renderer.setRenderTarget(null);
      cab.visible = true;
      renderer.shadowMap.autoUpdate = automatic;
      renderer.shadowMap.needsUpdate = dirty;
    },
  };
}
