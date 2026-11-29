import type { DefenseGame } from "../engine/defense.ts";
import type { GuardPost } from "../engine/guards.ts";
import { CELL, dist2, overTunnel } from "../engine/route.ts";
import type { Level, Point, Tower } from "../engine/types.ts";
import { EMBER_WARM_ZONE_RADIUS, isSnowWeather } from "../engine/weather-synergy.ts";
import { box } from "./canvas.ts";

export interface SnowTreeAnchor {
  readonly x: number;
  readonly y: number;
  readonly size: number;
}

export interface SnowRoadSegment {
  readonly start: Point;
  readonly dx: number;
  readonly dy: number;
  readonly length: number;
}

interface SnowBurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  age: number;
  life: number;
  shade: string;
}

export interface BattleSnowState {
  readonly plotSnow: Float32Array;
  readonly towerSnow: Float32Array;
  readonly soldRing: Float32Array;
  readonly bursts: SnowBurstParticle[];
  step(game: DefenseGame, snowCover: number, still: boolean): void;
}

const SNOW_SHADOW = "#b4d5e3";
const SNOW_MAIN = "#edf9fc";
const SNOW_BRIGHT = "#ffffff";

function signatureAt(game: DefenseGame, plotIndex: number): string {
  const tower = game.towers.get(plotIndex);
  if (tower) return `t:${tower.type}:${tower.tier}:${tower.path ?? ""}`;
  const post = game.guardPosts.get(plotIndex);
  if (post) return `g:${post.type}:${post.tier}`;
  return "";
}

function isPlotWarmed(game: DefenseGame, x: number, y: number): boolean {
  if (!isSnowWeather(game.weatherId)) return false;
  const r2 = EMBER_WARM_ZONE_RADIUS ** 2;
  for (const tower of game.towers.values()) {
    if (tower.type === "ember" && !tower.frost && dist2(x, y, tower.x, tower.y) <= r2)
      return true;
  }
  return false;
}

