import { WEATHER, type WeatherId, type WeatherPlan, type WeatherPreset } from "../content/weather.ts";
import { TOWERS } from "../content/towers.ts";
import { dist2 } from "./route.ts";
import type { ArtisanWeatherForm, Tower, TowerId, TowerStats } from "./types.ts";

export const EMBER_WARM_ZONE_RADIUS = 2.6;

export function artisanWeatherForm(weather: WeatherId): ArtisanWeatherForm {
  if (weather === "gale" || weather === "dust" || weather === "sandstorm") return "wind";
  if (weather === "rain" || weather === "downpour" || weather === "thunderstorm") return "wet";
  if (weather === "emberStorm") return "ember";
  if (weather === "snow" || weather === "snowSquall" || weather === "blizzard") return "frost";
  if (weather === "miasma" || weather === "toxicStorm") return "miasma";
  return "plain";
}

export function artisanFormColor(form: ArtisanWeatherForm): string {
  switch (form) {
    case "wind": return "#e8c47a";
    case "wet": return "#7ddbff";
    case "ember": return "#ff8e47";
    case "frost": return "#b8f2ff";
    case "miasma": return "#b9f062";
    default: return "#f5dfa0";
  }
}

export function isSevereWeather(weather: WeatherId): boolean {
  return WEATHER[weather].severity === "severe";
}

export function isWetWeather(weather: WeatherId) {
  return weather === "downpour" || weather === "thunderstorm";
}

export function isSnowWeather(weather: WeatherId) {
  return weather === "blizzard";
}

export function isWindSandWeather(weather: WeatherId) {
  return weather === "gale" || weather === "sandstorm";
}

export function isMiasmaWeather(weather: WeatherId) {
  return weather === "toxicStorm";
}

export function isMistWeather(_weather: WeatherId) {
  return false;
}

function chimeStatsOf(tower: Tower) {
  const spec = TOWERS[tower.type];
  const s = tower.path ? spec.paths[tower.path] : spec.tiers[Math.min(tower.tier - 1, spec.tiers.length - 1)];
  return s?.chime;
}

export function chimeAuraBonusFor(
  tower: Pick<Tower, "type" | "x" | "y">,
  towers: Iterable<Tower>,
  weather: WeatherId,
): { haste: number; weatherMitigation: number } {
  let haste = 0;
  let weatherMitigation = 0;
  const windExtra = isWindSandWeather(weather) ? 0.45 : 0;
  for (const other of towers) {
    if (other === tower || other.type !== "chime-belfry" || other.frost) continue;
    const chime = chimeStatsOf(other);
    if (!chime) continue;
    const radius = chime.auraRadius + windExtra;
    if (dist2(tower.x, tower.y, other.x, other.y) <= radius * radius) {
      if (chime.hasteBonus > haste) haste = chime.hasteBonus;
      if ((chime.weatherMitigation ?? 0) > weatherMitigation) {
        weatherMitigation = chime.weatherMitigation ?? 0;
      }
    }
  }
  return { haste, weatherMitigation };
}

export function isTowerWarmedByEmber(
  tower: Pick<Tower, "type" | "x" | "y">,
  towers: Iterable<Tower>,
  weather: WeatherId,
): boolean {
  if (!isSnowWeather(weather)) return false;
  if (tower.type === "ember") return true;
  const r2 = EMBER_WARM_ZONE_RADIUS ** 2;
  for (const other of towers) {
    if (other.type === "ember" && !other.frost && dist2(tower.x, tower.y, other.x, other.y) <= r2)
      return true;
  }
  return false;
}

export function towerWeatherRate(
  tower: Tower,
  towers: Iterable<Tower>,
  weather: WeatherId,
  baseWeatherRate: number,
): number {
  const allTowers = Array.isArray(towers) ? towers : [...towers];
  let rate = baseWeatherRate;
  if (rate < 1 && isTowerWarmedByEmber(tower, allTowers, weather)) {
    // Ember warm zone halves the severe blizzard fire-rate penalty on itself and neighboring towers.
    rate = 1 - (1 - rate) * 0.5;
  }
  const aura = chimeAuraBonusFor(tower, allTowers, weather);
  if (rate < 1 && aura.weatherMitigation > 0) {
    // Multiplicative mitigation stacks cleanly with weather-ward talent without erasing penalties.
    rate = 1 - (1 - rate) * (1 - aura.weatherMitigation);
  }
  return rate * (1 + aura.haste);
}

