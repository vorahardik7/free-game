import * as THREE from "three";
import type { Stop } from "./dispatch";

// A painted stopping box and sidewalk sign share one curb coordinate system.
export function createBay(scene: THREE.Scene, riding: boolean) {
  const color = riding ? "#ff497c" : "#42ffdb";
  const paint = document.createElement("canvas");
  paint.width = 256;
  paint.height = 600;
  const c = paint.getContext("2d")!;
  c.fillStyle = color + "30";
  c.strokeStyle = color;
  c.lineWidth = 9;
  c.beginPath();
  c.roundRect(6, 6, 244, 588, 24);
  c.fill();
  c.stroke();
  c.lineWidth = 4;
  for (const end of [0, 1]) {
    c.save();
    c.translate(128, end ? 580 : 20);
    c.rotate(Math.PI * end);
    for (let i = -90; i <= 90; i += 24) {
      c.beginPath();
      c.moveTo(i - 8, 0);
      c.lineTo(i + 8, 24);
      c.stroke();
    }
    c.restore();
  }
  c.translate(128, 300);
  c.rotate(Math.PI / 2);
  c.fillStyle = color;
  c.textAlign = "center";
  c.font = "900 94px sans-serif";
  c.fillText("TAXI", 0, 34);
  const map = new THREE.CanvasTexture(paint);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(4.7, 11).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false, depthWrite: false }),
  );
  const label = document.createElement("canvas");
  label.width = 384;
  label.height = 144;
  const ctx = label.getContext("2d")!;
  ctx.fillStyle = "#13122d";
  ctx.strokeStyle = color;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(6, 6, 372, 94, 23);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(165, 100);
  ctx.lineTo(219, 100);
  ctx.lineTo(192, 138);
  ctx.fill();
  ctx.textAlign = "center";
  ctx.font = "900 55px sans-serif";
  ctx.fillText(riding ? "DROP OFF" : "PICK UP", 192, 73);
  const texture = new THREE.CanvasTexture(label);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, toneMapped: false, transparent: true, depthWrite: false }),
  );
  scene.add(ground, sign);
  return (stop: Stop, visible: boolean, time: number, distance: number) => {
    sign.visible = ground.visible = visible;
    if (!visible) return;
    ground.position.set(stop.bay.x, 0.29, stop.bay.z);
    ground.rotation.y = Math.atan2(-stop.normal.z, stop.normal.x);
    ground.material.opacity = 0.89 + 0.11 * Math.sin(time * 4);
    const scale = THREE.MathUtils.clamp(distance * 0.16, 2.6, 9);
    sign.scale.set(scale, scale * 0.375, 1);
    sign.position.set(stop.walk.x, 2.75 + scale * 0.25 + 0.14 * Math.sin(time * 3), stop.walk.z);
  };
}
