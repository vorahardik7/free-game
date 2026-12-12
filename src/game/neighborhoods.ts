import { WORLD_CONFIG } from "./config";
import { airportOffset, block, bridgeCenter, bridgeHalf, city, street } from "./city";
import {
  blade,
  casa,
  cinema,
  cityHall,
  CREAM,
  INK,
  loft,
  marketHall,
  mission,
  planter,
  roofSign,
  shop,
  streamline,
  tower,
  ziggurat,
  type Builder,
  type Edge,
  type Look,
  type Shop,
  type Site,
} from "./buildings";

type Side = "N" | "E" | "S" | "W";
export const yaws: Record<Side, number> = { S: 0, E: Math.PI / 2, N: Math.PI, W: -Math.PI / 2 };

interface Plot {
  w: number;
  build: Builder;
  look: Look;
}
interface Row {
  front: Side;
  /** Extent along the street and the coordinate of the facade line. */
  from: number;
  to: number;
  line: number;
  depth: number;
  ends?: [Edge, Edge];
  back?: Edge;
}

/** Lay plots shoulder to shoulder, from left to right as seen from the street. */
function row(site: Site, r: Row, plots: Plot[]) {
  const total = plots.reduce((sum, p) => sum + p.w, 0),
    scale = (r.to - r.from) / total;
  let pen = 0;
  plots.forEach(({ w, build, look }, i) => {
    const width = w * scale,
      along = pen + width / 2;
    pen += width;
    // Walking right along an east or north front means a falling world coordinate.
    const t = r.front === "S" || r.front === "W" ? r.from + along : r.to - along;
    const [x, z] = r.front === "S" || r.front === "N" ? [t, r.line] : [r.line, t];
    site.k.at(x, 0.26, z, yaws[r.front], () =>
      build(
        site,
        {
          w: width,
          d: r.depth,
          left: i === 0 ? (r.ends?.[0] ?? "street") : "party",
          right: i === plots.length - 1 ? (r.ends?.[1] ?? "street") : "party",
          back: r.back ?? "yard",
        },
        look,
      ),
    );
  });
}
const plot = (w: number, build: Builder, look: Look): Plot => ({ w, build, look });

// Seven related paint schemes. Each street mixes a few, so it reads as one place.
const looks = {
  coral: { wall: "#f8b9a2", trim: "#fff1dc", accent: "#e8636a", neon: "#ff5c8f" },
  mint: { wall: "#b9e3d2", trim: "#fff5e2", accent: "#2e9d94", neon: "#4dfbe0" },
  butter: { wall: "#fde2a5", trim: "#fff7e6", accent: "#ea8a4e", neon: "#ffb04d" },
  sky: { wall: "#c3dcf0", trim: "#fff6e8", accent: "#4c78b4", neon: "#58d8ff" },
  shell: { wall: "#f9eadb", trim: "#ffffff", accent: "#d9647f", neon: "#ff6bb0" },
  lilac: { wall: "#d9c9ec", trim: "#fff4ee", accent: "#7a5cae", neon: "#c78bff" },
  stone: { wall: "#e6d6c6", trim: "#fff3e2", accent: "#8f7688", neon: "#ffd07a" },
  brick: { wall: "#b86953", trim: "#f0d7b8", accent: "#4a4460", neon: "#ffb04d" },
  umber: { wall: "#8f5a54", trim: "#e9cfae", accent: "#2f6c70", neon: "#ff7d6b" },
  teal: { wall: "#dce9ea", trim: "#f3f6f5", accent: "#3a7f92", neon: "#63f2ff", glass: "#c2f2f4" },
  violet: { wall: "#d9d2e6", trim: "#f4ecf5", accent: "#5f4d91", neon: "#ff6bd0", glass: "#dccdfc" },
  rose: { wall: "#f0cdc3", trim: "#fff2e4", accent: "#b2566c", neon: "#ffca7a", glass: "#ffe2da" },
} satisfies Record<string, Look>;

const red = "#e2534f",
  green = "#2f9480",
  blue = "#3f79b5",
  gold = "#eda842",
  plum = "#88508f";
const s = {
  starlite: shop("STARLITE DINER", "diner", red),
  wax: shop("WAX & CO.", "records", plum),
  sunrise: shop("SUNRISE BAKERY", "bakery", gold),
  petal: shop("PETAL", "florist", green),
  nova: shop("NOVA GALLERY", "gallery", INK),
  folio: shop("FOLIO BOOKS", "books", green),
  tide: shop("HIGH TIDE SURF", "surf", blue),
  bella: shop("BELLA", "salon", "#df6b93"),
  velvet: shop("VELVET ROOM", "bar", plum),
  corner: shop("CORNER GROCER", "grocer", green),
  mode: shop("MODE", "fashion", INK),
  thread: shop("THREAD HOUSE", "fashion", red),
  espresso: shop("ESPRESSO 24", "cafe", red),
  palmcafe: shop("PALM CAFE", "cafe", green),
  first: shop("FIRST COASTAL", "bank", blue),
  trust: shop("HARBOR TRUST", "bank", INK),
  oyster: shop("OYSTER BAR", "bar", blue),
  studio: shop("STUDIO NINE", "gallery", gold),
  citrus: shop("CITRUS MARKET", "grocer", gold),
  linen: shop("LINEN & LACE", "fashion", "#df6b93"),
} satisfies Record<string, Shop>;

function court(site: Site, x: number, z: number, w: number, d: number) {
  const { k, rng } = site;
  k.floor("paving", "#eeb898", x, 0.275, z, w, d);
  for (const i of [-1, 1]) {
    const cx = x + (i * w) / 4;
    k.at(cx, 0.27, z, 0, () => {
      k.drum("plaster", "#d88d74", 0, 0, 0, 1.5, 0.55, 12);
      for (let n = 0; n < 5; n++)
        k.bush(
          n % 2 ? "#3b8560" : "#5da266",
          Math.sin(n * 2.5) * 0.9,
          2.6 + (n % 3) * 0.6,
          Math.cos(n * 2.5) * 0.9,
          1.3,
          1.1,
          1.3,
        );
      k.drum("plaster", "#7b5143", 0, 0.5, 0, 0.18, 2.2, 7);
    });
    cafe(site, cx + i * 3.2, z + 1.2, rng() < 0.5 ? red : green);
  }
  // Festoon lights make the courtyards glow through their street openings.
  for (let i = -5; i <= 5; i++)
    k.box("glow", "#ffdf99", x + (i * w) / 11, 5.4 + 0.03 * i * i, z, 0.2, 0.26, 0.2);
}

export function cafe(site: Site, x: number, z: number, color: string) {
  const { k } = site;
  k.at(x, 0.27, z, 0, () => {
    k.drum("metal", "#f4ead9", 0, 0, 0, 0.06, 2.7, 6);
    k.drum("plaster", "#f4ead9", 0, 0.78, 0, 0.6, 0.07, 12);
    for (let i = 0; i < 8; i++)
      k.lathe(
        "plaster",
        i % 2 ? color : CREAM,
        0,
        2.35,
        0,
        [
          [1.6, 0],
          [0.05, 0.7],
        ],
        1,
        (i * Math.PI) / 4,
        Math.PI / 4,
      );
    for (const s of [-1, 1]) {
      k.box("plaster", color, s * 1.05, 0.42, 0, 0.46, 0.07, 0.46);
      k.box("plaster", color, s * 1.27, 0.48, 0, 0.06, 0.5, 0.46);
      k.box("metal", INK, s * 1.05, 0, 0, 0.3, 0.42, 0.3, "t");
    }
  });
}

function fountain(site: Site, x: number, z: number, r: number) {
  const { k } = site;
  k.at(x, 0.27, z, 0, () => {
    k.lathe(
      "plaster",
      "#f6dfc4",
      0,
      0,
      0,
      [
        [r, 0],
        [r, 0.65],
        [r - 0.45, 0.65],
        [r - 0.45, 0.4],
      ],
      24,
    );
    k.drum("water", "#3bb8b6", 0, 0.1, 0, r - 0.45, 0.36, 24);
    k.lathe(
      "plaster",
      "#f6dfc4",
      0,
      0.1,
      0,
      [
        [0.55, 0],
        [0.35, 1.5],
        [r * 0.48, 2],
        [r * 0.44, 2.15],
        [0, 2.1],
      ],
      16,
    );
    k.lathe(
      "plaster",
      "#f6dfc4",
      0,
      2.1,
      0,
      [
        [0.28, 0],
        [0.2, 1],
        [r * 0.24, 1.35],
        [0, 1.4],
      ],
      12,
    );
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5;
      k.beam(
        "water",
        "#bdf3ee",
        [Math.sin(a) * r * 0.47, 2.1, Math.cos(a) * r * 0.47],
        [Math.sin(a) * r * 0.64, 0.5, Math.cos(a) * r * 0.64],
        0.09,
      );
    }
    k.beam("water", "#d8fffb", [0, 3.4, 0], [0, 4.5, 0], 0.16);
  });
}

/** The tallest silhouette in the city, on axis with both downtown boulevards. */
const meridian: Builder = (site, lot, look) => {
  tower({
    name: "THE MERIDIAN",
    shops: [s.mode, s.nova, s.folio, s.espresso, s.linen, s.petal],
    podium: 3,
    tiers: [],
    crown: "beacon",
    shafts: [
      {
        x: 12.2,
        w: 18.5,
        tiers: [
          { floors: 7, inset: 0 },
          { floors: 4, inset: 1.7 },
          { floors: 3, inset: 1.6 },
        ],
        crown: "beacon",
      },
      { x: -13, w: 16, tiers: [{ floors: 4, inset: 0 }], crown: "halo" },
    ],
  })(site, lot, look);
};

