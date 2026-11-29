import { ENEMIES } from "../content/enemies.ts";
import type { WeatherId } from "../content/weather.ts";
import { applySlow, interruptVent, isAirborne, isBurrowing, staggerEnemy } from "./enemy-abilities.ts";
import { applySalt } from "./mire-rules.ts";
import { dist2, isInTunnel } from "./route.ts";
import { artisanFormColor, artisanWeatherForm, isSnowWeather } from "./weather-synergy.ts";
import type {
  ArtisanWeatherForm,
  BoomerangBlade,
  Effect,
  Enemy,
  PendingChimeEcho,
  Point,
  Route,
  Tower,
  TowerStats,
  WeatherJar,
  WeatherZone,
} from "./types.ts";

export interface ArtisanHost {
  readonly time: number;
  readonly weatherId: WeatherId;
  readonly allRoutes: readonly Route[];
  readonly towers: Map<number, Tower>;
  readonly enemies: Enemy[];
  readonly effects: Effect[];
  readonly blades: BoomerangBlade[];
  readonly pendingEchoes: PendingChimeEcho[];
  readonly weatherJars: WeatherJar[];
  readonly weatherZones: WeatherZone[];
  nextJarId: number;
  damageEnemy(
    enemy: Enemy,
    stats: Omit<TowerStats, "cost" | "range" | "interval">,
    strength?: number,
    source?: Point,
    kind?: "wind-vane" | "chime-belfry" | "cloud-jar",
  ): void;
  crackFrozenTower(tower: Tower): void;
}

export function applyArtisanExpose(enemy: Enemy, multiplier: number, duration: number) {
  const until = enemy.age + duration;
  const current = enemy.artisanExpose;
  if (!current || enemy.age >= current.until || multiplier >= current.multiplier) {
    enemy.artisanExpose = {
      until: Math.max(current && enemy.age < current.until ? current.until : 0, until),
      multiplier: Math.max(current && enemy.age < current.until ? current.multiplier : 1, multiplier),
    };
  }
}

export function launchBoomerang(
  host: ArtisanHost,
  plotIndex: number,
  tower: Tower,
  target: Enemy,
  stats: TowerStats,
  effectiveRange: number,
) {
  const boom = stats.boomerang;
  if (!boom) return;
  const form = artisanWeatherForm(host.weatherId);
  const color = form === "plain" ? (stats.color ?? "#c9e4c5") : artisanFormColor(form);
  const baseAngle = Math.atan2(target.y - tower.y, target.x - tower.x);
  const reach = effectiveRange;
  const count = boom.count ?? 1;
  const spread = boom.spreadAngle ?? 0;

  for (let i = 0; i < count; i++) {
    const offset = count > 1 ? (i - (count - 1) / 2) * spread * 2 : 0;
    const angle = baseAngle + offset;
    const endX = tower.x + Math.cos(angle) * reach;
    const endY = tower.y + Math.sin(angle) * reach;
    host.blades.push({
      plotIndex,
      path: tower.path,
      originX: tower.x,
      originY: tower.y,
      endX,
      endY,
      x: tower.x,
      y: tower.y,
      speed: tower.path === "reaper-vane" ? 7.4 : 9.4,
      width: boom.width,
      form,
      color,
      stats,
      phase: "out",
      progress: 0,
      hoverAge: 0,
      hoverTicksDone: 0,
      spin: angle,
      hitOut: new Set(),
      hitBack: new Set(),
    });
  }
}

function hitEnemyWithBlade(host: ArtisanHost, blade: BoomerangBlade, enemy: Enemy, isReturn: boolean, damageOverride?: number) {
  const boom = blade.stats.boomerang;
  const damage = damageOverride ?? blade.stats.damage;
  const chilledDamage = isReturn && boom?.frostReturnChilled ? boom.frostReturnChilled : undefined;
  host.damageEnemy(
    enemy,
    {
      damage,
      color: blade.color,
      burn: blade.stats.burn,
      chilledDamage,
    },
    1,
    [blade.x, blade.y],
    "wind-vane",
  );
  if (boom?.windSlow) {
    applySlow(enemy, boom.windSlow.factor, boom.windSlow.duration);
    interruptVent(enemy, host.effects);
  }
  if (isReturn && boom?.miasmaShred) {
    applySalt(enemy, boom.miasmaShred);
  }
}