export function towerWeatherRange(
  tower: Pick<Tower, "type" | "chimeWindFixUntil">,
  stats: Pick<TowerStats, "range">,
  weather: WeatherId,
  baseWeatherRange: number,
  time = -Infinity,
): number {
  if (isWindSandWeather(weather)) {
    if (tower.type === "wind-vane") return stats.range + 0.9;
    if (tower.type === "chime-belfry") return stats.range + 0.45;
    if (tower.type === "arrow" || tower.type === "ballista" || tower.type === "net") {
      return stats.range + 0.35;
    }
    if (tower.chimeWindFixUntil !== undefined && time <= tower.chimeWindFixUntil) {
      return stats.range;
    }
  }
  return stats.range * baseWeatherRange;
}

export function weatherFocusTuning(towerType: TowerId, weather: WeatherId) {
  if (towerType === "prism" && isMistWeather(weather)) {
    return { durationScale: 0.75, bonusAdd: 0.15 };
  }
  return { durationScale: 1, bonusAdd: 0 };
}

export function weatherChainDecay(towerType: TowerId, weather: WeatherId) {
  if (towerType === "storm" && isWetWeather(weather)) return 0.86;
  return 0.78;
}

export function applyWeatherSynergy(
  towerType: TowerId,
  stats: TowerStats,
  weather: WeatherId,
): TowerStats {
  if (!isSevereWeather(weather)) return stats;

  // 1. 大雨 / 雷暴倾盆 × 雷鸣塔：湿润感电（额外连锁跳跃 + 更远电弧）
  if (towerType === "storm" && isWetWeather(weather) && stats.chain) {
    const extraJumps = weather === "thunderstorm" ? 2 : 1;
    return {
      ...stats,
      chain: {
        jumps: stats.chain.jumps + extraJumps,
        range: stats.chain.range + 0.35,
      },
    };
  }

  // 2. 暴风雪 × 冰系炮塔：寒潮碎冰（对减速目标增伤 + 延长减速）
  if (
    isSnowWeather(weather) &&
    (towerType === "frost" || towerType === "hail-mortar" || towerType === "glaze-lance")
  ) {
    return {
      ...stats,
      chilledDamage: (stats.chilledDamage ?? 1) + 0.22,
      duration: stats.duration ? stats.duration + 0.45 : undefined,
    };
  }

  // 3. 林涛疾风 / 风沙蔽日 × 矢弩/缚网塔：借风劲矢（穿透风沙增伤）
  if (isWindSandWeather(weather) && (towerType === "arrow" || towerType === "ballista" || towerType === "net")) {
    return {
      ...stats,
      damage: Math.round(stats.damage * 1.14),
    };
  }

  // 4. 熔烬风暴 × 燧火/火炮塔：炉灰助燃（强化灼烧 / 炮弹附带余烬灼烧）
  if (weather === "emberStorm") {
    if (towerType === "ember" && stats.burn) {
      return {
        ...stats,
        burn: {
          damagePerSecond: Math.round(stats.burn.damagePerSecond * 1.25),
          seconds: stats.burn.seconds + 0.6,
        },
      };
    }
    if (towerType === "cannon") {
      return {
        ...stats,
        burn: stats.burn ?? { damagePerSecond: 14, seconds: 1.8 },
      };
    }
  }

  // 5. 剧毒瘴暴 × 孢匣/盐釉塔：毒瘴催发（孢子远播加跳 / 盐釉破甲加深扩圈）
  if (isMiasmaWeather(weather)) {
    if (towerType === "spore-caster" && stats.spore) {
      return {
        ...stats,
        spore: {
          ...stats.spore,
          spread: stats.spore.spread + 0.45,
          jumps: stats.spore.jumps + 1,
        },
      };
    }
    if (towerType === "salt-caster" && stats.salt) {
      return {
        ...stats,
        splash: (stats.splash ?? 1) + 0.25,
        salt: {
          armor: stats.salt.armor + 0.05,
          duration: stats.salt.duration + 0.5,
        },
      };
    }
  }

  // 6. 奇匠拓展塔：全气候联动
  if (towerType === "wind-vane" && stats.boomerang) {
    if (isWindSandWeather(weather)) {
      return {
        ...stats,
        boomerang: {
          ...stats.boomerang,
          extraRange: 0.9,
          windSlow: { factor: 0.8, duration: 1.2 },
        },
      };
    }
    if (isWetWeather(weather)) {
      return {
        ...stats,
        boomerang: {
          ...stats.boomerang,
          waterSplash: { radius: 0.95, ratio: 0.65 },
        },
      };
    }
    if (weather === "emberStorm") {
      return {
        ...stats,
        burn: { damagePerSecond: 10, seconds: 2.0 },
      };
    }
    if (weather === "snowSquall" || isSnowWeather(weather)) {
      return {
        ...stats,
        boomerang: {
          ...stats.boomerang,
          frostReturnChilled: 1.25,
        },
      };
    }
    if (isMiasmaWeather(weather)) {
      return {
        ...stats,
        boomerang: {
          ...stats.boomerang,
          miasmaShred: { armor: 0.08, duration: 2.5 },
        },
      };
    }
  }

  if (towerType === "chime-belfry" && stats.chime) {
    if (isWindSandWeather(weather)) {
      return {
        ...stats,
        chime: {
          ...stats.chime,
          radius: stats.chime.radius + 0.45,
          auraRadius: stats.chime.auraRadius + 0.45,
          windRangeFixSeconds: 2.2,
        },
      };
    }
    if (isWetWeather(weather)) {
      return {
        ...stats,
        chime: {
          ...stats.chime,
          beatCycle: 3,
          shockExpose: { multiplier: 1.12, duration: 1.8 },
        },
      };
    }
    if (isSnowWeather(weather)) {
      return {
        ...stats,
        chime: {
          ...stats.chime,
          thawIce: true,
        },
      };
    }
    if (weather === "emberStorm" || isMiasmaWeather(weather)) {
      return {
        ...stats,
        chime: {
          ...stats.chime,
          dotDetonateRatio: 0.25,
        },
      };
    }
  }

  return stats;
}

