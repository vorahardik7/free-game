import * as THREE from "three";
import { seededRng } from "./math";

// Every painted surface in the city comes from this small shared material set.
// Vertex colors carry paint variation, so a neighborhood needs few draw calls.

type Ctx = CanvasRenderingContext2D;

export const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789&'.-!*";
const GLYPH_COLS = 8;
const GLYPH_ROWS = 6;

export interface CityArt {
  materials: ReturnType<typeof createMaterials>;
  /** Advance width of each glyph as a fraction of the letter height. */
  advance: Record<string, number>;
}
export type Finish = keyof CityArt["materials"];

export type WindowKind = "sash" | "deco" | "pane" | "loft" | "french";
const windowRows: Record<WindowKind, number[]> = {
  sash: [0, 1],
  deco: [2, 3],
  pane: [4, 5],
  loft: [6],
  french: [7],
};
const LIT_FROM = 5;

type UV = [number, number, number, number];
const cell = (col: number, row: number, cols: number, rows: number, inset = 0.004): UV => [
  col / cols + inset,
  1 - (row + 1) / rows + inset,
  (col + 1) / cols - inset,
  1 - row / rows - inset,
];
export function windowCell(kind: WindowKind, lit: boolean, rng: () => number): UV {
  const rows = windowRows[kind];
  const col = lit ? LIT_FROM + Math.floor(rng() * (8 - LIT_FROM)) : Math.floor(rng() * LIT_FROM);
  return cell(col, rows[Math.floor(rng() * rows.length)], 8, 8);
}

export const shopKinds = [
  "fashion",
  "cafe",
  "records",
  "bakery",
  "florist",
  "gallery",
  "books",
  "diner",
  "surf",
  "salon",
  "bar",
  "lobby",
  "cinema",
  "grocer",
  "doors",
  "bank",
] as const;
export type ShopKind = (typeof shopKinds)[number];
export const shopCell = (kind: ShopKind): UV => {
  const i = shopKinds.indexOf(kind);
  return cell(i % 4, Math.floor(i / 4), 4, 4, 0.002);
};
export function glyphCell(letter: string): UV | undefined {
  const i = GLYPHS.indexOf(letter);
  return i < 0 ? undefined : cell(i % GLYPH_COLS, Math.floor(i / GLYPH_COLS), GLYPH_COLS, GLYPH_ROWS, 0);
}

function surface(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { canvas, c: canvas.getContext("2d")! };
}
function texture(canvas: HTMLCanvasElement, repeat = false) {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  if (repeat) map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}
function sweep(c: Ctx, height: number, ...stops: string[]) {
  const g = c.createLinearGradient(0, 0, 0, height);
  stops.forEach((s, i) => g.addColorStop(i / (stops.length - 1), s));
  return g;
}