export function stepBoomerangs(host: ArtisanHost, dt: number) {
  for (let i = host.blades.length - 1; i >= 0; i--) {
    const blade = host.blades[i];
    const totalDist = Math.max(0.25, Math.hypot(blade.endX - blade.originX, blade.endY - blade.originY));
    const boom = blade.stats.boomerang;
    blade.spin += dt * (blade.phase === "hover" ? 20 : 15);

    if (blade.phase === "out") {
      blade.progress = Math.min(1, blade.progress + (blade.speed * dt) / totalDist);
      blade.x = blade.originX + (blade.endX - blade.originX) * blade.progress;
      blade.y = blade.originY + (blade.endY - blade.originY) * blade.progress;
      const r2 = blade.width * blade.width;
      for (const enemy of host.enemies) {
        if (enemy.hp <= 0 || enemy.escaped || enemy.carriedBy || isInTunnel(enemy) || blade.hitOut.has(enemy)) continue;
        if (dist2(enemy.x, enemy.y, blade.x, blade.y) <= r2) {
          blade.hitOut.add(enemy);
          hitEnemyWithBlade(host, blade, enemy, false);
        }
      }
      if (blade.progress >= 1) {
        if (boom?.waterSplash) {
          const splash = boom.waterSplash;
          const sr2 = splash.radius * splash.radius;
          host.effects.push({
            kind: "wind-splash",
            x: blade.endX,
            y: blade.endY,
            radius: splash.radius,
            color: "#7ddbff",
            form: "wet",
            life: 0.36,
            total: 0.36,
          });
          for (const enemy of host.enemies) {
            if (enemy.hp <= 0 || enemy.escaped || enemy.carriedBy || isInTunnel(enemy)) continue;
            if (dist2(enemy.x, enemy.y, blade.endX, blade.endY) <= sr2) {
              host.damageEnemy(
                enemy,
                { damage: Math.round(blade.stats.damage * splash.ratio), color: "#7ddbff" },
                1,
                [blade.endX, blade.endY],
                "wind-vane",
              );
            }
          }
        }
        if (boom?.hoverSeconds && boom.hoverSeconds > 0) {
          blade.phase = "hover";
          blade.hoverAge = 0;
          blade.hoverTicksDone = 0;
        } else {
          blade.phase = "back";
        }
      }
    } else if (blade.phase === "hover") {
      blade.x = blade.endX;
      blade.y = blade.endY;
      blade.hoverAge += dt;
      const totalTicks = boom?.hoverTicks ?? 2;
      const hoverSec = boom?.hoverSeconds ?? 0.85;
      const tickInterval = hoverSec / totalTicks;
      const expected = Math.min(totalTicks, Math.floor(blade.hoverAge / tickInterval) + 1);
      if (expected > blade.hoverTicksDone) {
        blade.hoverTicksDone = expected;
        const r2 = (blade.width + 0.12) ** 2;
        for (const enemy of host.enemies) {
          if (enemy.hp <= 0 || enemy.escaped || enemy.carriedBy || isInTunnel(enemy)) continue;
          if (dist2(enemy.x, enemy.y, blade.x, blade.y) <= r2) {
            hitEnemyWithBlade(host, blade, enemy, false, boom?.hoverDamage ?? 16);
          }
        }
      }
      if (blade.hoverAge >= hoverSec) {
        blade.phase = "back";
      }
    } else {
      blade.progress = Math.max(0, blade.progress - (blade.speed * 1.12 * dt) / totalDist);
      blade.x = blade.originX + (blade.endX - blade.originX) * blade.progress;
      blade.y = blade.originY + (blade.endY - blade.originY) * blade.progress;
      const r2 = blade.width * blade.width;
      for (const enemy of host.enemies) {
        if (enemy.hp <= 0 || enemy.escaped || enemy.carriedBy || isInTunnel(enemy) || blade.hitBack.has(enemy)) continue;
        if (dist2(enemy.x, enemy.y, blade.x, blade.y) <= r2) {
          blade.hitBack.add(enemy);
          hitEnemyWithBlade(host, blade, enemy, true);
        }
      }
      if (blade.progress <= 0) {
        host.blades.splice(i, 1);
      }
    }
  }
}

