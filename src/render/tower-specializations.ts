import { paintSaltCaster, paintSporeCaster } from "./mire-expansion-art.ts";
import type { SporePose } from "./mire-expansion-art.ts";
import { paintChimeBelfry, paintCloudJar, paintWindVane } from "./artisan-tower-art.ts";
import type { TowerId } from "../engine/types.ts";
import { diamond, drawNetMesh, linePixels } from "./animation.ts";
import { headingVector } from "../engine/formation.ts";
import type { Heading } from "../engine/formation.ts";
import { box } from "./canvas.ts";
import { paintGlazeLance, paintHailMortar } from "./regional-tower-art.ts";
import type { Rect, Shape } from "./pixel-sprite.ts";

interface SpecializationPose {
  x: number;
  y: number;
  beat: number;
  age: number;
  load: number;
  accent: string;
  charge: number;
  focus: number;
  rich: boolean;
  heading: Heading;
}

export function drawSporeAttack(ctx: CanvasRenderingContext2D,
  { x, y, beat, charge, age, heading, accent }: SpecializationPose,
  path: string | null = null) {
  if (charge > 0) {
    const c = charge * charge;
    const top = y - 43.5 - c * 1.5;
    ctx.save();
    box(ctx, x - 7 - c * 1.2, y - 36.5, 14 + c * 2.4, 1.4,
      c > .72 ? "#f1d98a" : "#a58b50");
    for (let i = 0; i < (path === "parasitic-spores" ? 8 : 6); i++) {
      const gather = Math.max(0, Math.min(1, charge * 1.45 - i * .12));
      if (!gather) continue;
      const angle = beat * (path === "parasitic-spores" ? 6.5 : 4.2) + i * 2.399;
      const radius = (1 - gather) * (path === "parasitic-spores" ? 14 : 10);
      ctx.globalAlpha = gather * (.45 + c * .5);
      diamond(ctx, x + Math.cos(angle) * radius,
        top + Math.sin(angle) * radius * .55, .65 + gather * .65,
        i % 3 ? accent : "#f0f5c1");
    }
    ctx.restore();
  }
  if (age >= .3) return;
  const t = age / .3;
  const fade = 1 - t;
  const [hx, hy] = headingVector(heading);
  const angle = Math.atan2(hy, hx);
  const top = y - 43.5;
  const burst = path === "burst-spores";
  ctx.save();
  if (age < .075) {
    ctx.globalAlpha = fade * .95;
    diamond(ctx, x, top, burst ? 4.2 : 2.8, "#f5f8d7");
    diamond(ctx, x + hx * 2, top + hy * 2, burst ? 2.2 : 1.4, accent);
  }
  ctx.globalAlpha = fade;
  const count = burst ? 10 : path === "parasitic-spores" ? 7 : 6;
  for (let i = 0; i < count; i++) {
    const spread = (i / (count - 1) - .5) * (burst ? 2.8 : 1.7);
    const a = angle + spread;
    const speed = (burst ? 38 : 25) + i % 3 * 5;
    const d = age * speed;
    const px = x + Math.cos(a) * d;
    const py = top + Math.sin(a) * d * .62 + age * age * 15;
    const tail = Math.max(1.5, 5 * fade);
    linePixels(ctx, px - Math.cos(a) * tail, py - Math.sin(a) * tail * .62,
      px, py, i % 2 ? "#bedb82" : accent, .8, .8);
    diamond(ctx, px, py, burst ? 1.25 : .9, i % 3 ? accent : "#edf4b6");
  }
  if (path === "parasitic-spores") {
    ctx.globalAlpha = fade * .8;
    for (const side of [-1, 1]) {
      const reach = age * 23;
      for (let i = 1; i <= 5; i++) {
        const p = i / 5;
        linePixels(ctx,
          x + hx * reach * p - hy * side * Math.sin(p * Math.PI) * 5,
          top + hy * reach * p * .5 + hx * side * Math.sin(p * Math.PI) * 5,
          x + hx * reach * (p + .2) - hy * side * Math.sin((p + .2) * Math.PI) * 5,
          top + hy * reach * (p + .2) * .5 + hx * side * Math.sin((p + .2) * Math.PI) * 5,
          "#b6d995", 1, .9);
      }
    }
  }
  if (burst && age < .18) {
    ctx.globalAlpha = (1 - age / .18) * .65;
    for (const side of [-1, 1]) {
      box(ctx, x + side * (5 + age * 24), y - 3 - age * 8, 2.5, 1.5, "#b8c78c");
      box(ctx, x + side * (8 + age * 30), y - 1 - age * 5, 1.8, 1.2, "#72845e");
    }
  }
  ctx.restore();
}

