import { ENEMIES } from "../content/enemies.ts";
import { applySlow, isBurrowing, staggerEnemy } from "./enemy-abilities.ts";
import { guardUnitStats } from "./guards.ts";
import type { GuardPost } from "./guards.ts";
import { dist2, isInTunnel } from "./route.ts";
import type { BattlefieldLandmark, BattlefieldLandmarkKind, Effect, Enemy, Tower } from "./types.ts";

export interface SceneryEffectState {
  usedAt: number;
  uses: number;
}

export interface SceneryTriggerContext {
  readonly landmark: BattlefieldLandmark;
  readonly state: SceneryEffectState;
  readonly time: number;
  readonly enemies: readonly Enemy[];
  readonly towers: ReadonlyMap<number, Tower>;
  readonly guardPosts: ReadonlyMap<number, GuardPost>;
  readonly effects: Effect[];
  readonly cabinLit?: boolean;
  readonly addGold: (amount: number) => void;
  readonly breakTowerIce: (tower: Tower) => void;
  readonly applySpore: (enemy: Enemy, spore: { damagePerSecond: number; duration: number; spread: number; jumps: number }) => void;
}

export interface SceneryTriggerResult {
  readonly triggered: boolean;
  readonly note?: string;
}

const SCENERY_COOLDOWN: Readonly<Record<BattlefieldLandmarkKind, number>> = {
  "ice-chime": 50,
  "snow-lantern": 55,
  floe: 50,
  "rail-lantern": 55,
  "mine-cart": 55,
  "ore-vein": 70,
  "hand-pump": 50,
  cabin: 65,
  campfire: 50,
  birdhouse: 50,
  ruins: 55,
  reeds: 48,
  "fish-trap": 50,
  skiff: 50,
  "drift-buoy": 55,
  "lily-bell": 50,
  "bog-idol": 55,
  "glow-pod": 55,
  "mire-keep": 60,
};

function nearbyEnemies(enemies: readonly Enemy[], x: number, y: number, radius: number) {
  const r2 = radius ** 2;
  return enemies
    .filter((enemy) =>
      enemy.hp > 0 && !enemy.escaped && !enemy.carriedBy && !isInTunnel(enemy) && !isBurrowing(enemy) &&
      dist2(enemy.x, enemy.y, x, y) <= r2)
    .sort((a, b) => dist2(a.x, a.y, x, y) - dist2(b.x, b.y, x, y));
}

function applyExpose(enemy: Enemy, duration: number, multiplier: number) {
  const until = enemy.age + duration;
  enemy.sunlit = {
    until: Math.max(enemy.sunlit?.until ?? 0, until),
    multiplier: Math.max(enemy.sunlit?.multiplier ?? 1, multiplier),
  };
}

function applyBurn(enemy: Enemy, dps: number, seconds: number) {
  if ((enemy.burnRate ?? 0) <= dps) {
    enemy.burnLife = Math.max(enemy.burnLife ?? 0, seconds);
    enemy.burnRate = dps;
  }
}

export function sceneryCooldownDuration(kind: BattlefieldLandmarkKind) {
  return SCENERY_COOLDOWN[kind];
}