export function buildDowntown(site: Site) {
  const { k } = site;
  for (let gx = -9; gx <= 9; gx++)
    for (let gz = -9; gz <= 9; gz++) {
      const kind = block(gx, gz);
      if (kind === "D") k.floor("paving", "#e6d2c6", gx * 24, 0.262, gz * 24, 24, 24);
      if (kind === "O") k.floor("paving", "#e7b795", gx * 24, 0.262, gz * 24, 24, 24);
    }

  // North waterfront, read left to right from Market Street to Harbor Trust.
  row(site, { front: "S", from: -106.5, to: -13.5, line: -85.5, depth: 19 }, [
    plot(19, loft({ name: "CANNERY", sign: "CANNERY", floors: 4, shops: [s.oyster, s.corner] }), looks.brick),
    plot(27, marketHall("WEST MARKET"), looks.butter),
    plot(20, ziggurat({ name: "THE AVALON", floors: 9, shops: [s.petal, s.palmcafe] }), looks.mint),
    plot(
      27,
      tower({
        name: "HARBOR TRUST",
        shops: [s.trust, s.mode, s.espresso],
        podium: 3,
        tiers: [
          { floors: 5, inset: 0 },
          { floors: 3, inset: 1.8 },
          { floors: 2, inset: 1.7 },
        ],
        crown: "copper",
      }),
      looks.stone,
    ),
  ]);
  row(site, { front: "S", from: 13.5, to: 106.5, line: -85.5, depth: 19 }, [
    plot(
      24,
      ziggurat({ name: "EMPRESS", sign: "EMPRESS", floors: 11, shops: [s.first, s.linen] }),
      looks.rose,
    ),
    plot(23, cinema("PARADISE"), looks.coral),
    plot(
      24,
      tower({
        name: "PACIFIC ONE",
        shops: [s.espresso, s.nova],
        podium: 2,
        glass: true,
        tiers: [
          { floors: 8, inset: 0 },
          { floors: 4, inset: 1.5 },
        ],
        crown: "sail",
      }),
      looks.teal,
    ),
    plot(
      22,
      streamline({
        name: "NORTH BEACH",
        sign: "HOTEL",
        floors: 6,
        shops: [s.velvet, s.sunrise],
        corner: "right",
      }),
      looks.sky,
    ),
  ]);

  // Market quarter: a perimeter block around a cafe court.
  court(site, -84, -36, 22, 11);
  row(site, { front: "N", from: -106.5, to: -61.5, line: -58.5, depth: 17 }, [
    plot(
      22,
      ziggurat({ name: "LA PALOMA", sign: "PALOMA", floors: 7, shops: [s.bella, s.folio] }),
      looks.lilac,
    ),
    plot(23, loft({ name: "MILL", floors: 4, shops: [s.thread, s.wax] }), looks.umber),
  ]);
  row(site, { front: "S", from: -106.5, to: -61.5, line: -13.5, depth: 17 }, [
    plot(
      20,
      streamline({ name: "CARLTON", sign: "CARLTON", floors: 7, shops: [s.citrus, s.palmcafe] }),
      looks.butter,
    ),
    plot(
      25,
      tower({
        name: "AZURE",
        shops: [s.first, s.espresso],
        podium: 2,
        glass: true,
        tiers: [
          { floors: 10, inset: 0 },
          { floors: 2, inset: 1.5 },
        ],
        crown: "halo",
      }),
      looks.violet,
    ),
  ]);
  row(site, { front: "W", from: -41.4, to: -30.6, line: -106.5, depth: 11, ends: ["party", "party"] }, [
    plot(1, casa({ floors: 1, shop: s.sunrise, roof: "parapet" }), looks.shell),
  ]);
  row(site, { front: "E", from: -41.4, to: -30.6, line: -61.5, depth: 11, ends: ["party", "party"] }, [
    plot(1, casa({ floors: 1, shop: s.wax, roof: "parapet" }), looks.mint),
  ]);

  row(site, { front: "E", from: -58.5, to: -13.5, line: -13.5, depth: 21, back: "street" }, [
    plot(1, meridian, looks.stone),
  ]);

  // City Hall looks west across Central Avenue; Central Square opens beside it.
  row(site, { front: "W", from: -58.5, to: -35.5, line: 14, depth: 19 }, [plot(1, cityHall, looks.shell)]);
  centralSquare(site);

  // Galleria: twin shafts share one uninterrupted retail podium.
  row(site, { front: "N", from: 61.5, to: 106.5, line: -58.5, depth: 19 }, [
    plot(
      1,
      tower({
        name: "GALLERIA",
        shops: [s.mode, s.nova, s.wax, s.bella, s.thread, s.espresso],
        podium: 3,
        glass: true,
        tiers: [],
        crown: "sail",
        shafts: [
          { x: -12, w: 16, tiers: [{ floors: 9, inset: 0 }], crown: "halo" },
          {
            x: 12,
            w: 16,
            tiers: [
              { floors: 7, inset: 0 },
              { floors: 4, inset: 1.4 },
            ],
            crown: "sail",
          },
        ],
      }),
      looks.teal,
    ),
  ]);
  court(site, 84, -35, 40, 8.6);
  row(site, { front: "S", from: 61.5, to: 106.5, line: -13.5, depth: 17 }, [
    plot(15, loft({ name: "PRESS", sign: "PRESS", floors: 3, shops: [s.folio, s.espresso] }), looks.brick),
    plot(15, ziggurat({ name: "MIRAMAR", floors: 8, shops: [s.velvet] }), looks.butter),
    plot(
      15,
      streamline({ name: "ROXY", sign: "ROXY", floors: 5, shops: [s.wax, s.bella], corner: "right" }),
      looks.coral,
    ),
  ]);

  // South frontage faces Boulevard Zero and backs onto the park.
  row(site, { front: "N", from: -106.5, to: -61.5, line: 13.5, depth: 17 }, [
    plot(
      15,
      streamline({ name: "REGENT", sign: "REGENT", floors: 6, shops: [s.velvet, s.citrus], corner: "left" }),
      looks.sky,
    ),
    plot(13, loft({ name: "FORGE", floors: 3, shops: [s.studio, s.folio] }), looks.umber),
    plot(
      17,
      ziggurat({ name: "PARK VIEW", sign: "PARK", floors: 8, shops: [s.sunrise, s.petal] }),
      looks.shell,
    ),
  ]);
  row(site, { front: "N", from: 61.5, to: 106.5, line: 13.5, depth: 17 }, [
    plot(
      17,
      ziggurat({ name: "CASTAWAY", sign: "CASTAWAY", floors: 9, shops: [s.tide, s.corner] }),
      looks.mint,
    ),
    plot(12, loft({ name: "PIER 9", floors: 3, shops: [s.oyster] }), looks.brick),
    plot(
      16,
      streamline({
        name: "DELMAR",
        sign: "DELMAR",
        floors: 6,
        shops: [s.palmcafe, s.linen],
        corner: "right",
      }),
      looks.lilac,
    ),
  ]);
  for (const side of [-84, 84]) {
    k.floor("paving", "#eeb898", side, 0.275, 33.4, 46, 5);
    for (let i = -3; i <= 3; i++) cafe(site, side + i * 6.4, 33.4, i % 2 ? red : green);
  }

  // Central Avenue: two facing rows of beach hotels set back behind terraces.
  row(site, { front: "E", from: 13.5, to: 58.5, line: -15.5, depth: 19, back: "street" }, [
    plot(
      15,
      streamline({ name: "SEA BREEZE", sign: "HOTEL", floors: 4, shops: [s.palmcafe, s.tide] }),
      looks.mint,
    ),
    plot(
      14,
      ziggurat({ name: "ALCAZAR", sign: "ALCAZAR", floors: 7, shops: [s.linen, s.oyster] }),
      looks.shell,
    ),
    plot(
      16,
      streamline({
        name: "THE CORAL",
        sign: "CORAL",
        floors: 5,
        shops: [s.starlite, s.bella],
        corner: "right",
      }),
      looks.coral,
    ),
  ]);
  row(site, { front: "W", from: 13.5, to: 58.5, line: 15.5, depth: 19, back: "street" }, [
    plot(
      16,
      streamline({
        name: "FLAMINGO",
        sign: "FLAMINGO",
        floors: 6,
        shops: [s.starlite, s.wax],
        corner: "left",
      }),
      { ...looks.shell, wall: "#f9a9b4", accent: "#d23f77" },
    ),
    plot(
      14,
      ziggurat({ name: "TIVOLI", sign: "TIVOLI", floors: 6, shops: [s.espresso, s.folio] }),
      looks.butter,
    ),
    plot(
      15,
      streamline({ name: "BLUE HERON", sign: "HOTEL", floors: 4, shops: [s.tide, s.velvet] }),
      looks.sky,
    ),
  ]);
  for (const side of [-1, 1])
    for (const z of [17, 24.6, 31.2, 39, 45.4, 54.4]) planter(k, side * 12.75, z, 1.1, site.rng, "#f3dcc4");
  // Sea wall along the northern promenade.
  for (const x of [-60, 60]) {
    k.floor("paving", "#e6d2c6", x, 0.27, -106.2, 93, 3.4);
    for (let i = -11; i <= 11; i++) k.box("plaster", CREAM, x + i * 4.2, 0.2, -107.6, 0.5, 1.2, 0.5);
    k.box("plaster", CREAM, x, 1.1, -107.6, 93, 0.22, 0.36);
  }
}

function centralSquare(site: Site) {
  const { k, rng } = site;
  k.floor("mosaic", "#ffe9d4", 24, 0.28, -23, 20, 19);
  fountain(site, 24, -23, 3.6);
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      k.at(24 + i * 7.4, 0.27, -23 + j * 6.6, 0, () => {
        k.box("plaster", "#f3dcc4", 0, 0, 0, 3.4, 0.62, 3.4, "d");
        k.box("foliage", "#4c8c58", 0, 0.62, 0, 2.9, 0.08, 2.9, "d");
        for (let n = 0; n < 6; n++)
          k.bush(n % 2 ? "#f0708f" : "#ffbe68", Math.sin(n) * 1.1, 0.8, Math.cos(n) * 1.1, 0.34, 0.26);
        k.box("plaster", "#9a6350", 0, 0.42, -j * 2.15, 3, 0.12, 0.7);
      });
      site.tree("palm", 24 + i * 7.4, -23 + j * 6.6);
    }
  // A glazed cafe kiosk and free-standing arch name the square from both streets.
  k.at(24, 0.27, -13.9, 0, () => {
    for (const e of [-1, 1]) {
      k.box("plaster", looks.coral.wall, e * 6.4, 0, 0, 1.1, 6.6, 1.1, "d");
      k.box("plaster", looks.coral.accent, e * 6.4, 6.6, 0, 1.5, 0.4, 1.5);
      k.drum("glow", "#ffe1a0", e * 6.4, 7, 0, 0.42, 0.9, 10);
    }
    k.box("plaster", INK, 0, 5, 0, 11.8, 1.3, 0.4);
    for (const e of [-1, 1])
      k.at(0, 0, e * 0.22, e < 0 ? Math.PI : 0, () =>
        k.fit("CENTRAL SQUARE", 0, 5.08, 0.02, 11, 1.15, "#ffd98c"),
      );
    for (const y of [4.92, 6.32]) k.box("glow", "#ff6b87", 0, y, 0, 11.8, 0.08, 0.46);
  });
  cafe(site, 16, -30, red);
  cafe(site, 32, -31, green);
  for (let i = 0; i < 5; i++) planter(k, 34.9, -30 + i * 3.6, 0.9, rng);
}

// ---------------------------------------------------------------------------

const earth: Look[] = [
  { wall: "#f7ddb1", trim: "#fff4df", accent: "#2f7f86" },
  { wall: "#f1a987", trim: "#fdeccd", accent: "#8f3f45" },
  { wall: "#fff0da", trim: "#f3c795", accent: "#3f6ea3" },
  { wall: "#e98f75", trim: "#ffe9ca", accent: "#336d66" },
  { wall: "#f4c272", trim: "#fff1d8", accent: "#a4473f" },
  { wall: "#c5dbc9", trim: "#fff4df", accent: "#4f6f55" },
  { wall: "#e7b3ad", trim: "#fff0de", accent: "#6a4c79" },
];
const mercado: Shop[] = [
  shop("CASA LUNA", "cafe", red),
  shop("LA ROSA", "florist", green),
  shop("PANADERIA", "bakery", gold),
  shop("EL SOL", "bar", blue),
  shop("LIBRERIA", "books", green),
  shop("CERAMICA", "gallery", gold),
  shop("MERCADO", "grocer", red),
  shop("MODISTA", "fashion", plum),
  shop("GELATO", "cafe", "#df6b93"),
  shop("ANTIGUA", "records", plum),
  shop("TABERNA", "bar", red),
  shop("BARBERO", "salon", blue),
];
/** A varied terrace whose cornices share a datum but whose rooflines do not. */
function terrace(site: Site, r: Row, seed: number, tall = 2) {
  const count = Math.max(1, Math.round((r.to - r.from) / 11));
  row(
    site,
    r,
    Array.from({ length: count }, (_, i) => {
      const n = seed + i;
      return plot(
        9 + ((n * 7) % 5),
        casa({
          floors: 1 + ((n * 5) % tall),
          arcade: n % 3 !== 1,
          shop: mercado[n % mercado.length],
          neighbor: mercado[(n + 5) % mercado.length],
          roof: n % 4 === 2 ? "parapet" : "tile",
        }),
        earth[(n * 3) % earth.length],
      );
    }),
  );
}

