import type { Site } from "./buildings";
import { CREAM, INK } from "./buildings";
import type { Masonry } from "./masonry";
import { gardenStreet, airportOffset, block, roadLink, street } from "./city";
import { seededRng } from "./math";

const white = "#f1eee3",
  blue = "#246083",
  dark = "#273740",
  steel = "#97a3a3";
export function hull(k: Masonry, length: number, width: number, height: number, color: string) {
  const shape = [
    [-0.5, 0.39],
    [-0.24, 0.5],
    [0.24, 0.46],
    [0.44, 0.22],
    [0.5, 0.01],
  ];
  for (let i = 1; i < shape.length; i++) {
    const [a, w] = shape[i - 1],
      [b, v] = shape[i];
    for (const s of [-1, 1]) {
      const l = s * w * width,
        r = s * v * width;
      const points: [number, number, number][] = [
        [l * 0.7, -0.4, a * length],
        [l, height, a * length],
        [r, height, b * length],
        [r * 0.7, -0.4, b * length],
      ];
      k.poly("metal", color, s === 1 ? points : points.reverse());
      k.beam("plaster", white, [l, height, a * length], [r, height, b * length], 0.1);
    }
    k.poly("plaster", "#cbb596", [
      [-w * width, height, a * length],
      [-v * width, height, b * length],
      [v * width, height, b * length],
      [w * width, height, a * length],
    ]);
  }
  k.box("metal", color, 0, -0.4, -length * 0.5, width * 0.78, height + 0.4, 0.1);
}

function harbor({ k, solid }: Site) {
  k.box("plaster", "#946949", 84, -0.82, 164, 99, 0.96, 3);
  for (let i = 0; i < 6; i++) {
    const x = 45 + i * 16;
    k.box("plaster", "#956c4b", x, -0.71, 178, 1.9, 0.8, 29);
    for (let j = 0; j < 6; j++) {
      k.drum("metal", dark, x, -1.5, 166 + j * 5, 0.19, 2.4, 8);
      k.drum("plaster", white, x, 0.9, 166 + j * 5, 0.2, 0.21, 8);
    }
    for (const s of [-1, 1]) {
      const sail = (i + s) % 3 !== 0;
      k.at(x + s * 4.6, -0.65, 177 + (i % 3) * 2, 0, () => {
        hull(k, 14, 4, 1.24, [blue, white, "#974632"][i % 3]);
        k.box("metal", white, 0, 1.21, -0.7, 3, 0.88, 6);
        k.box("metal", dark, 0, 1.64, -0.7, 3.03, 0.35, 6.05);
        k.box("metal", white, 0, 2, -1, 3.3, 0.17, 6.7);
        if (sail) {
          k.drum("metal", steel, 0, 2, 0, 0.075, 12, 7);
          for (const end of [-5, 5]) k.beam("metal", steel, [0, 13.9, 0], [0, 1.3, end], 0.033);
          k.box("plaster", blue, 0, 3, -1.6, 0.29, 0.35, 3.45);
        } else {
          k.box("metal", white, 0, 2.16, -1.6, 2.5, 0.86, 3.2);
          k.box("metal", dark, 0, 2.54, -1.6, 2.54, 0.41, 3.25);
          k.dome("plaster", white, 0, 3.04, -2, 0.5, 0.45);
        }
        solid(-2, 2, -7, 7, sail ? 14 : 3.6, 0);
      });
    }
  }
  k.at(-137, -0.65, 235, 1.22, () => {
    hull(k, 71, 13, 4.6, "#244052");
    for (let i = 0; i < 4; i++) {
      k.box("metal", white, 0, 4.6 + i * 2.18, -2, 11.7, 2.14, 55 - i * 4);
      for (const s of [-1, 1])
        for (let j = -11 + i; j <= 11 - i; j++)
          k.box("metal", dark, 5.87 * s, 5.3 + i * 2.18, j * 2.25 - 2, 0.08, 0.88, 1.85);
    }
    for (const z of [-12, -4]) {
      k.drum("metal", "#c34c36", 0, 13, z, 2, 4, 16);
      k.drum("metal", dark, 0, 17, z, 2.02, 0.8, 16);
    }
  });
  // Seafront dining terrace and open pavilion on the end of the pier.
  k.at(12, 0.1, 196, Math.PI, () => {
    k.box("plaster", white, 0, 0, -2, 21, 4.6, 8);
    for (let i = -3; i <= 3; i++) k.shop(i === 0 ? "doors" : "diner", i * 2.9, 0, 2.03, 2.85, 3.55);
    k.box("metal", blue, 0, 3.67, 2.4, 22, 1.45, 1.2);
    k.fit("THE MARLIN", 0, 3.88, 3.04, 16, 1, CREAM);
    k.hip("tiles", "#b7543b", 0, 4.7, -2, 23, 10, 2.3);
    for (const x of [-8, -4, 4, 8]) {
      k.drum("metal", steel, x, 0, 5.6, 0.1, 0.8);
      k.drum("plaster", white, x, 0.8, 5.6, 1.05, 0.1);
      for (const s of [-1, 1]) k.box("plaster", blue, x + 1.35 * s, 0, 5.6, 0.6, 0.54, 0.7);
    }
    solid(-11, 11, -6, 2, 7);
  });
}

