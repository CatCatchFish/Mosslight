import type { WeatherId } from "../content/weather.ts";
import { CELL } from "../engine/route.ts";
import type {
  ArtisanWeatherForm,
  BoomerangBlade,
  Effect,
  Point,
  WeatherJar,
  WeatherZone,
} from "../engine/types.ts";
import { artisanFormColor, artisanWeatherForm } from "../engine/weather-synergy.ts";
import { diamond, linePixels, pixelOval, pixelRing } from "./animation.ts";
import { box } from "./canvas.ts";
import type { Rect, Shape } from "./pixel-sprite.ts";

// ============================================================================
// 1. Upgraded 2x Pixel Bodies for the 3 Artisan Towers & 6 Specializations
//    Coordinate space: origin (0, 0) at tower base center, scale 2x inside 64x64.
// ============================================================================

export function paintWindVane(r: Rect, p: Shape, path: string | null = null) {
  const twin = path === "twin-gale";
  const reaper = path === "reaper-vane";

  const leftCrown: readonly Point[] = twin
    ? [[-22, -32], [-20, -40], [-11, -43]]
    : reaper
      ? [[-18, -32], [-17, -45], [-9, -50]]
      : [[-15, -31], [-12, -41]];
  const rightCrown: readonly Point[] = twin
    ? [[11, -43], [20, -40], [22, -32]]
    : reaper
      ? [[9, -50], [17, -45], [18, -32]]
      : [[12, -41], [15, -31]];

  // Dark silhouette outline for crisp pixel readability on all biomes
  p(
    "#233330",
    [-22, 3], [-19, -4], [-14, -9], [-12, -26],
    ...leftCrown,
    [0, reaper ? -52 : twin ? -46 : -44],
    ...rightCrown,
    [12, -26], [14, -9], [19, -4], [22, 3], [15, 7], [-15, 7],
  );

  // Carved octagonal stone pedestal with warm brass trim
  p("#5a7068", [-19, 2], [-16, -4], [16, -4], [19, 2], [13, 5.5], [-13, 5.5]);
  p("#7c968b", [-17, 1], [-14, -3], [14, -3], [17, 1], [11, 3.5], [-11, 3.5]);
  r(-13, -4.5, 26, 2, "#b58b4c");
  r(-11, -4.5, 22, 1, "#f0d18a");

  // Sculpted walnut-wood tower shaft with chamfered highlight & shadow
  p("#5a3f30", [-11, -5], [-9, -27], [9, -27], [11, -5], [7, -2.5], [-7, -2.5]);
  p("#875f43", [-10, -6], [-8, -26], [-2, -26], [-3, -6]);
  p("#6c4b37", [2, -26], [8, -26], [10, -6], [3, -6]);

  // Brass astrolabe compass ring + recessed wind-core lantern window
  p("#3a2b24", [-7, -11], [-7, -21], [-3, -24], [3, -24], [7, -21], [7, -11], [3, -8], [-3, -8]);
  p("#c59652", [-8, -12], [-8, -20], [-4, -25], [4, -25], [8, -20], [8, -12], [4, -7], [-4, -7]);
  p("#24423f", [-5.5, -12], [-5.5, -20], [-2.5, -22.5], [2.5, -22.5], [5.5, -20], [5.5, -12], [2.5, -9.5], [-2.5, -9.5]);
  r(-4.5, -24.5, 9, 1.2, "#f8dfa0");
  // Rivets on brass collar
  r(-10, -15, 2, 2, "#e8c47a");
  r(8, -15, 2, 2, "#c2924e");

  // Upper brass gear deck & wind-vane crown
  p("#4c3a2d", [-13, -27], [-14, -32], [-9, -36], [9, -36], [14, -32], [13, -27]);
  p("#a97d45", [-12, -28], [-12.5, -32], [-8, -35], [8, -35], [12.5, -32], [12, -28]);
  r(-10, -33.5, 20, 1.5, "#f5d892");

  // Central bronze spindle mast
  r(-2, -43, 4, 9, "#7d5b34");
  r(-1, -43, 1.5, 9, "#f1d187");

  if (twin) {
    // Dual jade-and-brass twin-gale wing brackets
    for (const side of [-1, 1]) {
      p("#3d5a52", [side * 9, -29], [side * 20, -33], [side * 19, -39], [side * 10, -41], [side * 8, -34]);
      p("#7fd8bc", [side * 11, -32], [side * 18, -34.5], [side * 17.5, -37.5], [side * 11, -39]);
      r(side * 12 - 1, -37, 2.2, 2.2, "#e8fff6");
    }
    p("#c99d56", [-9, -38], [-5, -43], [5, -43], [9, -38], [5, -36], [-5, -36]);
    r(-4, -42, 8, 1.5, "#fff2be");
  } else if (reaper) {
    // Grand gilded crescent arch & heavy counterweight gear
    for (const side of [-1, 1]) {
      p("#6f5236", [side * 8, -28], [side * 16, -34], [side * 15, -44], [side * 8, -48], [side * 6, -44], [side * 11, -41], [side * 11, -34]);
      p("#e7c074", [side * 10, -34], [side * 14.5, -36], [side * 13.5, -43], [side * 9, -46], [side * 8, -43]);
    }
    // Heavy gear wheel on chest
    p("#d8ae5c", [-6, -29], [-3, -32], [3, -32], [6, -29], [3, -26], [-3, -26]);
    r(-2, -30, 4, 2, "#fff0bd");
  } else {
    // Standard spire cap
    p("#6c8f7d", [-9, -35], [-5, -40], [5, -40], [9, -35], [5, -34], [-5, -34]);
    r(-4, -39, 8, 1.4, "#c8ebd8");
  }
}