export function buildOldTown(site: Site) {
  const { k } = site;
  terrace(site, { front: "S", from: 133.5, to: 203, line: -85.5, depth: 14 }, 3, 3);
  terrace(site, { front: "W", from: -84, to: -10, line: 205.5, depth: 13 }, 11, 3);
  terrace(site, { front: "W", from: 37, to: 104, line: 205.5, depth: 13 }, 20, 2);
  // Campanile terminates Boulevard Zero.
  k.at(214, 0.26, 2, 0, () => {
    k.box("plaster", "#efb08c", 0, 0, 0, 7, 26, 7, "d");
    k.box("plaster", "#7c5560", 0, 0, 0, 7.6, 1.4, 7.6, "d");
    for (const y of [7, 14, 21, 26]) k.box("plaster", CREAM, 0, y, 0, 7.8, 0.6, 7.8);
    for (let i = 0; i < 4; i++)
      k.at(0, 0, 0, (i * Math.PI) / 2, () => {
        for (const y of [8.4, 15.4]) {
          k.box("plaster", CREAM, 0, y, 3.52, 2, 4.4, 0.16, "b");
          k.window("french", true, site.rng, 0, y + 0.2, 3.63, 1.5, 4);
        }
        k.arch("#efb08c", 0, 26.6, 3.1, 6.2, 5.4, 3.2, 2.6, 0.8);
        k.arch(CREAM, 0, 0, 3.9, 4.4, 5.4, 2.6, 2.8, 0.5);
        k.shop("doors", 0, 0, 3.54, 2.6, 3.2);
      });
    k.drum("glow", "#ffd894", 0, 27.6, 0, 0.9, 1.6, 10);
    k.box("plaster", CREAM, 0, 32, 0, 7.2, 0.6, 7.2);
    k.hip("tiles", "#d4734f", 0, 32.6, 0, 7.6, 7.6, 6);
    k.drum("metal", "#f3cd7a", 0, 38, 0, 0.09, 2.6, 6);
    site.solid(-3.8, 3.8, -3.8, 3.8, 33);
  });

  // Studio Row and its interior court.
  const studios: [string, Shop][] = [
    ["STUDIO", shop("SUNSET STUDIOS", "cinema", red)],
    ["STAGE", shop("STAGE DOOR", "bar", plum)],
  ];
  row(site, { front: "W", from: -58.5, to: -13.5, line: 133.5, depth: 14 }, [
    plot(13, casa({ floors: 2, arcade: true, shop: mercado[0] }), earth[0]),
    plot(
      18,
      (st, lot, look) => {
        casa({ floors: 2, shop: studios[0][1], roof: "parapet" })(st, lot, look);
        blade(st.k, "STUDIOS", -lot.w * 0.4, 4.8, 0.95, { ...look, neon: "#ffb04d" });
        st.k.at(0, 0, 0, 0, () => roofSign(st.k, "SUNSET STUDIOS", 12, -3, 1.9, "#ffcf7d"));
      },
      earth[3],
    ),
    plot(14, casa({ floors: 2, arcade: true, shop: studios[1][1] }), earth[2]),
  ]);
  terrace(site, { front: "E", from: -58.5, to: -13.5, line: 178.5, depth: 14 }, 5);
  for (const front of ["N", "S"] as const) {
    const line = front === "N" ? -58.5 : -13.5;
    k.at(156, 0.26, line, yaws[front], () => {
      for (const i of [-1, 0, 1])
        k.arch("#f7ddb1", i * 5.6, 0, 0, 5.6, i ? 5.6 : 7.2, 3.8, i ? 2.6 : 3.4, 0.9);
      k.box("tiles", "#d4734f", 0, 7.2, -0.4, 6.4, 0.35, 1.7);
      for (const i of [-1, 1]) k.box("tiles", "#d4734f", i * 5.6, 5.6, -0.4, 5.4, 0.3, 1.5);
      k.fit("PASEO DEL SOL", 0, 5.95, 0.04, 5.2, 0.8, "#a4473f");
    });
  }
  k.floor("mosaic", "#ffe2c4", 156, 0.275, -36, 16, 30);
  fountain(site, 156, -36, 2.8);
  for (const z of [-47, -25]) for (const x of [151, 161]) cafe(site, x, z, z < -30 ? blue : gold);
  for (const z of [-41, -31]) for (const x of [150, 162]) orangeTree(site, x, z);

  // Sunset Plaza opens directly off the avenue, framed by the mission.
  row(site, { front: "W", from: 14, to: 34, line: 157, depth: 21 }, [plot(1, mission, earth[2])]);
  k.floor("mosaic", "#ffdcc0", 145, 0.28, 24, 21, 20);
  fountain(site, 145.5, 24, 3.2);
  for (const [x, z] of [
    [137.5, 16],
    [137.5, 32],
    [152.5, 16],
    [152.5, 32],
  ])
    orangeTree(site, x, z);
  for (const [x, z] of [
    [144, 15.6],
    [144, 32.4],
  ])
    cafe(site, x, z, red);
  k.at(134, 0.26, 24, -Math.PI / 2, () => {
    for (const e of [-1, 1]) {
      k.box("plaster", "#e98f75", e * 8.6, 0, 0, 1.3, 5, 1.3, "d");
      k.hip("tiles", "#d4734f", e * 8.6, 5, 0, 1.9, 1.9, 0.9);
    }
    for (const e of [-1, 1]) {
      k.box("plaster", "#f7ddb1", e * 6, 0, 0, 4, 1, 0.6, "d");
      k.box("foliage", "#3d8660", e * 6, 1, 0, 3.7, 0.4, 0.45, "d");
    }
    k.fit("SUNSET PLAZA", -5.95, 0.15, 0.32, 3.7, 0.7, "#a4473f");
    k.fit("SUNSET PLAZA", 5.95, 0.15, 0.32, 3.7, 0.7, "#a4473f");
  });
  // A shrine wall and olives address the quiet pickup on the far side.
  k.at(206.5, 0.26, 24, -Math.PI / 2, () => {
    for (let i = -2; i <= 2; i++)
      k.arch(i % 2 ? "#f4c272" : "#f7ddb1", i * 4.3, 0, 0, 4.3, 5.2, 2.9, 2.4, 0.7);
    k.box("tiles", "#d4734f", 0, 5.2, -0.35, 22, 0.35, 1.5);
    k.fit("OLD TOWN", 0, 4.3, 0.04, 9, 0.85, "#8f3f45");
  });
  fountain(site, 215, 24, 2.6);
  for (const z of [16.5, 31.5]) for (const x of [210, 220]) orangeTree(site, x, z);

  terrace(site, { front: "N", from: 133.5, to: 178.5, line: 61.5, depth: 14 }, 8);
  k.floor("paving", "#eeb898", 156, 0.275, 81.5, 45, 10);
  for (let i = -3; i <= 3; i++)
    (i % 2 ? orangeTree : (st: Site, x: number, z: number) => cafe(st, x, z, gold))(site, 156 + i * 6, 81);

  // Ocean Drive bookends the park with low streamline hotels facing the sea.
  row(site, { front: "S", from: 133.5, to: 178.5, line: 105.5, depth: 17 }, [
    plot(
      16,
      streamline({
        name: "CASABLANCA",
        sign: "HOTEL",
        floors: 4,
        shops: [s.palmcafe, s.tide],
        corner: "left",
      }),
      looks.butter,
    ),
    plot(13, streamline({ name: "MARLIN", sign: "MARLIN", floors: 5, shops: [s.oyster] }), looks.lilac),
    plot(
      16,
      streamline({
        name: "THE PELICAN",
        sign: "HOTEL",
        floors: 4,
        shops: [s.starlite, s.sunrise],
        corner: "right",
      }),
      looks.mint,
    ),
  ]);

  // The lighthouse closes the long beachfront view.
  k.at(216, 0.26, 120, 0, () => {
    k.drum("plaster", "#7c5560", 0, 0, 0, 5.4, 1.6, 20);
    const stripe = 4.2;
    for (let i = 0; i < 6; i++)
      k.lathe(
        "plaster",
        i % 2 ? CREAM : "#e2534f",
        0,
        1.6 + i * stripe,
        0,
        [
          [3.9 - i * 0.28, 0],
          [3.62 - i * 0.28, stripe],
        ],
        20,
      );
    k.drum("plaster", CREAM, 0, 26.8, 0, 3.3, 0.5, 20);
    for (let i = 0; i < 14; i++) {
      const a = (i * Math.PI) / 7;
      k.box("metal", INK, Math.sin(a) * 3.1, 27.3, Math.cos(a) * 3.1, 0.07, 1.1, 0.07);
    }
    k.lathe(
      "metal",
      INK,
      0,
      28.3,
      0,
      [
        [3.16, 0],
        [3.16, 0.1],
      ],
      20,
    );
    k.drum("glow", "#fff0b5", 0, 27.3, 0, 1.6, 2.8, 12);
    for (let i = 0; i < 6; i++)
      k.box("metal", INK, Math.sin(i * 1.047) * 1.75, 27.3, Math.cos(i * 1.047) * 1.75, 0.14, 2.8, 0.14);
    k.dome("plaster", "#e2534f", 0, 30.1, 0, 2.1, 1.6);
    k.at(0, 0, 0, -Math.PI / 2, () => {
      k.shop("doors", 0, 0.1, 5.42, 1.8, 2.8);
      k.box("plaster", CREAM, 0, 2.9, 5.2, 2.6, 0.4, 0.8);
      for (const y of [9, 17]) k.window("sash", true, site.rng, 0, y, 3.95 - y * 0.05, 1, 1.7);
    });
    site.solid(-5.2, 5.2, -5.2, 5.2, 31);
  });
  for (const [x, z] of [
    [208, 112],
    [209, 128],
    [222, 110],
    [223, 129],
  ])
    site.tree("palm", x, z);
}

export function orangeTree({ k }: Site, x: number, z: number) {
  k.at(x, 0.26, z, 0, () => {
    k.lathe(
      "plaster",
      "#c9714f",
      0,
      0,
      0,
      [
        [0.55, 0],
        [0.8, 0.8],
        [0.66, 0.8],
        [0.6, 0.62],
      ],
      10,
    );
    k.drum("plaster", "#5c3b36", 0, 0.6, 0, 0.62, 0.04, 10);
    k.drum("plaster", "#75503f", 0, 0.6, 0, 0.11, 1.6, 6);
    k.bush("#347a55", 0, 2.7, 0, 1.15, 1.05);
    k.bush("#4f9560", 0.45, 3.1, 0.3, 0.75);
    for (let i = 0; i < 9; i++)
      k.box(
        "plaster",
        "#ff9a3f",
        Math.sin(i * 2.4) * 1.02,
        2.2 + (i % 4) * 0.32,
        Math.cos(i * 2.4) * 1.02,
        0.2,
        0.2,
        0.2,
      );
  });
}

// ---------------------------------------------------------------------------
// Cypress Hills

const villaPaint: Look[] = [
  { wall: "#fff0dc", trim: "#ffffff", accent: "#3b7d86" },
  { wall: "#f5c2a3", trim: "#fff3df", accent: "#a5484d" },
  { wall: "#cfe2d5", trim: "#fff8e8", accent: "#c8694f" },
  { wall: "#f8dc9f", trim: "#fff8e8", accent: "#48669c" },
  { wall: "#dccfe6", trim: "#fff8ef", accent: "#715291" },
  { wall: "#e9a58f", trim: "#fff1dc", accent: "#35695e" },
];

function pane(
  { k, rng }: Site,
  look: Look,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  kind: "sash" | "pane" | "deco" = "sash",
  lit = 0.4,
) {
  k.box("plaster", look.trim, x, y - 0.12, z + 0.04, w + 0.26, h + 0.24, 0.12, "b");
  k.window(kind, rng() < lit, rng, x, y, z + 0.11, w, h);
  k.box("plaster", look.trim, x, y - 0.2, z + 0.12, w + 0.45, 0.12, 0.3, "b");
}
function garage({ k }: Site, look: Look, x: number, z: number) {
  k.box("plaster", look.trim, x, 0, z + 0.05, 4.4, 2.9, 0.14, "b");
  k.box("plaster", look.accent, x, 0, z + 0.13, 3.9, 2.6, 0.08, "b");
  for (let i = 1; i < 4; i++) k.box("plaster", look.trim, x, i * 0.65, z + 0.18, 3.9, 0.05, 0.03, "b");
}