function windowAtlas() {
  const { canvas, c } = surface(1024, 1024);
  const rng = seededRng(9120);
  const kinds = Object.keys(windowRows) as WindowKind[];
  for (let row = 0; row < 8; row++)
    for (let col = 0; col < 8; col++) {
      const kind = kinds.find((k) => windowRows[k].includes(row))!;
      const lit = col >= LIT_FROM;
      c.save();
      c.translate(col * 128, row * 128);
      c.beginPath();
      c.rect(0, 0, 128, 128);
      c.clip();
      if (lit) {
        c.fillStyle = sweep(c, 128, "#ffe2a0", "#ffbf68", "#d97f45");
        c.fillRect(0, 0, 128, 128);
        c.fillStyle = "#fff4cf";
        c.beginPath();
        c.arc(30 + rng() * 68, 34, 9, 0, 7);
        c.fill();
        c.fillStyle = "#7d4034";
        c.fillRect(0, 100, 128, 28);
        if (rng() < 0.6) {
          const x = 30 + rng() * 60;
          c.fillStyle = "#5b3038";
          c.beginPath();
          c.arc(x, 66, 8, 0, 7);
          c.fill();
          c.fillRect(x - 11, 74, 22, 40);
        }
      } else {
        // Panes hold a soft sunset reflection rather than a flat dark colour.
        c.fillStyle = sweep(c, 128, "#24365c", "#4b5b87", rng() < 0.5 ? "#b57f8e" : "#7e7b9b");
        c.fillRect(0, 0, 128, 128);
        c.fillStyle = "#ffffff26";
        const x = rng() * 90 - 30;
        c.beginPath();
        c.moveTo(x, 128);
        c.lineTo(x + 34, 128);
        c.lineTo(x + 84, 0);
        c.lineTo(x + 50, 0);
        c.fill();
        c.fillStyle = "#141c3866";
        c.fillRect(0, 88 + rng() * 22, 128, 50);
      }
      // Curtains and blinds stop neighboring rooms reading as copies.
      const drape = rng();
      c.fillStyle = lit ? "#f8dcb4" : "#b9b3bd";
      if (drape < 0.36) {
        c.fillRect(0, 0, 22, 128);
        c.fillRect(106, 0, 22, 128);
      } else if (drape < 0.6 && kind !== "loft") {
        const drop = 22 + rng() * 44;
        c.fillRect(0, 0, 128, drop);
        c.fillStyle = "#5b526b55";
        for (let y = 6; y < drop; y += 6) c.fillRect(0, y, 128, 1.5);
      }
      c.fillStyle = "#1a1c3470";
      c.fillRect(0, 0, 128, 9);
      c.fillStyle = kind === "loft" ? "#2c2c3e" : "#efe6da";
      const bars: Record<WindowKind, [number[], number[]]> = {
        sash: [[0.5], [0.46]],
        deco: [
          [0.28, 0.72],
          [0.25, 0.5, 0.75],
        ],
        pane: [[], []],
        loft: [
          [0.25, 0.5, 0.75],
          [0.2, 0.4, 0.6, 0.8],
        ],
        french: [[0.5], [0.3, 0.58]],
      };
      const frame = kind === "pane" ? 4 : 7;
      c.fillRect(0, 0, 128, frame);
      c.fillRect(0, 128 - frame, 128, frame);
      c.fillRect(0, 0, frame, 128);
      c.fillRect(128 - frame, 0, frame, 128);
      for (const x of bars[kind][0]) c.fillRect(x * 128 - 2.5, 0, 5, 128);
      for (const y of bars[kind][1]) c.fillRect(0, y * 128 - 2, 128, 4);
      if (kind === "french") c.fillRect(0, 100, 128, 28);
      c.restore();
    }
  return texture(canvas);
}

const brights = ["#ef5d67", "#f6b94f", "#39aaa1", "#5a67b8", "#f2e4c8", "#b9578f", "#79b26a", "#ee8a4c"];