function pushBackEnemy(enemy: Enemy, distance: number) {
  const spec = ENEMIES[enemy.type];
  if (spec.boss || enemy.type === "spider-egg" || isBurrowing(enemy)) return false;
  const resist = enemy.knockbackResistUntil !== undefined && enemy.age < enemy.knockbackResistUntil ? 0.5 : 1;
  const actual = distance * resist * (spec.miniboss ? 0.45 : 1);
  if (actual <= 0.02) return false;
  enemy.progress = Math.max(0, enemy.progress - actual);
  Object.assign(enemy, enemy.route.at(enemy.progress, enemy.lateral));
  enemy.knockbackResistUntil = enemy.age + 3.0;
  if (!spec.miniboss) staggerEnemy(enemy, 0.24);
  return true;
}

export function triggerChimeRing(
  host: ArtisanHost,
  plotIndex: number,
  tower: Tower,
  stats: TowerStats,
  effectiveRange?: number,
): boolean {
  const chime = stats.chime;
  if (!chime) return false;
  const radius = effectiveRange ?? chime.radius;
  const r2 = radius * radius;
  const targets = host.enemies.filter(
    (enemy) => enemy.hp > 0 && !enemy.escaped && !enemy.carriedBy && !isInTunnel(enemy) &&
      dist2(enemy.x, enemy.y, tower.x, tower.y) <= r2,
  );
  if (!targets.length) return false;

  const beat = ((tower.chimeBeat ?? 0) + 1) % chime.beatCycle;
  const isBig = beat === 0;
  tower.chimeBeat = beat;
  tower.fired = host.time;

  const form = artisanWeatherForm(host.weatherId);
  const color = isBig
    ? (form === "wet" ? "#9be4ff" : form === "frost" ? "#ccf6ff" : form === "ember" ? "#ffae61" : form === "miasma" ? "#c8f276" : (stats.color ?? "#ffd884"))
    : (stats.color ?? "#e8c87a");

  host.effects.push({
    kind: isBig ? "chime-big" : "chime-wave",
    path: tower.path,
    x: tower.x,
    y: tower.y,
    radius,
    color,
    form,
    life: isBig ? 0.52 : 0.34,
    total: isBig ? 0.52 : 0.34,
  });

  const dmg = isBig ? chime.bigDamage : stats.damage;
  for (const enemy of targets) {
    host.damageEnemy(enemy, { damage: dmg, color }, 1, [tower.x, tower.y], "chime-belfry");
    if (!isBig || enemy.hp <= 0) continue;

    const pushed = pushBackEnemy(enemy, chime.knockback);
    if (!pushed) {
      applyArtisanExpose(enemy, chime.bossExpose.multiplier, chime.bossExpose.duration);
    }
    interruptVent(enemy, host.effects);

    if (chime.shockExpose) {
      applyArtisanExpose(enemy, chime.shockExpose.multiplier, chime.shockExpose.duration);
    }

    if (chime.dotDetonateRatio && chime.dotDetonateRatio > 0) {
      let burst = 0;
      if (enemy.burnLife && enemy.burnRate && enemy.burnLife > 0) {
        burst += enemy.burnRate * enemy.burnLife * chime.dotDetonateRatio;
      }
      if (enemy.spore && enemy.spore.until > enemy.age) {
        burst += enemy.spore.damagePerSecond * (enemy.spore.until - enemy.age) * chime.dotDetonateRatio;
      }
      if (burst >= 1) {
        host.damageEnemy(enemy, { damage: Math.round(burst), color }, 1, [tower.x, tower.y], "chime-belfry");
        host.effects.push({
          kind: "chime-dot-pop",
          x: enemy.x,
          y: enemy.y,
          color: form === "miasma" ? "#c8f276" : "#ff9b59",
          life: 0.32,
          total: 0.32,
        });
      }
    }
  }

  if (isBig) {
    // Wind/sand range restoration aura on nearby towers
    if (chime.windRangeFixSeconds) {
      const ar2 = chime.auraRadius * chime.auraRadius;
      for (const other of host.towers.values()) {
        if (other !== tower && dist2(other.x, other.y, tower.x, tower.y) <= ar2) {
          other.chimeWindFixUntil = Math.max(other.chimeWindFixUntil ?? -Infinity, host.time + chime.windRangeFixSeconds);
        }
      }
    }
    // Blizzard ice-shell cracking on nearby frozen towers (1 tap worth)
    if (chime.thawIce) {
      const thawR2 = 2.2 * 2.2;
      for (const other of host.towers.values()) {
        if (other !== tower && other.frost && dist2(other.x, other.y, tower.x, tower.y) <= thawR2) {
          host.crackFrozenTower(other);
        }
      }
    }
    // Echo-bell delayed secondary shockwave
    if (chime.doubleEcho) {
      host.pendingEchoes.push({
        plotIndex,
        x: tower.x,
        y: tower.y,
        at: host.time + chime.doubleEcho.delay,
        radius,
        damage: chime.doubleEcho.damage,
        knockback: chime.doubleEcho.knockback,
        bossExpose: chime.bossExpose,
        color,
      });
    }
  }
  return true;
}

