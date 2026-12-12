"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Lock,
  Paintbrush,
  ChevronRight,
  ChevronsRight,
  Gamepad2,
  Maximize,
  Minimize,
  Music2,
  Pause,
  Play,
  SkipForward,
  Star,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Timer,
  CarFront,
  Plane,
  Infinity as InfinityIcon,
  Map,
  MapPin,
} from "lucide-react";
import { createMotor } from "@/game/audio";
import type { Weather } from "@/game/weather";
import { builds, paints, fares, SHIFT_SECONDS, type DriveMode } from "@/game/dispatch";
import { INITIAL_HUD_STATE } from "@/game/hud-state";
import type { GameRuntime } from "@/game/runtime";
import { Atlas } from "@/components/Atlas";
import { district } from "@/game/city";
import { Minimap, type MinimapHandle } from "@/components/Minimap";
import type { HudSnapshot } from "@/game/types";

const MUSIC_FILES = [
  "Pacific Afterglow.mp3",
  "Naruto - Konohamaru's Theme - ssj5Bardock (128k).mp3",
  "Naruto OST 2 - Afternoon of Konoha - ostdelta1 (128k).mp3",
  "Naruto OST 2 - Alone - ostdelta1 (128k).mp3",
  "Naruto OST 2 - Daylight of Konoha - ostdelta1 (128k).mp3",
  "Naruto OST 2 - Fooling Mode - ostdelta1 (128k).mp3",
  "Naruto Shippuden Unreleased OST - Konoha Peace 2 - Alex Nguyen (128k).mp3",
];

function trackLabel(fileName: string): string {
  return fileName.replace(/( \(128k\))?\.mp3$/, "").replace("Naruto OST 2 - ", "");
}