function airport({ k, solid }: Site) {
  const rng = seededRng(305);
  k.at(0, 0, airportOffset, 0, () => {
    for (const side of [-1, 1]) {
      const x = side * 76;
      k.at(x, 0, -189, 0, () => {
        // Elliptical fuselage sections taper into the nose and tail cone.
        const rings = [
          [-10, 0.15, 3.5],
          [-6, 1.08, 2.58],
          [5, 1.17, 2.49],
          [7.3, 0.87, 2.38],
          [8.4, 0.36, 2.17],
          [8.8, 0.03, 2.14],
        ];
        for (let i = 1; i < rings.length; i++)
          for (let j = 0; j < 16; j++) {
            const p = (n: number, a: number): [number, number, number] => {
              const [z, r, y] = rings[n];
              return [Math.sin((a * Math.PI) / 8) * r, y + Math.cos((a * Math.PI) / 8) * r, z];
            };
            k.poly("metal", i === 4 && (j < 3 || j >= 13) ? dark : white, [
              p(i - 1, j),
              p(i, j),
              p(i, j + 1),
              p(i - 1, j + 1),
            ]);
          }
        k.extrude(
          "metal",
          blue,
          [
            [-0.1, 3.4],
            [0.1, 3.4],
            [0.1, 7.2],
            [-0.1, 7.2],
          ],
          -9.7,
          -8,
        );
        k.beam("metal", blue, [0, 6.9, -8.55], [0, 3.2, -5.8], 0.55);
        for (const s of [-1, 1]) {
          for (let j = 0; j < 18; j++)
            k.box("metal", dark, s * (1.06 + j * 0.006), 2.59, -5.4 + j * 0.61, 0.09, 0.29, 0.23);
          k.poly("metal", white, [
            [s, 2.1, 2],
            [s * 10, 2.9, -2],
            [s * 10, 2.9, -3.15],
            [s, 2.1, -2.6],
          ]);
          k.poly("metal", white, [
            [s, 2.08, -2.6],
            [s * 10, 2.88, -3.15],
            [s * 10, 2.88, -2],
            [s, 2.08, 2],
          ]);
          k.beam("metal", blue, [s * 10, 2.9, -2.5], [s * 10.25, 4, -2.8], 0.22);
          k.beam("metal", white, [0, 3.4, -7.9], [s * 4.3, 3.75, -9.3], 0.84);
          k.beam("metal", blue, [s * 3.7, 1.54, 1.7], [s * 3.7, 1.54, -0.8], 1.18);
          k.box("metal", INK, s * 3.7, 1.06, 1.74, 0.97, 0.96, 0.1);
          for (const z of [-1, 5.7]) {
            k.drum("metal", steel, s * (z < 0 ? 1.4 : 0.22), 0.35, z, 0.08, 1.73, 8);
            k.box("metal", INK, s * (z < 0 ? 1.4 : 0.22), 0, z, 0.3, 0.68, 0.72);
          }
        }
        solid(-1.25, 1.25, -10, 9, 7.25, 0);
        solid(-10, 10, -3.2, 2, 3.1, 1.5);
      });
      k.box("metal", steel, x + side * 2.4, 1.6, -179.7, 2.8, 2.7, 8);
      k.box("metal", "#476476", x + side * 2.4, 2.5, -179.7, 2.84, 1.14, 7.9);
      k.box("plaster", blue, x + side * 2.4, 4.3, -179.7, 2.9, 1.5, 2.9);
      k.fit(side < 0 ? "A1" : "B1", x + side * 2.4, 4.58, -178.2, 2.4, 0.94, white);
      for (let i = 0; i < 4; i++) {
        const px = side * (92 + i * 3.5);
        k.box("metal", steel, px, 0.38, -190, 3, 0.23, 1.7);
        k.box("metal", i === 0 ? "#eda331" : white, px, 0.61, -190, 2.6, 1.1, 1.58);
        k.box("metal", dark, px, 1.05, -190, 2.64, 0.56, 1.61);
        for (const j of [-1, 1]) k.box("metal", INK, px + j, 0, -190, 0.5, 0.5, 1.81);
      }
      // Terminal parking structures have open decks, railings and cars set back from the parapets.
      k.at(117 * side, 0, -168, 0, () => {
        for (let f = 0; f <= 4; f++) {
          const y = f * 3;
          k.box("plaster", "#d0c4ad", 0, y, 0, 27, 0.37, 19);
          k.box("metal", blue, 0, y + 0.37, 9.44, 27, 0.41, 0.14);
          for (const x of [-12, -6, 0, 6, 12]) {
            if (f < 4) for (const z of [-8, 0, 8]) k.box("plaster", white, x, y, z, 0.64, 3, 0.67);
            if (rng() < 0.78) {
              k.box("metal", rng() < 0.5 ? blue : "#b45241", x + 1.58, y + 0.5, 5, 2, 0.7, 4.2);
              k.box("metal", dark, x + 1.58, y + 1.2, 5, 1.83, 0.65, 2.7);
            }
          }
          if (f > 0) k.box("glow", "#fff4c1", 0, y - 0.14, 7, 25, 0.11, 0.12);
        }
        k.box("plaster", blue, 0, 0, 9.63, 6, 14, 0.5);
        k.fit("P", 0, 8, 9.91, 4, 4, white);
        k.fit("PARKING", 0, 5.6, 9.91, 5.6, 0.86, white);
        solid(-13.5, 13.5, -9.5, 9.9, 14);
      });
    }
  });
}