export function createBattleSnowState(plotCount: number): BattleSnowState {
  const plotSnow = new Float32Array(plotCount);
  const towerSnow = new Float32Array(plotCount);
  const soldRing = new Float32Array(plotCount);
  const lastSig: string[] = Array.from({ length: plotCount }, () => "");
  const bursts: SnowBurstParticle[] = [];
  let lastTime = 0;
  let initialized = false;

  const emitSnowBurst = (
    cx: number,
    cy: number,
    count: number,
    spreadY: number,
    seed: number,
    still: boolean,
  ) => {
    if (still || bursts.length > 140) return;
    for (let i = 0; i < count; i++) {
      const angle = ((i + 0.5) / count) * Math.PI * 2 + (seed % 7) * 0.4;
      const speed = 7 + ((seed * 13 + i * 29) % 11);
      bursts.push({
        x: cx + Math.cos(angle) * 3,
        y: cy + spreadY * ((i % 3) * 0.5 - 0.5),
        vx: Math.cos(angle) * speed,
        vy: -5 - ((i * 7 + seed) % 8),
        size: i % 3 === 0 ? 2 : 1.3,
        age: 0,
        life: 0.52 + (i % 4) * 0.12,
        shade: i % 2 === 0 ? SNOW_BRIGHT : SNOW_MAIN,
      });
    }
  };

  return {
    plotSnow,
    towerSnow,
    soldRing,
    bursts,
    step(game: DefenseGame, snowCover: number, still: boolean) {
      if (game.time < lastTime) {
        plotSnow.fill(0);
        towerSnow.fill(0);
        soldRing.fill(0);
        bursts.length = 0;
        lastSig.fill("");
        initialized = false;
      }
      const dt = Math.min(0.2, Math.max(0, game.time - lastTime));
      lastTime = game.time;

      for (let i = 0; i < bursts.length; ) {
        const p = bursts[i];
        p.age += dt;
        if (p.age >= p.life) {
          bursts.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 26 * dt;
        p.vx *= Math.max(0, 1 - 2.4 * dt);
        i++;
      }

      const plots = game.level.plots;
      for (let i = 0; i < plots.length; i++) {
        const [tx, ty] = plots[i];
        const sig = signatureAt(game, i);
        const prev = lastSig[i];
        const cx = tx * CELL + 8;
        const cy = ty * CELL + 8;

        if (!initialized) {
          lastSig[i] = sig;
          if (!sig) plotSnow[i] = snowCover;
          continue;
        }

        if (sig !== prev) {
          if (!prev && sig) {
            // Built on plot: brush snow off the plot pad; newly constructed tower starts clean.
            if (plotSnow[i] > 0.06) emitSnowBurst(cx, cy, 8, 3, i + Math.floor(game.time * 10), still);
            plotSnow[i] = 0;
            towerSnow[i] = 0;
            soldRing[i] = 0;
          } else if (prev && !sig) {
            // Sold tower: expose clean snow-free footprint beneath where the tower stood, shed snow from the dismantled roof.
            const shed = Math.max(towerSnow[i], snowCover * 0.45);
            if (shed > 0.05) {
              emitSnowBurst(cx, cy - 6, Math.round(7 + shed * 9), 8, i * 3 + Math.floor(game.time * 10), still);
              soldRing[i] = Math.min(1, Math.max(snowCover, shed));
            }
            plotSnow[i] = 0;
            towerSnow[i] = 0;
          } else {
            // Upgraded tower: shake off roof snow.
            if (towerSnow[i] > 0.06) emitSnowBurst(cx, cy - 10, 7, 5, i * 5 + Math.floor(game.time * 10), still);
            towerSnow[i] = 0;
          }
          lastSig[i] = sig;
        }

        if (dt <= 0) continue;
        const warmed = isPlotWarmed(game, tx, ty);
        const target = warmed ? 0 : snowCover;

        if (!sig) {
          // Empty plot pad gradually accumulates snow back after being cleared/sold.
          const rate = target > plotSnow[i] ? 0.07 : warmed ? 0.5 : 0.08;
          plotSnow[i] = moveToward(plotSnow[i], target, rate * dt);
          towerSnow[i] = 0;
          if (soldRing[i] > 0) {
            const fade = snowCover > 0.05 ? 0.11 : 0.35;
            soldRing[i] = Math.max(0, soldRing[i] - fade * dt);
          }
        } else {
          plotSnow[i] = 0;
          soldRing[i] = 0;
          const tower = game.towers.get(i);
          const isEmber = tower?.type === "ember";
          const towerTarget = warmed || isEmber ? 0 : snowCover;
          const rate = towerTarget > towerSnow[i] ? 0.06 : warmed || isEmber ? 0.55 : 0.09;
          towerSnow[i] = moveToward(towerSnow[i], towerTarget, rate * dt);
          if (tower && !tower.frost && game.time - tower.fired < 0.06 && towerSnow[i] > 0.12) {
            towerSnow[i] = Math.max(0.08, towerSnow[i] - 0.05 * dt * 10);
          }
        }
      }
      initialized = true;
    },
  };
}

function moveToward(current: number, target: number, delta: number): number {
  if (current < target) return Math.min(target, current + delta);
  return Math.max(target, current - delta);
}

/**
 * Draw sculpted pixel snowbanks along both shoulders of road segments,
 * thicker in blizzard, skipping water/bridges and mine tunnels.
 */
export function drawRoadSnow(
  ctx: CanvasRenderingContext2D,
  segments: readonly SnowRoadSegment[],
  snowCover: number,
  isWater: (x: number, y: number) => boolean,
  tunnels: NonNullable<Level["tunnels"]>,
  seed: number,
) {
  if (snowCover <= 0.02 || !segments.length) return;
  const heavy = Math.max(0, (snowCover - 0.35) / 0.65);
  const bankThick = 1.1 + snowCover * 2.1 + heavy * 0.7;
  ctx.save();
  ctx.globalAlpha = Math.min(0.95, 0.35 + snowCover * 0.65);

  for (let sIdx = 0; sIdx < segments.length; sIdx++) {
    const part = segments[sIdx];
    const sx = Math.sign(part.dx);
    const sy = Math.sign(part.dy);
    const totalPx = part.length * CELL;
    const step = 4;

    for (let d = 2; d < totalPx - 2; d += step) {
      const hash = ((sIdx * 97 + d * 31 + seed) >>> 0) % 100;
      const cx = part.start[0] * CELL + 8 + d * sx;
      const cy = part.start[1] * CELL + 8 + d * sy;
      if (isWater(cx, cy)) continue;
      if (tunnels.some((t) => overTunnel(t, cx / CELL, cy / CELL))) continue;

      const wobble = ((hash % 5) - 2) * 0.45;
      const len = step + 1.5;

      for (const side of [-1, 1]) {
        const edgeOffset = side * (7.2 - bankThick * 0.32) + wobble * 0.4;
        const bx = cx - edgeOffset * sy;
        const by = cy + edgeOffset * sx;
        if (isWater(bx, by)) continue;

        if (sx !== 0) {
          // Horizontal road segment: snowbank runs horizontally along top/bottom shoulder
          const yTop = side < 0 ? by - bankThick * 0.6 : by - bankThick * 0.35;
          box(ctx, bx - len * 0.5, yTop + bankThick * 0.65, len, Math.max(0.8, bankThick * 0.5), SNOW_SHADOW);
          box(ctx, bx - len * 0.5, yTop, len, Math.max(1, bankThick * 0.75), SNOW_MAIN);
          if (hash % 3 === 0) box(ctx, bx - len * 0.3, yTop, len * 0.6, 0.8, SNOW_BRIGHT);
        } else {
          // Vertical road segment: snowbank runs vertically along left/right shoulder
          const xLeft = side < 0 ? bx - bankThick * 0.6 : bx - bankThick * 0.35;
          box(ctx, xLeft + (side < 0 ? bankThick * 0.5 : -0.4), by - len * 0.5, Math.max(0.8, bankThick * 0.5), len, SNOW_SHADOW);
          box(ctx, xLeft, by - len * 0.5, Math.max(1, bankThick * 0.75), len, SNOW_MAIN);
          if (hash % 3 === 0) box(ctx, xLeft, by - len * 0.3, 0.8, len * 0.6, SNOW_BRIGHT);
        }
      }

      // Wind-swept snow drifts on the road surface during blizzard
      if (heavy > 0.15 && hash < 24) {
        ctx.globalAlpha = Math.min(0.6, heavy * 0.52);
        const across = ((hash % 7) - 3) * 1.4;
        const px = cx - across * sy;
        const py = cy + across * sx;
        box(ctx, px - 2, py - 0.5, 4.2, 1.1, SNOW_MAIN);
        ctx.globalAlpha = Math.min(0.95, 0.35 + snowCover * 0.65);
      }
    }
  }
  ctx.restore();
}

/**
 * Draw layered pixel snow caps on frost pines so foliage accumulates real thickness.
 */
export function drawTreeSnow(
  ctx: CanvasRenderingContext2D,
  trees: readonly SnowTreeAnchor[],
  snowCover: number,
) {
  if (snowCover <= 0.02 || !trees.length) return;
  const heavy = Math.max(0, (snowCover - 0.35) / 0.65);
  const hScale = 0.85 + snowCover * 1.15 + heavy * 0.65;
  ctx.save();
  ctx.globalAlpha = Math.min(0.96, 0.36 + snowCover * 0.64);
  for (const { x, y, size } of trees) {
    const b = (dx: number, dy: number, w: number, h: number, color: string) =>
      box(ctx, x + dx * size, y + dy * size, Math.max(1, w * size), Math.max(0.75, h * size), color);

    // Top crown snow cap
    b(-2, -20.5, 4, 1.1 * hScale, SNOW_SHADOW);
    b(-1.5, -21.2, 3, 1.0 * hScale, SNOW_MAIN);
    b(-0.5, -21.6, 1.6, 0.7 * hScale, SNOW_BRIGHT);

    // Middle tier snow cap
    b(-4.5, -14.2, 9, 1.15 * hScale, SNOW_SHADOW);
    b(-4, -15, 8, 1.0 * hScale, SNOW_MAIN);
    b(-2.5, -15.3, 5, 0.65 * hScale, SNOW_BRIGHT);

    // Lower tier snow cap
    b(-6.5, -8.3, 13, 1.2 * hScale, SNOW_SHADOW);
    b(-6, -9.1, 12, 1.05 * hScale, SNOW_MAIN);
    b(-4, -9.4, 7.5, 0.65 * hScale, SNOW_BRIGHT);
  }
  ctx.restore();
}

/**
 * Draw snow accumulated on an empty buildable plot pad, or the residual snow rim
 * left around a freshly exposed footprint right after selling a tower.
 */
export function drawPlotSnow(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  depth: number,
  soldRim: number,
) {
  if (depth <= 0.02 && soldRim <= 0.03) return;
  ctx.save();
  if (depth > 0.02) {
    const heavy = Math.max(0, (depth - 0.35) / 0.65);
    const padAlpha = Math.min(0.92, 0.3 + depth * 0.62);
    ctx.globalAlpha = padAlpha;
    // Soft snow cushion hugging the octagonal stone pad while leaving the center '+' legible
    box(ctx, px + 3, py + 2, 10, 2.2 + heavy * 1.1, SNOW_SHADOW);
    box(ctx, px + 3.5, py + 1.6, 9, 1.8 + heavy * 1.0, SNOW_MAIN);
    box(ctx, px + 5, py + 1.5, 6, 0.9, SNOW_BRIGHT);

    box(ctx, px + 2, py + 11.4 - heavy * 0.9, 12, 2.2 + heavy * 0.9, SNOW_SHADOW);
    box(ctx, px + 2.5, py + 10.8 - heavy * 0.8, 11, 1.9 + heavy * 0.8, SNOW_MAIN);

    box(ctx, px + 1.8, py + 4, 2.2 + heavy * 0.8, 7, SNOW_MAIN);
    box(ctx, px + 12 - heavy * 0.8, py + 4, 2.2 + heavy * 0.8, 7, SNOW_MAIN);

    if (depth > 0.25) {
      ctx.globalAlpha = Math.min(0.68, (depth - 0.2) * 0.82);
      box(ctx, px + 3.5, py + 3.5, 9, 8.5, SNOW_MAIN);
    }
  } else if (soldRim > 0.03) {
    // Freshly sold tower footprint: dark clean stone in center, disturbed snow rim around edges
    ctx.globalAlpha = Math.min(0.85, soldRim * 0.82);
    box(ctx, px + 2, py + 1.5, 12, 1.5, SNOW_MAIN);
    box(ctx, px + 2, py + 12.8, 12, 1.5, SNOW_SHADOW);
    box(ctx, px + 1.2, py + 3, 1.5, 10, SNOW_MAIN);
    box(ctx, px + 13.3, py + 3, 1.5, 10, SNOW_MAIN);
  }
  ctx.restore();
}

function snowPoly(ctx: CanvasRenderingContext2D, color: string, ...points: readonly [number, number][]) {
  if (!points.length) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
  ctx.fill();
}

function snowFooting(ctx: CanvasRenderingContext2D, span: number, lift: number) {
  const f = 5.5;
  snowPoly(
    ctx,
    SNOW_SHADOW,
    [-span, f - 1.5], [-span + 4, f - 3.5 - lift * 0.5], [-span + 10, f - 1],
    [span - 10, f - 1], [span - 4, f - 3.5 - lift * 0.5], [span, f - 1.5],
    [span - 4, f + 1.5], [-span + 4, f + 1.5],
  );
  snowPoly(
    ctx,
    SNOW_MAIN,
    [-span + 1, f - 2], [-span + 4.5, f - 3.6 - lift * 0.7], [-span + 9, f - 1.6],
    [-span + 6, f + 0.5], [-span + 2, f],
  );
  snowPoly(
    ctx,
    SNOW_MAIN,
    [span - 9, f - 1.6], [span - 4.5, f - 3.6 - lift * 0.7], [span - 1, f - 2],
    [span - 2, f], [span - 6, f + 0.5],
  );
}

/**
 * Draw per-tower custom sculpted snow in the exact 2x local sprite coordinate system
 * used by tower-art.ts / regional-tower-art.ts / frost-watch-art.ts, so snow always
 * hugs each tower's actual eaves, shoulders, and plinth without ever floating off the sprite.
 */
export function drawTowerSnow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  tower: Tower,
  depth: number,
  time = Infinity,
) {
  if (depth <= 0.04 || tower.frost || tower.type === "ember") return;
  // Skip during brief build/upgrade squash-and-stretch transition so snow never detaches
  if (
    (tower.builtAt !== undefined && time - tower.builtAt < 0.36) ||
    (tower.upgradedAt !== undefined && time - tower.upgradedAt < 0.36)
  ) return;

  const heavy = Math.max(0, (depth - 0.35) / 0.65);
  const lift = 0.8 + depth * 1.4 + heavy * 1.8;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(0.5, 0.5);
  ctx.globalAlpha = Math.min(0.95, 0.38 + depth * 0.6);

  switch (tower.type) {
    case "arrow":
      // Flat timber lookout platform eaves + plinth footing
      snowFooting(ctx, 16, lift);
      snowPoly(ctx, SNOW_SHADOW,
        [-15, -37], [-13, -41 - lift], [12, -41 - lift], [16, -36], [13, -34], [-13, -35]);
      snowPoly(ctx, SNOW_MAIN,
        [-14, -38], [-12, -41.2 - lift], [11, -41.2 - lift], [15, -37], [11, -36], [-11, -36.5]);
      snowPoly(ctx, SNOW_BRIGHT,
        [-10, -40.5 - lift * 0.85], [8, -40.5 - lift * 0.85], [6, -39], [-8, -39]);
      break;

    case "cannon":
      // Left & right stone gun-carriage shoulders only (leaves rotating barrel completely clear)
      snowFooting(ctx, 23, lift);
      for (const side of [-1, 1]) {
        const x = side * 16;
        snowPoly(ctx, SNOW_SHADOW,
          [x - 6, -8], [x - 4, -12.5 - lift * 0.85], [x + 4, -12.5 - lift * 0.85], [x + 6, -8.5], [x + 3, -6.5], [x - 4, -6.5]);
        snowPoly(ctx, SNOW_MAIN,
          [x - 5, -9], [x - 3, -12.5 - lift], [x + 3.5, -12.5 - lift], [x + 5, -9.5], [x + 2, -8], [x - 3, -8]);
        box(ctx, x - 2, -12.5 - lift * 0.9, 4.5, 1.4, SNOW_BRIGHT);
      }
      break;

    case "ballista":
      // Diagonal steel buttress slopes on left & right (leaves bow arms clear)
      snowFooting(ctx, 24, lift);
      snowPoly(ctx, SNOW_SHADOW,
        [-19, -12], [-14, -26 - lift * 0.7], [-9, -25 - lift * 0.5], [-13, -14], [-16, -11]);
      snowPoly(ctx, SNOW_MAIN,
        [-18, -14], [-14, -26 - lift * 0.85], [-11, -24.5 - lift * 0.6], [-14, -15]);
      snowPoly(ctx, SNOW_SHADOW,
        [10, -25 - lift * 0.5], [15, -26 - lift * 0.7], [20, -12], [16, -11], [13, -15]);
      snowPoly(ctx, SNOW_MAIN,
        [11, -24.5 - lift * 0.6], [14.5, -26 - lift * 0.85], [19, -14], [15.5, -14]);
      break;

    case "frost":
      // Side ice-shoulder drifts flanking the crystal plinth (leaves glowing spire tip unobstructed)
      snowFooting(ctx, 21, lift);
      for (const side of [-1, 1]) {
        const x = side * 14;
        snowPoly(ctx, SNOW_SHADOW,
          [x - 5.5, -1], [x - 1, -13 - lift * 0.8], [x + 4.5, -9 - lift * 0.4], [x + 6, -3], [x + 1, 1]);
        snowPoly(ctx, SNOW_MAIN,
          [x - 4, -2], [x - 1, -12 - lift], [x + 3, -8.5 - lift * 0.4], [x + 4, -4], [x, -1]);
      }
      break;

    case "storm":
      // Dual flanking spire ledges around the copper coil (leaves central orb clear)
      snowFooting(ctx, 17, lift);
      snowPoly(ctx, SNOW_SHADOW,
        [-15.5, -47], [-11, -52.5 - lift], [-6.5, -50.5 - lift * 0.6], [-7.5, -47], [-12.5, -45.5]);
      snowPoly(ctx, SNOW_MAIN,
        [-14.5, -48], [-11, -52.5 - lift], [-7.5, -50.5 - lift * 0.6], [-9, -48], [-12, -47.5]);
      snowPoly(ctx, SNOW_SHADOW,
        [6.5, -49.5 - lift * 0.5], [10.5, -52.5 - lift], [15, -50.5 - lift * 0.6], [15.5, -47], [11.5, -47]);
      snowPoly(ctx, SNOW_MAIN,
        [7.5, -49.5 - lift * 0.5], [10.5, -52.5 - lift], [14, -50.5 - lift * 0.6], [14, -48], [11, -48.5]);
      break;

    case "net":
      // Wide crossbar eaves on left and right
      snowFooting(ctx, 22, lift);
      snowPoly(ctx, SNOW_SHADOW,
        [-21, -38], [-17, -42.5 - lift], [-4, -41.5 - lift * 0.7], [0, -39], [-15, -37], [-19, -35]);
      snowPoly(ctx, SNOW_MAIN,
        [-20, -39], [-16.5, -42.5 - lift], [-5, -41.5 - lift * 0.7], [-2, -39.5], [-14, -38.5]);
      snowPoly(ctx, SNOW_SHADOW,
        [9, -40.5 - lift * 0.6], [17, -41.5 - lift], [21.5, -38.5], [22, -35], [17, -37], [11, -38.5]);
      snowPoly(ctx, SNOW_MAIN,
        [10, -40.5 - lift * 0.6], [17, -41.5 - lift], [20.5, -38.5], [17, -38], [12, -39]);
      break;

    case "prism":
      // Curved upper arch frame flanking the prism lens
      snowFooting(ctx, 18, lift);
      snowPoly(ctx, SNOW_SHADOW,
        [-14.5, -43], [-10, -50.5 - lift], [-3, -51.5 - lift], [4, -49.5 - lift * 0.7], [6, -46.5], [-7, -46.5], [-11.5, -42]);
      snowPoly(ctx, SNOW_MAIN,
        [-13.5, -44], [-9.5, -50.5 - lift], [-3.5, -51.5 - lift], [3, -49.5 - lift * 0.7], [-6.5, -47.5], [-10.5, -43.5]);
      snowPoly(ctx, SNOW_SHADOW,
        [7, -50 - lift * 0.7], [11.5, -49.5 - lift * 0.7], [15.5, -44.5], [14, -40.5], [11.5, -44], [9, -46.5]);
      break;

    case "hail-mortar": {
      // Wide mortar bowl rim + right cheek buttress + heavy plinth
      const rim = tower.path === "avalanche" ? -38 : -35;
      snowFooting(ctx, tower.path === "avalanche" ? 26 : 23, lift);
      snowPoly(ctx, SNOW_SHADOW,
        [-17, rim + 5.5], [-10, rim + 0.5 - lift], [-1, rim + 0.5 - lift * 0.8], [-4, rim + 4.5], [-12, rim + 6.5]);
      snowPoly(ctx, SNOW_MAIN,
        [-16, rim + 5], [-9.5, rim + 0.5 - lift], [-2, rim + 0.5 - lift * 0.8], [-5, rim + 3.5], [-11, rim + 5]);
      snowPoly(ctx, SNOW_BRIGHT,
        [-12, rim + 1.5 - lift * 0.85], [-4.5, rim + 1.5 - lift * 0.75], [-6, rim + 3], [-10.5, rim + 3.5]);
      snowPoly(ctx, SNOW_SHADOW,
        [11.5, -11], [16.5, -13.5 - lift * 0.7], [20.5, -10.5], [18.5, -7.5], [13.5, -7.5]);
      snowPoly(ctx, SNOW_MAIN,
        [12.5, -11], [16.5, -13.5 - lift * 0.8], [19.5, -11], [17.5, -9], [14, -9]);
      break;
    }

    case "glaze-lance":
      // Mid-shaft wing ledges + lower left snowbank + plinth (leaves slender ice lance tip clean)
      snowFooting(ctx, 19, lift);
      snowPoly(ctx, SNOW_SHADOW,
        [-13, -3], [-9.5, -9 - lift * 0.7], [-5.5, -8.5 - lift * 0.5], [-4.5, -4.5], [-8.5, -3]);
      snowPoly(ctx, SNOW_MAIN,
        [-12, -4], [-9, -9 - lift * 0.8], [-6, -8.5 - lift * 0.5], [-5.5, -5.5], [-8.5, -4.5]);
      for (const side of [-1, 1]) {
        snowPoly(ctx, SNOW_SHADOW,
          [side * 5.5, -37], [side * 12.5, -42 - lift * 0.7], [side * 11, -35], [side * 6, -33]);
        snowPoly(ctx, SNOW_MAIN,
          [side * 6.5, -38], [side * 11.5, -42 - lift * 0.8], [side * 10.5, -37], [side * 7, -36]);
      }
      break;

    case "salt-caster":
    case "spore-caster":
      // Stone shoulders & plinth snow drifts
      snowFooting(ctx, 20, lift);
      for (const side of [-1, 1]) {
        const x = side * 14;
        snowPoly(ctx, SNOW_SHADOW,
          [x - 4.5, -5], [x - 2, -10 - lift * 0.7], [x + 3.5, -9 - lift * 0.6], [x + 4.5, -4.5], [x, -3]);
        snowPoly(ctx, SNOW_MAIN,
          [x - 3.5, -6], [x - 1.5, -10 - lift * 0.8], [x + 2.5, -9 - lift * 0.6], [x + 3, -6]);
      }
      break;

    case "wind-vane":
      // Pedestal footing + gear-deck collar eaves (leaves spinning apex vane unobstructed)
      snowFooting(ctx, 20, lift);
      snowPoly(ctx, SNOW_SHADOW,
        [-14, -31], [-10, -36 - lift * 0.75], [-3, -36.5 - lift * 0.6], [-4, -33], [-12, -30]);
      snowPoly(ctx, SNOW_MAIN,
        [-13, -32], [-9.5, -36 - lift * 0.85], [-4, -36.5 - lift * 0.65], [-5, -34], [-11, -31.5]);
      snowPoly(ctx, SNOW_SHADOW,
        [4, -36 - lift * 0.6], [10, -36 - lift * 0.75], [14, -31], [11.5, -30], [5, -33]);
      snowPoly(ctx, SNOW_MAIN,
        [5, -36 - lift * 0.65], [9.5, -36 - lift * 0.85], [13, -32], [11, -31.5], [6, -34]);
      break;

    case "chime-belfry":
      // Swept pagoda eaves snow drift (keeps hanging bell and beat gems crisp)
      snowFooting(ctx, 21, lift);
      snowPoly(ctx, SNOW_SHADOW,
        [-21, -31], [-16, -36.5 - lift * 0.7], [-9, -39.5 - lift], [9, -39.5 - lift],
        [16, -36.5 - lift * 0.7], [21, -31], [15, -30], [8, -35], [-8, -35], [-15, -30]);
      snowPoly(ctx, SNOW_MAIN,
        [-19, -32], [-14.5, -36.5 - lift * 0.75], [-8, -39.5 - lift], [8, -39.5 - lift],
        [14.5, -36.5 - lift * 0.75], [19, -32], [13, -32], [7, -36.5], [-7, -36.5], [-13, -32]);
      snowPoly(ctx, SNOW_BRIGHT,
        [-8, -38.8 - lift * 0.9], [8, -38.8 - lift * 0.9], [6, -37.2], [-6, -37.2]);
      break;

    case "cloud-jar":
      // Brass funnel rim shoulders & stone workshop footing (leaves glass chamber & floating cloud clean)
      snowFooting(ctx, 21, lift);
      for (const side of [-1, 1]) {
        const x = side * 14;
        snowPoly(ctx, SNOW_SHADOW,
          [x - 4, -39], [x - 1, -43.5 - lift * 0.75], [x + 3.5, -42.5 - lift * 0.6], [x + 4, -38.5], [x, -38]);
        snowPoly(ctx, SNOW_MAIN,
          [x - 3, -40], [x - 1, -43.5 - lift * 0.85], [x + 2.8, -42.5 - lift * 0.65], [x + 3, -39.5]);
      }
      break;
  }
  ctx.restore();
}