export interface TowerWeatherBadge {
  readonly short: string;
  readonly detail: string;
}

export type TowerSynergyVisual = "warm-zone" | "storm" | "frost" | "wind" | "ember" | "miasma";

export function towerSynergyVisual(towerType: TowerId, weather: WeatherId): TowerSynergyVisual | null {
  if (!isSevereWeather(weather)) return null;
  if (towerType === "wind-vane" || towerType === "chime-belfry" || towerType === "cloud-jar") {
    if (isWindSandWeather(weather)) return "wind";
    if (isWetWeather(weather)) return "storm";
    if (weather === "emberStorm") return "ember";
    if (isSnowWeather(weather)) return "frost";
    if (isMiasmaWeather(weather)) return "miasma";
  }
  if (towerType === "ember" && isSnowWeather(weather)) return "warm-zone";
  if (towerType === "storm" && isWetWeather(weather)) return "storm";
  if (isSnowWeather(weather) && (towerType === "frost" || towerType === "hail-mortar" || towerType === "glaze-lance"))
    return "frost";
  if (isWindSandWeather(weather) && (towerType === "arrow" || towerType === "ballista" || towerType === "net"))
    return "wind";
  if (weather === "emberStorm" && (towerType === "ember" || towerType === "cannon")) return "ember";
  if (isMiasmaWeather(weather) && (towerType === "spore-caster" || towerType === "salt-caster")) return "miasma";
  return null;
}

export function planSevereWeathers(plan: WeatherPlan): WeatherId[] {
  const seen = new Set<WeatherId>();
  if (isSevereWeather(plan.initial)) seen.add(plan.initial);
  for (const change of plan.changes ?? []) {
    if (isSevereWeather(change.preset)) seen.add(change.preset);
  }
  return [...seen];
}