function shopAtlas() {
  const { canvas, c } = surface(2048, 1024);
  const rng = seededRng(3321);
  const pick = () => brights[Math.floor(rng() * brights.length)];
  const W = 512,
    H = 256;
  const disc = (x: number, y: number, r: number, color: string) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, 7);
    c.fill();
  };
  const room = (top: string, bottom: string, floor: string) => {
    c.fillStyle = sweep(c, H, top, bottom);
    c.fillRect(0, 0, W, H);
    c.fillStyle = floor;
    c.fillRect(0, 206, W, 50);
  };
  const bar = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  const pendants = (n: number, color: string) => {
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) * W) / n;
      bar(x - 1, 0, 2, 44, "#4a3340");
      disc(x, 52, 13, color);
      disc(x, 54, 8, "#fff8dc");
    }
  };
  const person = (x: number, coat: string) => {
    disc(x, 104, 11, "#8b5948");
    c.fillStyle = coat;
    c.beginPath();
    c.roundRect(x - 17, 116, 34, 62, 9);
    c.fill();
    bar(x - 12, 172, 10, 48, "#30304a");
    bar(x + 2, 172, 10, 48, "#30304a");
  };
  const shelf = (y: number, w = W - 40) => bar(20, y, w, 6, "#86553f");
  const scene: Record<ShopKind, () => void> = {
    fashion() {
      room("#ffe3cf", "#f7b7a4", "#8d5c62");
      for (let i = 0; i < 5; i++) {
        const x = 60 + i * 98,
          color = pick();
        disc(x, 70, 11, "#f5ead8");
        c.fillStyle = color;
        c.beginPath();
        c.moveTo(x - 17, 84);
        c.lineTo(x + 17, 84);
        c.lineTo(x + (i % 2 ? 32 : 18), 190);
        c.lineTo(x - (i % 2 ? 32 : 18), 190);
        c.fill();
        bar(x - 2, 190, 4, 24, "#4a3340");
        bar(x - 18, 214, 36, 5, "#f5ead8");
      }
    },
    cafe() {
      room("#f7cf93", "#d1845a", "#6d4145");
      bar(20, 150, 230, 70, "#70423c");
      bar(14, 143, 242, 9, "#f7e2be");
      bar(60, 108, 62, 35, "#b7bac4");
      person(190, "#f0eadc");
      for (const x of [320, 430]) {
        bar(x - 34, 160, 68, 6, "#f7e2be");
        bar(x - 2, 166, 5, 54, "#493039");
        person(x - 44, pick());
      }
      pendants(5, "#df5b4f");
    },
    records() {
      room("#573f7d", "#8c4c7f", "#2d2747");
      for (let y = 0; y < 3; y++)
        for (let x = 0; x < 10; x++) {
          bar(22 + x * 48, 26 + y * 50, 40, 40, pick());
          disc(42 + x * 48, 46 + y * 50, 9 + rng() * 6, pick());
        }
      bar(20, 190, 472, 30, "#e3a15f");
    },
    bakery() {
      room("#ffedcc", "#f2bd86", "#a86b55");
      for (let y = 0; y < 3; y++) {
        shelf(92 + y * 56);
        for (let x = 0; x < 11; x++) {
          const px = 48 + x * 42;
          c.fillStyle = ["#c9803f", "#e0a45c", "#f6e0c3", "#e98a94"][Math.floor(rng() * 4)];
          c.beginPath();
          c.ellipse(px, 82 + y * 56, 17, 13, 0, Math.PI, 0);
          c.fill();
          bar(px - 17, 81 + y * 56, 34, 10, c.fillStyle as string);
        }
      }
    },
    florist() {
      room("#d9ead2", "#9dc5a2", "#55735f");
      for (let i = 0; i < 90; i++)
        disc(rng() * W, 90 + rng() * 80, 9 + rng() * 9, i % 2 ? "#3c8058" : "#5fa264");
      for (let i = 0; i < 95; i++) disc(rng() * W, 80 + rng() * 88, 4 + rng() * 7, pick());
      for (let i = 0; i < 8; i++) bar(20 + i * 62, 176, 40, 42, i % 2 ? "#d3754f" : "#bfc9ca");
    },
    gallery() {
      room("#f7f1e7", "#e3d8cf", "#b79d8d");
      for (let i = 0; i < 4; i++) {
        bar(28 + i * 120, 48, 94, 112, "#2d2b3d");
        bar(34 + i * 120, 54, 82, 100, pick());
        disc(58 + i * 120 + rng() * 34, 92 + rng() * 26, 22, pick());
        bar(34 + i * 120, 128, 82, 14, pick());
      }
    },
    books() {
      room("#8b5a46", "#6b4239", "#4b3034");
      for (let y = 0; y < 4; y++) {
        for (let x = 24; x < 486;) {
          const w = 6 + rng() * 9;
          const h = 30 + rng() * 14;
          bar(x, 60 + y * 50 - h, w - 1, h, pick());
          x += w;
        }
        shelf(60 + y * 50);
      }
    },
    diner() {
      room("#ffe9c6", "#f4b37d", "#c94b55");
      for (let i = 0; i < 16; i++) bar(i * 32, 190, 16, 16, "#392b41");
      bar(0, 132, W, 14, "#f5f1e8");
      bar(0, 146, W, 44, "#da4150");
      for (let i = 0; i < 6; i++) {
        const x = 48 + i * 84;
        disc(x, 172, 20, "#48bdb2");
        bar(x - 3, 186, 6, 40, "#d2d5df");
      }
      person(130, "#f4efe4");
      person(384, "#5b69b7");
      pendants(4, "#f4f1e8");
    },
    surf() {
      room("#c7ecec", "#8fd1cf", "#c89a6c");
      for (let i = 0; i < 9; i++) {
        c.save();
        c.translate(46 + i * 53, 132);
        c.rotate(0.06 * (i % 3) - 0.06);
        c.fillStyle = pick();
        c.beginPath();
        c.ellipse(0, 0, 18, 88, 0, 0, 7);
        c.fill();
        c.fillStyle = "#fff5dd";
        c.fillRect(-2, -84, 4, 168);
        c.restore();
      }
    },
    salon() {
      room("#f7d4dc", "#df9fb1", "#78556c");
      for (let i = 0; i < 4; i++) {
        c.fillStyle = "#fff8e6";
        c.beginPath();
        c.roundRect(30 + i * 122, 40, 82, 104, 40);
        c.fill();
        bar(38 + i * 122, 168, 66, 44, "#3d3550");
        if (i % 2) person(70 + i * 122, pick());
      }
    },
    bar() {
      room("#3a255b", "#83366f", "#231a38");
      for (let y = 0; y < 3; y++) {
        bar(20, 72 + y * 38, 472, 4, "#ffb6df");
        for (let x = 0; x < 27; x++)
          if (rng() < 0.88)
            bar(30 + x * 17, 50 + y * 38, 8, 22, ["#ffb14e", "#5ce0c9", "#f25a77", "#ffe9aa"][x % 4]);
      }
      bar(0, 180, W, 40, "#2b1c3e");
      bar(0, 174, W, 7, "#ff9a6b");
      person(120, "#242036");
      person(330, "#dd5573");
    },
    lobby() {
      room("#ffe4b0", "#e7a873", "#84504f");
      for (const x of [30, 160, 330, 460]) bar(x, 0, 22, 210, "#f9ecd2");
      bar(190, 150, 132, 62, "#733d4a");
      bar(184, 144, 144, 8, "#f4cf85");
      for (let i = 0; i < 24; i++)
        disc(256 + Math.sin(i * 2.4) * (8 + i * 2.3), 36 + (i % 5) * 9, 5, "#fffbe2");
      disc(96, 160, 30, "#3d7a5c");
      disc(420, 160, 30, "#3d7a5c");
      person(256, "#393452");
    },
    cinema() {
      room("#612b4b", "#983c50", "#3a1f39");
      for (let i = 0; i < 4; i++) {
        bar(26 + i * 122, 34, 92, 146, "#ffdf9c");
        bar(33 + i * 122, 41, 78, 132, ["#203b66", "#b23f4d", "#e59249", "#2f7d78"][i]);
        disc(72 + i * 122, 92, 25, ["#ff9470", "#ffe5a6", "#5b2c52", "#f2d3a4"][i]);
        bar(42 + i * 122, 136, 60, 8, "#fff1cf");
        bar(50 + i * 122, 150, 44, 6, "#fff1cf");
      }
    },
    grocer() {
      room("#fbe6b5", "#dfb277", "#75553f");
      for (let y = 0; y < 2; y++)
        for (let x = 0; x < 6; x++) {
          const color = ["#ef5647", "#f6a037", "#8fb84d", "#f4d352", "#a84f78"][(x + y * 2) % 5];
          for (let i = 0; i < 11; i++)
            disc(32 + x * 80 + (i % 5) * 15, 120 + y * 62 - Math.floor(i / 5) * 10, 9, color);
          bar(22 + x * 80, 126 + y * 62, 74, 26, "#9a6443");
        }
      for (let i = 0; i < 12; i++) bar(26 + i * 40, 34, 30, 40, pick());
    },
    doors() {
      room("#ffdca0", "#e69d63", "#77454a");
      bar(0, 0, W, 34, "#ffeebd");
      bar(0, 34, W, 8, "#2d2940");
      for (const x of [0, 248, 496]) bar(x, 34, 16, 222, "#2d2940");
      for (const x of [226, 278]) bar(x, 110, 8, 74, "#f6c969");
      disc(128, 126, 26, "#fff2cb55");
      disc(384, 126, 26, "#fff2cb55");
    },
    bank() {
      room("#e9e5ea", "#b7aebd", "#5d5671");
      for (let i = 0; i < 5; i++) bar(26 + i * 108, 0, 28, 210, "#f7f0e4");
      bar(120, 152, 272, 58, "#54425f");
      bar(112, 146, 288, 8, "#e7bd76");
      person(210, "#3c4f80");
      person(330, "#823f5a");
    },
  };
  shopKinds.forEach((kind, i) => {
    c.save();
    c.translate((i % 4) * W, Math.floor(i / 4) * H);
    c.beginPath();
    c.rect(0, 0, W, H);
    c.clip();
    scene[kind]();
    // Street reflection and painted steel glazing bars sit in front of the display.
    c.fillStyle = "#fff7ff22";
    for (const x of [40, 120, 330]) {
      c.beginPath();
      c.moveTo(x, H);
      c.lineTo(x + 46, H);
      c.lineTo(x + 150, 0);
      c.lineTo(x + 104, 0);
      c.fill();
    }
    c.fillStyle = "#1d1c3038";
    c.fillRect(0, 0, W, 16);
    if (kind !== "doors") {
      c.fillStyle = "#26243a";
      for (const x of [0, 168, 340, 506]) c.fillRect(x, 0, 6, H);
      c.fillRect(0, 0, W, 5);
      c.fillRect(0, 250, W, 6);
    }
    c.restore();
  });
  return texture(canvas);
}