export function paintChimeBelfry(r: Rect, p: Shape, path: string | null = null) {
  const echo = path === "echo-bell";
  const beacon = path === "beacon-bell";

  // Crisp silhouette outline
  p(
    "#2e2324",
    [-23, 3], [-21, -4], [-16, -8], [-15, -26], [-23, -29], [-20, -36],
    [-13, -40], [-7, -47], [0, echo ? -53 : beacon ? -54 : -49],
    [7, -47], [13, -40], [20, -36], [23, -29], [15, -26], [16, -8], [21, -4], [23, 3], [16, 7], [-16, 7],
  );

  // Two-tier carved stone sanctuary base
  p("#5d6664", [-20, 2], [-18, -4], [18, -4], [20, 2], [14, 5.5], [-14, 5.5]);
  p("#88928d", [-17, -1], [-15, -6], [15, -6], [17, -1], [12, 2.5], [-12, 2.5]);
  r(-13, -6, 26, 1.5, "#cfd6cc");
  // Subtle bronze floor resonance seal
  r(-8, -3, 16, 2, "#7f6340");
  r(-6, -2.5, 12, 1, "#e5c176");

  // Vermilion-lacquered timber pillars framing open belfry chamber
  p("#271d22", [-11, -6], [-11, -26], [11, -26], [11, -6]);
  for (const side of [-1, 1]) {
    const x = side * 12;
    p("#6b322e", [x - 2.8, -5], [x - 2.4, -27], [x + 2.4, -27], [x + 2.8, -5]);
    r(x - 1.2, -26, 1.8, 20, "#a84e43");
    r(x - 2.5, -8, 5, 2, "#cfa359");
    r(x - 2.5, -26, 5, 2, "#e8c47a");
  }

  // Swept fantasy pagoda eaves with gilded ridge & corner mini-chimes
  p("#2e4852", [-21, -30], [-18, -35], [-10, -39], [10, -39], [18, -35], [21, -30], [14, -27], [-14, -27]);
  p("#4c747e", [-18, -31], [-14, -35], [-8, -38], [8, -38], [14, -35], [18, -31], [12, -29], [-12, -29]);
  // Gilded eave highlights & curved tips
  p("#e8c47a", [-21, -30], [-18, -33], [-15, -31], [-18, -29]);
  p("#e8c47a", [21, -30], [18, -33], [15, -31], [18, -29]);
  r(-12, -37.5, 24, 1.4, "#92c4c7");

  // Corner dangling golden mini-bells
  for (const side of [-1, 1]) {
    r(side * 18.5 - 0.8, -29, 1.6, 3.2, "#f3d589");
    r(side * 18.5 - 1.2, -26.5, 2.4, 1.6, "#c79447");
  }

  if (echo) {
    // Double gilded pagoda crown + flanking bronze tuning forks
    p("#a5763a", [-13, -39], [-8, -46], [0, -51], [8, -46], [13, -39], [8, -38], [-8, -38]);
    p("#f2d080", [-9, -40], [-5, -45.5], [0, -49.5], [5, -45.5], [9, -40]);
    r(-1.2, -52.5, 2.4, 4, "#fff2bd");
    for (const side of [-1, 1]) {
      const fx = side * 16;
      r(fx - 1, -24, 2, 13, "#d8ac5e");
      r(fx - 2.5, -24, 1.3, 8, "#ffe7a3");
      r(fx + 1.2, -24, 1.3, 8, "#b7843f");
    }
  } else if (beacon) {
    // Jade-lantern spire crown & luminous finial
    p("#2f5956", [-11, -39], [-7, -45], [7, -45], [11, -39]);
    p("#7de4d4", [-6, -40], [-5, -47], [0, -52], [5, -47], [6, -40]);
    p("#e6fff8", [-3, -42], [-2, -46.5], [0, -50], [2, -46.5], [3, -42]);
    r(-7, -39.5, 14, 1.5, "#f2d282");
    r(-5, -46, 10, 1.2, "#f2d282");
  } else {
    // Standard bronze pagoda finial
    p("#456973", [-11, -39], [-6, -45], [0, -47.5], [6, -45], [11, -39]);
    p("#d8ae5c", [-3, -45], [0, -49], [3, -45], [2, -43], [-2, -43]);
    r(-1, -48.5, 2, 2.5, "#fff2c2");
  }
}