export function towerWeatherBadge(
  towerType: TowerId,
  weather: WeatherId,
  warmedByEmber = false,
): TowerWeatherBadge | null {
  if (!isSevereWeather(weather)) return null;
  if (towerType === "wind-vane") {
    if (isWindSandWeather(weather)) return { short: "顺风", detail: "劲风砂刃：折返 +0.9 格并附带 20% 减速" };
    if (isWetWeather(weather)) return { short: "涡流", detail: "水雾涡刃：折返终点触发水花溅射" };
    if (weather === "emberStorm") return { short: "火轮", detail: "炽轮火刃：去回命中均附带余烬灼烧" };
    if (isSnowWeather(weather)) return { short: "霜刃", detail: "霜环冰刃：回程对减速目标 +25% 碎冰增伤" };
    if (isMiasmaWeather(weather)) return { short: "蚀风", detail: "瘴风蚀刃：回程暂时削弱 8% 护甲减伤" };
  }
  if (towerType === "chime-belfry") {
    if (isWindSandWeather(weather)) return { short: "传音", detail: "顺风传音：音波与鼓舞 +0.45 格，大钟抵消风沙减程" };
    if (isWetWeather(weather)) return { short: "引雷", detail: "引雷共振：缩至 3 拍出大钟并附加感电易伤" };
    if (isSnowWeather(weather)) return { short: "震冰", detail: "震冰鸣响：大钟可震裂 2.2 格内被冻塔 1 层冰壳" };
    if (weather === "emberStorm" || isMiasmaWeather(weather)) return { short: "共振", detail: "余烬/瘴毒共振：大钟额外引爆 25% 剩余持续伤害" };
  }
  if (towerType === "cloud-jar") {
    if (isWindSandWeather(weather)) return { short: "流沙", detail: "流沙陷罐：重甲强减速 40% 并降低 10% 护甲减伤" };
    if (isWetWeather(weather)) return { short: "雷洼", detail: "积水雷罐：导电水洼减速 30%，雷鸣塔命中多跳 1 次" };
    if (weather === "emberStorm") return { short: "油塘", detail: "炭火油罐：铺出灼烧火塘，遇火炮/燧火触发小爆燃" };
    if (isSnowWeather(weather)) return { short: "冰面", detail: "冻霜冰罐：冰面减速 45%，暴风雪下敌军踏入会打滑" };
    if (isMiasmaWeather(weather)) return { short: "酸泡", detail: "沼泡酸罐：爆出 3 颗漂浮沼泡撞破传染毒孢" };
  }
  if (towerType === "storm" && isWetWeather(weather)) {
    const jumps = weather === "thunderstorm" ? 2 : 1;
    return { short: "感电", detail: `湿润感电：连锁 +${jumps} 跳、电弧更远` };
  }
  if (towerType === "ember" && isSnowWeather(weather)) {
    return { short: "暖区", detail: "融雪暖区：2.6 格内免冰封，暴雪寒罚减半" };
  }
  if (
    isSnowWeather(weather) &&
    (towerType === "frost" || towerType === "hail-mortar" || towerType === "glaze-lance")
  ) {
    return { short: "碎冰", detail: "寒潮碎冰：对减速目标增伤 +22%，减速更久" };
  }
  if (isWindSandWeather(weather) && (towerType === "arrow" || towerType === "ballista" || towerType === "net")) {
    return { short: "借风", detail: "借风劲矢：无视风沙减程，额外 +0.35 格射程并增伤" };
  }
  if (weather === "emberStorm" && (towerType === "ember" || towerType === "cannon")) {
    return towerType === "ember"
      ? { short: "助燃", detail: "炉灰助燃：灼烧伤害 +25% 且持续更久" }
      : { short: "余烬", detail: "炉灰助燃：炮弹落地附带余烬灼烧" };
  }
  if (isMiasmaWeather(weather) && (towerType === "spore-caster" || towerType === "salt-caster")) {
    return towerType === "spore-caster"
      ? { short: "催发", detail: "毒瘴催发：传播 +0.45 格且额外 +1 跳" }
      : { short: "破甲", detail: "毒瘴催发：盐釉扩圈且破甲加深" };
  }
  if (warmedByEmber && isSnowWeather(weather)) {
    return { short: "暖区护", detail: "受燧火暖区庇护：免被冰封，暴雪射速惩罚减半" };
  }
  return null;
}

export function towerStageWeatherBadge(
  towerType: TowerId,
  currentWeather: WeatherId,
  plan: WeatherPlan,
  warmedByEmber = false,
): TowerWeatherBadge | null {
  const active = towerWeatherBadge(towerType, currentWeather, warmedByEmber);
  if (active) return active;
  for (const severe of planSevereWeathers(plan)) {
    const matched = towerWeatherBadge(towerType, severe, false);
    if (matched) return matched;
  }
  return null;
}

export function compactWeatherAlert(preset: Pick<WeatherPreset, "label" | "effectSummary" | "synergySummary">): string {
  const parts = [preset.label];
  if (preset.effectSummary) parts.push(preset.effectSummary.replace(/\s*·\s*/g, " "));
  if (preset.synergySummary) parts.push(`借势:${preset.synergySummary}`);
  return parts.join(" · ");
}