function glyphAtlas(advance: Record<string, number>) {
  const size = 128;
  const { canvas, c } = surface(size * GLYPH_COLS, size * GLYPH_ROWS);
  c.font = `400 ${size * 0.88}px Anton, Impact, "Arial Narrow", sans-serif`;
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.fillStyle = "#fff";
  [...GLYPHS].forEach((letter, i) => {
    advance[letter] = Math.min(0.92, c.measureText(letter).width / size + 0.05);
    c.fillText(letter, ((i % GLYPH_COLS) + 0.5) * size, (Math.floor(i / GLYPH_COLS) + 0.9) * size);
  });
  return texture(canvas);
}

function pavingMap() {
  const { canvas, c } = surface(512, 512);
  const rng = seededRng(77);
  for (let x = 0; x < 4; x++)
    for (let y = 0; y < 4; y++) {
      const tone = 218 + rng() * 30;
      c.fillStyle = `rgb(${tone},${tone - 3},${tone - 7})`;
      c.fillRect(x * 128, y * 128, 128, 128);
    }
  for (let i = 0; i < 5200; i++) {
    const tone = 150 + rng() * 105;
    c.fillStyle = `rgba(${tone},${tone * 0.96},${tone * 0.93},.42)`;
    c.fillRect(rng() * 512, rng() * 512, 1 + rng() * 2.4, 1 + rng() * 2);
  }
  c.fillStyle = "#8f888c";
  for (let i = 0; i < 4; i++) {
    c.fillRect(i * 128, 0, 3, 512);
    c.fillRect(0, i * 128, 512, 3);
  }
  return texture(canvas, true);
}