export function paintCloudJar(r: Rect, p: Shape, path: string | null = null) {
  const chain = path === "chain-jars";
  const pressure = path === "pressure-jar";

  const topHull: readonly Point[] = pressure
    ? [[-21, -33], [-17, -44], [-8, -49], [8, -49], [17, -44], [21, -33]]
    : [[-20, -32], [-18, -40], [-13, -44], [13, -44], [18, -40], [20, -32]];

  // Silhouette outline
  p(
    "#253139",
    [-23, 3], [-21, -5], [-17, -11], [-17, -27],
    ...topHull,
    [17, -27], [17, -11], [21, -5], [23, 3], [16, 7], [-16, 7],
  );

  // Warm stone alchemist workshop foundation
  p("#5b656e", [-20, 2], [-18, -5], [18, -5], [20, 2], [14, 5.5], [-14, 5.5]);
  p("#828f98", [-18, 0], [-15, -5], [15, -5], [18, 0], [12, 3.5], [-12, 3.5]);
  // Copper base band with rivets
  r(-16, -6.5, 32, 3, "#9c6244");
  r(-14, -6.5, 28, 1.2, "#e0a274");
  for (const rx of [-12, -4, 4, 12]) r(rx - 0.8, -5.5, 1.6, 1.4, "#ffe0b2");

  // Curved copper steam pipes on both sides
  for (const side of [-1, 1]) {
    const px = side * 14.5;
    p("#845038", [px - 2.5, -7], [px - 2.5, -24], [px + 2.5, -24], [px + 2.5, -7]);
    r(px - 1.2, -23, 1.6, 15, "#d89668");
    r(px - 3, -16, 6, 2, "#c68955");
  }

  // Central glass alchemy jar chamber frame (liquid is animated dynamically on top)
  p("#233642", [-11, -7], [-12, -25], [-8, -29], [8, -29], [12, -25], [11, -7]);
  p("#3a5968", [-9.5, -8.5], [-10.5, -24], [-7, -27.5], [7, -27.5], [10.5, -24], [9.5, -8.5]);
  // Glass rim highlights
  r(-9, -24, 1.8, 12, "#bfefff");
  r(7.2, -23, 1.2, 10, "#75adc2");
  // Heavy brass collar around glass neck
  r(-12, -29.5, 24, 3.5, "#b38144");
  r(-10, -29.5, 20, 1.4, "#f4d38a");

  if (pressure) {
    // Giant pressurized brass-ribbed glass dome + side pressure chimneys
    p("#355c6e", [-15, -31], [-16, -40], [-9, -46.5], [9, -46.5], [16, -40], [15, -31]);
    p("#74bdd4", [-12, -32], [-13, -39], [-7, -44.5], [7, -44.5], [13, -39], [12, -32]);
    // Brass ribs over pressurized dome
    r(-1.5, -47, 3, 17, "#d6a558");
    r(-15, -37.5, 30, 2.2, "#c7934a");
    r(-10, -43, 4, 3, "#e8fbff");
    // Pressure dial gauge on chest
    p("#f6e7c1", [-4, -18], [-2, -21], [2, -21], [4, -18], [2, -15], [-2, -15]);
    r(-0.6, -20, 1.2, 3, "#b93d2d");
    // Dual brass steam exhaust chimneys
    for (const side of [-1, 1]) {
      r(side * 17.5 - 2, -37, 4, 7, "#b88247");
      r(side * 17.5 - 2.6, -38.5, 5.2, 2, "#f0cf88");
    }
  } else if (chain) {
    // Rotating brass 4-jar carousel rack + flared collector funnel
    p("#9a6938", [-17, -30], [-14, -40], [14, -40], [17, -30]);
    p("#d8a65a", [-15, -31], [-12, -39], [12, -39], [15, -31]);
    p("#47352c", [-11, -39], [11, -39], [8, -34], [-8, -34]);
    r(-15, -41, 30, 2.2, "#f8db93");
    // Side mini-jar rack holsters
    for (const side of [-1, 1]) {
      const hx = side * 16;
      r(hx - 2.5, -22, 5, 7, "#3a5b6a");
      r(hx - 1.5, -20, 3, 4, "#f5c678");
      r(hx - 2.2, -23, 4.4, 1.5, "#d8a556");
    }
  } else {
    // Classic grand brass cloud-collector funnel
    p("#996838", [-16, -31], [-17, -40], [-12, -43], [12, -43], [17, -40], [16, -31], [10, -29], [-10, -29]);
    p("#d7a65a", [-14, -32], [-15, -39], [-10, -41.5], [10, -41.5], [15, -39], [14, -32]);
    p("#3c2d25", [-12, -40], [12, -40], [8, -35], [-8, -35]);
    r(-15, -42, 30, 2, "#f7dc97");
  }
}