export function triggerSceneryEffect(ctx: SceneryTriggerContext): SceneryTriggerResult {
  const { landmark, state, time, enemies, towers, guardPosts, effects } = ctx;
  const [x, y] = landmark.at;
  const cooldown = SCENERY_COOLDOWN[landmark.kind];
  if (time - state.usedAt < cooldown) return { triggered: false };

  const commit = (note: string): SceneryTriggerResult => {
    state.usedAt = time;
    state.uses++;
    return { triggered: true, note };
  };

  switch (landmark.kind) {
    case "ice-chime": {
      const hits = nearbyEnemies(enemies, x, y, 3.6);
      if (!hits.length) return { triggered: false };
      for (const enemy of hits.slice(0, 4)) {
        const spec = ENEMIES[enemy.type];
        if (!spec.boss) staggerEnemy(enemy, spec.miniboss ? 0.85 : 1.4);
        applySlow(enemy, 0.6, 2.2);
        enemy.flash = 0.14;
      }
      effects.push({ kind: "tower-crack", x, y, color: "#c9f3ff", radius: 3.6, life: 0.45, total: 0.45 });
      return commit("冰棱脆响震落一串冰锥，惊住了路过的怪物！");
    }

    case "snow-lantern": {
      let thawed: Tower | undefined;
      let best = 3.8 ** 2;
      for (const tower of towers.values()) {
        if (!tower.frost) continue;
        const d = dist2(tower.x, tower.y, x, y);
        if (d <= best) {
          best = d;
          thawed = tower;
        }
      }
      if (thawed) {
        ctx.breakTowerIce(thawed);
        effects.push({ kind: "burn-ignite", x, y, color: "#ffd99a", life: 0.42, total: 0.42 });
        return commit("雪灯暖光漫开，替近处的炮塔化开了坚冰！");
      }
      const hits = nearbyEnemies(enemies, x, y, 3.8);
      if (!hits.length) return { triggered: false };
      for (const enemy of hits) {
        applyExpose(enemy, 3.2, 1.18);
        applySlow(enemy, 0.72, 2.0);
      }
      effects.push({ kind: "enemy-expose", x, y, color: "#ffe5a3", radius: 3.8, life: 0.48, total: 0.48 });
      return commit("雪灯照亮雪面，近处怪物在暖光下显露破绽。");
    }

    case "floe": {
      const hits = nearbyEnemies(enemies, x, y, 3.6);
      if (!hits.length) return { triggered: false };
      for (const enemy of hits) applySlow(enemy, 0.55, 2.6);
      effects.push({ kind: "enemy-splash", x, y, color: "#b8f1ff", life: 0.44, total: 0.44 });
      return commit("浮冰翻涌溅起寒水，冻慢了溪边怪物的脚步。");
    }

    case "rail-lantern": {
      const hits = nearbyEnemies(enemies, x, y, 3.8);
      if (!hits.length) return { triggered: false };
      for (const enemy of hits) {
        applyExpose(enemy, 3.5, 1.2);
        applySlow(enemy, 0.78, 1.8);
      }
      effects.push({ kind: "enemy-expose", x, y, color: "#ffe09a", radius: 3.8, life: 0.46, total: 0.46 });
      return commit("矿灯骤亮晃得怪物睁不开眼，护甲露出破绽！");
    }

    case "mine-cart": {
      const hits = nearbyEnemies(enemies, x, y, 3.4);
      if (!hits.length) return { triggered: false };
      for (const enemy of hits) {
        applyBurn(enemy, 14, 2.5);
        enemy.flash = 0.12;
      }
      effects.push({ kind: "burn-ignite", x, y, color: "#ffa85c", life: 0.4, total: 0.4 });
      return commit("旧矿车溅出一片余烬火星，点着了路过的怪物！");
    }

    case "ore-vein": {
      if (state.uses >= 2) return { triggered: false };
      ctx.addGold(12);
      effects.push({ kind: "build", x, y, color: "#ffe08a", life: 0.42, total: 0.42 });
      return commit("岩缝里震落几块亮矿石，换得 12 枚金币！");
    }

    case "hand-pump": {
      const hits = nearbyEnemies(enemies, x, y, 3.5);
      if (!hits.length) return { triggered: false };
      for (const enemy of hits) {
        applySlow(enemy, 0.6, 2.6);
        const spec = ENEMIES[enemy.type];
        if (!spec.boss && !spec.miniboss && enemy.type !== "spider-egg") {
          enemy.progress = Math.max(0, enemy.progress - 0.55);
          Object.assign(enemy, enemy.route.at(enemy.progress, enemy.lateral));
        }
      }
      effects.push({ kind: "enemy-splash", x, y, color: "#9ee5ff", life: 0.42, total: 0.42 });
      return commit("手压泵喷出一股清水，把近处怪物冲得踉跄后退！");
    }

    case "cabin": {
      if (ctx.cabinLit === false) return { triggered: false };
      let healed = false;
      for (const post of guardPosts.values()) {
        for (const guard of post.guards) {
          if (guard.hp <= 0) continue;
          const stats = guardUnitStats(post, guard);
          if (guard.hp < stats.health) {
            guard.hp = Math.min(stats.health, Math.round(guard.hp + stats.health * 0.35));
            guard.healedAt = time;
            healed = true;
          }
        }
      }
      if (healed) {
        effects.push({ kind: "build", x, y, color: "#d8f5a2", life: 0.45, total: 0.45 });
        return commit("木屋亮起暖灯，送出的热汤让守卫恢复了些体力。");
      }
      if (state.uses >= 2) return { triggered: false };
      ctx.addGold(10);
      effects.push({ kind: "build", x, y, color: "#ffe08a", life: 0.42, total: 0.42 });
      return commit("木屋门缝递出一小袋补给，获得 10 枚金币。");
    }

    case "campfire": {
      const hits = nearbyEnemies(enemies, x, y, 3.6);
      let healed = false;
      for (const post of guardPosts.values()) {
        for (const guard of post.guards) {
          if (guard.hp <= 0 || dist2(guard.x, guard.y, x, y) > 4.2 ** 2) continue;
          const stats = guardUnitStats(post, guard);
          if (guard.hp < stats.health) {
            guard.hp = Math.min(stats.health, Math.round(guard.hp + stats.health * 0.25));
            guard.healedAt = time;
            healed = true;
          }
        }
      }
      if (!hits.length && !healed) return { triggered: false };
      for (const enemy of hits) applyBurn(enemy, 14, 2.4);
      effects.push({ kind: "burn-ignite", x, y, color: "#ff9b59", life: 0.42, total: 0.42 });
      return commit(hits.length ? "守林火堆火星四散，灼烧了靠近的怪物！" : "暖融融的火堆让近处守卫缓过一口气。");
    }

    case "birdhouse": {
      const hits = nearbyEnemies(enemies, x, y, 3.6);
      if (!hits.length) return { triggered: false };
      for (const enemy of hits.slice(0, 4)) {
        applySlow(enemy, 0.65, 2.4);
        const spec = ENEMIES[enemy.type];
        if (!spec.boss && !spec.miniboss) staggerEnemy(enemy, 0.55);
      }
      effects.push({ kind: "enemy-needles", x, y, color: "#e8d68a", life: 0.36, total: 0.36 });
      return commit("受惊的山雀扑棱棱掠过小路，扰乱了怪物的阵脚！");
    }

    case "ruins": {
      const hits = nearbyEnemies(enemies, x, y, 3.8);
      if (!hits.length) return { triggered: false };
      for (const enemy of hits) applyExpose(enemy, 3.5, 1.18);
      effects.push({ kind: "enemy-expose", x, y, color: "#b6f0d8", radius: 3.8, life: 0.48, total: 0.48 });
      return commit("石墩符纹微光散开，照出近处怪物的弱点！");
    }

    case "reeds": {
      const hits = nearbyEnemies(enemies, x, y, 3.4);
      if (!hits.length) return { triggered: false };
      for (const enemy of hits) applySlow(enemy, 0.65, 2.2);
      effects.push({ kind: "enemy-splash", x, y, color: "#b5e6cc", life: 0.4, total: 0.4 });
      return commit("芦苇丛里跳出的小蛙溅起一片水花，拖慢了怪物。");
    }

    case "fish-trap": {
      const hits = nearbyEnemies(enemies, x, y, 3.5);
      if (!hits.length) return { triggered: false };
      for (const enemy of hits) applySlow(enemy, 0.6, 2.5);
      effects.push({ kind: "enemy-splash", x, y, color: "#a4e2da", life: 0.42, total: 0.42 });
      return commit("浅滩鱼篓涌出一串水泡，缠慢了路过的怪物。");
    }

    case "skiff": {
      const hits = nearbyEnemies(enemies, x, y, 3.6);
      if (!hits.length) return { triggered: false };
      for (const enemy of hits) applySlow(enemy, 0.62, 2.4);
      effects.push({ kind: "enemy-splash", x, y, color: "#9fd8f0", life: 0.42, total: 0.42 });
      return commit("船桨拍起一阵水浪，打乱了岸边怪物的步伐。");
    }

    case "drift-buoy": {
      const hits = nearbyEnemies(enemies, x, y, 3.8);
      if (!hits.length) return { triggered: false };
      for (const enemy of hits) applyExpose(enemy, 3.2, 1.18);
      effects.push({ kind: "enemy-expose", x, y, color: "#ffe7a3", radius: 3.8, life: 0.45, total: 0.45 });
      return commit("水灯微光随波散开，照亮了河岸怪物的破绽。");
    }

    case "lily-bell": {
      const hits = nearbyEnemies(enemies, x, y, 3.6);
      if (!hits.length) return { triggered: false };
      for (const enemy of hits) applySlow(enemy, 0.6, 2.5);
      effects.push({ kind: "enemy-splash", x, y, color: "#c2f2d2", life: 0.44, total: 0.44 });
      return commit("莲铃叮咚荡开涟漪，牵绊住浅滩旁的怪物。");
    }

    case "bog-idol": {
      const hits = nearbyEnemies(enemies, x, y, 3.6);
      if (!hits.length) return { triggered: false };
      for (const enemy of hits.slice(0, 4)) {
        const spec = ENEMIES[enemy.type];
        if (!spec.boss) staggerEnemy(enemy, spec.miniboss ? 0.75 : 1.15);
        applySlow(enemy, 0.65, 2.0);
      }
      effects.push({ kind: "enemy-ward", x, y, color: "#b6f092", radius: 3.6, life: 0.48, total: 0.48 });
      return commit("苔沼石偶双目亮起幽光，震慑住近处的怪物！");
    }

    case "glow-pod": {
      const hits = nearbyEnemies(enemies, x, y, 3.6);
      if (!hits.length) return { triggered: false };
      for (const enemy of hits) {
        ctx.applySpore(enemy, { damagePerSecond: 10, duration: 3.0, spread: 1.4, jumps: 1 });
      }
      effects.push({ kind: "spore-burst", x, y, radius: 3.2, color: "#c8f078", life: 0.46, total: 0.46 });
      return commit("荧光孢囊啪地散开，细碎毒孢沾满了路过的怪物！");
    }

    case "mire-keep": {
      const hits = nearbyEnemies(enemies, x, y, 4.2);
      if (!hits.length) return { triggered: false };
      for (const enemy of hits) applyExpose(enemy, 4.0, 1.22);
      effects.push({ kind: "enemy-expose", x, y, color: "#e6f5a3", radius: 4.2, life: 0.5, total: 0.5 });
      return commit("守堡夜灯扫过栈道，照得怪物无处遁形！");
    }
  }
}