function mosaicMap() {
  const { canvas, c } = surface(512, 512);
  c.fillStyle = "#f7ead3";
  c.fillRect(0, 0, 512, 512);
  for (let band = -1; band < 5; band++) {
    c.fillStyle = band % 2 ? "#2f7f86" : "#e0715f";
    c.beginPath();
    for (let x = 0; x <= 512; x += 8) {
      const y = band * 128 + 34 * Math.sin((x / 512) * Math.PI * 2);
      if (x) c.lineTo(x, y);
      else c.moveTo(x, y);
    }
    for (let x = 512; x >= 0; x -= 8) c.lineTo(x, band * 128 + 58 + 34 * Math.sin((x / 512) * Math.PI * 2));
    c.fill();
  }
  c.strokeStyle = "#51465422";
  for (let i = 0; i < 512; i += 12) {
    c.strokeRect(i, -1, 12, 514);
    c.strokeRect(-1, i, 514, 12);
  }
  return texture(canvas, true);
}

function roofMap() {
  const { canvas, c } = surface(256, 256);
  const rng = seededRng(400);
  for (let row = 0; row < 4; row++)
    for (let col = 0; col < 8; col++) {
      const g = c.createLinearGradient(col * 32, 0, col * 32 + 32, 0);
      const tone = 205 + rng() * 50;
      g.addColorStop(0, "#5d4b4b");
      g.addColorStop(0.45, `rgb(${tone},${tone},${tone})`);
      g.addColorStop(1, "#6f5a58");
      c.fillStyle = g;
      c.fillRect(col * 32, row * 64, 32, 64);
      c.fillStyle = "#4a353977";
      c.fillRect(col * 32, row * 64 + 56, 32, 8);
    }
  return texture(canvas, true);
}

