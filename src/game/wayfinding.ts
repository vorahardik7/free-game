import * as THREE from "three";

// Paint both faces of each signal-mounted street blade. One texture per street.
export function streetBlades() {
  const cache = new Map<string, THREE.MeshBasicMaterial>();
  const panel = new THREE.PlaneGeometry(4, 1);
  return (mast: THREE.Group, street: string) => {
    if (typeof document === "undefined") return;
    let paint = cache.get(street);
    if (!paint) {
      const sign = document.createElement("canvas");
      sign.width = 512;
      sign.height = 128;
      const ctx = sign.getContext("2d")!;
      ctx.fillStyle = "#064045";
      ctx.fillRect(0, 0, 512, 128);
      ctx.fillStyle = "#137769";
      ctx.fillRect(5, 5, 502, 118);
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#d2f8e1";
      ctx.strokeRect(9, 9, 494, 110);
      ctx.textAlign = "center";
      ctx.fillStyle = "#fffce7";
      ctx.font = "bold 69px Arial";
      ctx.fillText(street, 256, 88, 456);
      const map = new THREE.CanvasTexture(sign);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
      paint = new THREE.MeshBasicMaterial({ map, toneMapped: false });
      cache.set(street, paint);
    }
    for (const sign of [-1, 1]) {
      const face = new THREE.Mesh(panel, paint);
      face.position.set(7, 6.43, 10 + 0.075 * sign);
      face.rotation.y = sign === 1 ? 0 : Math.PI;
      mast.add(face);
    }
  };
}