/** Four house types share one generous front-garden layout. */
function villa(site: Site, type: number, look: Look) {
  const { k, rng } = site;
  // Front walk, drive and planting occupy z 2..12; pools and pergolas sit behind.
  k.floor("paving", "#e6cdbc", -1.5, 0.06, 7.2, 1.8, 9.6);
  k.floor("paving", "#d3c3bd", 7.9, 0.06, 7, 4.4, 10);
  for (const [x, w] of [
    [-7.1, 9.2],
    [2.6, 6],
  ] as const) {
    k.box("plaster", look.wall, x, 0, 11.4, w, 0.75, 0.4, "d");
    k.box("plaster", look.trim, x, 0.75, 11.4, w + 0.12, 0.1, 0.54);
    k.box("foliage", "#3c8057", x, 0.2, 10.75, w - 0.3, 1.1, 0.75, "d");
    for (let i = -w / 2 + 0.6; i < w / 2; i += 1.1)
      if (rng() < 0.6) k.bush(rng() < 0.6 ? "#ef7496" : "#ffc069", x + i, 1.3, 10.8, 0.3, 0.24);
  }
  for (const x of [-2.6, -0.4]) {
    k.box("plaster", look.trim, x, 0, 11.4, 0.6, 1.5, 0.6, "d");
    k.drum("glow", "#ffe0a0", x, 1.5, 11.4, 0.2, 0.34, 8);
  }
  for (const s of [-1, 1]) k.box("foliage", "#2f6d50", s * 11.6, 0, -0.5, 0.8, 1.9, 22, "d");
  k.box("foliage", "#2f6d50", 0, 0, -11.6, 23.5, 1.9, 0.8, "d");
  k.box("plaster", look.accent, 5.1, 0, 11.3, 0.12, 1.1, 0.12);
  k.box("metal", look.accent, 5.1, 1.1, 11.3, 0.36, 0.36, 0.6);
  // Pool court.
  k.floor("paving", "#eed2bd", -3.4, 0.05, -8.3, 13, 5.2);
  k.box("plaster", "#fff5e2", -3.4, 0, -8.3, 8.4, 0.14, 3.6, "d");
  k.floor("water", "#39c5c9", -3.4, 0.16, -8.3, 7.8, 3);
  for (const x of [2, 3.6]) k.box("plaster", CREAM, x, 0.3, -8, 0.8, 0.16, 2);

  if (type === 0) {
    // Mid-century ranch under a butterfly roof.
    k.box("plaster", look.wall, -1.4, 0, -1.8, 15.4, 3.1, 7.2, "d");
    k.box("plaster", "#a8684d", 4.6, 0, 1.9, 2.2, 3.1, 0.5, "d");
    for (let i = 0; i < 4; i++) pane(site, look, -7.6 + i * 1.85, 0.5, 1.8, 1.8, 2.3, "pane", 0.5);
    k.shop("doors", -0.1, 0.1, 1.84, 1.5, 2.4);
    k.extrude(
      "plaster",
      look.trim,
      [
        [-10, 4.5],
        [1.2, 3.1],
        [1.2, 3.5],
        [-10, 4.9],
      ],
      -6.2,
      3.4,
    );
    k.extrude(
      "plaster",
      look.trim,
      [
        [1.2, 3.1],
        [10.6, 4.3],
        [10.6, 4.7],
        [1.2, 3.5],
      ],
      -6.2,
      3.4,
    );
    k.extrude(
      "plaster",
      look.accent,
      [
        [-9.1, 3.1],
        [1, 3.1],
        [-9.1, 4.36],
      ],
      -5.4,
      1.75,
    );
    for (const z of [-5, 2.6]) k.drum("metal", INK, 10, 0, z, 0.1, 4.2, 6);
    k.box("plaster", look.wall, 8, 0, -5.2, 4.4, 3.4, 0.4, "d");
    k.box("plaster", "#8d5a4c", 1.6, 0, -2, 1.5, 6, 1.8, "d");
    site.solid(-9.1, 10.2, -5.6, 2, 4.6);
  } else if (type === 1) {
    // Spanish villa, round stair turret and loggia.
    k.box("plaster", look.wall, -2.4, 0, -1.6, 10.4, 6.6, 7.2, "d");
    k.hip("tiles", "#d4734f", -2.4, 6.6, -1.6, 11.8, 8.6, 2.6);
    k.box("plaster", look.wall, 6.2, 0, -1.8, 7, 3.4, 6.4, "d");
    k.hip("tiles", "#c9654a", 6.2, 3.4, -1.8, 7.8, 7.4, 1.7);
    garage(site, look, 7.4, 1.4);
    k.drum("plaster", look.wall, 2.7, 0, 1.5, 2, 7.8, 16);
    k.lathe(
      "tiles",
      "#d4734f",
      2.7,
      7.8,
      1.5,
      [
        [2.5, 0],
        [0, 2.8],
      ],
      12,
    );
    k.drum("metal", "#f3cd7a", 2.7, 10.5, 1.5, 0.06, 1.2, 6);
    for (const i of [-2, -1, 0]) k.arch(look.wall, i * 2.6 + 0.1, 0, 4, 2.6, 3.5, 1.8, 1.9, 0.5);
    k.sweep(
      "tiles",
      "#d4734f",
      [
        [4.5, 3.3],
        [4.5, 3.5],
        [1.9, 4.5],
        [1.9, 4.3],
      ],
      -6.6,
      1.6,
    );
    k.shop("doors", -1.5, 0.05, 2.04, 1.5, 2.6);
    for (const x of [-5.6, -2.4]) {
      pane(site, look, x, 4.7, 2, 1.3, 1.5);
      for (const e of [-1, 1]) k.box("plaster", look.accent, x + e * 1.05, 4.65, 2.07, 0.55, 1.6, 0.1, "b");
    }
    for (const y of [2.6, 5.2]) k.window("sash", true, rng, 2.7, y, 3.52, 0.8, 1.5);
    site.solid(-7.6, 9.7, -5.2, 2.2, 8);
  } else if (type === 2) {
    // Split-level modern house with a cantilevered upper floor.
    k.box("plaster", "#cbb6aa", -2.6, 0, -2, 9.4, 3.2, 7, "d");
    k.box("plaster", look.wall, 1, 3.2, -1, 15.6, 3.3, 7);
    k.box("plaster", look.accent, 1, 3, -1, 16, 0.26, 7.5);
    k.box("plaster", look.trim, 1, 6.5, -1, 16.2, 0.36, 7.8);
    for (let i = 0; i < 5; i++) pane(site, look, -5.2 + i * 2.15, 4, 2.5, 2.05, 1.9, "pane", 0.5);
    for (let i = 0; i < 9; i++) k.box("plaster", "#a8684d", 6.2 + i * 0.32, 3.4, 2.62, 0.16, 2.9, 0.16);
    for (const x of [-6, -4.1]) pane(site, look, x, 0.5, 1.5, 1.7, 2.2, "pane", 0.6);
    k.shop("doors", -1.4, 0.05, 1.54, 1.6, 2.6);
    for (const z of [1.8, -3.6]) k.drum("metal", INK, 8, 0, z, 0.13, 3, 8);
    k.box("plaster", look.wall, 6.4, 0, -4.2, 5, 3, 0.4, "d");
    k.box("plaster", look.accent, -4.2, 6.86, -2, 3, 1.6, 3);
    site.solid(-7.3, 8.8, -5.5, 2.5, 6.8);
  } else {
    // Craftsman bungalow, deep porch and a planted dormer.
    k.box("plaster", look.wall, -1.8, 0, -2, 12.6, 3.5, 7.6, "d");
    k.at(-1.8, 0, 3.8, 0, () => {
      k.sweep(
        "plaster",
        look.wall,
        [
          [-2, 3.5],
          [-9.6, 3.5],
          [-5.8, 6.4],
        ],
        -6.3,
        6.3,
      );
      k.sweep(
        "tiles",
        look.accent,
        [
          [0.6, 3],
          [0.6, 3.24],
          [-5.8, 6.9],
          [-5.8, 6.6],
        ],
        -6.9,
        6.9,
      );
      k.sweep(
        "tiles",
        look.accent,
        [
          [-5.8, 6.6],
          [-5.8, 6.9],
          [-10.3, 3.5],
          [-10.3, 3.2],
        ],
        -6.9,
        6.9,
      );
      k.extrude(
        "plaster",
        look.trim,
        [
          [-1.8, 4.6],
          [1.8, 4.6],
          [1.8, 5.8],
          [0, 7.3],
          [-1.8, 5.8],
        ],
        -5.4,
        -2.4,
      );
      k.window("sash", true, rng, 0, 4.9, -2.36, 1.9, 1.1);
      for (const x of [-6, -2, 2, 6]) {
        k.box("plaster", "#a0665a", x, 0, -0.2, 0.8, 1.1, 0.8, "d");
        k.box("plaster", look.trim, x, 1.1, -0.2, 0.4, 2.2, 0.4);
      }
      k.box("plaster", look.trim, 0, 3.1, -0.2, 13, 0.3, 0.4);
      k.box("paving", "#d9b39c", 0, 0, -1, 12.6, 0.24, 2, "d");
    });
    for (const x of [-6, -3.8, 2.6]) pane(site, look, x, 0.9, 1.8, 1.6, 1.8);
    k.shop("doors", -1.5, 0.2, 1.86, 1.4, 2.3);
    k.box("plaster", look.wall, 8, 0, -3, 5, 3, 6, "d");
    k.hip("tiles", look.accent, 8, 3, -3, 5.8, 6.8, 1.5);
    garage(site, look, 8, 0);
    k.box("plaster", "#a0665a", -7, 0, -4.4, 1.2, 7.2, 1.4, "d");
    site.solid(-8.1, 10.5, -6, 1.9, 6);
  }
  for (const [x, z] of [
    [-9.2, 7.6],
    [4.2, 8],
  ])
    site.tree(rng() < 0.5 ? "palm" : "canopy", x, z);
  site.tree(rng() < 0.6 ? "pine" : "oak", 8.4, -8.8);
  for (let i = 0; i < 6; i++)
    k.bush(i % 3 ? "#4a9060" : "#ec7c93", -8 + i * 1.05, 0.5, 3.2 + rng() * 0.5, 0.55, 0.5);
}