/** The road network shares the plaza paving, so sidewalks and forecourts align. */
export const pavingTexture = () => (typeof document === "undefined" ? null : pavingMap());

export function grassTexture() {
  if (typeof document === "undefined") return null;
  const { canvas, c } = surface(512, 512);
  const rng = seededRng(6112);
  c.fillStyle = "#dfe6d4";
  c.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    const tone = 165 + rng() * 90;
    c.fillStyle = `rgba(${tone * 0.94},${tone},${tone * 0.8},.5)`;
    c.fillRect(rng() * 512, rng() * 512, 1.6, 3 + rng() * 5);
  }
  return texture(canvas, true);
}

function createMaterials(advance: Record<string, number>) {
  const painted = typeof document !== "undefined";
  const standard = (name: string, options: THREE.MeshStandardMaterialParameters) =>
    new THREE.MeshStandardMaterial({ name, vertexColors: true, ...options });
  const windows = painted ? windowAtlas() : null;
  const shops = painted ? shopAtlas() : null;
  return {
    plaster: standard("plaster", { roughness: 0.86 }),
    metal: standard("metal", { roughness: 0.38, metalness: 0.32 }),
    foliage: standard("foliage", { roughness: 0.95, flatShading: true }),
    water: standard("water", { roughness: 0.08, metalness: 0.25 }),
    glow: new THREE.MeshBasicMaterial({ name: "glow", vertexColors: true, toneMapped: false }),
    window: standard("window", { map: windows, roughness: 0.2, metalness: 0.12 }),
    room: standard("room", {
      map: windows,
      emissive: "#ffffff",
      emissiveMap: windows,
      emissiveIntensity: 0.75,
      roughness: 0.4,
    }),
    shop: standard("shop", {
      map: shops,
      emissive: "#ffffff",
      emissiveMap: shops,
      emissiveIntensity: 0.5,
      roughness: 0.3,
    }),
    letters: new THREE.MeshBasicMaterial({
      name: "letters",
      vertexColors: true,
      map: painted ? glyphAtlas(advance) : null,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
    paving: standard("paving", { map: painted ? pavingMap() : null, roughness: 0.84 }),
    mosaic: standard("mosaic", { map: painted ? mosaicMap() : null, roughness: 0.6 }),
    tiles: standard("tiles", { map: painted ? roofMap() : null, roughness: 0.8 }),
  };
}

export function createCityArt(): CityArt {
  const advance: Record<string, number> = {};
  return { materials: createMaterials(advance), advance };
}
