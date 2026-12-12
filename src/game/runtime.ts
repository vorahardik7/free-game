import { weatherLens } from "./lens";
import { cityLife } from "./city-life";
import { roadHeight } from "./coast";
import { airportOffset } from "./city";
import { citySurfaces } from "./surfaces";
import { cityReflections } from "./reflections";
import { boardingPath } from "./boarding";
import { createWeather, type Weather } from "./weather";
import { pierWheel } from "./landmarks";
import { loadPeople, riders, footShadows } from "./people";
import { createTraffic } from "./traffic";
import { dressStreets } from "./streets";
import { createBay } from "./bay";
import {
  builds,
  challenge,
  requests,
  inBay,
  fares,
  SHIFT_SECONDS,
  scoreFare,
  type DriveMode,
} from "./dispatch";
import { createGuide } from "./guide";
import * as THREE from "three";
import { guidance, createRoadRouter, type NavigationFrame } from "./navigation";
import { addAtmosphere } from "./atmosphere";
import { HUD_TICK_MS, WORLD_CONFIG } from "./config";
import { SpatialHash } from "./collision";
import { createCameraController } from "./camera";
import { dist2d } from "./math";
import { createPedestrianSystem } from "./pedestrians";
import type { HudSnapshot, VehicleId } from "./types";
import { createWorld, generateMinimapDataUrl } from "./world";
import {
  applyVehicleVisuals,
  createInitialVehicleState,
  createVehicleVisuals,
  getVehicleForward,
  switchVehicle,
  updateVehiclePhysics,
} from "./vehicles";

interface RuntimeOptions {
  onFare?: (cash: number, rating: number) => void;
  mount: HTMLDivElement;
  onHud: (hud: HudSnapshot) => void;
  debug: boolean;
  onPause?: (paused: boolean) => void;
  onNavigation?: (frame: NavigationFrame, dt: number) => void;
}

interface RideState {
  hasPassenger: boolean;
  isBoarding: boolean;
  isDropping: boolean;
  pickup: THREE.Vector3;
  dropoff: THREE.Vector3;
  comfort: number;
  money: number;
  rating: number;
  rides: number;
  rideStartMs: number;
  rideDistance: number;
  collisionPulse: number;
  toastTimer: number;
  recentEvent: string;
}

function createNavArrow(): THREE.Group {
  const g = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({
    color: "#edba60",
    emissive: "#edba60",
    emissiveIntensity: 0.62,
    roughness: 0.38,
    metalness: 0.18,
    depthTest: false,
  });
  const chevron = (spread: number, thick: number, z: number) => {
    const shape = new THREE.Shape();
    shape.moveTo(0, spread);
    shape.lineTo(spread * 0.78, -spread * 0.22);
    shape.lineTo(spread * 0.34, -spread * 0.22);
    shape.lineTo(0, spread * 0.34);
    shape.lineTo(-spread * 0.34, -spread * 0.22);
    shape.lineTo(-spread * 0.78, -spread * 0.22);
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: thick,
      bevelEnabled: false,
      curveSegments: 1,
    });
    geometry.rotateX(Math.PI / 2);
    geometry.translate(0, thick / 2, z);
    const mesh = new THREE.Mesh(geometry, paint);
    mesh.renderOrder = 998;
    return mesh;
  };
  g.add(chevron(1.05, 0.14, 0.42), chevron(0.72, 0.11, -0.38));
  g.userData.paint = paint;
  return g;
}

export class GameRuntime {
  private readonly mount: HTMLDivElement;

  private readonly onHud: (hud: HudSnapshot) => void;

  private readonly debug: boolean;

  private renderer: THREE.WebGLRenderer | null = null;

  private scene: THREE.Scene | null = null;

  private camera: THREE.PerspectiveCamera | null = null;

  private raf = 0;

  private hudTime = 0;

  private fpsAccumulator = 0;

  private fpsFrames = 0;

  private currentFps = 60;

  private stopped = false;

  private lastFrameMs = 0;