const village: Shop[] = [
  shop("HILLTOP COFFEE", "cafe", green),
  shop("CYPRESS BOOKS", "books", red),
  shop("GOOD BREAD", "bakery", gold),
  shop("WILD STEM", "florist", green),
  shop("THE LOCAL", "bar", blue),
  shop("GARDEN GROCER", "grocer", red),
  shop("VINYL CLUB", "records", plum),
  shop("BLOOM SALON", "salon", "#df6b93"),
];
export function buildHills(site: Site) {
  const { k } = site;
  // Market Street has shop terraces along the avenue and gardens behind them.
  for (const [from, to, seed] of [
    [-58.5, -13.5, 0],
    [13.5, 82, 4],
  ] as const) {
    const count = Math.round((to - from) / 11.4);
    k.floor("paving", "#e6cdbc", -139.6, 0.262, (from + to) / 2, 15.2, to - from + 3);
    row(
      site,
      { front: "E", from, to, line: -133.5, depth: 12 },
      Array.from({ length: count }, (_, i) => {
        const n = seed + i,
          look = villaPaint[(n * 5) % villaPaint.length];
        return plot(
          10 + (n % 3),
          n % 3 === 2
            ? loft({ name: "", floors: 1 + (n % 2), shops: [village[n % 8], village[(n + 3) % 8]] })
            : casa({
                floors: 1 + (n % 2),
                shop: village[n % 8],
                neighbor: village[(n + 3) % 8],
                roof: n % 2 ? "parapet" : "tile",
              }),
          n % 3 === 2 ? looks.brick : look,
        );
      }),
    );
    for (let z = from + 5; z < to - 4; z += 9) site.tree(z % 2 > 1 ? "oak" : "canopy", -150.5, z);
  }
  k.floor("paving", "#e6cdbc", -144, 0.262, 97.5, 24, 21);
  row(site, { front: "S", from: -154.5, to: -133.5, line: 105.5, depth: 17 }, [
    plot(
      1,
      streamline({
        name: "GARDEN GATE",
        sign: "HOTEL",
        floors: 4,
        shops: [s.petal, s.palmcafe],
        corner: "right",
      }),
      looks.sky,
    ),
  ]);

  let n = 0;
  for (let gz = -4; gz <= 5; gz++)
    for (let gx = -9; gx <= -6; gx++) {
      if (block(gx, gz) !== "H" || (gx === -6 && gz > -4)) continue;
      if (gx === -9 && [0, -3, 2].includes(gz)) continue;
      const side: Side = street(gx, gz + 1)
        ? "S"
        : street(gx + 1, gz)
          ? "E"
          : street(gx - 1, gz)
            ? "W"
            : street(gx, gz - 1)
              ? "N"
              : "S";
      k.at(gx * 24, 0.02, gz * 24, yaws[side], () =>
        villa(site, (n + (n >> 2)) % 4, villaPaint[(n * 5 + 1) % villaPaint.length]),
      );
      n++;
    }

  // Cypress Observatory closes the western boulevard on a terraced podium.
  k.at(-216, 0.02, 0, Math.PI / 2, () => {
    k.floor("paving", "#e6cdbc", 0, 0.05, 6.5, 6, 11);
    for (let i = 0; i < 3; i++)
      k.box("plaster", i % 2 ? "#e4cfbf" : "#f3dfcc", 0, i * 0.6, -2.5, 20 - i * 2.4, 0.6, 15 - i * 2.2);
    for (let i = 0; i < 6; i++) k.box("paving", "#f0ddcf", 0, i * 0.3, 6.6 - i * 0.45, 5, 0.3, 0.6, "d");
    k.drum("plaster", "#fff0dc", 0, 1.8, -2.5, 5, 5.4, 28);
    for (let i = 0; i < 14; i++) {
      const a = (i * Math.PI) / 7;
      k.at(Math.sin(a) * 5, 1.8, -2.5 + Math.cos(a) * 5, a, () => {
        k.box("plaster", "#f3cda8", 0, 0, 0.12, 0.5, 5.4, 0.5, "bd");
        k.at(1.13, 0, -0.1, 0.22, () => k.window("deco", true, site.rng, 0, 1, 0.16, 1.1, 3.2));
      });
    }
    k.lathe(
      "plaster",
      "#f3cda8",
      0,
      7.2,
      -2.5,
      [
        [5.7, 0],
        [5.7, 0.7],
        [5, 0.7],
      ],
      28,
    );
    k.dome("metal", "#4fa890", 0, 7.9, -2.5, 5, 5, 28);
    k.beam("plaster", INK, [0, 9.5, 1.6], [0, 13.2, -2.2], 1.1);
    k.beam("metal", "#e8dfd0", [0, 11, 0.4], [0, 14.6, 4.6], 0.8);
    k.shop("doors", 0, 1.85, 2.74, 2.6, 3);
    k.box("plaster", INK, 0, 5, 2.8, 8, 1.1, 0.3);
    k.fit("OBSERVATORY", 0, 5.04, 2.97, 7.4, 1, "#ffdc97");
    site.solid(-8, 8, -9.5, 4.5, 12.5);
    for (const x of [-9.6, 9.6]) for (const z of [8, 1, -7]) site.tree("pine", x, z);
  });
}

// ---------------------------------------------------------------------------
// Parks and waterfront

function bench(site: Site, x: number, z: number, yaw: number) {
  const { k } = site;
  k.at(x, 0.1, z, yaw, () => {
    k.box("plaster", "#b1705a", 0, 0.42, 0, 2.4, 0.1, 0.62);
    k.box("plaster", "#b1705a", 0, 0.6, -0.3, 2.4, 0.5, 0.09);
    for (const s of [-1, 1]) k.box("metal", INK, s * 0.95, 0, 0, 0.12, 0.45, 0.6, "t");
  });
}
function bed(site: Site, x: number, z: number, w: number, d: number, yaw = 0) {
  const { k, rng } = site;
  k.at(x, 0.02, z, yaw, () => {
    k.box("plaster", "#f1d6bd", 0, 0, 0, w, 0.32, d, "d");
    k.box("foliage", "#3a7f58", 0, 0.3, 0, w - 0.4, 0.12, d - 0.4, "d");
    for (let px = -w / 2 + 0.6; px < w / 2 - 0.3; px += 0.8)
      for (let pz = -d / 2 + 0.6; pz < d / 2 - 0.3; pz += 0.8)
        k.bush(
          ["#f26f92", "#ffc36b", "#fff0da", "#b780cf"][Math.floor(rng() * 4)],
          px,
          0.52,
          pz,
          0.36,
          0.28 + rng() * 0.14,
        );
  });
}
function ring(site: Site, color: string, inner: number, outer: number) {
  const { k } = site,
    n = 28;
  for (let i = 0; i < n; i++) {
    const a = (i * Math.PI * 2) / n,
      b = ((i + 1) * Math.PI * 2) / n;
    const p = (t: number, r: number): [number, number, number] => [Math.sin(t) * r, 0.075, Math.cos(t) * r];
    k.poly(
      "paving",
      color,
      inner
        ? [p(a, inner), p(a, outer), p(b, outer), p(b, inner)]
        : [[0, 0.075, 0], p(a, outer), p(b, outer)],
    );
  }
}

const parkPlan: Record<
  string,
  "bandshell" | "fountain" | "lagoon" | "roses" | "glasshouse" | "grove" | "alley"