function construction({ k, solid }: Site) {
  k.at(242, 0, -33, 0, () => {
    k.box("plaster", "#85786c", 0, -2, 0, 29, 2.3, 42);
    for (let f = 0; f < 7; f++) {
      k.box("plaster", "#b7aa97", 0, f * 3.6, 0, 22, 0.33, 27);
      for (const x of [-10, 0, 10])
        for (const z of [-12, 0, 12]) k.box("metal", "#995539", x, f * 3.6, z, 0.42, 3.6, 0.42);
      if (f > 3) for (const s of [-1, 1]) k.box("metal", "#e98a3e", s * 11, f * 3.6 + 1, 0, 0.13, 0.18, 27);
    }
    solid(-11, 11, -13.5, 13.5, 25, 0);
    k.at(0, 0, 17, 0, () => {
      for (let i = 0; i < 12; i++) {
        for (const s of [-1, 1]) {
          for (const t of [-1, 1]) k.box("metal", "#dc912a", s, i * 3, t, 0.16, 3.05, 0.16);
          k.beam("metal", "#ecad3b", [s, 3 * i, -1], [s, 3 * i + 3, 1], 0.14);
          k.beam("metal", "#ecad3b", [-1, 3 * i, s], [1, 3 * i + 3, s], 0.14);
        }
      }
      k.box("metal", "#d99226", -9, 36, 0, 43, 0.45, 1.7);
      for (let i = -30; i < 12; i += 2) k.beam("metal", "#e9a536", [i, 36.3, 0], [i + 1, 37.63, 0], 0.18);
      k.box("metal", "#e9a536", -9, 37.5, 0, 43, 0.16, 0.2);
      k.box("metal", steel, 9, 34.5, 0, 5, 1.5, 2.4);
      k.box("metal", dark, -2, 34, 0, 2.6, 2, 2);
      k.beam("metal", steel, [-27, 36, 0], [-27, 24, 0], 0.065);
      k.box("metal", "#db7e27", -27, 23.4, 0, 0.48, 0.7, 0.6);
      k.box("glow", "#ff563b", 11.8, 37.7, 0, 0.28, 0.28, 0.28);
      solid(-1, 1, -1, 1, 36, 0);
      solid(-30.5, 12.5, -1, 1, 38, 34);
    });
  });
}