export function stepPendingChimeEchoes(host: ArtisanHost) {
  for (let i = host.pendingEchoes.length - 1; i >= 0; i--) {
    const echo = host.pendingEchoes[i];
    if (host.time < echo.at) continue;
    host.pendingEchoes.splice(i, 1);
    host.effects.push({
      kind: "chime-big",
      path: "echo-bell",
      x: echo.x,
      y: echo.y,
      radius: echo.radius,
      color: echo.color,
      life: 0.44,
      total: 0.44,
    });
    const r2 = echo.radius * echo.radius;
    for (const enemy of host.enemies) {
      if (enemy.hp <= 0 || enemy.escaped || enemy.carriedBy || isInTunnel(enemy)) continue;
      if (dist2(enemy.x, enemy.y, echo.x, echo.y) > r2) continue;
      host.damageEnemy(enemy, { damage: echo.damage, color: echo.color }, 1, [echo.x, echo.y], "chime-belfry");
      if (enemy.hp > 0) {
        const pushed = pushBackEnemy(enemy, echo.knockback);
        if (!pushed) {
          applyArtisanExpose(enemy, echo.bossExpose.multiplier, echo.bossExpose.duration);
        }
        interruptVent(enemy, host.effects);
      }
    }
  }
}

function sampleRoadPointsInRange(routes: readonly Route[], cx: number, cy: number, range: number): Point[] {
  const points: Point[] = [];
  const r2 = range * range;
  for (const route of routes) {
    for (let d = 0.6; d <= route.distance - 0.6; d += 0.65) {
      // Skip tunnel interiors
      if (route.tunnels.some((t) => d >= t.from && d <= t.to)) continue;
      const pt = route.at(d);
      if (dist2(pt.x, pt.y, cx, cy) <= r2) {
        points.push([pt.x, pt.y]);
      }
    }
  }
  return points;
}

export function tryPlaceWeatherJar(
  host: ArtisanHost,
  plotIndex: number,
  tower: Tower,
  stats: TowerStats,
  effectiveRange: number,
): boolean {
  const jarSpec = stats.jar;
  if (!jarSpec) return false;
  const owned = host.weatherJars.filter((j) => j.plotIndex === plotIndex);
  if (owned.length >= jarSpec.maxJars) return false;

  const r2 = effectiveRange * effectiveRange;
  let spot: Point | null = null;

  // Prefer dropping near the leading ground enemy in range (or any enemy for pressure-jar)
  let bestRemaining = Infinity;
  for (const enemy of host.enemies) {
    if (enemy.hp <= 0 || enemy.escaped || enemy.carriedBy || isInTunnel(enemy)) continue;
    if (!jarSpec.hitsAir && isAirborne(enemy)) continue;
    if (dist2(enemy.x, enemy.y, tower.x, tower.y) > r2) continue;
    const rem = enemy.route.distance - enemy.progress;
    if (rem < bestRemaining) {
      bestRemaining = rem;
      const ahead = enemy.route.at(Math.min(enemy.route.distance - 0.2, enemy.progress + 0.35), enemy.lateral);
      spot = [ahead.x, ahead.y];
    }
  }

  // Otherwise pre-lay evenly across road points in range (works even between waves!)
  if (!spot) {
    const candidates = sampleRoadPointsInRange(host.allRoutes, tower.x, tower.y, effectiveRange);
    if (!candidates.length) return false;
    let bestScore = -1;
    for (const candidate of candidates) {
      let minJarDist = Infinity;
      for (const existing of host.weatherJars) {
        const d = Math.hypot(existing.x - candidate[0], existing.y - candidate[1]);
        if (d < minJarDist) minJarDist = d;
      }
      if (minJarDist < 0.85 && owned.length > 0) continue;
      const centerBias = 1 / (1 + Math.hypot(candidate[0] - tower.x, candidate[1] - tower.y) * 0.15);
      const score = Math.min(minJarDist, 3.5) + centerBias;
      if (score > bestScore) {
        bestScore = score;
        spot = candidate;
      }
    }
    if (!spot) spot = candidates[owned.length % candidates.length];
  }

  const form = artisanWeatherForm(host.weatherId);
  const color = artisanFormColor(form);
  host.weatherJars.push({
    id: host.nextJarId++,
    plotIndex,
    path: tower.path,
    x: spot[0],
    y: spot[1],
    form,
    color,
    damage: stats.damage,
    triggerRadius: jarSpec.triggerRadius,
    blastRadius: jarSpec.blastRadius,
    zoneDuration: jarSpec.zoneDuration,
    chainRadius: jarSpec.chainRadius,
    hitsAir: jarSpec.hitsAir,
    placedAt: host.time,
  });
  host.effects.push({
    kind: "jar-throw",
    path: tower.path,
    x: spot[0],
    y: spot[1],
    pathPoints: [[tower.x, tower.y], spot],
    color,
    form,
    life: 0.24,
    total: 0.24,
  });
  tower.fired = host.time;
  return true;
}