/**
 * Draw per-guard-post custom sculpted roof & footing snow in exact 2x sprite coordinates.
 */
export function drawGuardPostSnow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  post: GuardPost,
  depth: number,
  time = Infinity,
) {
  if (depth <= 0.04) return;
  if (post.builtAt !== undefined && time - post.builtAt < 0.36) return;

  const heavy = Math.max(0, (depth - 0.35) / 0.65);
  const lift = 0.9 + depth * 1.6 + heavy * 1.9;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(0.5, 0.5);
  ctx.globalAlpha = Math.min(0.95, 0.38 + depth * 0.6);

  if (post.type === "frost-kennel") {
    // Arctic pitched kennel roof (left & right slopes meeting at [0, -41])
    snowFooting(ctx, 22, lift);
    snowPoly(ctx, SNOW_SHADOW,
      [-22, -22], [-16, -29 - lift * 0.5], [0, -41.5 - lift], [16, -29 - lift * 0.5], [22, -22],
      [17, -21], [11, -27], [0, -34], [-11, -27], [-17, -21]);
    snowPoly(ctx, SNOW_MAIN,
      [-20.5, -23], [-14.5, -30 - lift * 0.5], [0, -41.5 - lift], [14.5, -30 - lift * 0.5], [20.5, -23],
      [15, -23.5], [8, -30], [0, -36], [-8, -30], [-15, -23.5]);
    snowPoly(ctx, SNOW_BRIGHT,
      [-11, -32.5 - lift * 0.55], [0, -41 - lift * 0.95], [10, -33 - lift * 0.55], [5, -33], [0, -37.5], [-6, -33]);
  } else if (post.type === "griffin-roost") {
    // Stone roost eaves & nest rim
    snowFooting(ctx, 22, lift);
    snowPoly(ctx, SNOW_SHADOW,
      [-22, -35], [-20, -41 - lift * 0.7], [-15, -44.5 - lift], [-12, -42], [-15, -38], [-19, -33]);
    snowPoly(ctx, SNOW_MAIN,
      [-21, -36], [-19, -41 - lift * 0.8], [-15, -44.5 - lift], [-13, -42], [-16, -38.5]);
    snowPoly(ctx, SNOW_SHADOW,
      [12, -43 - lift * 0.7], [19, -41 - lift * 0.7], [22, -35.5], [19, -34], [15, -38.5], [11.5, -40]);
    snowPoly(ctx, SNOW_MAIN,
      [13, -43 - lift * 0.8], [18.5, -41 - lift * 0.8], [21, -36], [18.5, -35.5], [15, -39]);
    snowPoly(ctx, SNOW_MAIN,
      [-17, -46.5], [-11, -51.5 - lift], [-4, -51 - lift * 0.8], [-6, -48], [-12, -47], [-14.5, -44]);
  } else {
    // Rabbit guard-post scalloped curved roof (ridge at [0, -43])
    snowFooting(ctx, 22, lift);
    snowPoly(ctx, SNOW_SHADOW,
      [-21, -24], [-15, -30 - lift * 0.4], [-8, -39 - lift * 0.8], [0, -43.5 - lift],
      [9, -39.5 - lift * 0.7], [17, -31 - lift * 0.4], [21, -25],
      [17, -25], [10, -32], [0, -37], [-9, -33], [-15, -26]);
    snowPoly(ctx, SNOW_MAIN,
      [-19, -26], [-13, -31 - lift * 0.5], [-7, -39 - lift * 0.85], [0, -43.5 - lift],
      [8, -39.5 - lift * 0.75], [15, -32 - lift * 0.4], [18.5, -27],
      [13, -29], [6, -36], [0, -39], [-7, -35], [-13, -28]);
    snowPoly(ctx, SNOW_BRIGHT,
      [-7, -38.5 - lift * 0.7], [0, -43 - lift * 0.95], [6, -39 - lift * 0.65], [2, -39], [0, -40.5], [-4, -38]);
  }

  ctx.restore();
}

export function drawSnowBursts(
  ctx: CanvasRenderingContext2D,
  state: BattleSnowState,
  still: boolean,
) {
  if (still || !state.bursts.length) return;
  ctx.save();
  for (const p of state.bursts) {
    const t = p.age / p.life;
    ctx.globalAlpha = Math.max(0, (1 - t) * 0.92);
    box(ctx, p.x, p.y, p.size, p.size, p.shade);
  }
  ctx.restore();
}