// ============================================================================
// 2. Live Animated Tower Flourishes (Spinning Vanes, Swinging Bell, Weather Cloud)
// ============================================================================

export interface ArtisanAnimPose {
  x: number;
  y: number;
  beat: number;
  age: number;
  load: number;
  accent: string;
  rich: boolean;
  weather: WeatherId;
  chimeBeat: number;
  path: string | null;
}

export function animateWindVane(ctx: CanvasRenderingContext2D, pose: ArtisanAnimPose) {
  const { x, y, beat, age, weather, path, rich } = pose;
  const form = artisanWeatherForm(weather);
  const formColor = form === "plain" ? pose.accent : artisanFormColor(form);
  const windy = weather === "gale" || weather === "sandstorm" || weather === "blizzard" || weather === "thunderstorm";
  const speed = windy ? 6.5 : 2.8;
  const spin = rich ? beat * speed + (age < 0.35 ? (1 - age / 0.35) * 4.5 : 0) : 0.4;

  // Glowing weather-reactive wind crystal inside chest astrolabe
  const glow = 0.72 + (rich ? 0.25 * Math.sin(beat * 4.2) : 0);
  ctx.save();
  ctx.globalAlpha = glow;
  diamond(ctx, x, y - 8, 2.2, formColor);
  diamond(ctx, x, y - 8, 1.1, "#ffffff");
  ctx.restore();

  // Top spinning bronze vane & wind cups / specialized rotor
  const topY = path === "reaper-vane" ? y - 24.5 : path === "twin-gale" ? y - 22.5 : y - 21.5;
  const rx = path === "reaper-vane" ? 8.5 : path === "twin-gale" ? 8 : 6.8;
  const cos = Math.cos(spin);
  const sin = Math.sin(spin);

  if (path === "reaper-vane") {
    // Floating gilded crescent scythe spinning at apex
    ctx.save();
    ctx.translate(x, topY);
    ctx.rotate(spin * 0.85);
    box(ctx, -rx, -1.2, rx * 2, 2.2, "#c89649");
    box(ctx, -rx + 1, -1.6, rx * 1.6, 1.3, "#fff0b5");
    // Curved crescent tips
    box(ctx, rx - 3, -4.2, 3.2, 3.2, formColor);
    box(ctx, -rx, 1, 3.2, 3.2, formColor);
    diamond(ctx, 0, 0, 2.2, "#ffe89e");
    ctx.restore();
  } else if (path === "twin-gale") {
    // Counter-rotating X twin rotors
    for (const dir of [-1, 1]) {
      const a = spin * dir + (dir > 0 ? 0 : Math.PI / 2);
      const dx = Math.cos(a) * rx;
      const dy = Math.sin(a) * 3.2;
      linePixels(ctx, x - dx, topY - dy, x + dx, topY + dy, dir > 0 ? "#f2d282" : formColor, 0.9, 1.4);
      diamond(ctx, x + dx, topY + dy, 1.3, "#eafff7");
      diamond(ctx, x - dx, topY - dy, 1.3, formColor);
    }
    diamond(ctx, x, topY, 1.8, "#ffffff");
  } else {
    // Elegant brass pointer arrow + spinning anemometer cups
    const ax = cos * rx;
    const ay = sin * 2.5;
    linePixels(ctx, x - ax, topY - ay, x + ax, topY + ay, "#f0ce84", 0.9, 1.3);
    diamond(ctx, x + ax, topY + ay, 1.6, formColor);
    box(ctx, x - ax - 1.4, topY - ay - 1, 2.8, 2, "#b58542");
    const cx2 = -sin * 4.5;
    const cy2 = cos * 1.8;
    box(ctx, x + cx2 - 1, topY + cy2 - 1, 2, 2, "#e8c47a");
    box(ctx, x - cx2 - 1, topY - cy2 - 1, 2, 2, "#c09352");
  }

  // Orbiting ambient breeze ribbons on live battlefield
  if (rich) {
    const ribbon = (beat * (windy ? 3.8 : 2.1)) % (Math.PI * 2);
    const px = x + Math.cos(ribbon) * 8.5;
    const py = y - 13 + Math.sin(ribbon) * 3.2;
    box(ctx, px - 1.5, py, 3, 1, formColor);
    box(ctx, px - 3, py + 0.5, 1.5, 0.8, "#ffffffaa");
  }
}