export default function Home() {
  const minimapRef = useRef<MinimapHandle>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const runtimeRef = useRef<GameRuntime | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD_STATE);
  const [mode, setMode] = useState<DriveMode | null>(null);
  const gameStarted = !!mode;
  const motor = useRef<ReturnType<typeof createMotor> | null>(null);
  const [weather, setWeather] = useState<Weather>("Cycle");
  const [kit, setKit] = useState(0);
  const profile = useRef({ cash: 0, rides: 0, stars: 0 });
  const [career, setCareer] = useState(profile.current);
  const [paint, setPaint] = useState(0);
  const [view, setView] = useState(0.75);
  const [garage, setGarage] = useState("");
  const [best, setBest] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const finished = mode === "shift" && hud.remaining === 0;
  const job = fares[hud.jobIndex];
  const [atlas, setAtlas] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [paused, setPaused] = useState(false);
  const [help, setHelp] = useState(false);
  const [trackIndex, setTrackIndex] = useState(0);
  const [musicOn, setMusicOn] = useState(false);
  const [volume, setVolume] = useState(0.28);

  const debugEnabled = useSyncExternalStore(
    () => () => {},
    () => new URLSearchParams(window.location.search).get("debug") === "1",
    () => false,
  );

  useEffect(() => {
    if (!audioRef.current) return;
    audioRef.current.volume = volume;
  }, [volume]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let cancelled = false;
    let runtime: GameRuntime | undefined;
    void import("@/game/runtime")
      .then(async ({ GameRuntime }) => {
        if (cancelled) return;
        runtime = new GameRuntime({
          mount,
          onHud: (snapshot) => {
            setHud(snapshot);
            if (!snapshot.remaining) {
              setBest((previous) => Math.max(previous, snapshot.money));
              try {
                const saved = Number(localStorage.getItem("sunset-best")) || 0;
                if (snapshot.money > saved) localStorage.setItem("sunset-best", String(snapshot.money));
              } catch {}
            }
          },
          onFare: (cash, rating) => {
            const previous = profile.current;
            const next = {
              cash: previous.cash + cash,
              rides: previous.rides + 1,
              stars: previous.stars + rating,
            };
            profile.current = next;
            setCareer(next);
            try {
              localStorage.setItem("sunset-career", JSON.stringify(next));
            } catch {}
          },
          debug: debugEnabled,
          onPause: setPaused,
          onNavigation: (frame, dt) => minimapRef.current?.update(frame, dt),
        });
        runtimeRef.current = runtime;
        await runtime.start();
        if (cancelled) return;

        setReady(true);
        try {
          const record = Number(localStorage.getItem("sunset-best")) || 0;
          setBest(record);
          const saved = JSON.parse(localStorage.getItem("sunset-career") || "{}");
          if ([saved?.cash, saved?.rides, saved?.stars].every((n) => Number.isFinite(n) && n >= 0)) {
            profile.current = saved;
            setCareer(saved);
          }
          const choice = Number(localStorage.getItem("sunset-kit"));
          if (builds[choice]?.unlock <= profile.current.cash) setKit(choice);
          const selected = Number(localStorage.getItem("sunset-paint"));
          if (paints[selected]?.unlock <= record) setPaint(selected);
        } catch {}
      })
      .catch(() => {
        runtime?.stop();
        setError("The city could not load. Enable hardware acceleration in your browser, then reload.");
      });
    return () => {
      cancelled = true;
      runtime?.stop();
      motor.current?.close();
      motor.current = null;
      runtimeRef.current = null;
    };
  }, [debugEnabled]);

  useEffect(() => {
    if (!audioRef.current) return;
    if (musicOn && (!gameStarted || !paused)) {
      void audioRef.current.play().catch(() => undefined);
    } else {
      audioRef.current.pause();
    }
  }, [gameStarted, musicOn, trackIndex, paused]);

  useEffect(() => {
    motor.current?.update(hud.speed, hud.recentEvent, musicOn && mode && !paused ? volume : 0);
  }, [hud.speed, hud.recentEvent, musicOn, mode, paused, volume]);

  const toggleMusic = (): void => {
    if (!audioRef.current) return;
    if (musicOn) {
      audioRef.current.pause();
      setMusicOn(false);
    } else {
      if (window.AudioContext) motor.current ??= createMotor();
      void audioRef.current
        .play()
        .then(() => setMusicOn(true))
        .catch(() => undefined);
    }
  };

  const nextTrack = (): void => {
    if (window.AudioContext) motor.current ??= createMotor();
    setTrackIndex((prev) => (prev + 1) % MUSIC_FILES.length);
    setMusicOn(true);
  };

  useEffect(() => {
    const sync = () => setFullscreen(!!document.fullscreenElement);
    const back = (event: KeyboardEvent) => {
      if (event.key === "Escape" && (help || garage)) {
        event.preventDefault();
        setHelp(false);
        setGarage("");
      }
    };
    document.addEventListener("fullscreenchange", sync);
    window.addEventListener("keydown", back, true);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      window.removeEventListener("keydown", back, true);
    };
  }, [help, garage]);

  function showMap() {
    runtimeRef.current?.setPaused(true);
    setAtlas(true);
  }
  function closeMap(index?: number) {
    if (index !== undefined) runtimeRef.current?.selectFare(index);
    setAtlas(false);
    runtimeRef.current?.setPaused(false);
  }
  useEffect(() => {
    function handle(e: KeyboardEvent) {
      if (e.repeat || !mode || help || finished || e.metaKey || e.ctrlKey) return;
      if (atlas && (e.key === "Escape" || e.key.toLowerCase() === "m")) {
        e.preventDefault();
        closeMap();
      } else if (!paused && e.key.toLowerCase() === "m") {
        e.preventDefault();
        showMap();
      }
    }
    window.addEventListener("keydown", handle, true);
    return () => window.removeEventListener("keydown", handle, true);
  }, [mode, help, atlas, paused, finished]);

  const startGame = (next: DriveMode) => {
    setMode(next);
    setHud({ ...INITIAL_HUD_STATE, remaining: SHIFT_SECONDS });
    runtimeRef.current?.configureCab(kit);
    runtimeRef.current?.paint(paints[paint].color, false);
    runtimeRef.current?.begin(next);
  };

  const previewPaint = (index: number, build = kit, angle = view) => {
    setView(angle);
    setKit(build);
    runtimeRef.current?.configureCab(build);
    setPaint(index);
    setGarage(runtimeRef.current?.paint(paints[index].color, true, angle) || "");
    try {
      localStorage.setItem("sunset-kit", String(build));
      localStorage.setItem("sunset-paint", String(index));
    } catch {}
  };
  const leave = () => {
    runtimeRef.current?.end();
    setHelp(false);
    setMode(null);
  };

  const sound = (
    <button className="icon" aria-label={musicOn ? "Mute sound" : "Enable sound"} onClick={toggleMusic}>
      {musicOn ? <Volume2 /> : <VolumeX />}
    </button>
  );
  const distance = Math.round(hud.targetDistance * 3.4);
  const time = Math.floor(hud.remaining / 60) + ":" + String(hud.remaining % 60).padStart(2, "0");
  const touchControl = (key: string, label: string) => (
    <button
      type="button"
      aria-label={label === "←" ? "Steer left" : label === "→" ? "Steer right" : label}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          runtimeRef.current?.setInput(key, true);
        }
      }}
      onKeyUp={(event) => {
        if (event.key === "Enter" || event.key === " ") runtimeRef.current?.setInput(key, false);
      }}
      onBlur={() => runtimeRef.current?.setInput(key, false)}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        runtimeRef.current?.setInput(key, true);
      }}
      onPointerUp={() => runtimeRef.current?.setInput(key, false)}
      onPointerCancel={() => runtimeRef.current?.setInput(key, false)}
      onLostPointerCapture={() => runtimeRef.current?.setInput(key, false)}
    >
      {label}
    </button>
  );

  return (
    <main className={`game-shell ${hud.collisionPulse > 0.15 ? "impact" : ""}`}>
      <audio
        ref={audioRef}
        src={`/music/${encodeURIComponent(MUSIC_FILES[trackIndex])}`}
        preload="none"
        onEnded={nextTrack}
      />
      <div className="canvas-host" ref={mountRef} />
      {!mode ? (
        <div className="menu" inert={help || !!garage}>
          <div className="tools">
            {sound}
            <button
              className="icon fullscreen"
              aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
              onClick={() =>
                fullscreen
                  ? void document.exitFullscreen()
                  : void document.documentElement.requestFullscreen?.()
              }
            >
              {fullscreen ? <Minimize /> : <Maximize />}
            </button>
          </div>
          <div className="intro">
            <h1>
              <span>
                Cab
                <i />
              </span>
              <span>Missions</span>
              <em>Sunset City</em>
            </h1>
            <div className="options">
              <button className="stripe primary" disabled={!ready} onClick={() => startGame("shift")}>
                <Play fill="currentColor" />
                <b>{ready ? "Start shift" : error ? "Unavailable" : "Loading city…"}</b>
                <ChevronsRight />
              </button>
              <button className="stripe" disabled={!ready} onClick={() => startGame("cruise")}>
                <InfinityIcon />
                <b>Free roam</b>
                <ChevronRight />
              </button>
              <button className="stripe" onClick={() => setHelp(true)}>
                <Gamepad2 />
                <b>How to play</b>
                <ChevronRight />
              </button>
              {error && <p role="alert">{error}</p>}
            </div>
          </div>
          <button className="garage" disabled={!ready} onClick={() => previewPaint(paint)}>
            <Paintbrush />
            Garage
          </button>
          <footer>
            <Trophy />
            <span>Best shift</span>
            <strong>${best.toLocaleString("en-US")}</strong>
          </footer>
        </div>
      ) : (
        <>
          <div className="hud" inert={paused}>
            <div className="score">
              <strong>${hud.money}</strong>
              <span>
                <Star size={15} fill="currentColor" />
                {hud.rating.toFixed(1)} · {hud.rides} {hud.rides === 1 ? "ride" : "rides"}
              </span>
            </div>
            <div className={`clock ${mode === "shift" && hud.remaining <= 20 ? "urgent" : ""}`}>
              {mode === "shift" ? (
                <>
                  <Timer />
                  {time}
                </>
              ) : (
                <>
                  <InfinityIcon />
                  Free roam
                </>
              )}
            </div>
            <div className="tools">
              {sound}
              <button className="icon" aria-label="Pause" onClick={() => runtimeRef.current?.setPaused(true)}>
                <Pause fill="currentColor" />
              </button>
            </div>
            {hud.recentEvent && (
              <div className="toast" role="status">
                {hud.recentEvent}
              </div>
            )}
            <div className="gps">
              <div className="map-wrap">
                <Minimap
                  ref={minimapRef}
                  mapUrl={hud.minimapDataUrl}
                  objective={hud.objective}
                  distance={distance}
                />
                <button className="open-map" aria-label="Open dispatch map" onClick={showMap}>
                  <Map size={14} /> {district(hud.playerX, hud.playerZ)}
                </button>
              </div>
              <div className={hud.hasPassenger ? "drop job" : "job"}>
                <span>
                  <MapPin size={16} />
                  {hud.hasPassenger ? "Drop off" : "Pick up"} {job.name} · {distance} m
                </span>
                <strong>{hud.hasPassenger ? job.to : job.from}</strong>
                <small>
                  {hud.serviceState === "boarding"
                    ? "Boarding…"
                    : distance < 65
                      ? hud.mode === "airborne"
                        ? "Land by the curb"
                        : "Brake in the taxi bay"
                      : hud.turn ||
                        (hud.hasPassenger ? `Comfort ${Math.round(hud.comfort * 100)}%` : `To ${job.to}`)}
                </small>
                <div className="condition">
                  {hud.goal} · {hud.reward ? "$" + hud.reward + " bonus" : "Missed"}
                </div>
              </div>
            </div>
            <aside>
              {hud.streak > 0 && <span>Clean streak ×{hud.streak}</span>}
              <strong>
                {hud.speed} <small>mph</small>
              </strong>
              <nav>
                <button
                  aria-pressed={hud.vehicle === "cab"}
                  onClick={() => runtimeRef.current?.selectVehicle("cab")}
                >
                  <CarFront />1 Cab
                </button>
                <button
                  aria-pressed={hud.vehicle === "plane"}
                  onClick={() => runtimeRef.current?.selectVehicle("plane")}
                >
                  <Plane />2 Plane
                </button>
              </nav>
            </aside>
            <div className="touch">
              <div>
                {touchControl("a", "←")}
                {touchControl("d", "→")}
              </div>
              <div>
                {hud.vehicle === "plane" ? (
                  <>
                    {touchControl("q", "Climb")}
                    {touchControl("e", "Descend")}
                  </>
                ) : (
                  touchControl("shift", "Boost")
                )}
                {touchControl(" ", "Brake")}
                {touchControl("s", "Rev")}
                {touchControl("w", "Go")}
              </div>
            </div>
            {debugEnabled && (
              <output>
                {hud.fps} FPS · {hud.playerX.toFixed(1)}, {hud.playerZ.toFixed(1)}
              </output>
            )}
          </div>
          {atlas && (
            <Atlas hud={hud} close={closeMap} route={(a, b) => runtimeRef.current?.routeFor(a, b) ?? []} />
          )}
          {paused && !help && !atlas && (
            <div className="overlay">
              <section role="dialog" aria-modal="true">
                <h2>{finished ? "Shift over" : "Paused"}</h2>
                <p>
                  ${hud.money} earned · {hud.rides} {hud.rides === 1 ? "ride" : "rides"} · ★{" "}
                  {hud.rating.toFixed(1)}
                </p>
                {!finished && (
                  <label className="weather">
                    Weather
                    <select
                      value={weather}
                      onChange={(event) => {
                        const value = event.target.value as Weather;
                        setWeather(value);
                        if (runtimeRef.current) runtimeRef.current.weather = value;
                      }}
                    >
                      {["Cycle", "Morning", "Sunset", "Night", "Rain"].map((item) => (
                        <option key={item}>{item}</option>
                      ))}
                    </select>
                  </label>
                )}
                {finished ? (
                  <p>Best shift · ${best}</p>
                ) : (
                  <div className="radio">
                    <Music2 />
                    <span>{trackLabel(MUSIC_FILES[trackIndex])}</span>
                    <button aria-label="Next track" onClick={nextTrack}>
                      <SkipForward />
                    </button>
                    <input
                      aria-label="Music volume"
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={volume}
                      onChange={(e) => setVolume(Number(e.target.value))}
                    />
                  </div>
                )}
                <button
                  autoFocus
                  className="stripe primary"
                  onClick={() => (finished ? startGame(mode) : runtimeRef.current?.setPaused(false))}
                >
                  {finished ? "Play again" : "Resume"}
                  <ChevronsRight />
                </button>
                {!finished && (
                  <>
                    {mode === "cruise" && hud.serviceState === "searching" && (
                      <button className="stripe" onClick={() => runtimeRef.current?.skyport()}>
                        Fly from Skyport <Plane />
                      </button>
                    )}
                    <button className="stripe" onClick={() => setHelp(true)}>
                      How to play
                    </button>
                    <button
                      className="stripe"
                      onClick={() => {
                        runtimeRef.current?.recover();
                        runtimeRef.current?.setPaused(false);
                      }}
                    >
                      Return to road
                    </button>
                  </>
                )}
                <button className="stripe" onClick={leave}>
                  Main menu
                </button>
              </section>
            </div>
          )}
        </>
      )}
      {garage && (
        <div className="overlay">
          <section role="dialog" aria-modal="true" className="showroom">
            <h2>Garage</h2>
            <p>
              Career · ${career.cash} earned · {career.rides} {career.rides === 1 ? "ride" : "rides"}
              {career.rides > 0 && " · ★ " + (career.stars / career.rides).toFixed(1)}
            </p>
            <div className="studio">
              <div
                className="preview"
                role="img"
                aria-label={paints[paint].name + " " + builds[kit].name + " taxi"}
                style={{ backgroundImage: "url(" + garage + ")" }}
              />
              <div className="angles" role="group" aria-label="Camera angle">
                {["Nose", "Front", "Side", "Rear", "Tail"].map((title, i) => {
                  const angle = (i - 2) * 0.75;
                  return (
                    <button
                      key={title}
                      aria-pressed={view === angle}
                      onClick={() => previewPaint(paint, kit, angle)}
                    >
                      {title}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="swatches">
              {builds.map((build, i) => (
                <button
                  key={build.name}
                  aria-pressed={kit === i}
                  disabled={career.cash < build.unlock}
                  onClick={() => previewPaint(paint, i)}
                >
                  {build.name}
                  {career.cash < build.unlock && (
                    <small>
                      <Lock size={13} /> ${build.unlock}
                    </small>
                  )}
                </button>
              ))}
            </div>
            <p>
              {builds[kit].description} · {paints[paint].name}
            </p>
            <div className="swatches">
              {paints.map((item, i) => (
                <button
                  key={item.name}
                  disabled={item.unlock > best}
                  aria-pressed={paint === i}
                  onClick={() => previewPaint(i)}
                >
                  <i style={{ backgroundColor: item.color }} />
                  {item.name}
                  {item.unlock > best && (
                    <small>
                      <Lock size={13} />${item.unlock}
                    </small>
                  )}
                </button>
              ))}
            </div>
            <p>Career earnings unlock cab kits. Your best timed shift unlocks paint.</p>
            <button autoFocus className="stripe primary" onClick={() => setGarage("")}>
              Done
              <ChevronsRight />
            </button>
          </section>
        </div>
      )}
      {help && (
        <div className="overlay">
          <section role="dialog" aria-modal="true">
            <button autoFocus className="icon close" aria-label="Close" onClick={() => setHelp(false)}>
              <X />
            </button>
            <h2>How to play</h2>
            <p>Earn as much as you can in three minutes, or take unlimited fares in Free Roam.</p>
            <p>
              Follow the arrows. Stop in the <b>mint curbside bay</b> to pick up, then the{" "}
              <b className="pink">pink bay</b> to drop off. Stop midway along the pickup bay for a $10 tip.
              Clean rides stack up to $50 extra per fare.
            </p>
            <dl>
              <dt>Drive / steer</dt>
              <dd>WASD · Arrows</dd>
              <dt>Brake / boost</dt>
              <dd>Space · Shift</dd>
              <dt>Dispatch map</dt>
              <dd>M · Tap radar</dd>
              <dt>Cab / plane</dt>
              <dd>1 · 2</dd>
              <dt>Climb / descend</dt>
              <dd>Q · E</dd>
              <dt>Pause</dt>
              <dd>Esc</dd>
            </dl>
            <p>
              Pause to set the weather or fly from Skyport in Free Roam. To fly, accelerate and hold Climb.
              Land before switching back.
            </p>
            <button className="stripe primary" onClick={() => setHelp(false)}>
              Got it
              <ChevronsRight />
            </button>
          </section>
        </div>
      )}
    </main>
  );
}