function detonateJar(host: ArtisanHost, jar: WeatherJar) {
  const radius = jar.chainBoost ? jar.blastRadius * 1.2 : jar.blastRadius;
  const r2 = radius * radius;
  host.effects.push({
    kind: "jar-blast",
    path: jar.path,
    x: jar.x,
    y: jar.y,
    radius,
    color: jar.color,
    form: jar.form,
    life: 0.48,
    total: 0.48,
  });

  for (const enemy of host.enemies) {
    if (enemy.hp <= 0 || enemy.escaped || enemy.carriedBy || isInTunnel(enemy)) continue;
    if (!jar.hitsAir && isAirborne(enemy)) continue;
    if (dist2(enemy.x, enemy.y, jar.x, jar.y) > r2) continue;
    host.damageEnemy(enemy, { damage: jar.damage, color: jar.color }, 1, [jar.x, jar.y], "cloud-jar");
  }

  const bubbles = jar.form === "miasma"
    ? Array.from({ length: 3 }, (_, idx) => {
        const a = (idx / 3) * Math.PI * 2 + (jar.id % 5) * 0.4;
        return {
          x: jar.x + Math.cos(a) * 0.35,
          y: jar.y + Math.sin(a) * 0.35,
          vx: Math.cos(a) * 0.55,
          vy: Math.sin(a) * 0.55,
          popped: false,
        };
      })
    : undefined;

  host.weatherZones.push({
    x: jar.x,
    y: jar.y,
    radius,
    form: jar.form,
    color: jar.color,
    startedAt: host.time,
    until: host.time + jar.zoneDuration,
    total: jar.zoneDuration,
    oilFlared: false,
    bubbles,
  });

  if (jar.chainRadius) {
    const cr2 = jar.chainRadius * jar.chainRadius;
    for (const other of host.weatherJars) {
      if (other === jar || other.detonateAt !== undefined) continue;
      if (dist2(other.x, other.y, jar.x, jar.y) <= cr2) {
        other.detonateAt = host.time + 0.14;
        other.chainBoost = true;
      }
    }
  }
}

