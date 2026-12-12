import { useState } from "react";
import { ArrowRight, Navigation, X } from "lucide-react";
import { worldMapBounds } from "@/game/config";
import { districts } from "@/game/city";
import { challenge, fares, requests } from "@/game/dispatch";
import type { GameRuntime } from "@/game/runtime";
import type { HudSnapshot } from "@/game/types";

export function Atlas({
  hud,
  route,
  close,
}: {
  hud: HudSnapshot;
  route: GameRuntime["routeFor"];
  close: (index?: number) => void;
}) {
  const { min, span } = worldMapBounds();
  const [index, select] = useState(hud.jobIndex);
  const locked = hud.serviceState === "boarding" || hud.hasPassenger;
  const job = fares[index],
    player = { x: hud.playerX, z: hud.playerZ };
  const { goal, bonus } = challenge(index, 0, 1, 0, true);
  const path = (a: typeof player, b: typeof player) =>
    [a, ...route(a, b)].map((p) => p.x + "," + p.z).join(" ");
  return (
    <div className="overlay">
      <section role="dialog" aria-modal="true" aria-label="City dispatch" className="atlas">
        <div className="chart">
          <svg
            viewBox={`-311 ${min} 552 552`}
            role="img"
            aria-label="Sunset City streets and selected fare route"
          >
            <image href={hud.minimapDataUrl} x={min} y={min} width={span} height={span} />
            {districts.map((d) => (
              <text key={d.name} x={d.x} y={d.z} textAnchor="middle">
                {d.name.toUpperCase()}
              </text>
            ))}
            <g fill="none" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
              {!locked && <polyline points={path(player, job.pickup.bay)} stroke="#28ffcb" />}
              <polyline
                points={path(locked ? player : job.pickup.bay, job.drop.bay)}
                stroke="#ff4774"
                strokeDasharray={locked ? undefined : "6 6"}
              />
            </g>
            {!locked &&
              fares.map((f, i) => (
                <g
                  key={f.name}
                  transform={`translate(${f.pickup.bay.x} ${f.pickup.bay.z})`}
                  onClick={() => select(i)}
                  style={{ cursor: "pointer" }}
                >
                  <circle
                    r="11"
                    stroke="#15122d"
                    strokeWidth="2"
                    fill={i === index ? "#28ffcb" : "#fff2d5"}
                  />
                  <text textAnchor="middle" y="4" className="pin">
                    {i + 1}
                  </text>
                </g>
              ))}
            <circle
              cx={job.drop.bay.x}
              cy={job.drop.bay.z}
              r="8"
              stroke="#fff"
              strokeWidth="2"
              fill="#ff4774"
            />
            <path
              d="M0 11L-8 -9L0 -5L8 -9Z"
              transform={`translate(${player.x} ${player.z}) rotate(${(-hud.heading * 180) / Math.PI})`}
              fill="#ffd528"
              stroke="#14152f"
              strokeWidth="2"
            />
          </svg>
          <div className="legend">
            <span>▲ You</span>
            <span>● Pickup</span>
            <span>● Drop-off</span>
          </div>
        </div>
        <div className="manifest">
          <button autoFocus className="icon close" aria-label="Close map" onClick={() => close()}>
            <X />
          </button>
          <h2>Dispatch</h2>
          <div className="riders">
            {fares.map((f, i) => (
              <button key={f.name} disabled={locked} aria-pressed={index === i} onClick={() => select(i)}>
                {i + 1} · {f.name}
              </button>
            ))}
          </div>
          <div className="itinerary">
            {job.from} <ArrowRight size={18} />
            {job.to}
          </div>
          <p>“{requests[index].line}”</p>
          <div className="terms">
            {locked ? hud.goal : goal} · {locked && !hud.reward ? "Bonus missed" : "+$" + bonus}
          </div>
          <button className="stripe primary" onClick={() => close(index)}>
            {locked || index === hud.jobIndex ? "Resume ride" : "Pick up " + job.name}
            <Navigation size={20} />
          </button>
        </div>
      </section>
    </div>
  );
}