  private readonly keys = new Set<string>();
  private paused = false;
  private readonly onNavigation?: (frame: NavigationFrame, dt: number) => void;
  private readonly onPause?: (paused: boolean) => void;
  paint: (color: string, preview: boolean, angle?: number) => string = () => "";
  begin: (mode: DriveMode) => void = () => {};
  selectFare: (index: number) => void = () => {};
  routeFor: ReturnType<typeof createRoadRouter> = () => [];
  weather: Weather = "Cycle";
  private onFare?: RuntimeOptions["onFare"];
  configureCab: (index: number) => void = () => {};
  handling = 1;
  power = 1;
  private timed = false;
  end() {
    this.playing = false;
    this.setPaused(true);
  }
  private playing = false;
  selectVehicle: (id: VehicleId) => void = () => {};
  skyport: () => void = () => {};
  recover: () => void = () => {};

  setInput(key: string, pressed: boolean): void {
    if (pressed) this.keys.add(key);
    else this.keys.delete(key);
  }

  setPaused(paused: boolean): void {
    this.lastFrameMs = performance.now();
    this.paused = paused;
    this.keys.clear();
    this.onPause?.(paused);
  }

  constructor(options: RuntimeOptions) {
    this.onFare = options.onFare;
    this.mount = options.mount;
    this.onHud = options.onHud;
    this.debug = options.debug;
    this.onPause = options.onPause;
    this.onNavigation = options.onNavigation;
  }