export function stepWeatherJarsAndZones(host: ArtisanHost, dt: number) {
  // 1. Trigger jars by proximity or domino chain timer
  for (let i = host.weatherJars.length - 1; i >= 0; i--) {
    const jar = host.weatherJars[i];
    let explode = jar.detonateAt !== undefined && host.time >= jar.detonateAt;
    if (!explode && host.time - jar.placedAt >= 0.14) {
      const tr2 = jar.triggerRadius * jar.triggerRadius;
      for (const enemy of host.enemies) {
        if (enemy.hp <= 0 || enemy.escaped || enemy.carriedBy || isInTunnel(enemy)) continue;
        if (!jar.hitsAir && isAirborne(enemy)) continue;
        if (dist2(enemy.x, enemy.y, jar.x, jar.y) <= tr2) {
          explode = true;
          break;
        }
      }
    }
    if (explode) {
      host.weatherJars.splice(i, 1);
      detonateJar(host, jar);
    }
  }

  // 2. Apply active ground weather zones
  for (let i = host.weatherZones.length - 1; i >= 0; i--) {
    const zone = host.weatherZones[i];
    if (host.time >= zone.until) {
      host.weatherZones.splice(i, 1);
      continue;
    }
    const r2 = zone.radius * zone.radius;
    for (const enemy of host.enemies) {
      if (enemy.hp <= 0 || enemy.escaped || enemy.carriedBy || isInTunnel(enemy)) continue;
      if (isAirborne(enemy)) continue;
      if (dist2(enemy.x, enemy.y, zone.x, zone.y) > r2) continue;

      switch (zone.form) {
        case "plain":
          applyArtisanExpose(enemy, 1.15, 0.35);
          break;
        case "wet":
          applySlow(enemy, 0.7, 0.35);
          break;
        case "wind": {
          const armored = Boolean(ENEMIES[enemy.type].armored);
          applySlow(enemy, armored ? 0.6 : 0.75, 0.35);
          applySalt(enemy, { armor: 0.1, duration: 0.45 });
          break;
        }
        case "ember":
          if ((enemy.burnRate ?? 0) <= 14) {
            enemy.burnRate = 14;
            enemy.burnLife = Math.max(enemy.burnLife ?? 0, 0.45);
          }
          break;
        case "frost":
          applySlow(enemy, 0.55, 0.35);
          if (isSnowWeather(host.weatherId) && !enemy.iceSlipped && !ENEMIES[enemy.type].boss) {
            enemy.iceSlipped = true;
            staggerEnemy(enemy, 0.4);
            host.effects.push({
              kind: "jar-slip",
              x: enemy.x,
              y: enemy.y,
              color: "#d4f7ff",
              life: 0.35,
              total: 0.35,
            });
          }
          break;
        case "miasma":
          break;
      }
    }

    // Floating toxic bubbles for miasma jar zones
    if (zone.bubbles) {
      for (const bubble of zone.bubbles) {
        if (bubble.popped) continue;
        bubble.x += bubble.vx * dt;
        bubble.y += bubble.vy * dt;
        if (dist2(bubble.x, bubble.y, zone.x, zone.y) > zone.radius * zone.radius) {
          bubble.vx = -bubble.vx * 0.7;
          bubble.vy = -bubble.vy * 0.7;
        }
        for (const enemy of host.enemies) {
          if (enemy.hp <= 0 || enemy.escaped || enemy.carriedBy || isInTunnel(enemy) || isAirborne(enemy)) continue;
          if (dist2(enemy.x, enemy.y, bubble.x, bubble.y) <= 0.48 * 0.48) {
            bubble.popped = true;
            host.damageEnemy(
              enemy,
              {
                damage: 14,
                color: "#b9f062",
                spore: { damagePerSecond: 7, duration: 2.6, spread: 1.4, jumps: 1 },
              },
              1,
              [bubble.x, bubble.y],
              "cloud-jar",
            );
            host.effects.push({
              kind: "spore-burst",
              x: bubble.x,
              y: bubble.y,
              radius: 0.65,
              color: "#c8f276",
              life: 0.3,
              total: 0.3,
            });
            break;
          }
        }
      }
    }
  }
}

export function isEnemyInWetJarZone(enemy: Enemy, zones: readonly WeatherZone[]): boolean {
  if (isAirborne(enemy)) return false;
  for (const zone of zones) {
    if (zone.form === "wet" && dist2(enemy.x, enemy.y, zone.x, zone.y) <= zone.radius * zone.radius) {
      return true;
    }
  }
  return false;
}

export function checkOilZoneIgnition(host: ArtisanHost, x: number, y: number) {
  for (const zone of host.weatherZones) {
    if (zone.form !== "ember" || zone.oilFlared) continue;
    if (dist2(x, y, zone.x, zone.y) > zone.radius * zone.radius) continue;
    zone.oilFlared = true;
    const r2 = zone.radius * zone.radius;
    host.effects.push({
      kind: "jar-oil-flare",
      x: zone.x,
      y: zone.y,
      radius: zone.radius,
      color: "#ff9b42",
      form: "ember",
      life: 0.42,
      total: 0.42,
    });
    for (const enemy of host.enemies) {
      if (enemy.hp <= 0 || enemy.escaped || enemy.carriedBy || isInTunnel(enemy) || isAirborne(enemy)) continue;
      if (dist2(enemy.x, enemy.y, zone.x, zone.y) <= r2) {
        host.damageEnemy(
          enemy,
          { damage: 22, color: "#ff9b42", burn: { damagePerSecond: 14, seconds: 1.6 } },
          1,
          [zone.x, zone.y],
          "cloud-jar",
        );
      }
    }
  }
}