interface SpecializationArt {
  body: (r: Rect, p: Shape, pose?: SporePose) => void;
  animate: (ctx: CanvasRenderingContext2D, pose: SpecializationPose) => void;
}

export const SPECIALIZATION_ART: Record<TowerId, Readonly<Record<string, SpecializationArt>>> = {
  "wind-vane": {
    "twin-gale": { body: (r, p) => paintWindVane(r, p, "twin-gale"), animate() {} },
    "reaper-vane": { body: (r, p) => paintWindVane(r, p, "reaper-vane"), animate() {} },
  },
  "chime-belfry": {
    "echo-bell": { body: (r, p) => paintChimeBelfry(r, p, "echo-bell"), animate() {} },
    "beacon-bell": { body: (r, p) => paintChimeBelfry(r, p, "beacon-bell"), animate() {} },
  },
  "cloud-jar": {
    "chain-jars": { body: (r, p) => paintCloudJar(r, p, "chain-jars"), animate() {} },
    "pressure-jar": { body: (r, p) => paintCloudJar(r, p, "pressure-jar"), animate() {} },
  },
  "salt-caster": {
    "thick-glaze": { body: (r, p) => paintSaltCaster(r, p, 4, "thick-glaze"), animate() {} },
    "salt-rain": { body: (r, p) => paintSaltCaster(r, p, 4, "salt-rain"), animate() {} },
  },
  "spore-caster": {
    "burst-spores": {
      body: (r, p, pose) => paintSporeCaster(r, p, 4, "burst-spores", pose),
      animate(ctx, pose) {
        if (!pose.rich) return;
        drawSporeAttack(ctx, pose, "burst-spores");
      },
    },
    "parasitic-spores": {
      body: (r, p, pose) => paintSporeCaster(r, p, 4, "parasitic-spores", pose),
      animate(ctx, pose) {
        if (!pose.rich) return;
        drawSporeAttack(ctx, pose, "parasitic-spores");
      },
    },
  },
  net: {
    sinker: {
      body(r, p) {
        p("#433932", [-24, 2], [-22, -5], [-14, -12], [-13, -34], [-18, -37], [-15, -45],
          [15, -45], [18, -37], [13, -34], [14, -12], [22, -5], [24, 2], [17, 6], [-18, 6]);
        p("#806c53", [-21, 1], [-19, -4], [-12, -9], [12, -9], [19, -4], [21, 1], [15, 4], [-16, 4]);
        p("#a37b4f", [-14, -11], [-11, -37], [-7, -37], [-8, -12], [-11, -8]);
        p("#855c43", [7, -36], [11, -37], [12, -11], [15, -8], [10, -8], [8, -12]);
        p("#a99a77", [-15, -38], [-13, -43], [13, -43], [15, -38], [11, -35], [-11, -35]);
        r(-13, -40, 26, 1.5, "#dac49a");
        r(-2.25, -36, 4.5, 5, "#55483e");
        r(-1.25, -35.5, 2.5, 4, "#c3a875");
        r(-11, -26, 3, 9, "#ccad78");
        r(8, -24, 3, 7, "#bda072");
        p("#625043", [-7, -6], [-5, -10], [5, -10], [7, -6], [5, -4], [-5, -4]);
      },
      animate(ctx, { x, y, beat, charge, age, accent }) {
        const drop = age < .24 ? (1 - age / .24) * 2 : 0;
        drawNetMesh(ctx, x, y - 17.5 - charge, 4.25, 3, accent);
        linePixels(ctx, x, y - 15, x, y - 10 + drop, "#cbb07e");
        const offset = Math.sin(beat * 3) * .55;
        box(ctx, x - 2.7 + offset, y - 12 + drop, 5.4, 5, "#493c36");
        box(ctx, x - 2 + offset, y - 11.5 + drop, 4, 3.5, "#997654");
        box(ctx, x - 1.5 + offset, y - 11.5 + drop, 3, 1, "#e2bc83");
      },
    },
    scatter: {
      body(r, p) {
        p("#473f34", [-26, 1], [-23, -6], [-16, -10], [-15, -26], [-24, -33], [-26, -39],
          [-23, -43], [-17, -42], [-12, -31], [-5, -28], [5, -28], [12, -31], [17, -42],
          [23, -43], [26, -39], [24, -33], [15, -26], [16, -10], [23, -6], [26, 1],
          [19, 6], [-19, 6]);
        p("#8a7f65", [-23, 1], [-20, -4], [-14, -8], [14, -8], [20, -4], [23, 1], [18, 4], [-18, 4]);
        p("#a88660", [-15, -9], [-13, -28], [-21, -36], [-22, -40], [-19, -40], [-12, -30],
          [-7, -27], [-8, -8]);
        p("#947352", [9, -8], [8, -27], [12, -30], [19, -40], [22, -40], [21, -36], [13, -28], [15, -9]);
        r(-18, -38, 3, 3, "#d4bb8a");
        r(15, -38, 3, 3, "#d4bb8a");
        r(-3, -29, 6, 14, "#7f6955");
        for (const x of [-11, -3, 5]) {
          r(x, -12, 5, 5, "#534b3b");
          r(x + .75, -11.5, 3.5, 2, "#d3b67e");
        }
      },
      animate(ctx, { x, y, beat, charge, age, accent }) {
        const spread = age < .2 ? (1 - age / .2) * 1.6 : 0;
        const top = y - 16.75 - charge * .6;
        const drift = Math.sin(beat * 3.7) * .4;
        for (const side of [-1, 1]) {
          const edge = x + side * (4.75 + spread);
          drawNetMesh(ctx, edge, top + drift * side, 4.15, 2.55, accent);
        }
        diamond(ctx, x, top - .5, 1.25, "#e5dfac");
      },
    },
  },
  prism: {
    concentrate: {
      body(r, p) {
        p("#46504a", [-20, 2], [-15, -5], [-8, -24], [-15, -31], [-16, -43], [-10, -50],
          [8, -51], [16, -45], [17, -33], [9, -24], [13, -6], [20, 2], [14, 6], [-14, 6]);
        p("#86936f", [-17, 1], [-12, -5], [12, -5], [17, 1], [12, 4], [-12, 4]);
        p("#678b76", [-11, -5], [-6, -24], [7, -25], [11, -5], [6, -2], [-7, -2]);
        p("#b3c09c", [-10, -5], [-5, -22], [-1, -24], [-4, -5]);
        p("#a09061", [-14, -33], [-14, -43], [-9, -48], [7, -49], [14, -44],
          [15, -34], [9, -27], [-8, -27]);
        p("#d7c595", [-13, -42], [-8, -48], [7, -49], [12, -46], [6, -46], [-6, -45], [-11, -40]);
        p("#595b46", [-10, -34], [-11, -42], [-7, -45], [7, -46], [11, -42], [11, -35],
          [7, -30], [-7, -30]);
        r(-2, -24, 4, 16, "#436b5d");
        r(-1, -23, 2, 11, "#a6bf9d");
        r(-10, -5, 20, 1.5, "#c5c1a0");
      },
      animate(ctx, { x, y, focus, age, accent }) {
        const top = y - 19.15;
        diamond(ctx, x, top, 3.5, "#ad965e");
        diamond(ctx, x, top - .25, 2.25 + focus * .9, accent);
        box(ctx, x - .65, top - .75, 1.5, 1.4, "#fff7d6");
        if (focus >= .94 || (age < .1 && focus > .68))
          linePixels(ctx, x - 2, top, x + 2, top, "#fffdf0", .6);
      },
    },
    refraction: {
      body(r, p) {
        p("#344c51", [-21, 2], [-16, -5], [-9, -16], [-7, -25], [-15, -27], [-23, -33],
          [-23, -41], [-17, -45], [-11, -43], [-7, -30], [-3, -29], [-4, -45], [1, -49],
          [6, -44], [6, -29], [9, -30], [14, -43], [20, -44], [24, -40], [23, -33],
          [15, -27], [8, -25], [10, -15], [16, -5], [21, 2], [15, 6], [-15, 6]);
        p("#67948f", [-18, 1], [-13, -5], [13, -5], [18, 1], [13, 4], [-13, 4]);
        p("#487d7b", [-11, -5], [-7, -15], [-5, -26], [6, -26], [8, -15], [11, -5], [6, -2], [-7, -2]);
        p("#82afab", [-10, -7], [-6, -15], [-4, -24], [-1, -25], [-3, -14], [-7, -6]);
        p("#6fa6aa", [-12, -29], [-20, -34], [-21, -40], [-17, -43], [-13, -41], [-10, -33], [-5, -28]);
        p("#6c9ca2", [6, -28], [11, -33], [15, -41], [20, -42], [22, -39], [21, -34], [14, -29]);
        p("#a3cbd6", [-20, -39], [-17, -42], [-14, -40], [-13, -37], [-18, -38]);
        p("#94c9d2", [17, -41], [20, -41], [21, -38], [18, -37], [15, -38]);
        p("#6e9ea6", [-2, -30], [-2, -44], [1, -47], [4, -43], [4, -30], [1, -27]);
        r(-2.5, -21, 5, 12, "#375d62");
        r(-1, -19, 2, 8, "#accdce");
      },
      animate(ctx, { x, y, focus, accent }) {
        const top = y - 18.75;
        diamond(ctx, x, top, 2.45 + .65 * focus, "#d8eff0");
        for (const side of [-1, 1]) {
          const wing = x + side * 8.25;
          diamond(ctx, wing, top, 1.65 + .4 * focus, accent);
          if (focus > .6) linePixels(ctx, x + side * 2.5, top + 2, wing, top, "#a6d8df", .7);
        }
      },
    },
  },
  arrow: {
    sniper: {
      body(r, p) {
        p("#262f2c", [-16, 5], [-15, -5], [-10, -10], [-8, -35], [-12, -40], [-9, -49],
          [-4, -52], [4, -52], [9, -48], [13, -42], [10, -38], [9, -9], [15, -4], [17, 5]);
        p("#6f755b", [-14, 3], [-10, -6], [11, -6], [15, 3], [9, 5], [-11, 5]);
        p("#a17a53", [-8, -8], [-6, -38], [8, -38], [7, -8], [2, -5], [-4, -5]);
        r(-4, -37, 9, 25, "#544937");
        r(-7, -36, 1, 24, "#d5b27c");
        p("#465a52", [-11, -41], [-8, -48], [-4, -51], [4, -51], [9, -46], [12, -41], [8, -38], [-8, -38]);
        p("#789585", [-8, -44], [-5, -49], [1, -50], [5, -48], [0, -46], [-3, -43]);
        r(-9, -40, 18, 1, "#d7bc88");
        p("#3f5e4d", [-10, -38], [0, -38], [0, -19], [-5, -22], [-10, -19]);
        p("#789f72", [-9, -37], [-1, -37], [-1, -22], [-5, -24], [-9, -22]);
        r(-6, -32, 2.75, 5, "#d8cb9a");
        r(-8, -15, 15, 2, "#bbb68d");
        r(8, -30, 2, 17, "#bc9c60");
        for (const y of [-27, -22, -17]) r(8, y, 5, 1, "#e0bd78");
      },
      animate(ctx, { x, y, load, age, accent }) {
        box(ctx, x - 1, y - 15.5, 2, 2, load > 0.9 ? accent : "#856743");
        if (age < 0.18) diamond(ctx, x + 2, y - 22, 1.25, "#fff1c7");
      },
    },
    volley: {
      body(r, p) {
        p("#302e26", [-23, 4], [-21, -14], [-18, -25], [-23, -29], [-21, -36], [-10, -42],
          [13, -42], [23, -36], [24, -29], [19, -24], [22, -13], [23, 4], [14, 6], [-14, 6]);
        p("#8b6c47", [-20, 2], [-18, -19], [18, -19], [20, 2], [12, 4], [-12, 4]);
        p("#60845c", [-21, -30], [-18, -36], [-10, -40], [12, -40], [20, -35], [22, -30], [16, -26], [-16, -26]);
        r(-18, -33, 36, 2, "#81a16b");
        r(-20, -28, 40, 2, "#a98851");
        r(-15, -22, 30, 16, "#3d3d2d");
        r(-13, -19, 26, 3, "#9d7847");
        r(-13, -11, 26, 3, "#9d7847");
        for (const x of [-11, -3, 5]) {
          r(x, -21, 3, 13, "#d1b16f");
          p("#eee6a8", [x - 1, -20], [x + 1.5, -24], [x + 4, -20], [x + 2, -18], [x, -18]);
        }
        r(-19, -18, 3, 11, "#c9ac70");
        r(16, -18, 3, 11, "#bc9656");
      },
      animate(ctx, { x, y, age, load, accent }) {
        const slot = Math.min(2, Math.floor(load * 3));
        box(ctx, x - 5.75 + slot * 4, y - 7, 2.5, 2, age < 0.1 ? "#f5f2bf" : accent);
      },
    },
  },
  cannon: {
    blast: {
      body(r, p) {
        p("#302a28", [-25, 2], [-23, -14], [-17, -23], [-15, -33], [14, -33],
          [20, -22], [24, -14], [26, 2], [20, 7], [-20, 7]);
        p("#855749", [-23, 1], [-21, -13], [-15, -20], [19, -20], [23, -10], [24, 1], [16, 5], [-17, 5]);
        p("#655b56", [-16, -13], [-13, -30], [12, -30], [18, -19], [17, -11], [10, -7], [-13, -7]);
        r(-22, -10, 44, 5, "#4d423b");
        r(-20, -9, 38, 1, "#bb8965");
        for (const x of [-19, -13, 12, 18]) {
          r(x, -8, 3, 10, "#906954");
          r(x, -8, 2, 2, "#dbaa76");
        }
        r(-8, -5, 16, 6, "#252b27");
        r(-6, -4, 12, 3, "#b2523c");
        r(-13, -24, 4, 8, "#a48777");
        p("#a86f55", [-22, -13], [-17, -19], [-14, -19], [-17, -11], [-21, -8]);
        p("#bf8b65", [15, -19], [19, -18], [23, -11], [20, -10], [17, -13]);
      },
      animate(ctx, { x, y, load, age }) {
        box(ctx, x - 3, y - 2, 6 * load, 1.5, age < 0.18 ? "#ffe5a7" : "#ed915c");
      },
    },
    quake: {
      body(r, p) {
        p("#2e3540", [-23, 4], [-19, -2], [-19, -16], [-14, -21], [-11, -36], [-6, -41],
          [8, -41], [13, -37], [16, -21], [21, -16], [21, -1], [24, 4], [16, 6], [-16, 6]);
        p("#815f50", [-21, 3], [-17, -3], [17, -3], [21, 4], [13, 5], [-12, 5]);
        p("#607679", [-14, -10], [-10, -35], [-5, -39], [6, -39], [11, -35], [14, -10], [7, -5], [-8, -5]);
        r(-7, -32, 14, 3, "#a6ada0");
        r(-5, -25, 10, 17, "#354d54");
        for (const side of [-1, 1]) {
          const x = side * 15;
          p("#434f50", [x - 5, -16], [x + 5, -16], [x + 7, 1], [x + 5, 3], [x - 5, 3], [x - 7, 1]);
          r(x - 2, -16, 4, 12, "#c2ab7a");
          r(x - 6, -5, 12, 5, "#947759");
          r(x - 6, -5, 12, 1.5, "#e1bf83");
        }
        r(-6, -6, 12, 1, "#d4bd7d");
      },
      animate(ctx, { x, y, age, load, accent }) {
        const sink = age < 0.22 ? 2 * (1 - age / 0.22) : 0;
        for (const dx of [-7.5, 7.5]) {
          box(ctx, x + dx - 1, y - 6 + sink, 2, 4, "#c9af76");
          box(ctx, x + dx - 1, y - 6 + sink, 2, 1, accent);
        }
        if (age < 0.24) {
          const reach = 8 + age * 26;
          for (const direction of [-1, 1])
            box(ctx, x + direction * reach - 1, y + 1.5, 2 + load, 1, "#e8ce8f");
        }
      },
    },
  },
  frost: {
    chill: {
      body(r, p) {
        p("#233d4c", [-25, 2], [-18, -13], [-23, -21], [-23, -31], [-20, -42], [-13, -37],
          [-10, -24], [0, -19], [10, -24], [15, -38], [23, -42], [23, -28], [18, -14], [25, 2], [16, 6], [-16, 6]);
        p("#547b84", [-22, 1], [-16, -13], [15, -13], [22, 1], [12, 4], [-13, 4]);
        p("#71afbf", [-19, -38], [-15, -34], [-12, -25], [-8, -19], [-15, -19], [-20, -29]);
        p("#83bfcb", [13, -25], [17, -36], [21, -39], [21, -29], [16, -20], [10, -18]);
        p("#bde9e9", [-19, -38], [-16, -34], [-15, -28], [-18, -30]);
        p("#a9d9dc", [19, -36], [21, -39], [21, -31], [17, -27]);
        p("#2f5766", [-13, -8], [-8, -21], [8, -21], [13, -8], [7, -6], [-8, -6]);
        p("#86c6cd", [-10, -8], [-6, -16], [6, -16], [10, -8], [5, -10], [-5, -10]);
        p("#a8d5de", [-16, -5], [-11, -8], [12, -8], [17, -5], [12, -3], [-10, -3]);
      },
      animate(ctx, { x, y, beat, age, accent }) {
        const pulse = age < 0.32 ? 1 - age / 0.32 : 0;
        diamond(ctx, x, y - 17 + Math.sin(beat * 3) * 1.5, 2.8, "#e7ffff");
        for (let i = 0; i < 6; i++) {
          const theta = beat * 1.9 + i * Math.PI / 3;
          const dx = Math.cos(theta) * (8.5 + pulse * 6);
          diamond(ctx, x + dx, y - 12 + Math.sin(theta) * 4, i % 2 ? 1 : 1.5, accent);
        }
      },
    },
    shatter: {
      body(r, p) {
        p("#29394f", [-17, 3], [-15, -7], [-10, -13], [-13, -29], [-9, -26], [-6, -20],
          [-6, -45], [1, -53], [8, -47], [10, -30], [14, -34], [14, -16], [18, 2], [9, 6], [-9, 6]);
        p("#5b8298", [-14, 2], [-10, -9], [11, -10], [15, 2], [8, 4], [-9, 4]);
        p("#6f82b4", [-5, -18], [-4, -44], [1, -50], [6, -46], [8, -28], [5, -15], [0, -10]);
        p("#cadef6", [-2, -39], [1, -50], [4, -45], [4, -31], [0, -18], [-3, -23]);
        p("#9da9db", [5, -36], [7, -42], [8, -28], [5, -19], [1, -13]);
        p("#a2c1d8", [-13, -25], [-9, -21], [-6, -12], [-10, -13]);
        p("#b3d4e9", [8, -19], [13, -30], [12, -15], [9, -9]);
        r(-8, -6, 16, 2, "#a6a2bb");
      },
      animate(ctx, { x, y, beat, age, accent }) {
        const surge = age < 0.19 ? 1 - age / 0.19 : 0;
        const flicker = Math.sin(beat * 4);
        diamond(ctx, x + 1, y - 19 + flicker, 1.3 + surge * 1.8, "#f5ebff");
        for (const sign of [-1, 1])
          linePixels(ctx, x + sign * (3 + surge * 4), y - 15,
            x + sign * (5 + surge * 4), y - 20 - flicker, accent);
      },
    },
  },
  ember: {
    wildfire: {
      body(r, p) {
        p("#3d2c2b", [-25, 1], [-23, -17], [-25, -24], [-23, -33], [-11, -36], [-4, -32],
          [5, -31], [11, -36], [23, -33], [25, -24], [22, -17], [25, 1], [19, 5], [-18, 5]);
        p("#9d5743", [-23, 0], [-19, -18], [19, -18], [23, 0], [17, 4], [-17, 4]);
        p("#6c4036", [-15, -3], [-11, -13], [12, -13], [16, -3], [10, 2], [-11, 2]);
        for (const x of [-22, 7]) {
          r(x, -30, 15, 10, "#8c5846");
          r(x + 2, -31, 12, 2, "#df9b65");
          r(x + 2, -27, 11, 5, "#382f2d");
          r(x + 3, -25, 8, 2, "#c56d4b");
          r(x + 1, -23, 13, 2, "#edb580");
        }
        r(-5, -20, 10, 13, "#694234");
        r(-4, -8, 8, 3, "#db8959");
        r(-20, -14, 40, 2, "#d09a6b");
      },
      animate(ctx, { x, y, beat, age, accent }) {
        const burst = age < 0.25 ? 1 - age / 0.25 : 0;
        for (const sign of [-1, 1]) {
          const fx = x + sign * 7;
          const flame = 2.2 + Math.sin(beat * 12 + sign) * 0.8 + burst * 1.8;
          diamond(ctx, fx, y - 14 - flame * .45, 2.75, "#dc7047");
          diamond(ctx, fx + sign * .5, y - 14 - flame, 1.75, "#ffb261");
          diamond(ctx, fx + sign * (2 + burst * 4), y - 19 - (beat * 7 % 4), 1, accent);
        }
      },
    },
    coal: {
      body(r, p) {
        p("#392d2a", [-17, 1], [-15, -11], [-15, -29], [-11, -37], [-7, -39], [-7, -49], [-3, -52],
          [7, -52], [11, -48], [9, -37], [14, -29], [15, -10], [17, 2], [11, 6], [-12, 6]);
        p("#85604e", [-15, 0], [-13, -12], [-12, -28], [-8, -35], [8, -35], [12, -28], [13, -13], [15, 1], [9, 4], [-10, 4]);
        p("#b08360", [-12, -25], [-8, -32], [-3, -33], [-4, -26], [-5, -12], [-10, -7], [-11, -9]);
        r(-5, -49, 13, 13, "#625249");
        r(-4, -47, 10, 2, "#9a7d64");
        r(-3, -50, 10, 2, "#cea879");
        r(-4, -43, 10, 2, "#ad8869");
        r(-9, -24, 18, 3, "#594039");
        r(-9, -22, 18, 1, "#c6895d");
        p("#372d29", [-9, -7], [-8, -16], [-4, -20], [4, -20], [8, -16], [9, -7]);
        r(-6, -14, 12, 6, "#a45439");
        for (const x of [-4, 0, 4]) r(x, -16, 1, 8, "#3a302b");
      },
      animate(ctx, { x, y, beat, age, load }) {
        const warm = age < 0.24 || Math.sin(beat * 4) > 0 ? "#ffd188" : "#ec945e";
        for (const dx of [-2.5, -0.5, 1.5]) box(ctx, x + dx, y - 6.8, 1.1, 2.4, warm);
        const smoke = beat * 3 % 5;
        box(ctx, x + 1 + smoke * 0.4, y - 26 - smoke * 0.5, 2, 1, "#a9917375");
        if (load > 0.9) box(ctx, x + 1, y - 24, 2, 1, "#e5a561");
      },
    },
  },
  storm: {
    fork: {
      body(r, p) {
        p("#26344a", [-22, 2], [-20, -8], [-15, -15], [-19, -36], [-19, -41], [-14, -44],
          [-9, -40], [-7, -25], [-4, -24], [-4, -47], [1, -52], [6, -47], [6, -23],
          [9, -25], [11, -40], [16, -44], [20, -40], [19, -32], [16, -14], [22, -8], [24, 2], [16, 6], [-16, 6]);
        p("#626281", [-20, 1], [-17, -7], [-13, -12], [14, -12], [20, -7], [22, 1], [15, 4], [-14, 4]);
        for (const [x, y] of [[-15, -39], [1, -47], [16, -39]]) {
          r(x - 2, y, 4, -y - 10, "#777692");
          r(x - 4, y + 9, 8, 3, "#b38673");
          r(x - 4, y + 15, 8, 2, "#d1ae88");
          r(x - 2, y - 2, 4, 3, "#cdc9f2");
        }
        r(-13, -9, 26, 2, "#8895a7");
      },
      animate(ctx, { x, y, beat, age, accent }) {
        if (age < 0.2 || Math.sin(beat * 4) > 0.55) {
          const offset = Math.sin(beat * 15) * 1.8;
          for (const sign of [-1, 1]) {
            linePixels(ctx, x + 0.5, y - 24, x + sign * 4.5, y - 19 + offset, accent);
            linePixels(ctx, x + sign * 4.5, y - 19 + offset, x + sign * 7.7, y - 20, "#e1faff");
          }
        }
        diamond(ctx, x + 0.5, y - 24, age < 0.13 ? 2 : 1.1, accent);
      },
    },
    surge: {
      body(r, p) {
        p("#2b2b45", [-21, 3], [-17, -10], [-10, -15], [-15, -23], [-16, -36], [-10, -47], [-4, -50],
          [6, -50], [12, -46], [16, -35], [15, -23], [10, -15], [17, -10], [21, 3], [13, 6], [-13, 6]);
        p("#686381", [-18, 2], [-14, -8], [-8, -13], [8, -13], [14, -8], [18, 2], [12, 4], [-12, 4]);
        p("#8064ac", [-12, -24], [-14, -35], [-8, -45], [-3, -48], [5, -48], [10, -44], [14, -35], [12, -23], [6, -16], [-6, -16]);
        p("#343652", [-9, -25], [-10, -35], [-6, -42], [-2, -44], [4, -44], [8, -41], [10, -35], [8, -24], [4, -20], [-4, -20]);
        p("#9d80c8", [-12, -31], [-13, -35], [-9, -43], [-4, -46], [1, -47], [-2, -43], [-7, -39], [-9, -32]);
        r(-12, -34, 5, 3, "#d4b38d");
        r(8, -34, 5, 3, "#cba084");
        r(-8, -15, 16, 2.25, "#b08069");
        r(-5, -12.75, 10, 1.75, "#d2aa80");
        r(-5, -9, 10, 5, "#403e58");
      },
      animate(ctx, { x, y, beat, age, load, accent }) {
        const flare = age < 0.21 ? 1 - age / 0.21 : 0;
        const cy = y - 16.2 + Math.sin(beat * 3.3) * 0.8;
        diamond(ctx, x, cy, 2.2 + flare * 2.2, "#a17bc5");
        diamond(ctx, x, cy, 1.4 + load, accent);
        if (flare > 0.3) linePixels(ctx, x - 4.5, cy, x + 4.5, cy, "#f9e7ff");
        box(ctx, x - 2, y - 4, 4 * load, 1.1, accent);
      },
    },
  },
  ballista: {
    piercer: {
      body(r, p) {
        p("#292d2f", [-25, 3], [-23, -9], [-18, -14], [-15, -30], [-11, -40], [10, -40],
          [17, -31], [20, -14], [25, -7], [26, 3], [20, 6], [-20, 6]);
        p("#536969", [-22, 1], [-20, -8], [21, -8], [23, 1], [16, 4], [-16, 4]);
        p("#687f7d", [-18, -12], [-13, -29], [-8, -38], [8, -38], [14, -28], [17, -13], [12, -9], [-12, -9]);
        p("#445253", [-12, -13], [-10, -26], [10, -26], [13, -13], [7, -10], [-7, -10]);
        p("#a6b9ad", [-20, -7], [-18, -11], [8, -33], [13, -32], [11, -29], [-15, -7]);
        p("#7d8a80", [-12, -31], [-7, -32], [20, -10], [19, -6], [15, -6], [-11, -27]);
        r(-15, -5, 31, 3, "#3c4544");
        for (const x of [-16, -8, 7, 15]) r(x, -5, 2, 1, "#deca94");
        r(-5, -25, 10, 3, "#dab78c");
      },
      animate(ctx, { x, y, load, age, accent }) {
        box(ctx, x - 4, y - 6, 8, 1, "#323a38");
        box(ctx, x - 4, y - 6, 8 * load, 1, accent);
        if (age < 0.14) box(ctx, x - 1, y - 12, 2, 2, "#fff1c7");
      },
    },
    repeater: {
      body(r, p) {
        p("#302e2a", [-24, 3], [-22, -13], [-18, -21], [-21, -27], [-19, -34], [-12, -40],
          [11, -40], [21, -33], [20, -26], [19, -21], [23, -12], [24, 3], [16, 6], [-18, 6]);
        p("#566865", [-21, 2], [-18, -9], [19, -9], [21, 2], [13, 4], [-14, 4]);
        p("#7c8a79", [-18, -26], [-16, -33], [-10, -38], [10, -38], [17, -32], [18, -27], [12, -23], [-12, -23]);
        r(-15, -24, 30, 17, "#414e4d");
        r(-17, -20, 4, 14, "#a0b0a2");
        r(14, -20, 4, 14, "#869d97");
        r(-12, -21, 24, 3, "#708583");
        for (const x of [-10, -5, 0, 5, 10]) r(x, -19, 2, 8, "#b59b68");
        r(-11, -8, 22, 2, "#82734f");
        r(-16, -28, 34, 2, "#adb9a6");
      },
      animate(ctx, { x, y, load, accent }) {
        const spin = load * Math.PI * 2;
        for (const dx of [-4.25, 4.25]) {
          diamond(ctx, x + dx, y - 7.5, 2.6, "#554c3b");
          diamond(ctx, x + dx, y - 7.5, 1.75, "#c1a16a");
          box(ctx, x + dx + Math.cos(spin + dx) - .5, y - 7.5 + Math.sin(spin + dx), 1.5, 1, accent);
        }
      },
    },
  },
  "hail-mortar": {
    avalanche: {
      body(r, p) { paintHailMortar(r, p, "avalanche"); },
      animate(ctx, { x, y, beat, load, accent, rich }) {
        const rise = rich && load >= .85 ? Math.sin(beat * 4) * .45 : 0;
        diamond(ctx, x, y - 17.5 + rise, 3.6, accent);
        diamond(ctx, x, y - 18.2 + rise, 1.8, "#ffffff");
      },
    },
    glacier: {
      body(r, p) { paintHailMortar(r, p, "glacier"); },
      animate(ctx, { x, y, beat, age, accent, rich }) {
        const spin = beat * 3.5;
        diamond(ctx, x, y - 16.5, age < 0.2 ? 3.2 : 2.3, accent);
        if (rich) for (const side of [-1, 1]) {
          diamond(ctx, x + Math.cos(spin + side) * 5, y - 17 + Math.sin(spin) * 1.5, 1.1, "#f0f7ff");
        }
      },
    },
  },
  "glaze-lance": {
    skewer: {
      body(r, p) { paintGlazeLance(r, p, "skewer"); },
      animate(ctx, { x, y, beat, charge, accent, rich }) {
        const lift = rich ? Math.sin(beat * 3) * .6 + charge * 2 : 0;
        linePixels(ctx, x, y - 15 - lift, x, y - 26 - lift, accent, 0.7, 2);
        diamond(ctx, x, y - 26 - lift, 2, "#e9f5f4");
      },
    },
    flurry: {
      body(r, p) { paintGlazeLance(r, p, "flurry"); },
      animate(ctx, { x, y, beat, accent, rich }) {
        for (const [i, dx] of ([-4.5, 0, 4.5] as const).entries()) {
          const lift = rich ? Math.sin(beat * 5 + i * 2) * 1.1 : 0;
          linePixels(ctx, x + dx, y - 17 - lift, x + dx, y - 24 - lift, accent, 0.7, 1.3);
        }
      },
    },
  },
};