> = {
  "-4,2": "grove",
  "-3,2": "fountain",
  "-4,4": "lagoon",
  "-3,4": "roses",
  "-2,4": "grove",
  "-1,3": "alley",
  "-1,4": "bandshell",
  "1,3": "alley",
  "1,4": "fountain",
  "3,2": "roses",
  "4,2": "grove",
  "3,3": "glasshouse",
  "4,3": "lagoon",
  "3,4": "grove",
  "4,4": "roses",
};
export function buildParks(site: Site) {
  const { k, rng } = site;
  for (const [key, plan] of Object.entries(parkPlan)) {
    const [gx, gz] = key.split(",").map(Number);
    if (block(gx, gz) !== "G") continue;
    k.at(gx * 24, 0, gz * 24, 0, () => {
      // Every tile meets its neighbors at the midpoint, so paths always connect.
      const path = "#eec9a9";
      const hub = {
        bandshell: 0,
        fountain: 6.2,
        lagoon: 8.4,
        roses: 4,
        glasshouse: 9.4,
        grove: 3.4,
        alley: 0,
      }[plan];
      for (const s of [-1, 1]) {
        k.floor("paving", path, 0, 0.07, s * (6 + hub / 2), 2.8, 12 - hub);
        if (plan !== "bandshell" || s > 0)
          k.floor("paving", path, s * (6 + hub / 2), 0.066, 0, 12 - hub, 2.8);
      }
      if (hub) ring(site, path, plan === "lagoon" ? 6.6 : 0, hub + 0.1);
      if (plan === "fountain") {
        fountain(site, 0, 0, 3.4);
        for (let i = 0; i < 4; i++) {
          const a = Math.PI / 4 + (i * Math.PI) / 2;
          bench(site, Math.sin(a) * 5.6, Math.cos(a) * 5.6, a + Math.PI);
          bed(site, Math.sin(a) * 9.4, Math.cos(a) * 9.4, 5, 2.4, a);
        }
      } else if (plan === "lagoon") {
        k.lathe(
          "plaster",
          "#e6cbb2",
          0,
          0,
          0,
          [
            [6.7, 0],
            [6.6, 0.22],
            [6.1, 0.22],
            [6.1, 0.1],
          ],
          32,
        );
        k.drum("water", "#2fa9a9", 0, 0, 0, 6.15, 0.13, 32);
        // A small arched footbridge crosses the water.
        for (let i = -6; i < 6; i++) {
          const y = (x: number) => 0.2 + 1.3 * Math.cos((x * Math.PI) / 14);
          k.beam(
            "plaster",
            "#c66a57",
            [i * 1.1, y(i * 1.1), 0.9],
            [(i + 1) * 1.1, y((i + 1) * 1.1), 0.9],
            0.18,
          );
          k.beam(
            "plaster",
            "#c66a57",
            [i * 1.1, y(i * 1.1), -0.9],
            [(i + 1) * 1.1, y((i + 1) * 1.1), -0.9],
            0.18,
          );
          k.poly("plaster", "#e8b28f", [
            [i * 1.1, y(i * 1.1), 0.9],
            [(i + 1) * 1.1, y((i + 1) * 1.1), 0.9],
            [(i + 1) * 1.1, y((i + 1) * 1.1), -0.9],
            [i * 1.1, y(i * 1.1), -0.9],
          ]);
          for (const s of [-1, 1]) {
            k.box("plaster", CREAM, i * 1.1, y(i * 1.1), s * 0.9, 0.1, 0.9, 0.1);
            k.beam(
              "plaster",
              CREAM,
              [i * 1.1, y(i * 1.1) + 0.9, s * 0.9],
              [(i + 1) * 1.1, y((i + 1) * 1.1) + 0.9, s * 0.9],
              0.1,
            );
          }
        }
        for (let i = 0; i < 12; i++) {
          const a = i * 2.4,
            r = 2.4 + (i % 4);
          if (Math.abs(Math.cos(a) * r) > 1.5)
            k.drum(
              "foliage",
              i % 3 ? "#4d9a5d" : "#f2a0b5",
              Math.sin(a) * r,
              0.13,
              Math.cos(a) * r,
              0.42,
              0.04,
              7,
            );
        }
      } else if (plan === "roses") {
        for (const i of [-1, 1])
          for (const j of [-1, 1]) {
            bed(site, i * 6.6, j * 6.6, 6.4, 2);
            bed(site, i * 6.6, j * 3.4, 6.4, 1.6);
          }
        for (const a of [0, 1, 2, 3])
          k.at(0, 0, 0, (a * Math.PI) / 2, () => {
            k.arch("#fff3e0", 0, 0, 3.6, 3.4, 3.7, 2.4, 2.1, 0.4);
            for (let i = 0; i < 9; i++)
              k.bush(
                i % 3 ? "#4a9060" : "#f06f94",
                -1.6 + i * 0.4,
                3.65 + 0.2 * Math.sin(i * 2),
                3.4,
                0.42,
                0.34,
              );
          });
        k.lathe(
          "plaster",
          "#fff3e0",
          0,
          0.1,
          0,
          [
            [0.9, 0],
            [0.35, 0.5],
            [0.3, 1.2],
            [0.8, 1.6],
            [0, 1.6],
          ],
          10,
        );
        k.bush("#f06f94", 0, 1.9, 0, 0.65, 0.4);
      } else if (plan === "glasshouse") {
        // Conservatory: a pale iron frame over planted beds.
        k.drum("plaster", "#e6cbb2", 0, 0, 0, 8.2, 0.7, 24);
        for (let i = 0; i < 24; i++) {
          const a = (i * Math.PI) / 12;
          k.at(Math.sin(a) * 8, 0.7, Math.cos(a) * 8, a, () => {
            k.window("pane", false, rng, 0, 0, 0, 2.1, 4, "#c9f4dc");
            k.bush("#3f9462", 0, 1 + (i % 3) * 0.4, 0.03, 0.7, 0.9, 0.06);
            k.box("metal", CREAM, 1.05, 0, 0.06, 0.2, 4, 0.2);
          });
        }
        k.lathe(
          "metal",
          CREAM,
          0,
          4.7,
          0,
          [
            [8.3, 0],
            [8.3, 0.35],
            [8, 0.35],
          ],
          24,
        );
        k.dome("metal", "#a9dcd0", 0, 5, 0, 8, 5.4, 24);
        for (let i = 0; i < 12; i++) {
          const a = (i * Math.PI) / 6;
          for (let j = 0; j < 5; j++) {
            const p = (t: number): [number, number, number] => [
              Math.sin(a) * Math.cos(t) * 8.06,
              5 + Math.sin(t) * 5.46,
              Math.cos(a) * Math.cos(t) * 8.06,
            ];
            k.beam("plaster", CREAM, p(j * 0.3), p((j + 1) * 0.3), 0.18);
          }
        }
        k.drum("metal", CREAM, 0, 10.3, 0, 1.2, 1, 10);
        k.lathe(
          "metal",
          "#4fa890",
          0,
          11.3,
          0,
          [
            [1.5, 0],
            [0.1, 1.2],
            [0.04, 3],
          ],
          10,
        );
        for (const s of [-1, 1])
          k.at(0, 0, 0, s > 0 ? 0 : Math.PI, () => {
            k.arch(CREAM, 0, 0, 9, 4.4, 4.8, 2.8, 2.5, 1.2);
            k.shop("doors", 0, 0.1, 8.3, 2.8, 3);
            k.fit("PALM HOUSE", 0, 4, 9.04, 4, 0.7, "#2f7d73");
          });
        site.solid(-8, 8, -8, 8, 10);
      } else if (plan === "bandshell") {
        // The shell opens west; its curved back greets traffic on Central Avenue.
        k.at(5.5, 0, 0, -Math.PI / 2, () => {
          k.lathe(
            "paving",
            "#f0cdb0",
            0,
            0,
            0,
            [
              [6.4, 0],
              [6.4, 0.9],
              [0, 0.9],
            ],
            24,
          );
          const tone = ["#fff0d8", "#f7a98f", "#ea7477", "#88c9bd", "#3f8f96"];
          for (let i = 0; i < 5; i++) {
            const r = 6.2 - i * 0.6,
              z = 1 - i * 0.85;
            for (let j = 0; j < 12; j++) {
              const a = (j * Math.PI) / 12,
                b = ((j + 1) * Math.PI) / 12;
              const at = (t: number, q: number, depth: number): [number, number, number] => [
                -Math.cos(t) * q,
                0.9 + Math.sin(t) * q * 1.05,
                depth,
              ];
              k.poly("plaster", tone[i], [at(a, r - 0.6, z), at(b, r - 0.6, z), at(b, r, z), at(a, r, z)]);
              k.poly("plaster", tone[i], [
                at(a, r - 0.6, z - 0.9),
                at(b, r - 0.6, z - 0.9),
                at(b, r - 0.6, z),
                at(a, r - 0.6, z),
              ]);
              k.poly("plaster", i % 2 ? "#f7d8bf" : "#fff0d8", [
                at(a, r, z),
                at(b, r, z),
                at(b, r - 0.6, z - 0.85),
                at(a, r - 0.6, z - 0.85),
              ]);
              if (i === 0 && j % 2) k.box("glow", "#ffe2a0", ...at(a, r - 0.3, z + 0.04), 0.22, 0.22, 0.1);
            }
          }
          k.poly(
            "plaster",
            "#2f7480",
            Array.from({ length: 13 }, (_, i): [number, number, number] => [
              Math.cos((i * Math.PI) / 12) * 3.2,
              0.9 + Math.sin((i * Math.PI) / 12) * 3.4,
              -3.2,
            ]),
          );
          k.at(0, 0, -3.3, Math.PI, () => {
            k.poly(
              "plaster",
              "#f7a98f",
              Array.from({ length: 13 }, (_, i): [number, number, number] => [
                Math.cos((i * Math.PI) / 12) * 3.3,
                0.9 + Math.sin((i * Math.PI) / 12) * 3.5,
                0,
              ]),
            );
            k.box("plaster", INK, 0, 1.2, 0.2, 6, 1.3, 0.3);
            k.fit("PALM PARK", 0, 1.3, 0.37, 5.4, 1.1, "#ffd98c");
          });
        });
        for (let r = 0; r < 3; r++)
          for (const i of [-2, 0, 2]) bench(site, -3.6 - r * 2.1, i * 1.5, Math.PI / 2);
        for (const z of [-9, 9]) bed(site, 3, z, 9, 2);
      } else if (plan === "alley") {
        // Reflecting canal parallel to the avenue.
        k.box("plaster", "#f1d6bd", 0, 0, 0, 5, 0.26, 21, "d");
        k.floor("water", "#36b3b2", 0, 0.28, 0, 4.2, 20.2);
        for (const s of [-1, 1]) {
          k.floor("paving", path, s * 4.4, 0.08, 0, 2.6, 24);
          for (const z of [-7, 0, 7]) bench(site, s * 6.4, z, (-s * Math.PI) / 2);
          for (const z of [-8.5, -3.5, 3.5, 8.5]) bed(site, s * 9.4, z, 2.4, 2.6);
        }
        for (const z of [-8, -4, 0, 4, 8])
          for (const s of [-1, 1]) k.beam("water", "#d8fffb", [s * 1.9, 0.3, z], [s * 0.5, 1.5, z], 0.1);
      } else {
        for (let i = 0; i < 4; i++) {
          const a = Math.PI / 4 + (i * Math.PI) / 2;
          bench(site, Math.sin(a) * 4.6, Math.cos(a) * 4.6, a + Math.PI);
        }
        k.drum("plaster", "#f1d6bd", 0, 0, 0, 1.8, 0.5, 14);
        for (let i = 0; i < 7; i++)
          k.bush(i % 2 ? "#f2809b" : "#4f9560", Math.sin(i) * 1.1, 0.7, Math.cos(i) * 1.1, 0.5, 0.45);
      }
      // Low hedges mark street edges without sealing the park off.
      for (const [dx, dz, yaw] of [
        [0, 1, 0],
        [0, -1, Math.PI],
        [1, 0, Math.PI / 2],
        [-1, 0, -Math.PI / 2],
      ] as const) {
        if (!street(gx + dx, gz + dz)) continue;
        k.at(dx * 11.3, 0, dz * 11.3, yaw, () => {
          for (const s of [-1, 1]) {
            k.box("foliage", "#39805a", s * 6.6, 0, 0, 9, 0.85, 0.8, "d");
            k.box("plaster", "#f3d8bd", s * 1.9, 0, 0, 0.7, 1.4, 0.7, "d");
            k.drum("glow", "#ffe0a0", s * 1.9, 1.4, 0, 0.22, 0.36, 8);
          }
        });
      }
      const trees = plan === "grove" ? 7 : plan === "glasshouse" || plan === "alley" ? 0 : 2;
      for (let i = 0; i < trees; i++) {
        const a = Math.PI / 4 + (i * Math.PI) / 2 + (i > 3 ? 0.35 : 0),
          r = i > 3 ? 7.4 : 11.4;
        site.tree(i % 3 ? "canopy" : "oak", Math.sin(a) * r, Math.cos(a) * r);
      }
      if (plan === "fountain" || plan === "grove")
        for (const s of [-1, 1]) site.tree("palm", s * 8.6, -s * 5.2);
      if (plan === "alley")
        for (const s of [-1, 1]) for (const z of [-6, 0.5, 6]) site.tree("palm", s * 9.2, z);
    });
  }
}

const candy = ["#e2534f", "#2f9f9b", "#f0a545", "#4b7dba", "#d9638f"];
export function buildWaterfront(site: Site) {
  const { k, rng } = site;
  const beach = city.findIndex((r) => r.includes("S")) - WORLD_CONFIG.gridHalf;
  for (let gx = -9; gx <= 9; gx++) {
    const x = gx * 24,
      z = beach * 24;
    if (block(gx, beach) !== "S") continue;
    k.box("plaster", "#f8d19c", x, -0.58, z, 24, 0.6, 24);
    // Rippled wet sand keeps the surf edge from ending in a straight line.
    for (let i = 0; i < 6; i++)
      k.bush("#e9b987", x - 10 + i * 4, -0.5, z + 11.6 + (i % 2) * 0.7, 3.1, 0.5, 2.4);
    k.floor("mosaic", "#fff0dc", x, 0.262, z - 8.6, 24, 6.8);
    k.box("plaster", "#f3dcc4", x, -0.1, z - 5.1, 24, 0.75, 0.5);
    for (let i = 0; i < 4; i++) k.box("plaster", CREAM, x - 9 + i * 6, 0.6, z - 5.1, 0.8, 0.35, 0.8);
    const color = candy[(gx + 9) % candy.length];
    if (gx % 3 === 0) {
      // Lifeguard towers: stilted deco huts, each a different candy color.
      k.at(x, 0.02, z + 3, 0, () => {
        for (const i of [-1, 1])
          for (const j of [-1, 1])
            k.beam("plaster", CREAM, [i * 2, 0, j * 1.8], [i * 1.6, 2.2, j * 1.5], 0.24);
        k.box("plaster", CREAM, 0, 2.2, 0, 5.4, 0.25, 4.8);
        k.box("plaster", color, 0, 2.45, -0.4, 3.6, 2.5, 3);
        k.box("plaster", CREAM, 0, 4.95, -0.2, 5, 0.3, 4.4);
        k.box("plaster", color, 0, 5.25, -0.2, 3, 0.45, 2.6);
        for (const e of [-1, 1])
          k.at(0, 0, -0.4, e > 0 ? 0 : Math.PI, () => {
            k.window("pane", true, rng, 0, 3.3, 1.53, 2.4, 1.2);
            k.box("plaster", CREAM, 0, 2.55, 1.54, 3.4, 0.16, 0.08);
          });
        for (const e of [-1, 1]) k.box("plaster", color, e * 2.6, 3.1, 0, 0.1, 0.12, 4.8);
        k.beam("plaster", CREAM, [0, 0.1, -5], [0, 2.4, -2.3], 0.9);
        k.drum("metal", INK, 1.4, 5.7, -0.4, 0.05, 2.2, 6);
        k.box("plaster", "#f0a545", 1.95, 7.1, -0.4, 1.1, 0.7, 0.05);
      });
    } else {
      for (let i = -1; i <= 1; i++) {
        const px = x + i * 7,
          pz = z + 1.6 + (i & 1) * 2.6,
          paint = candy[(gx + i + 11) % candy.length];
        k.at(px, 0.02, pz, rng() * 0.4 - 0.2, () => {
          k.drum("metal", CREAM, 0, 0, 0, 0.06, 2.6, 6);
          for (let n = 0; n < 8; n++)
            k.lathe(
              "plaster",
              n % 2 ? paint : CREAM,
              0,
              2.2,
              0,
              [
                [1.9, 0],
                [0.05, 0.75],
              ],
              1,
              (n * Math.PI) / 4,
              Math.PI / 4,
            );
          for (const e of [-1, 1]) {
            k.box("plaster", CREAM, e * 1.3, 0.28, 0.3, 0.75, 0.12, 2);
            k.beam("plaster", paint, [e * 1.3, 0.34, -0.7], [e * 1.3, 1, -1.3], 0.5);
          }
        });
      }
      if (gx % 3 === 1 || gx % 3 === -2)
        for (let i = 0; i < 4; i++)
          k.at(x - 5 + i * 3.1, 0.02, z - 3.1, Math.PI, () => {
            const paint = candy[(i + gx + 9) % 5];
            k.box("plaster", CREAM, 0, 0, 0, 2.2, 2.3, 1.8, "d");
            for (const t of [-0.75, 0, 0.75]) k.box("plaster", paint, t, 0, 0.92, 0.36, 2.3, 0.04, "b");
            k.hip("plaster", paint, 0, 2.3, 0, 2.7, 2.3, 0.9);
          });
    }
  }

  // Sunset Pier deck, portal and concession rows. The wheel itself is animated.
  for (let gz = beach; gz < beach + 3; gz++)
    for (const gx of [0, 1]) k.box("plaster", "#a76d5d", gx * 24, -0.58, gz * 24, 24, 0.6, 24);
  for (let z = 133; z < 203; z += 2)
    k.box("plaster", z % 4 === 1 ? "#c58a70" : "#b87b66", 12, 0.02, z, 47.6, 0.07, 1.86);
  for (const s of [-1, 1]) {
    for (let z = 140; z < 203; z += 4) {
      k.box("plaster", CREAM, 12 + s * 23.6, 0, z, 0.22, 1.2, 0.22);
      k.drum("plaster", "#6d4a4c", 12 + s * 23, -3, z, 0.4, 2.6, 7);
    }
    k.box("plaster", CREAM, 12 + s * 23.6, 1.15, 171, 0.3, 0.14, 63);
    for (let i = 0; i < 3; i++) {
      const paint = candy[i + (s > 0 ? 2 : 0)],
        wares = [
          ["SODA", "diner"],
          ["TAFFY", "bakery"],
          ["PRIZES", "records"],
          ["TACOS", "bar"],
          ["KITES", "surf"],
        ] as const;
      const [name, kind] = wares[i + (s > 0 ? 2 : 0)];
      k.at(12 + s * 19.4, 0.08, 145 + i * 7.2, (-s * Math.PI) / 2, () => {
        k.box("plaster", CREAM, 0, 0, 0, 5.2, 3.4, 3.6, "d");
        k.box("plaster", paint, 0, 0.02, 1.84, 5.2, 1, 0.1, "b");
        k.shop(kind, 0, 1.05, 1.84, 4.6, 1.7);
        k.box("plaster", INK, 0, 2.9, 1.95, 5.2, 0.8, 0.2);
        k.fit(name, 0, 2.94, 2.07, 4.6, 0.72, "#ffe09b");
        for (let n = 0; n < 8; n++)
          k.sweep(
            "plaster",
            n % 2 ? paint : CREAM,
            [
              [1.9, 2.8],
              [1.9, 2.88],
              [3.1, 2.5],
              [3.1, 2.42],
            ],
            -2.6 + n * 0.65,
            -1.95 + n * 0.65,
          );
        k.hip("plaster", paint, 0, 3.7, 0, 5.8, 4.2, 1.4);
      });
    }
  }
  k.at(12, 0.06, 135.4, Math.PI, () => {
    for (const s of [-1, 1]) {
      [
        [4, 8, "#f7a98f"],
        [3.1, 10, CREAM],
        [2.2, 12, "#f7a98f"],
      ].forEach(([w, h, color]) =>
        k.box("plaster", color as string, s * 14.6, 0, 0, w as number, h as number, (w as number) * 0.7, "d"),
      );
      for (const i of [-1, 0, 1])
        k.box("glow", "#ff5c8f", s * 14.6 + i * 0.6, 2.4, 1.45, 0.12, 5 - Math.abs(i), 0.08);
      k.drum("glow", "#ffe2a0", s * 14.6, 12, 0, 0.9, 1.3, 12);
      k.dome("metal", "#2f9f9b", s * 14.6, 13.3, 0, 1.2, 1.1, 12);
    }
    k.box("plaster", INK, 0, 6.5, 0, 25.4, 3.2, 0.9);
    k.box("plaster", "#e2534f", 0, 9.7, 0, 18, 0.8, 0.8);
    k.box("plaster", CREAM, 0, 10.5, 0, 9, 0.8, 0.7);
    for (const e of [0, Math.PI])
      k.at(0, 0, 0, e, () => {
        k.fit("SUNSET PIER", 0, 6.7, 0.5, 23, 2.7, "#ffe6a2");
        for (const y of [6.45, 9.58])
          for (let i = -20; i <= 20; i++)
            k.box("glow", i % 2 ? "#ffd36e" : "#ff7d9f", i * 0.62, y, 0.5, 0.24, 0.18, 0.12, "b");
      });
  });
}

