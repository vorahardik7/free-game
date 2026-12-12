"use client";

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { worldMapBounds } from "@/game/config";
import { clampRadarMarker, toRadar, type NavigationFrame } from "@/game/navigation";

export interface MinimapHandle { update: (frame: NavigationFrame, dt: number) => void }

export function Minimap({ ref, mapUrl, objective, distance }: {
  ref: Ref<MinimapHandle>;
  mapUrl: string;
  objective: string;
  distance: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const zoomRef = useRef(1.15);
  useEffect(() => {
    if (!mapUrl) return;
    const image = new Image();
    image.onload = () => { imageRef.current = image; };
    image.src = mapUrl;
    return () => { image.onload = null; imageRef.current = null; };
  }, [mapUrl]);

  useImperativeHandle(ref, () => ({
    update(frame, dt) {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx) return;
      const size = 240;
      const center = size / 2;
      const radius = 112;
      const desiredZoom = frame.airborne ? 0.55 : Math.max(0.72, 1.22 - frame.speed * 0.012);
      zoomRef.current += (desiredZoom - zoomRef.current) * (1 - Math.exp(-3 * dt));
      const zoom = zoomRef.current;
      const { min: worldMin, span } = worldMapBounds();

      ctx.setTransform(2, 0, 0, 2, 0, 0);
      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = "#13132c";
      ctx.beginPath();
      ctx.arc(center, center, radius + 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.arc(center, center, radius, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = "#173352";
      ctx.fillRect(0, 0, size, size);

      ctx.translate(center, center);
      ctx.rotate(frame.heading);
      ctx.scale(-zoom, -zoom);
      ctx.translate(-frame.player.x, -frame.player.z);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      if (imageRef.current) ctx.drawImage(imageRef.current, worldMin, worldMin, span, span);

      const points = frame.airborne ? [frame.player, frame.target] : frame.route;
      if (points.length > 1) {
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.lineWidth = 5 / zoom;
        ctx.strokeStyle = "#243635";
        ctx.beginPath();
        points.forEach((point, index) => index ? ctx.lineTo(point.x, point.z) : ctx.moveTo(point.x, point.z));
        ctx.stroke();
        ctx.lineWidth = 2.8 / zoom;
        ctx.strokeStyle = frame.hasPassenger ? "#ff4774" : "#28ffcb";
        ctx.stroke();
      }
      ctx.restore();

      const relative = toRadar(frame.target, frame.player, frame.heading);
      const marker = clampRadarMarker(relative.x * zoom, relative.y * zoom, radius - 10);
      ctx.save();
      ctx.translate(center + marker.x, center + marker.y);
      ctx.fillStyle = frame.hasPassenger ? "#ff4774" : "#28ffcb";
      ctx.strokeStyle = "#203a3c";
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (marker.offscreen) {
        ctx.rotate(Math.atan2(marker.y, marker.x));
        ctx.moveTo(7, 0); ctx.lineTo(-4, -5); ctx.lineTo(-4, 5); ctx.closePath();
      } else { ctx.arc(0, 0, 5, 0, Math.PI * 2); }
      ctx.fill(); ctx.stroke();
      ctx.restore();

      const north = toRadar({ x: frame.player.x, z: frame.player.z - 1 }, frame.player, frame.heading);
      const northLen = Math.hypot(north.x, north.y) || 1;
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#fff4dc";
      ctx.strokeStyle = "#203a3c";
      ctx.lineWidth = 3;
      const nx = center + (north.x / northLen) * (radius - 12);
      const ny = center + (north.y / northLen) * (radius - 12);
      ctx.strokeText("N", nx, ny);
      ctx.fillText("N", nx, ny);

      ctx.beginPath();
      ctx.arc(center, center, radius, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(237, 186, 96, 0.45)";
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(center, center - 10);
      ctx.lineTo(center + 6, center + 7);
      ctx.lineTo(center, center + 3);
      ctx.lineTo(center - 6, center + 7);
      ctx.closePath();
      ctx.fillStyle = "#fff4dc";
      ctx.strokeStyle = "#203a3c";
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fill();
    },
  }), []);

  return <section className="radar-panel" aria-label={`Navigation: ${objective}, ${distance} meters away`}>
    <canvas ref={canvasRef} width={480} height={480} className="radar-canvas" role="img" aria-label="Rotating street map centered on your vehicle, with a highlighted route and destination" />
  </section>;
}