export function cityDetails(site: Site) {
  harbor(site);
  airport(site);
  construction(site);
  const { k } = site;
  const rng = seededRng(766);
  // Lights suspended between the paired rows of the old market.
  for (const z of [-48, -40, -32, -24]) {
    for (let i = -12; i <= 12; i++) {
      const x = 156 + i * 0.75,
        y = 6 + i * i * 0.009;
      k.beam("metal", dark, [x, y, z], [x + 0.75, 6 + (i + 1) ** 2 * 0.009, z], 0.032);
      if (i % 2 === 0) k.drum("glow", i % 4 === 0 ? "#ffcc89" : "#fff1ca", x, y - 0.16, z, 0.09, 0.18, 6);
    }
  }
  for (let x = -8; x <= 8; x++)
    for (let z = -4; z <= 5; z++) {
      if (!street(x, z) || block(x, z) !== "#") continue;
      const north = roadLink(x, z, x, z - 1),
        south = roadLink(x, z, x, z + 1),
        east = roadLink(x, z, x + 1, z),
        west = roadLink(x, z, x - 1, z);
      if (!((north && south && !east && !west) || (east && west && !north && !south))) continue;
      k.at(x * 24, 0, z * 24, north ? 0 : Math.PI / 2, () => {
        if ((x + z) % 2 === 0) {
          k.drum("metal", "#353638", 1.18, 0.141, 4, 0.57, 0.013, 18);
          k.drum("metal", "#555550", 1.18, 0.154, 4, 0.49, 0.008, 18);
          for (let i = -2; i <= 2; i++) k.floor("metal", dark, 1.18, 0.166, 4 + i * 0.13, 0.67, 0.041);
        }
        for (const s of [-1, 1]) {
          if (gardenStreet(x, z)) {
            for (const end of [-1, 1]) {
              const cx = s * 6.74,
                cz = end * 6.65;
              k.box("paving", "#e5c69a", cx, 0.14, cz, 2.7, 0.19, 6.55);
              k.box("foliage", "#596e38", cx, 0.33, cz, 2.23, 0.21, 6.16);
              for (let j = -4; j <= 4; j++) {
                k.bush(
                  j % 3 === 0 ? "#cf734c" : "#628447",
                  cx + 0.31 * s * Math.cos(j * 3),
                  0.61,
                  cz + j * 0.63,
                  0.72,
                  0.34,
                  0.58,
                );
              }
              for (const sign of [-1, 1]) {
                k.drum("metal", dark, cx, 0.35, cz + sign * 3.14, 0.12, 0.66, 8);
                k.drum("glow", "#ffdc95", cx, 1, cz + sign * 3.14, 0.105, 0.13, 8);
              }
              site.solid(cx - 1.35, cx + 1.35, cz - 3.28, cz + 3.28, 1.14, 0);
            }
            continue;
          }
          k.floor("metal", "#302e2b", s * 8, 0.157, 6 * s, 0.7, 1.44);
          for (let i = -4; i <= 4; i++)
            k.floor("metal", "#797970", s * 8, 0.165, 6 * s + i * 0.15, 0.71, 0.061);
          for (const dx of [1.28, 2.92]) k.floor("plaster", "#424343", s * dx, 0.144, 0, 0.29, 23.94);
          if (x === 0 || z === 0) {
            k.at(-s * 2, 0.165, s * 5, s === 1 ? 0 : Math.PI, () => {
              k.floor("plaster", white, 0, 0, 0, 0.28, 2.7);
              k.poly("plaster", white, [
                [-0.82, 0, 1],
                [0, 0, 2.32],
                [0.82, 0, 1],
              ]);
            });
          }
        }
      });
    }
  for (const x of [-1, 1])
    for (let i = 0; i < 260; i++) {
      const px = x * (13.2 + rng() * 20),
        z = 63 + rng() * 43;
      if (block(Math.round(px / 24), Math.round(z / 24)) !== "G") continue;
      for (let j = 0; j < 5; j++) {
        const u = px + rng() * 0.38,
          h = 0.14 + rng() * 0.34;
        k.poly("foliage", j % 2 ? "#587b35" : "#92a655", [
          [u, 0.04, z],
          [u + 0.092, 0.04, z],
          [u + 0.21, h, z + 0.14],
        ]);
      }
    }
}