// ---------------------------------------------------------------------------
// Skyport and causeways

export function buildSkyport(site: Site) {
  const { k, rng } = site;
  // Airside concrete, stand lead-ins and a striped service boundary behind the terminals.
  for (const side of [-1, 1]) {
    k.floor("paving", "#a49f95", side * 84, 0.018, -202, 96, 48);
    k.floor("plaster", CREAM, side * 84, 0.032, -178, 96, 0.22);
    for (let x = 38; x < 132; x += 4) k.floor("plaster", "#e7b842", side * x, 0.036, -179, 2, 0.18);
    // Enclose the public turning heads without a street through the stands.
    for (let x = 102; x <= 132; x += 3) {
      k.box("metal", INK, side * x, 0, -156.5, 0.12, 1.8, 0.12);
      if (x < 132)
        for (const y of [0.45, 1.68]) k.box("metal", "#bbc3bd", side * (x + 1.5), y, -156.5, 3, 0.09, 0.09);
    }
  }
  // Hold bars mark the single service entrance off the terminal boulevard.
  for (const z of [-157, -157.48]) k.floor("plaster", "#ffca44", 0, 0.205, z, 17, 0.22);
  for (const side of [-1, 1]) {
    for (let x = 13; x <= 35; x += 2) {
      k.box("plaster", x % 4 === 1 ? CREAM : "#ca482e", side * x, 0.25, -155.6, 2, 0.72, 0.55);
    }
    k.box("metal", INK, side * 10, 0, -155, 0.17, 2.9, 0.17);
    k.box("plaster", "#b92f26", side * 10, 1.7, -155, 3, 1.3, 0.15);
    k.fit("RUNWAY", side * 10, 2.06, -154.91, 2.72, 0.58, CREAM);
  }
  // Taxiway centerlines lead to each hangar. Keep fittings flush with the apron.
  for (const side of [-1, 1]) {
    k.floor("plaster", "#edb943", side * 82, 0.037, -196, 92, 0.17);
    for (const lane of [72, 96, 120]) {
      k.floor("plaster", "#edb943", side * lane, 0.04, -201, 0.17, 10);
      k.floor("plaster", CREAM, side * lane, 0.045, -203, 7, 0.23);
      for (const offset of [-8, 8]) k.floor("plaster", CREAM, side * lane + offset, 0.041, -202, 0.11, 11);
    }
    for (let z = -224; z < -156; z += 4) {
      k.drum("metal", INK, side * 34, 0, z, 0.23, 0.22, 8);
      k.drum("glow", "#a6dbff", side * 34, 0.22, z, 0.145, 0.13, 8);
    }
    for (const x of [47, 101]) {
      for (let i = 0; i < 6; i++) k.floor("plaster", CREAM, side * x, 0.035, -179 - i * 2.65, 5.3, 0.11);
      k.floor("plaster", CREAM, side * (x + 2.65), 0.035, -185.62, 0.11, 13.35);
    }
    // Service compounds beyond the outer taxiways.
    for (const z of [-212, -198, -184]) {
      const x = side * 143;
      k.drum("plaster", "#898580", x, 0, z, 5.65, 0.53, 24);
      k.drum("metal", "#dfded2", x, 0.53, z, 5, 5.8, 24);
      k.drum("metal", "#be5634", x, 4.65, z, 5.04, 0.58, 24);
      k.dome("metal", "#d1d1c7", x, 6.33, z, 5, 0.76, 24);
      k.drum("metal", INK, x, 7.05, z, 0.44, 0.37, 10);
      for (const h of [-0.48, 0.48]) k.box("metal", INK, x + h, 0, z + 5.06, 0.075, 6.74, 0.12);
      for (let h = 0.3; h < 6.6; h += 0.41) k.box("metal", "#595858", x, h, z + 5.08, 1, 0.063, 0.12);
      site.solid(x - 5, x + 5, z - 5, z + 5, 7.1);
    }
    k.beam("metal", "#9b9e95", [side * 149, 0.7, -212], [side * 149, 0.7, -168], 0.55);
    for (let z = -212; z <= -168; z += 4) k.box("plaster", "#83837d", side * 149, 0, z, 0.92, 0.55, 0.54);
  }
  const look: Look = { wall: "#f6e6d4", trim: "#ffffff", accent: "#3f7ea3", neon: "#63e6ff" };
  const hall = (name: string, w: number) => {
    const d = 16,
      h = 8;
    for (let i = 0; i < w / 3; i++) {
      const x = -w / 2 + 1.5 + i * 3;
      k.shop(i % 5 === 2 ? "doors" : i % 2 ? "lobby" : "bank", x, 0.2, 8, 3, 4);
      k.window("pane", rng() < 0.6, rng, x, 4.2, 8, 3, 3.6, "#d6f3ff");
      k.beam("plaster", CREAM, [x + 1.5, 0, 8.5], [x + 1.5, 7.4, 11.2], 0.34);
    }
    for (const s of [-1, 1])
      k.at((s * w) / 2, 0, 0, (s * Math.PI) / 2, () => {
        k.panel("plaster", look.wall, 0, 0, 0, d, h);
        k.box("plaster", look.accent, 0, h - 1.2, 0.05, d, 0.5, 0.1, "b");
      });
    k.at(0, 0, -8, Math.PI, () => {
      k.panel("plaster", look.wall, 0, 0, 0, w, h);
      for (let x = -w / 2 + 4; x < w / 2 - 2; x += 6) k.window("pane", true, rng, x, 1.6, 0.05, 4.6, 4.4);
    });
    // The wing roof lifts toward arriving cabs and shelters the entire curb.
    k.sweep(
      "plaster",
      "#ffffff",
      [
        [11.8, 8.9],
        [11.8, 9.4],
        [0, 8.9],
        [0, 8],
      ],
      -w / 2 - 1.6,
      w / 2 + 1.6,
    );
    k.sweep(
      "plaster",
      "#ffffff",
      [
        [0, 8],
        [0, 8.9],
        [-9.4, 10.6],
        [-9.4, 10.1],
      ],
      -w / 2 - 1.6,
      w / 2 + 1.6,
    );
    k.box("plaster", look.wall, 0, h, -4, w, 1.2, 8);
    k.box("glow", "#63e6ff", 0, 8.88, 11.84, w + 3, 0.12, 0.08);
    k.text(name, 0, 9.5, 10.8, 2.6, "#fff1c9");
    for (const i of [-1, 0, 1])
      k.box("metal", INK, (i * k.measure(name, 2.6)) / 2.2, 9.2, 10.7, 0.12, 0.7, 0.12);
  };
  k.floor("paving", "#d8ccca", 72, 0.07, -163, 46, 13);
  k.at(72, 0.06, -168, 0, () => {
    hall("SKYPORT", 43);
    site.solid(-21.5, 21.5, -8, 8, 9);
  });
  k.floor("paving", "#d8ccca", -83, 0.07, -163, 20, 13);
  k.at(-85, 0.06, -168, 0, () => {
    hall("ARRIVALS", 15);
    site.solid(-7.5, 7.5, -8, 8, 9);
  });
  k.at(-60, 0.06, -168, 0, () => {
    k.lathe(
      "plaster",
      look.wall,
      0,
      0,
      0,
      [
        [4.6, 0],
        [2.6, 4],
        [2.1, 19],
        [4.6, 22],
      ],
      16,
    );
    for (let i = 0; i < 12; i++)
      k.at(Math.sin((i * Math.PI) / 6) * 4.9, 0, Math.cos((i * Math.PI) / 6) * 4.9, (i * Math.PI) / 6, () =>
        k.window("pane", i % 3 === 0, rng, 0, 22, 0, 2.7, 2.6, "#c2f2f4"),
      );
    k.drum("plaster", "#ffffff", 0, 24.6, 0, 5.8, 0.6, 20);
    k.drum("plaster", look.accent, 0, 25.2, 0, 3.2, 0.9, 16);
    for (const y of [8, 12, 16])
      k.lathe(
        "plaster",
        look.accent,
        0,
        y,
        0,
        [
          [2.62, 0],
          [2.6, 0.6],
        ],
        16,
      );
    k.drum("metal", INK, 0, 26.1, 0, 0.1, 4.2, 6);
    k.drum("glow", "#ff3058", 0, 30.3, 0, 0.3, 0.5, 8);
    site.solid(-5, 5, -5, 5, 25);
  });
  for (const gx of [-5, -4, -3, 3, 4, 5]) {
    k.at(gx * 24, 0.03, -216, 0, () => {
      const steps = 10,
        r = 9.5;
      for (let i = 0; i < steps; i++) {
        const p = (n: number): [number, number] => [
          -Math.cos((n * Math.PI) / steps) * r,
          3 + Math.sin((n * Math.PI) / steps) * 4.6,
        ];
        const [a, b] = p(i),
          [c, d] = p(i + 1);
        k.poly("metal", i % 2 ? "#cfd3de" : "#bfc5d4", [
          [a, b, 7],
          [c, d, 7],
          [c, d, -7],
          [a, b, -7],
        ]);
        k.poly("plaster", look.wall, [
          [0, 3, 7],
          [c, d, 7],
          [a, b, 7],
        ]);
        k.poly("plaster", look.wall, [
          [0, 3, -7],
          [a, b, -7],
          [c, d, -7],
        ]);
      }
      k.box("plaster", look.wall, 0, 0, -6.9, 19, 3, 0.2);
      for (const s of [-1, 1]) {
        k.box("plaster", look.wall, s * 8.6, 0, 7, 1.8, 3, 0.2);
        k.box("glow", "#ffd587", s * 8.5, 2.6, 7.15, 0.46, 0.23, 0.18);
      }
      for (const s of [-1, 1]) k.box("plaster", look.wall, s * 9.3, 0, 0, 0.5, 3, 14, "d");
      k.box("metal", "#59647c", 0, 0, 7.02, 15.5, 5.2, 0.16, "bd");
      for (let i = -3; i <= 3; i++) k.box("metal", "#7f8aa2", i * 2.2, 0, 7.14, 0.14, 5.2, 0.08, "bd");
      k.box("plaster", look.accent, 0, 5.2, 7.2, 5, 1.3, 0.2);
      k.text("HANGAR " + (Math.abs(gx) + (gx < 0 ? 0 : 3) - 2), 0, 5.35, 7.34, 1, "#fff1c9");
      site.solid(-9.5, 9.5, -7, 7, 7);
    });
  }
}