export function animateChimeBelfry(ctx: CanvasRenderingContext2D, pose: ArtisanAnimPose) {
  const { x, y, beat, age, weather, path, rich, chimeBeat } = pose;
  const form = artisanWeatherForm(weather);
  const wet = weather === "downpour" || weather === "thunderstorm";
  const cycle = wet ? 3 : 4;
  const bellColor = path === "beacon-bell" ? "#b7f0df" : "#f4cf7a";
  const swing = rich
    ? (age < 0.55 ? Math.sin(age * 24) * Math.exp(-age * 4.5) * 3.2 : Math.sin(beat * 2.1) * 0.65)
    : 0;

  // Swinging suspended bronze bell inside the chamber
  const bx = x + swing;
  const by = y - 10.5;
  box(ctx, x - 0.8, y - 13.5, 1.6, 3, "#8b6334");
  box(ctx, bx - 3.2, by - 1, 6.4, 4.5, "#6b4924");
  box(ctx, bx - 2.6, by - 0.6, 5.2, 3.8, "#d4a34c");
  box(ctx, bx - 3.8, by + 2.4, 7.6, 1.8, "#f3d485");
  box(ctx, bx - 1.8, by, 1.6, 2.4, "#fff2c0");
  // Clapper bead
  box(ctx, bx + swing * 0.35 - 0.9, by + 3.8, 1.8, 1.6, bellColor);

  // Beat rhythm indicator gems along the upper eave (shows 1..3/4 progress to big knockback!)
  const filled = chimeBeat % cycle;
  const spacing = 3.2;
  const startX = x - ((cycle - 1) * spacing) / 2;
  for (let i = 0; i < cycle; i++) {
    const lit = i < filled || (rich && age < 0.28 && filled === 0);
    const isFinalGem = i === cycle - 1;
    const gx = startX + i * spacing;
    const gy = y - 16.2;
    box(ctx, gx - 1, gy - 1, 2, 2, "#242c30");
    if (lit) {
      box(ctx, gx - 0.7, gy - 0.7, 1.5, 1.5, isFinalGem ? "#fff5b8" : bellColor);
    } else if (isFinalGem) {
      box(ctx, gx - 0.5, gy - 0.5, 1, 1, "#877149");
    }
  }

  // Specialization live flourishes
  if (path === "beacon-bell") {
    const orbY = y - 23.5 + (rich ? Math.sin(beat * 3.2) * 0.6 : 0);
    diamond(ctx, x, orbY, 2.3, "#9cf7e6");
    diamond(ctx, x, orbY, 1.1, "#ffffff");
    if (rich) {
      const a = beat * 2.1;
      for (let i = 0; i < 2; i++) {
        const ox = x + Math.cos(a + i * Math.PI) * 5.2;
        const oy = orbY + Math.sin(a + i * Math.PI) * 2.0;
        box(ctx, ox - 0.6, oy - 0.6, 1.3, 1.3, "#d8fff6");
      }
    }
  } else if (path === "echo-bell" && rich && age < 0.45) {
    const pulse = 1 - age / 0.45;
    ctx.save();
    ctx.globalAlpha = pulse * 0.85;
    for (const side of [-1, 1]) {
      diamond(ctx, x + side * 8, y - 10, 1.8, "#fff2b5");
    }
    ctx.restore();
  }

  // Weather resonance glint on bell rim
  if (rich && form !== "plain") {
    const glint = 0.4 + 0.4 * Math.sin(beat * 5.1);
    ctx.save();
    ctx.globalAlpha = glint;
    box(ctx, bx - 2.5, by + 2.5, 5, 0.9, artisanFormColor(form));
    ctx.restore();
  }
}