  async start(): Promise<void> {
    const people = await loadPeople();
    if (this.stopped) return;
    this.stopped = false;
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(this.mount.clientWidth, this.mount.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer = renderer;
    this.mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    this.scene = scene;
    scene.background = new THREE.Color("#cbd8d5");
    scene.fog = new THREE.Fog("#f6c498", 48, 485);
    addAtmosphere(scene);

    const camera = new THREE.PerspectiveCamera(
      60,
      this.mount.clientWidth / this.mount.clientHeight,
      0.1,
      900,
    );

    const hemi = new THREE.HemisphereLight("#decaff", "#ad82cf", 1.8);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight("#ffb678", 3.7);
    sun.position.set(-55, 88, -12);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.left = -65;
    sun.shadow.camera.right = 65;
    sun.shadow.camera.top = 65;
    sun.shadow.camera.bottom = -65;
    sun.shadow.radius = 2.1;
    sun.shadow.normalBias = 0.035;
    sun.shadow.bias = -0.00022;
    scene.add(sun, sun.target);

    const fill = new THREE.DirectionalLight("#ffc078", 0.42);
    fill.position.set(90, 24, 72);
    scene.add(fill);

    const world = createWorld(scene, this.debug);
    const wheel = pierWheel(scene);
    const life = cityLife(scene, people);
    const guide = createGuide(scene);
    const contact = dressStreets(scene);
    const routeTo = createRoadRouter(world.roadTiles);
    this.routeFor = routeTo;
    let route: NavigationFrame["route"] = [];
    let routeKey = "";
    const minimapDataUrl = generateMinimapDataUrl(world.roadTiles, world.tileMeta);
    const hash = new SpatialHash(WORLD_CONFIG.tileSize);
    hash.bulkInsert(world.colliders);
    const traffic = createTraffic(scene);
    hash.moving = traffic.colliders;

    const visuals = createVehicleVisuals(scene);
    const lensEffects = weatherLens(scene, camera);
    const reflections = cityReflections(scene, visuals.groups.cab, renderer);
    const vehicle = createInitialVehicleState();
    const sky = createWeather(scene, hemi, sun, fill, visuals.groups.cab);
    const surfaces = citySurfaces(scene, world.colliders, renderer);
    const doors = [-1, 1].map((side) => visuals.groups.cab.getObjectByName("door" + side)!);
    this.configureCab = (index) => {
      const spec = builds[index];
      this.handling = spec.handling;
      this.power = spec.power;
      for (const kit of builds.slice(1)) visuals.groups.cab.getObjectByName(kit.name)!.visible = spec === kit;
      for (const hinge of doors) hinge.rotation.y = 0;
    };
    this.paint = (color, preview, angle = 0.75) => {
      visuals.paint.color.set(color);
      visuals.paint.emissive.set(color);
      visuals.paint.emissiveIntensity = 0.098;
      if (!preview) return "";
      reflections.studio();
      // Borrow the parked cab and renderer for a single transparent garage frame.
      const studio = new THREE.Scene();
      const lens = new THREE.PerspectiveCamera(32, 2.2, 0.1, 40);
      const range = angle === 0 ? 5.86 : 6.51;
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(12, 12).rotateX(-Math.PI / 2),
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          vertexShader: `varying vec2 uvFloor;void main(){uvFloor=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
          fragmentShader: `varying vec2 uvFloor;
            void main(){vec2 p=(uvFloor-.5)*vec2(4.,7.);
              float shadow=1.-smoothstep(.44,1.15,length(p));
              float ring=1.-smoothstep(.002,.006,abs(length(uvFloor-.5)-.285));
              gl_FragColor=vec4(mix(vec3(.035,.025,.07),vec3(.83,.71,.47),ring),shadow*.86+ring*.55);}`,
        }),
      );
      studio.add(floor);
      lens.position.set(range * Math.sin(angle), Math.abs(angle) > 1 ? 1.34 : 2.16, range * Math.cos(angle));
      lens.lookAt(0, 0.86, 0);
      const key = new THREE.DirectionalLight("#ffddaf", 3);
      key.position.set(Math.sign(angle) * 3, 5, 2);
      const rim = new THREE.DirectionalLight("#cedbff", 2.3);
      rim.position.set(-2, 3, -4);
      studio.add(rim);
      visuals.sprungBody.rotation.set(0, 0, 0);
      visuals.sprungBody.position.y = 0;
      for (const wheel of visuals.cabWheels) wheel.steering.rotation.y = 0;
      visuals.brakeLights.emissiveIntensity = 0.55;
      visuals.reverseLights.emissiveIntensity = 0;
      const model = visuals.groups.cab;
      model.visible = true;
      model.position.set(0, 0, 0);
      model.rotation.set(0, 0, 0);
      visuals.exhaust.visible = false;
      studio.add(model, new THREE.HemisphereLight("#fff2ff", "#8888ff", 2), key);
      renderer.setSize(1100, 500, false);
      renderer.render(studio, lens);
      const result = renderer.domElement.toDataURL();
      floor.geometry.dispose();
      floor.material.dispose();
      scene.add(model);
      renderer.setSize(this.mount.clientWidth, this.mount.clientHeight);
      return result;
    };

    const pedestrianSystem = createPedestrianSystem(
      scene,
      world.sidewalkNodes,
      WORLD_CONFIG.pedestrianCap,
      hash,
      people,
    );

    const pickupBay = createBay(scene, false);
    const dropBay = createBay(scene, true);

    const passengers = riders(scene, people);
    const contactFeet = footShadows(scene, 1);
    const waitingPassenger = passengers.group;

    const navArrow = createNavArrow();
    scene.add(navArrow);

    const ride: RideState = {
      hasPassenger: false,
      isBoarding: false,
      isDropping: false,
      pickup: new THREE.Vector3(),
      dropoff: new THREE.Vector3(),
      comfort: 1,
      money: 0,
      rating: 5,
      rides: 0,
      rideStartMs: 0,
      rideDistance: 0,
      collisionPulse: 0,
      toastTimer: 0,
      recentEvent: "",
    };

    let cameraController = createCameraController(camera, world.occluders);

    let simulationTime = 0;

    let streak = 0;
    let precisionTip = 0;
    let jobIndex = 0,
      exiting = 0,
      peak = 0;
    const point = ({ x, z }: { x: number; z: number }) => new THREE.Vector3(x, 1, z);
    let job: (typeof fares)[number] = fares[0];
    let transfer = boardingPath(vehicle.position, vehicle.heading, job.pickup);
    let elapsed = 0;
    let doorAngle = 0;
    const dispatch = (index: number) => {
      jobIndex = index;
      job = fares[index];
      ride.pickup = point(job.pickup.bay);
      ride.dropoff = point(job.drop.bay);
    };
    this.selectFare = (index) => {
      if (this.playing && !ride.isBoarding && !ride.hasPassenger && fares[index]) {
        dispatch(index);
        routeKey = "";
        this.hudTime = HUD_TICK_MS;
      }
    };
    const initialRide = { ...ride };
    this.begin = (mode) => {
      traffic.reset();
      pedestrianSystem.resetRiders();
      this.timed = mode === "shift";
      visuals.groups.cab.rotation.set(0, 0, 0);
      this.playing = true;
      shiftElapsed = simulationTime = streak = 0;
      Object.assign(ride, initialRide);
      dispatch(0);
      switchVehicle(vehicle, visuals, "cab");
      Object.assign(vehicle, createInitialVehicleState());
      vehicle.position.x = job.pickup.bay.x;
      cameraController = createCameraController(camera, world.occluders);
      routeKey = "";
      this.hudTime = HUD_TICK_MS;
      this.setPaused(false);
    };
    this.selectVehicle = (id) => {
      if (this.paused || ride.isBoarding || ride.isDropping) return;
      if (vehicle.mode === "airborne" && id === "cab") {
        ride.recentEvent = "Land before switching to your cab.";
        ride.toastTimer = 2;
        return;
      }
      switchVehicle(vehicle, visuals, id);
    };
    const safeAnchors = world.roadTiles
      .filter((tile) => !tile.isRunway)
      .map((tile) => new THREE.Vector3(tile.gx * WORLD_CONFIG.tileSize, 1, tile.gz * WORLD_CONFIG.tileSize))
      .filter(
        (anchor) =>
          !hash.query(anchor, 3).some((collider) => {
            if (!collider.blocking || collider.aabb.minY > 2.3) return false;
            const b = collider.aabb;
            const dx = anchor.x - THREE.MathUtils.clamp(anchor.x, b.minX, b.maxX);
            const dz = anchor.z - THREE.MathUtils.clamp(anchor.z, b.minZ, b.maxZ);
            return dx * dx + dz * dz < 9;
          }),
      );
    this.skyport = () => {
      if (this.timed || ride.hasPassenger || ride.isBoarding || ride.isDropping) return;
      Object.assign(vehicle, createInitialVehicleState());
      switchVehicle(vehicle, visuals, "plane");
      vehicle.position.set(0, 1, airportOffset - 215);
      cameraController = createCameraController(camera, world.occluders);
      routeKey = "";
      ride.recentEvent = "Skyport · Accelerate and hold climb";
      ride.toastTimer = 2.5;
      this.setPaused(false);
    };
    this.recover = () => {
      if (ride.isBoarding || ride.isDropping) return;
      const anchor = safeAnchors.reduce((nearest, point) =>
        dist2d(point, vehicle.position) < dist2d(nearest, vehicle.position) ? point : nearest,
      );
      vehicle.position.copy(anchor);
      vehicle.speed = 0;
      vehicle.verticalSpeed = 0;
      vehicle.mode = "ground";
      vehicle.heading = 0;
      vehicle.steering = vehicle.slip = vehicle.pitch = vehicle.pitchRate = 0;
      cameraController = createCameraController(camera, world.occluders);
      this.keys.clear();
    };
    const onBlur = () => this.setPaused(true);
    const onVisibility = () => {
      if (document.hidden) onBlur();
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      if (
        event.key !== "Escape" &&
        event.target instanceof HTMLElement &&
        event.target.matches("input, textarea, select")
      )
        return;
      const key = event.key.toLowerCase();
      if (key === " " && event.target instanceof HTMLButtonElement && this.paused) return;
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) event.preventDefault();
      if (key === "escape" && !event.repeat) {
        if (this.playing && !event.defaultPrevented) this.setPaused(!this.paused);
        return;
      }
      if (this.paused) return;
      this.keys.add(key);
      if (key === "1") {
        this.selectVehicle("cab");
      } else if (key === "2") {
        this.selectVehicle("plane");
      }
    };

    const onKeyUp = (event: KeyboardEvent): void => {
      this.keys.delete(event.key.toLowerCase());
    };

    const onResize = (): void => {
      if (!this.mount || !this.renderer || !this.camera) {
        return;
      }
      this.camera.aspect = this.mount.clientWidth / this.mount.clientHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(this.mount.clientWidth, this.mount.clientHeight);
      if (this.playing && this.paused) renderer.render(scene, camera);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("resize", onResize);
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVisibility);

    const startBoarding = (): void => {
      precisionTip = dist2d(vehicle.position, ride.pickup) < 2.4 ? 10 : 0;
      ride.isBoarding = true;
      vehicle.speed = 0;
      transfer = boardingPath(vehicle.position, vehicle.heading, job.pickup);
      elapsed = 0;
      ride.toastTimer = 1.2;
      ride.recentEvent = precisionTip ? "Perfect pickup · $10 tip" : job.name + " is boarding";
    };

    const finalizeBoarding = (): void => {
      ride.hasPassenger = true;
      ride.isBoarding = false;

      peak = 0;
      ride.rideStartMs = simulationTime * 1000;
      ride.rideDistance = dist2d(ride.pickup, ride.dropoff);
      ride.comfort = 1;
      ride.toastTimer = 1.4;
      ride.recentEvent = job.name + " · " + requests[jobIndex].line;
    };

    const completeRide = (): void => {
      const elapsedSec = (simulationTime * 1000 - ride.rideStartMs) / 1000;
      const { payout, chain } = scoreFare(ride.rideDistance, elapsedSec, ride.comfort, streak);
      const result = challenge(jobIndex, elapsedSec, ride.comfort, peak, !!precisionTip);
      const net = payout + precisionTip + (result.met && jobIndex !== 0 ? result.bonus : 0);
      streak = chain;
      ride.money += net;
      ride.rides += 1;
      const rideRating = Math.max(3.4, Math.min(5, 3.5 + ride.comfort * 1.5));
      this.onFare?.(net, rideRating);
      ride.rating = (ride.rating * (ride.rides - 1) + rideRating) / ride.rides;
      ride.hasPassenger = false;

      // Show passenger exiting at dropoff
      ride.isDropping = true;
      vehicle.speed = 0;
      transfer = boardingPath(vehicle.position, vehicle.heading, job.drop);
      elapsed = 0;
      exiting = jobIndex;
      dispatch((jobIndex + 1) % fares.length);
      ride.toastTimer = 1.6;
      ride.recentEvent = `+$${net}  ·  ${streak ? "Clean streak ×" + streak : "Fare complete"}`;
    };

    let shiftElapsed = 0;
    let slowFrames = 0;
    let shadowFrame = 0;
    let accumulator = 0;
    const fixedStep = 1 / 120;
    const tick = (): void => {
      if (this.stopped) {
        return;
      }

      const frameMs = performance.now();
      const frameDt = Math.max(0.001, (frameMs - this.lastFrameMs) / 1000);
      const dt = Math.min(frameDt, 0.1);
      this.lastFrameMs = frameMs;
      if (this.paused) {
        accumulator = 0;
        this.raf = window.requestAnimationFrame(tick);
        return;
      }
      simulationTime += dt;
      shiftElapsed += frameDt;
      if (frameDt > 1 / 28) slowFrames++;
      else slowFrames = Math.max(0, slowFrames - 1);
      if (slowFrames === 12 && renderer.getPixelRatio() > 0.8) {
        renderer.setPixelRatio(Math.max(0.8, renderer.getPixelRatio() * 0.75));
        slowFrames = 0;
      }
      if (slowFrames === 24) {
        renderer.shadowMap.autoUpdate = false;
      }
      if (!renderer.shadowMap.autoUpdate && shadowFrame++ % 6 === 0) renderer.shadowMap.needsUpdate = true;
      const now = simulationTime;
      wheel(now);
      life(now, dt, vehicle.position);
      const wet = sky(this.weather, now, dt, vehicle.position);
      lensEffects(now, wet);

      const throttle =
        (this.keys.has("w") || this.keys.has("arrowup") ? 1 : 0) +
        (this.keys.has("s") || this.keys.has("arrowdown") ? -1 : 0);
      const steer =
        (this.keys.has("a") || this.keys.has("arrowleft") ? 1 : 0) +
        (this.keys.has("d") || this.keys.has("arrowright") ? -1 : 0);
      const ascend = this.keys.has("q") ? 1 : 0;
      const descend = this.keys.has("e") ? 1 : 0;
      const braking = this.keys.has(" ") || ride.isBoarding || ride.isDropping;
      const boost = this.keys.has("shift") && !braking;

      traffic.update(dt, vehicle.position, pedestrianSystem.agents);
      accumulator += dt;
      let vehicleResult = { impactSeverity: 0, collided: false, onRunway: false };
      while (accumulator >= fixedStep) {
        const result = updateVehiclePhysics(
          vehicle,
          {
            throttle: braking ? 0 : throttle,
            steer,
            ascend,
            descend,
            boost,
            brake: braking,
            wet,
            handling: this.handling,
            power: this.power,
          },
          fixedStep,
          hash,
          world.runwayBounds,
        );
        if (result.impactSeverity >= vehicleResult.impactSeverity) vehicleResult = result;
        accumulator -= fixedStep;
      }

      if (vehicleResult.impactSeverity > 0.19) {
        ride.collisionPulse = Math.max(ride.collisionPulse, vehicleResult.impactSeverity);
      }
      ride.collisionPulse = Math.max(0, ride.collisionPulse - dt * 1.9);

      visuals.brakeLights.emissiveIntensity = braking || throttle * vehicle.speed < 0 ? 2.5 : 0.55;
      visuals.exhaust.visible = boost && vehicle.speed > 10;
      visuals.exhaust.scale.x = 1 + Math.sin(now * 40) * 0.18;
      const forward = getVehicleForward(vehicle);
      const activeTarget = ride.hasPassenger ? ride.dropoff : ride.pickup;
      const proximity = dist2d(vehicle.position, activeTarget);
      const routeStep = vehicle.position.x < -204 ? 4 : WORLD_CONFIG.tileSize;
      const nextRouteKey = `${Math.round(vehicle.position.x / routeStep)},${Math.round(vehicle.position.z / routeStep)}:${activeTarget.x},${activeTarget.z}`;
      if (nextRouteKey !== routeKey) {
        const target = ride.hasPassenger ? job.drop : job.pickup;
        route = routeTo(vehicle.position, activeTarget);
        // Start the curb approach a block early instead of turning across the lane at the stop.
        if (route.length > 1) route.splice(-2, 1);
        if (route.length < 2) route.unshift({ x: vehicle.position.x, z: vehicle.position.z });
        for (let i = route.length - 2; i >= 0; i--) {
          const tile = route[i];
          if (
            (tile.x - target.center.x) * target.normal.x + (tile.z - target.center.z) * target.normal.z !==
            0
          )
            break;
          tile.x += target.bay.x - target.center.x;
          tile.z += target.bay.z - target.center.z;
        }
        routeKey = nextRouteKey;
        guide(route, ride.hasPassenger);
      }
      this.onNavigation?.(
        {
          player: vehicle.position,
          target: activeTarget,
          heading: vehicle.heading,
          speed: Math.abs(vehicle.speed),
          airborne: vehicle.mode === "airborne",
          hasPassenger: ride.hasPassenger,
          route,
        },
        dt,
      );
      const stop = ride.hasPassenger ? job.drop : job.pickup;
      const nearTarget = inBay(stop, vehicle.position);
      const planeServiceReady =
        vehicle.id !== "plane" ||
        (vehicle.mode !== "airborne" && vehicle.position.y <= 1.3 && Math.abs(vehicle.speed) <= 6.5);

      if (ride.hasPassenger) {
        peak = Math.max(peak, Math.round(Math.abs(vehicle.speed) * 3.2));
        if (vehicleResult.impactSeverity > 0.19)
          ride.comfort = Math.max(0.35, ride.comfort - vehicleResult.impactSeverity * 0.55);
      }
      const aligned =
        Math.abs(stop.normal.x * Math.cos(vehicle.heading) - stop.normal.z * Math.sin(vehicle.heading)) >
        0.85;
      const parked = nearTarget && planeServiceReady && Math.abs(vehicle.speed) <= 1.5;
      if (!ride.isBoarding && !ride.isDropping && parked) {
        if (!aligned && vehicle.id === "cab") {
          ride.recentEvent = "Pull alongside the curb";
          ride.toastTimer = 0.45;
        } else if (ride.hasPassenger) completeRide();
        else startBoarding();
      }
      doorAngle = 0;
      waitingPassenger.visible = !ride.hasPassenger;
      if (ride.isBoarding || ride.isDropping) {
        elapsed = Math.min(transfer.duration, elapsed + dt);
        const pose = transfer.sample(elapsed, ride.isDropping);
        doorAngle = pose.door;
        waitingPassenger.position.copy(pose.position);
        waitingPassenger.rotation.y = pose.heading;
        passengers.update(
          ride.isDropping ? exiting : jobIndex,
          dt,
          pose.speed,
          false,
          pose.seated,
          pose.lean,
        );
        if (elapsed >= transfer.duration) {
          if (ride.isDropping) {
            pedestrianSystem.joinSidewalk(exiting, transfer.curb, passengers);
            ride.isDropping = false;
          } else finalizeBoarding();
          waitingPassenger.visible = false;
        }
      } else if (!ride.hasPassenger) {
        waitingPassenger.position.set(job.pickup.walk.x, 0.26, job.pickup.walk.z);
        waitingPassenger.lookAt(vehicle.position.x, 0.26, vehicle.position.z);
        passengers.update(jobIndex, dt, 0, proximity < 32);
      }
      contactFeet.reset();
      if (waitingPassenger.visible) contactFeet.add(waitingPassenger.position);
      pickupBay(job.pickup, !ride.hasPassenger && !ride.isBoarding && !ride.isDropping, now, proximity);
      dropBay(job.drop, ride.hasPassenger, now, proximity);
      if (ride.toastTimer > 0) {
        ride.toastTimer = Math.max(0, ride.toastTimer - dt);
      }

      // Navigation arrow: point toward active target
      const navForward = forward;
      navArrow.position.set(
        vehicle.position.x + navForward.x * 6,
        (vehicle.id === "plane" && vehicle.mode === "airborne" ? vehicle.position.y : 0) +
          3.5 +
          Math.sin(now * 2.5) * 0.3 +
          (vehicle.mode === "airborne" ? 0 : roadHeight(vehicle.position.x, vehicle.position.z)),
        vehicle.position.z + navForward.z * 6,
      );
      const waypoint =
        vehicle.mode === "airborne"
          ? activeTarget
          : (route.find((p) => Math.hypot(p.x - vehicle.position.x, p.z - vehicle.position.z) > 13) ??
            activeTarget);
      const bearing = Math.atan2(waypoint.x - vehicle.position.x, waypoint.z - vehicle.position.z);
      navArrow.visible =
        proximity > 10 &&
        !ride.isBoarding &&
        !ride.isDropping &&
        (vehicle.mode === "airborne" || Math.cos(bearing - vehicle.heading) < 0.82);

      const navDx = waypoint.x - vehicle.position.x;
      const navDz = waypoint.z - vehicle.position.z;
      navArrow.rotation.y = Math.atan2(navDx, navDz);
      const paint = navArrow.userData.paint as THREE.MeshStandardMaterial;
      const near = proximity < 20;
      const hex = ride.hasPassenger ? (near ? "#f4a484" : "#edba60") : near ? "#8ad8c0" : "#edba60";
      paint.color.set(hex);
      paint.emissive.set(hex);

      applyVehicleVisuals(vehicle, visuals, now, steer, dt);
      pedestrianSystem.update(dt, vehicle.position, forward, Math.abs(vehicle.speed));

      contact(
        vehicle.position,
        vehicle.heading,
        vehicle.id === "cab",
        braking || throttle * vehicle.speed < 0,
        wet,
      );

      for (const hinge of doors) {
        const sign = Math.sign(hinge.position.z);
        hinge.rotation.y = sign === transfer.side ? -sign * doorAngle * 1.24 : 0;
      }
      cameraController.update(vehicle, dt, ride.isBoarding || ride.isDropping ? transfer.side : 0);

      surfaces.update(camera, wet, this.currentFps < 42);
      reflections.update(this.currentFps < 42);
      renderer.render(scene, camera);

      this.fpsAccumulator += frameDt;
      this.fpsFrames += 1;
      if (this.fpsAccumulator >= 0.35) {
        this.currentFps = Math.round(this.fpsFrames / this.fpsAccumulator);
        this.mount.dataset.fps = String(this.currentFps);
        this.mount.dataset.renderCalls = String(renderer.info.render.calls);
        this.fpsAccumulator = 0;
        this.fpsFrames = 0;
      }

      this.hudTime += dt * 1000;
      const remaining = this.timed ? Math.max(0, Math.ceil(SHIFT_SECONDS - shiftElapsed)) : SHIFT_SECONDS;
      const finished = remaining === 0;
      if (finished || this.hudTime >= HUD_TICK_MS) {
        this.hudTime = 0;
        const serviceState = ride.isDropping
          ? "exiting"
          : ride.isBoarding
            ? "boarding"
            : ride.hasPassenger
              ? "in-ride"
              : "searching";
        const task = challenge(
          jobIndex,
          ride.hasPassenger ? simulationTime - ride.rideStartMs / 1000 : 0,
          ride.hasPassenger ? ride.comfort : 1,
          ride.hasPassenger ? peak : 0,
          !ride.hasPassenger || !!precisionTip,
        );
        const directions = guidance(vehicle.position, vehicle.heading, route);
        const direct =
          ride.isBoarding ||
          ride.isDropping ||
          vehicle.mode === "airborne" ||
          activeTarget !== (ride.hasPassenger ? ride.dropoff : ride.pickup) ||
          route.length <= 2;
        this.onHud({
          turn: direct ? "" : directions.turn,
          jobIndex,
          goal: task.goal,
          reward: task.met ? task.bonus : 0,
          remaining,
          streak,
          comfort: ride.comfort,
          vehicle: vehicle.id,
          mode: vehicle.mode,
          money: ride.money,
          rating: ride.rating,
          rides: ride.rides,
          speed: Math.round(Math.abs(vehicle.speed) * 3.2),
          objective: ride.hasPassenger ? "Dropoff" : "Pickup",
          serviceState,
          targetDistance: ride.isBoarding
            ? 0
            : direct
              ? dist2d(vehicle.position, ride.hasPassenger ? ride.dropoff : ride.pickup)
              : directions.distance,
          recentEvent: ride.toastTimer > 0 ? ride.recentEvent : "",
          collisionPulse: ride.collisionPulse,
          fps: this.currentFps,
          hasPassenger: ride.hasPassenger,
          worldLimit: WORLD_CONFIG.worldLimit,
          playerX: vehicle.position.x,
          playerZ: vehicle.position.z,
          pickupX: ride.pickup.x,
          pickupZ: ride.pickup.z,
          dropoffX: ride.dropoff.x,
          dropoffZ: ride.dropoff.z,
          heading: vehicle.heading,
          minimapDataUrl,
        });
      }

      if (finished) {
        this.playing = false;
        this.setPaused(true);
      }
      this.raf = window.requestAnimationFrame(tick);
    };

    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    vehicle.position.x = job.pickup.bay.x;
    applyVehicleVisuals(vehicle, visuals, 0, 0);

    navArrow.visible = false;
    this.setPaused(true);
    this.cleanup = () => {
      reflections.dispose();
      surfaces.dispose();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVisibility);
    };

    // Prepare the opening shot and all six reflection faces behind the menu.
    lensEffects(0, 0);
    life(0, 0, vehicle.position);
    traffic.update(0, vehicle.position);
    pedestrianSystem.update(0, vehicle.position, getVehicleForward(vehicle), 0);
    waitingPassenger.position.set(job.pickup.walk.x, 0.26, job.pickup.walk.z);
    waitingPassenger.lookAt(vehicle.position.x, 0.26, vehicle.position.z);
    passengers.update(0, 0, 0, false);
    pickupBay(job.pickup, true, 0, dist2d(vehicle.position, point(job.pickup.bay)));
    dropBay(job.drop, false, 0, 0);
    guide([], false);
    visuals.brakeLights.emissiveIntensity = 0.55;
    cameraController.update(vehicle, 0);
    sky(this.weather, 0, 0, vehicle.position);
    contact(vehicle.position, vehicle.heading, true, false, 0);
    surfaces.update(camera, 0, false);
    await renderer.compileAsync(scene, camera);
    if (this.stopped) return;
    renderer.render(scene, camera);
    reflections.prime();
    this.lastFrameMs = performance.now();
    this.raf = window.requestAnimationFrame(tick);
  }

  private cleanup: (() => void) | null = null;

  stop(): void {
    this.stopped = true;
    window.cancelAnimationFrame(this.raf);

    if (this.cleanup) {
      this.cleanup();
      this.cleanup = null;
    }

    if (this.renderer && this.mount.contains(this.renderer.domElement)) {
      this.mount.removeChild(this.renderer.domElement);
      this.renderer.dispose();
    }

    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const textures = new Set<THREE.Texture>();
    this.scene?.traverse((object) => {
      if (object instanceof THREE.SkinnedMesh) object.skeleton.dispose();
      if (object instanceof THREE.InstancedMesh) object.dispose();
      if (
        object instanceof THREE.Mesh ||
        object instanceof THREE.LineSegments ||
        object instanceof THREE.Points
      )
        geometries.add(object.geometry);
      if (
        object instanceof THREE.Mesh ||
        object instanceof THREE.LineSegments ||
        object instanceof THREE.Points ||
        object instanceof THREE.Sprite
      ) {
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          materials.add(material);
          for (const value of Object.values(material))
            if (value instanceof THREE.Texture) textures.add(value);
        }
      }
      if (object instanceof THREE.DirectionalLight) object.shadow.dispose();
    });
    geometries.forEach((geometry) => geometry.dispose());
    textures.forEach((texture) => texture.dispose());
    materials.forEach((material) => material.dispose());
    this.renderer = null;
    this.scene = null;
    this.camera = null;
  }
}