export function buildBridges(site: Site) {
  const { k } = site;
  // Close the gap between the land surface and the water at both banks,
  // including the back and sides of the airport island.
  const quay = (x: number, z: number, length: number, yaw: number) =>
    k.at(x, 0, z, yaw, () => {
      k.box("plaster", "#707570", 0, -1.8, 0, length, 1.84, 0.52);
      k.box("plaster", "#b5afa1", 0, 0.04, 0, length, 0.19, 0.65);
      for (let u = 4; u < length; u += 8) {
        k.box("metal", "#343f41", u - length / 2, -1, 0, 0.44, 1.23, 0.86);
        k.box("plaster", "#898b83", u - length / 2, 0.23, 0, 0.56, 0.12, 0.76);
      }
    });
  for (const s of [-1, 1]) {
    if (s > 0) quay(228, 12, 240, Math.PI / 2);
    else
      for (const [z, length] of [
        [-96, 24],
        [-12, 96],
        [96, 72],
      ])
        quay(-228, z, length, Math.PI / 2);
    quay(s * 156, airportOffset - 180, 96, Math.PI / 2);
    quay(s * 60, -108, 96, 0);
    quay(s * 60, airportOffset - 132, 96, 0);
    quay(s * 180, -108, 96, 0);
    quay(s * 144, airportOffset - 132, 24, 0);
  }
  quay(0, airportOffset - 228, 312, 0);

  const half = bridgeHalf,
    span = half * 0.6;
  const red = "#c63e21",
    shadow = "#832b1c",
    edge = "#f26b38";
  for (const gx of [-5, 0, 5])
    k.at(gx * 24, 0, bridgeCenter, 0, () => {
      const gate = gx === -5;
      const rail = gate ? red : gx === 0 ? "#475967" : "#427472";
      for (let z = -half + 12; z < half; z += 24) k.box("plaster", "#606264", 0, -1.1, z, 24, 1.1, 24);
      for (const side of [-1, 1]) {
        const x = side * 11.5;
        for (let z = -half + 12; z < half; z += 24) {
          k.box("plaster", "#b3aea4", x, -0.28, z, 0.54, 0.87, 24);
          for (const y of [0.84, 1.29]) k.box("metal", rail, x, y, z, 0.18, 0.12, 24);
          if (gate) k.box("metal", red, side * 12, -1.38, z, 0.29, 0.23, 24);
        }
        for (let z = -half; z <= half; z += 1.5) k.box("metal", rail, x, 0.58, z, 0.094, 0.72, 0.094);
        site.solid(x - 0.27, x + 0.27, -half, half, 1.42, 0);
        for (let z = -half + 6; z < half; z += 12) {
          k.box("metal", rail, x, 0.4, z, 0.19, 4.5, 0.19);
          k.beam("metal", rail, [x, 4.86, z], [side * 9, 5.55, z], 0.16);
          k.box("glow", "#ffe3aa", side * 9, 5.42, z, 0.95, 0.14, 0.35);
          if (!gate) k.box("plaster", "#918e85", x, -2, z, 1.2, 1.8, 2);
        }
        if (!gate) continue;
        // Deep stiffening truss visible from the water and the parallel causeways.

        for (let z = -half; z < half; z += 3)
          for (const sign of [-1, 1])
            k.beam("metal", red, [side * 12, -1.28, z + 1.5], [side * 12, 0, z + 1.5 + sign * 1.5], 0.14);
        for (const end of [-1, 1]) {
          const z = end * span;
          k.box("plaster", "#a79c8d", x, -5, z, 3.8, 7, 5.6);
          site.solid(x - 1.9, x + 1.9, z - 2.8, z + 2.8, 2, 0);
          // Stepped Art Deco shafts with fluted faces and projecting saddles.
          for (let tier = 0; tier < 5; tier++) {
            const y = 2 + tier * 7.2,
              w = 2.85 - tier * 0.29;
            k.box("metal", red, x, y, z, w, 7.2, w + 0.8);
            for (const face of [-1, 1]) {
              const front = z + face * (w / 2 + 0.41);
              k.box("metal", shadow, x, y, front, w * 0.63, 7.2, 0.08);
              for (const rib of [-1, 0, 1])
                k.box("metal", edge, x + rib * w * 0.36, y, front, 0.14, 7.2, 0.2);
            }
            k.box("metal", red, x, y + 7, z, w + 0.3, 0.24, w + 1);
          }
          k.box("metal", red, x, 38, z, 1.34, 1, 2);
          k.drum("glow", "#ff4021", x, 39, z, 0.24, 0.42, 8);
          site.solid(x - 1.43, x + 1.43, z - 1.83, z + 1.83, 39.4, 2);
          k.box("plaster", "#998e7d", x, 0.26, end * (half - 1), 1.8, 2.6, 2);
        }
        const cable = (z: number) => {
          const d = Math.abs(z);
          if (d <= span) return 5 + 33 * (d / span) ** 2;
          const t = (d - span) / (half - span);
          return 2.6 + 35.4 * (1 - t) * (1 - 0.28 * t);
        };
        for (let z = -half; z < half; z++) {
          k.beam("metal", red, [x, cable(z), z], [x, cable(z + 1), z + 1], 0.39);
          if (z % 3 || Math.abs(z) === span || z === -half) continue;
          k.beam("metal", red, [x, 1.3, z], [x, cable(z), z], 0.095);
          k.box("metal", shadow, x, cable(z) - 0.2, z, 0.48, 0.44, 0.28);
          k.drum("glow", "#ffda91", x, 1.41, z, 0.11, 0.15, 6);
        }
      }
      if (!gate) return;
      for (const end of [-1, 1]) {
        k.at(0, 0, end * (half - 2), end === 1 ? 0 : Math.PI, () => {
          for (const side of [-1, 1]) {
            k.box("metal", red, side * 11.4, 0.25, 0, 0.38, 6.8, 0.38);
            k.beam("metal", red, [side * 11.4, 5.4, 0], [side * 9.3, 7, 0], 0.22);
          }
          k.box("metal", red, 0, 6.89, 0, 23, 0.33, 0.4);
          k.box("metal", "#164945", 0, 6.54, 0.24, 13, 1.91, 0.16);
          k.fit("GOLDEN GATE", 0, 6.94, 0.34, 11.8, 1.1, CREAM);
          site.solid(-11.5, 11.5, -0.2, 0.33, 8.45, 6.54);
        });
      }
      for (const end of [-1, 1]) {
        const z = end * span;
        for (const y of [9, 16.2, 23.4, 30.6, 36.3]) {
          k.box("metal", red, 0, y, z, 22, 1.48, 1.65);
          k.box("metal", shadow, 0, y, z, 22, 0.2, 1.88);
          k.box("metal", edge, 0, y + 1.35, z, 22, 0.15, 1.91);
          for (let x = -10; x <= 10; x++) k.box("metal", red, x, y, z, 0.1, 1.4, 1.82);
          for (const side of [-1, 1])
            k.beam("metal", red, [side * 10.8, y - 1.75, z], [side * 8.4, y + 0.25, z], 0.74);
          site.solid(-11, 11, z - 0.95, z + 0.95, y + 1.5, y);
        }
        k.at(0, 0, z, end === 1 ? 0 : Math.PI, () => {
          k.box("metal", "#104c45", 0, 7.45, 0.91, 10, 1.65, 0.18);
          k.fit(end === 1 ? "SKYPORT" : "CYPRESS HILLS", 0, 7.73, 1.03, 9, 1.02, CREAM);
          site.solid(-5, 5, 0.81, 1.02, 9.1, 7.45);
        });
      }
    });
}

/** Pocket furniture near buildings, clear of the curb lane and walking line. */
export function dressSidewalks(site: Site, stops: readonly { walk: { x: number; z: number } }[]) {
  const { k, rng } = site;
  for (let gx = -8; gx <= 8; gx++)
    for (let gz = -4; gz <= 5; gz++) {
      if (!street(gx, gz) || block(gx, gz) === "=") continue;
      for (const [side, dx, dz] of [
        ["S", 0, 1],
        ["N", 0, -1],
        ["E", 1, 0],
        ["W", -1, 0],
      ] as const) {
        const kind = block(gx + dx, gz + dz);
        if (!"DOS".includes(kind) || street(gx + dx, gz + dz)) continue;
        // The road-facing front of a sidewalk looks back across the street.
        const x = gx * 24 + dx * 11.62,
          z = gz * 24 + dz * 11.62;
        if (stops.some(({ walk }) => Math.hypot(walk.x - x, walk.z - z) < 5)) continue;
        k.at(x, 0.26, z, yaws[side] + Math.PI, () => {
          const pick = Math.floor(rng() * 5),
            at = (rng() - 0.5) * 8;
          if (pick === 0) {
            k.box("plaster", "#b1705a", at, 0.42, 0, 2.2, 0.09, 0.5);
            k.box("plaster", "#b1705a", at, 0.6, -0.24, 2.2, 0.42, 0.08);
            for (const s of [-1, 1]) k.box("metal", INK, at + s * 0.9, 0, 0, 0.1, 0.42, 0.46, "t");
          } else if (pick === 1) {
            for (const [i, color] of ["#e2534f", "#3f79b5", "#eda842"].entries()) {
              k.box("metal", color, at + i * 0.56, 0.25, 0, 0.5, 0.82, 0.42);
              k.box("plaster", CREAM, at + i * 0.56, 0.62, 0.22, 0.36, 0.3, 0.02, "b");
            }
          } else if (pick === 2) {
            k.drum("metal", "#e2534f", at, 0, 0, 0.17, 0.72, 8);
            k.dome("metal", "#e2534f", at, 0.72, 0, 0.2, 0.18, 8);
            k.box("metal", "#e2534f", at, 0.42, 0, 0.56, 0.15, 0.15);
            k.drum("metal", "#2f6f71", at + 2, 0, 0, 0.3, 0.95, 10, 0.34);
          } else planter(k, at, 0, 2.2, rng, kind === "O" ? "#c9714f" : "#f3dcc4");
        });
      }
    }
}