export function animateCloudJar(ctx: CanvasRenderingContext2D, pose: ArtisanAnimPose) {
  const { x, y, beat, age, weather, path, rich, load } = pose;
  const form = artisanWeatherForm(weather);
  const liquidColor = artisanFormColor(form);

  // Bubbling weather liquid inside the central glass chamber
  const fillRatio = 0.45 + Math.min(1, load) * 0.45;
  const chamberBottom = y - 4.2;
  const liquidH = Math.max(2.5, 8.2 * fillRatio);
  box(ctx, x - 4.4, chamberBottom - liquidH, 8.8, liquidH, liquidColor);
  box(ctx, x - 4.4, chamberBottom - liquidH, 8.8, 1.1, "#ffffffaa");
  // Rising alchemical bubbles inside jar
  if (rich) {
    for (let i = 0; i < 2; i++) {
      const p = (beat * 1.2 + i * 0.52) % 1;
      const bx = x + (i === 0 ? -1.8 : 2.0) + Math.sin(beat * 3 + i) * 0.6;
      const by = chamberBottom - 1 - p * (liquidH - 1.2);
      box(ctx, bx, by, 1.1, 1.1, "#ffffffcc");
    }
  }

  // Hovering miniature weather cloud above the brass collector funnel!
  const cloudY = (path === "pressure-jar" ? y - 26.5 : y - 24.5) + (rich ? Math.sin(beat * 2.8) * 0.85 : 0);
  const cloudDark =
    form === "wet" ? "#3b6b8c"
      : form === "ember" ? "#7a392b"
      : form === "miasma" ? "#547044"
      : form === "wind" ? "#8b6d41"
      : form === "frost" ? "#6b9db8"
      : "#7b919c";
  const cloudMain =
    form === "wet" ? "#9bdfff"
      : form === "ember" ? "#ffad66"
      : form === "miasma" ? "#c9f086"
      : form === "wind" ? "#f2d699"
      : form === "frost" ? "#e4faff"
      : "#eef7fa";

  // Pixel mini-cloud silhouette + bright puff
  box(ctx, x - 6.2, cloudY - 1.2, 12.4, 3.4, cloudDark);
  box(ctx, x - 4.2, cloudY - 3.2, 8.4, 2.5, cloudDark);
  box(ctx, x - 5.2, cloudY - 1.4, 10.4, 2.6, cloudMain);
  box(ctx, x - 3.2, cloudY - 2.9, 6.4, 2.2, "#ffffff");

  // Falling weather droplets from cloud into brass funnel
  if (rich) {
    const drop = (beat * 2.2) % 1;
    box(ctx, x - 0.5, cloudY + 2 + drop * 4.5, 1.2, 1.8, liquidColor);
    if (form === "wet" && Math.sin(beat * 11) > 0.78) {
      box(ctx, x + 2, cloudY + 1.5, 1.2, 2.5, "#fff8b0");
    }
    if (age < 0.35) {
      diamond(ctx, x, cloudY - 0.5, 2.2, "#ffffff");
    }
  }
}

// ============================================================================
// 3. Battlefield Projectiles, Ground Weather Zones, Jars & Effects
// ============================================================================

export function drawBoomerangBlades(
  ctx: CanvasRenderingContext2D,
  blades: readonly BoomerangBlade[],
  still: boolean,
) {
  for (const blade of blades) {
    const px = blade.x * CELL + 8;
    const py = blade.y * CELL + 4;
    const big = blade.path === "reaper-vane";
    const r = big ? 7.5 : blade.path === "twin-gale" ? 4.6 : 5.4;
    const spin = still ? 0.6 : blade.spin;

    ctx.save();
    // Glowing motion halo
    if (blade.phase === "hover") {
      pixelRing(ctx, px, py, r + 3.5, 16, blade.color, 0.72);
      pixelRing(ctx, px, py, r + 1.2, 12, "#fff9d8", 0.55);
    } else if (!still) {
      pixelRing(ctx, px, py, r + 1.2, 10, blade.color, 0.38);
    }

    ctx.translate(px, py);
    ctx.rotate(spin);

    // Swept dual-wing pixel boomerang crescent
    box(ctx, -r, -1.6, r * 2, 3.2, "#2a312c");
    box(ctx, -r + 0.8, -1.2, r * 2 - 1.6, 2.2, blade.color);
    box(ctx, -r + 1.5, -1.2, r * 1.4, 1.0, "#fff8dc");
    // Wing tips
    box(ctx, r - 2.6, -3.6, 2.8, 3.2, blade.color);
    box(ctx, -r, 0.6, 2.8, 3.2, blade.color);
    // Center bronze hub
    diamond(ctx, 0, 0, big ? 2.1 : 1.4, "#fff6cf");
    ctx.restore();

    // Weather-specific trailing sparks
    if (!still) {
      const trailA = spin + Math.PI;
      const tx = px + Math.cos(trailA) * (r + 2);
      const ty = py + Math.sin(trailA) * (r * 0.6);
      if (blade.form === "ember") {
        box(ctx, tx, ty, 2, 2, "#ffae54");
        box(ctx, tx - 2, ty - 1, 1.2, 1.2, "#fff0a8");
      } else if (blade.form === "frost") {
        diamond(ctx, tx, ty, 1.4, "#e6fbff");
      } else if (blade.form === "wet") {
        box(ctx, tx, ty, 1.8, 1.5, "#8fe6ff");
      } else if (blade.form === "miasma") {
        box(ctx, tx, ty, 2, 1.6, "#b8f06a");
      } else if (blade.form === "wind") {
        box(ctx, tx - 1, ty, 3, 1, "#f5dfa0");
      }
    }
  }
}

export function drawWeatherZonesAndJars(
  ctx: CanvasRenderingContext2D,
  zones: readonly WeatherZone[],
  jars: readonly WeatherJar[],
  time: number,
  still: boolean,
) {
  // 1. Ground weather zones (drawn beneath units)
  for (const zone of zones) {
    const cx = zone.x * CELL + 8;
    const cy = zone.y * CELL + 9;
    const r = zone.radius * CELL;
    const remain = Math.max(0, zone.until - time);
    const fade = Math.min(1, remain / 0.45);
    const pulse = still ? 0 : Math.sin(time * 4.5 + cx * 0.1) * 0.06;

    ctx.save();
    ctx.globalAlpha = (0.34 + pulse) * fade;
    ctx.fillStyle = zone.color;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * 0.66, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    pixelOval(ctx, cx, cy, r, r * 0.66, 28, zone.color, 0.75 * fade);

    // Distinct weather surface details
    if (zone.form === "wet") {
      // Shimmering electric puddle ripples
      pixelOval(ctx, cx, cy, r * 0.58, r * 0.36, 18, "#d4f6ff", 0.55 * fade);
      if (!still && Math.sin(time * 9 + cx) > 0.3) {
        box(ctx, cx - 3, cy - 1, 2, 1, "#ffffff");
        box(ctx, cx + 2, cy + 1, 2, 1, "#a2ecff");
      }
    } else if (zone.form === "wind") {
      // Swirling quicksand rings
      const rot = still ? 0 : time * 2.2;
      for (let i = 0; i < 4; i++) {
        const a = rot + (i * Math.PI) / 2;
        box(ctx, cx + Math.cos(a) * r * 0.55, cy + Math.sin(a) * r * 0.34, 2.5, 1.2, "#f2d896");
      }
    } else if (zone.form === "ember") {
      // Burning tar pool with flickering embers
      for (let i = 0; i < 4; i++) {
        const phase = still ? i * 0.25 : (time * 1.9 + i * 0.27) % 1;
        const fx = cx + Math.cos(i * 1.9 + cx) * r * 0.45;
        const fy = cy + Math.sin(i * 1.7) * r * 0.25 - phase * 6;
        box(ctx, fx, fy, 1.6, 2.2, phase < 0.5 ? "#ffe58c" : "#ff7e38");
      }
    } else if (zone.form === "frost") {
      // Glossy slick ice sheet
      linePixels(ctx, cx - r * 0.5, cy - r * 0.12, cx + r * 0.35, cy - r * 0.2, "#ffffffcc", 2, 1.2);
      linePixels(ctx, cx - r * 0.25, cy + r * 0.16, cx + r * 0.45, cy + r * 0.08, "#e6fbffaa", 2.2, 1);
    } else if (zone.form === "plain") {
      // Glimmer dew motes
      for (let i = 0; i < 3; i++) {
        const a = (still ? i * 2 : time * 1.4 + i * 2.1);
        diamond(ctx, cx + Math.cos(a) * r * 0.48, cy + Math.sin(a) * r * 0.3, 1.2, "#fff7c8");
      }
    }

    // Floating miasma bubbles
    if (zone.bubbles) {
      for (const bubble of zone.bubbles) {
        if (bubble.popped) continue;
        const bx = bubble.x * CELL + 8;
        const by = bubble.y * CELL + 6 + (still ? 0 : Math.sin(time * 5 + bx) * 1.5);
        box(ctx, bx - 2.2, by - 2.2, 4.4, 4.4, "#4b6939");
        box(ctx, bx - 1.6, by - 1.6, 3.2, 3.2, "#b9f062");
        box(ctx, bx - 1.0, by - 1.2, 1.1, 1.1, "#f2ffd4");
      }
    }
  }

  // 2. Armed weather jars resting on the road
  for (const jar of jars) {
    const jx = jar.x * CELL + 8;
    const jy = jar.y * CELL + 8;
    const big = jar.path === "pressure-jar";
    const s = big ? 1.35 : 1;
    const bob = still ? 0 : Math.sin(time * 4.2 + jar.id * 1.3) * 0.7;
    const armedChain = jar.detonateAt !== undefined;

    // Ground glow shadow ring
    pixelOval(ctx, jx, jy + 2.5, (big ? 7 : 5), (big ? 4 : 3), 14, armedChain ? "#ffea8a" : jar.color, armedChain ? 0.9 : 0.48);

    ctx.save();
    ctx.translate(jx, jy - 1 + bob);
    ctx.scale(s, s);
    // Cute luminous pixel alchemy jar with cork & brass rim
    box(ctx, -3.2, -3.2, 6.4, 6.4, "#23333b");
    box(ctx, -2.4, -2.2, 4.8, 4.6, jar.color);
    box(ctx, -1.8, -1.8, 1.4, 3.2, "#ffffffbb");
    box(ctx, -2.4, -3.6, 4.8, 1.4, "#d9a959");
    box(ctx, -1.5, -4.8, 3, 1.4, "#94643f");
    if (armedChain) {
      diamond(ctx, 0, -5.5, 1.8, "#fff5b0");
    }
    ctx.restore();
  }
}

export function drawArtisanEffect(
  ctx: CanvasRenderingContext2D,
  effect: Effect,
  reducedMotion: boolean,
): boolean {
  const { kind, x, y, life, total, color, radius } = effect;
  const px = x * CELL + 8;
  const py = y * CELL + 8;
  const t = 1 - life / total;

  if (kind === "chime-wave" || kind === "chime-big") {
    const big = kind === "chime-big";
    const reach = (radius ?? 2.5) * CELL;
    const currentR = reach * (0.18 + 0.85 * t);
    ctx.save();
    pixelOval(ctx, px, py, currentR, currentR * 0.72, big ? 36 : 24, color, (1 - t) * (big ? 0.95 : 0.65));
    if (big) {
      pixelOval(ctx, px, py, currentR * 0.74, currentR * 0.53, 24, "#fff8d2", (1 - t) * 0.85);
      if (!reducedMotion && t < 0.45) {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + t * 1.4;
          diamond(ctx, px + Math.cos(a) * currentR * 0.85, py + Math.sin(a) * currentR * 0.6, 1.5, "#fff5bd");
        }
      }
    }
    ctx.restore();
    return true;
  }

  if (kind === "chime-dot-pop") {
    ctx.save();
    ctx.globalAlpha = 1 - t;
    diamond(ctx, px, py - 4 - t * 6, 2.4 * (1 - t * 0.4), color);
    pixelRing(ctx, px, py - 2, 3 + t * 9, 12, "#fff3bd", 1 - t);
    ctx.restore();
    return true;
  }

  if (kind === "wind-splash") {
    const reach = (radius ?? 0.95) * CELL;
    ctx.save();
    pixelOval(ctx, px, py, reach * (0.25 + 0.8 * t), reach * 0.55 * (0.25 + 0.8 * t), 20, "#7ddbff", (1 - t) * 0.85);
    for (let i = 0; i < (reducedMotion ? 4 : 8); i++) {
      const a = (i / 8) * Math.PI * 2 + t;
      const d = reach * t * 0.9;
      box(ctx, px + Math.cos(a) * d, py + Math.sin(a) * d * 0.55 - Math.sin(t * Math.PI) * 5, 1.8, 1.8, i % 2 ? "#e8faff" : "#7ddbff");
    }
    ctx.restore();
    return true;
  }

  if (kind === "jar-throw" && effect.pathPoints && effect.pathPoints.length >= 2) {
    const [from, to] = effect.pathPoints;
    const fx = from[0] * CELL + 8;
    const fy = from[1] * CELL - 4;
    const tx = to[0] * CELL + 8;
    const ty = to[1] * CELL + 8;
    const arc = Math.sin(t * Math.PI) * (reducedMotion ? 6 : 16);
    const cx = fx + (tx - fx) * t;
    const cy = fy + (ty - fy) * t - arc;
    ctx.save();
    box(ctx, cx - 2.6, cy - 2.6, 5.2, 5.2, "#24353d");
    box(ctx, cx - 1.8, cy - 1.8, 3.6, 3.6, color);
    box(ctx, cx - 1.2, cy - 1.4, 1.2, 1.8, "#ffffffcc");
    ctx.restore();
    return true;
  }

  if (kind === "jar-blast" || kind === "jar-oil-flare") {
    const reach = (radius ?? 1.2) * CELL;
    ctx.save();
    ctx.globalAlpha = 1 - t;
    pixelOval(ctx, px, py, reach * (0.3 + 0.78 * t), reach * 0.65 * (0.3 + 0.78 * t), 24, color, (1 - t) * 0.9);
    if (t < 0.4) diamond(ctx, px, py - 3, kind === "jar-oil-flare" ? 4.5 : 3.2, "#fff8d6");
    for (let i = 0; i < (reducedMotion ? 5 : 10); i++) {
      const a = i * 2.399 + t * 1.5;
      const d = reach * (0.2 + 0.85 * t) * (0.6 + (i % 3) * 0.16);
      const sx = px + Math.cos(a) * d;
      const sy = py + Math.sin(a) * d * 0.55 - Math.sin(t * Math.PI) * (5 + (i % 3) * 3);
      box(ctx, sx, sy, i % 2 ? 2 : 1.4, i % 2 ? 2 : 1.4, i % 3 === 0 ? "#ffffff" : color);
    }
    ctx.restore();
    return true;
  }

  if (kind === "jar-slip") {
    ctx.save();
    ctx.globalAlpha = 1 - t;
    for (let i = 0; i < 3; i++) {
      const a = t * 5 + (i * Math.PI * 2) / 3;
      diamond(ctx, px + Math.cos(a) * 5, py - 8 + Math.sin(a) * 2, 1.2, "#e8fbff");
    }
    ctx.restore();
    return true;
  }

  return false;
}
