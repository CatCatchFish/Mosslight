import { hasOwn } from "../engine/has-own.ts";
import { isGuardPostId } from "../engine/guards.ts";
import type { ArtisanTowerId, BuildingId, Level, TowerId, TowerSpec } from "../engine/types.ts";

export const LOADOUT_LIMIT = 5;

export const ARTISAN_TOWERS: readonly ArtisanTowerId[] = [
  "wind-vane",
  "chime-belfry",
  "cloud-jar",
];

export const ARTISAN_REGION = 5;

export const ARTISAN_GROUP = {
  name: "奇匠特制",
  short: "奇匠",
  color: "#f6cf78",
  surface: "#2d251b",
} as const;

export const ARTISAN_META: Readonly<Record<ArtisanTowerId, {
  readonly tagline: string;
  readonly highlight: string;
  readonly weatherNote: string;
}>> = {
  "wind-vane": {
    tagline: "全气候变色龙 · 回旋双段风刃",
    highlight: "沿直线往返切割敌群，随 16 套天气实时切换青铜/砂金/水涡/火轮/霜环/瘴风 6 种形态。",
    weatherNote: "风沙顺风增程减速 · 雷雨水花溅射 · 熔烬灼烧 · 暴雪碎冰 · 毒瘴破甲",
  },
  "chime-belfry": {
    tagline: "节拍鼓舞 · 第 4 响震退共鸣",
    highlight: "前 3 响轻音为周围友塔打节拍加速，第 4 响大钟震退漏线敌军、打断蓄力并触发天气共振。",
    weatherNote: "风沙传音扩圈 · 雷雨引雷缩至 3 拍 · 暴雪震裂冰壳 · 熔烬/瘴暴引爆 DoT",
  },
  "cloud-jar": {
    tagline: "收集天象装罐 · 路径气象地雷",
    highlight: "波次间歇即可提前在道路预铺气象罐，怪物踩爆即绽放 6 种天象功能区与趣味连锁。",
    weatherNote: "晴露易伤 · 雷雨导电水洼 · 风沙流沙 · 熔烬油塘爆燃 · 暴雪打滑冰面 · 毒沼酸泡",
  },
};

export function isArtisanTower(id: BuildingId | string): id is ArtisanTowerId {
  return id === "wind-vane" || id === "chime-belfry" || id === "cloud-jar";
}

export function validArtisanSelection(value: unknown): ArtisanTowerId[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is ArtisanTowerId => typeof id === "string" && isArtisanTower(id)))];
}

export function validTowerSelection(value: unknown): BuildingId[] {
  if (!Array.isArray(value)) return [];
  const types = value.map((id) => id === "rivet-foundry" ? "griffin-roost" : id).filter(
    (id): id is BuildingId => typeof id === "string" &&
      (hasOwn(TOWERS, id) || isGuardPostId(id)),
  );
  return [...new Set(types)];
}

export function levelTowerOptions(level: Level, extraAvailable?: readonly BuildingId[]) {
  const base = level.guardPost ? [...level.towers, "guard-post"] : [...level.towers];
  if (extraAvailable?.length && !level.tutorial) {
    for (const id of extraAvailable) {
      if (isArtisanTower(id)) base.push(id);
    }
  }
  return validTowerSelection(base);
}

export function battleLoadout(
  level: Level,
  selection?: readonly BuildingId[],
  extraAvailable?: readonly BuildingId[],
) {
  const available = levelTowerOptions(level, extraAvailable);
  const picked = level.tutorial
    ? []
    : validTowerSelection(selection).filter((type) => available.includes(type));
  return (picked.length ? picked : available).slice(0, LOADOUT_LIMIT);
}

export const BUILDING_REGION: Readonly<Record<BuildingId, number>> = {
  arrow: 0,
  cannon: 0,
  frost: 0,
  "guard-post": 0,
  ember: 1,
  ballista: 2,
  net: 2,
  "griffin-roost": 2,
  prism: 2,
  storm: 3,
  "hail-mortar": 3,
  "glaze-lance": 3,
  "frost-kennel": 3,
  "reed-post": 4,
  "salt-caster": 4,
  "spore-caster": 4,
  "wind-vane": ARTISAN_REGION,
  "chime-belfry": ARTISAN_REGION,
  "cloud-jar": ARTISAN_REGION,
};

export const ALL_BUILDINGS: readonly BuildingId[] = [
  "arrow", "cannon", "frost", "ember", "ballista", "net", "prism", "storm",
  "hail-mortar", "glaze-lance", "salt-caster", "spore-caster",
  "guard-post", "griffin-roost", "frost-kennel", "reed-post",
  "wind-vane", "chime-belfry", "cloud-jar",
];

// 一至三级使用 tiers，四级按方向选择 paths。
// stats 中 splash 是溅射半径，slow 是受击后移动速度倍率。
export const TOWERS: Readonly<Record<TowerId, TowerSpec>> = {
  arrow: {
    name: "弩箭塔",
    role: "快速单体",
    sprite: "arrow",
    tracks: true,
    flight: [0.075, 36],
    color: "#ffdc94",
    tiers: [
      { cost: 70, damage: 12, range: 3.25, interval: 0.4 },
      { cost: 65, damage: 20, range: 3.45, interval: 0.37 },
      { cost: 55, damage: 26, range: 3.6, interval: 0.35 },
    ],
    paths: {
      sniper: {
        name: "猎隼弩",
        detail: "射得更远，单发 71 伤害",
        color: "#ffd294",
        cost: 108,
        damage: 71,
        range: 4.85,
        interval: 0.76,
      },
      volley: {
        name: "连发弩",
        detail: "连续快射，擅长截击轻型快怪",
        color: "#d9ee8d",
        cost: 105,
        damage: 28,
        range: 3.6,
        interval: 0.26,
      },
    },
  },
  cannon: {
    name: "火炮塔",
    role: "爆炸溅射",
    sprite: "cannon",
    tracks: true,
    flight: [0.25, 25],
    color: "#ff9764",
    tiers: [
      { cost: 105, damage: 35, range: 3.6, interval: 1.85, splash: 1.32 },
      { cost: 90, damage: 50, range: 3.85, interval: 1.74, splash: 1.46 },
      { cost: 65, damage: 62, range: 3.95, interval: 1.68, splash: 1.53 },
    ],
    paths: {
      blast: {
        name: "重爆炮",
        detail: "89 点范围伤害，爆炸半径 1.85 格",
        color: "#ff9c61",
        cost: 125,
        damage: 89,
        range: 4.2,
        interval: 2.05,
        splash: 1.85,
      },
      quake: {
        name: "震地炮",
        detail: "对爆炸范围内敌人减速 40%",
        color: "#f9dc8c",
        cost: 115,
        damage: 63,
        range: 3.95,
        interval: 1.5,
        splash: 1.58,
        slow: 0.6,
        duration: 1.35,
      },
    },
  },
  frost: {
    name: "冰晶塔",
    role: "减速控场",
    sprite: "frost",
    flight: [0.18, 30],
    color: "#9df1f6",
    tiers: [
      {
        cost: 90,
        damage: 8,
        range: 3.05,
        interval: 0.8,
        slow: 0.65,
        duration: 1.4,
      },
      {
        cost: 75,
        damage: 12,
        range: 3.25,
        interval: 0.74,
        slow: 0.58,
        duration: 1.5,
      },
      {
        cost: 60,
        damage: 15,
        range: 3.4,
        interval: 0.7,
        slow: 0.55,
        duration: 1.65,
      },
    ],
    paths: {
      chill: {
        name: "寒潮晶柱",
        detail: "同时减速目标周围的敌人",
        color: "#b8f6ff",
        cost: 110,
        damage: 18,
        range: 3.6,
        interval: 0.68,
        splash: 1.55,
        slow: 0.47,
        duration: 1.85,
      },
      shatter: {
        name: "碎晶尖塔",
        detail: "对减速中的目标造成双倍伤害",
        color: "#d8c1ff",
        cost: 105,
        damage: 24,
        range: 3.45,
        interval: 0.64,
        slow: 0.54,
        duration: 1.65,
        chilledDamage: 2,
      },
    },
  },
  ember: {
    name: "燧火塔",
    role: "持续灼烧",
    sprite: "ember",
    flight: [0.11, 28],
    color: "#f39958",
    tiers: [
      {
        cost: 85,
        damage: 8,
        range: 2.9,
        interval: 0.7,
        burn: { damagePerSecond: 12, seconds: 2.15 },
      },
      {
        cost: 75,
        damage: 14,
        range: 3.1,
        interval: 0.67,
        burn: { damagePerSecond: 20, seconds: 2.3 },
      },
      {
        cost: 60,
        damage: 16,
        range: 3.2,
        interval: 0.64,
        burn: { damagePerSecond: 23, seconds: 2.4 },
      },
    ],
    paths: {
      wildfire: {
        name: "散火炉",
        detail: "火星溅射，能同时点燃靠近的敌人",
        cost: 112,
        damage: 18,
        range: 3.35,
        interval: 0.7,
        splash: 1.06,
        burn: { damagePerSecond: 23, seconds: 2.4 },
        color: "#ff9b59",
      },
      coal: {
        name: "长明炉",
        detail: "延长燃烧时间，灼伤高生命目标",
        cost: 105,
        damage: 24,
        range: 3.55,
        interval: 0.88,
        burn: { damagePerSecond: 37, seconds: 3.55 },
        color: "#f6cd72",
      },
    },
  },
  storm: {
    name: "雷鸣塔",
    role: "连锁闪电",
    sprite: "storm",
    flight: [0.05, 58],
    color: "#c8b8ff",
    tiers: [
      {
        cost: 115,
        damage: 23,
        range: 3.4,
        interval: 1.22,
        chain: { jumps: 2, range: 1.7 },
      },
      {
        cost: 90,
        damage: 33,
        range: 3.6,
        interval: 1.17,
        chain: { jumps: 2, range: 1.82 },
      },
      {
        cost: 65,
        damage: 39,
        range: 3.7,
        interval: 1.1,
        chain: { jumps: 3, range: 1.9 },
      },
    ],
    paths: {
      fork: {
        name: "岔雷针",
        detail: "一次最多跳跃四次，适合长队",
        cost: 128,
        damage: 53,
        range: 3.9,
        interval: 1.08,
        chain: { jumps: 4, range: 1.9 },
        color: "#b0e4ff",
      },
      surge: {
        name: "雷涌柱",
        detail: "跳跃次数较少，单次伤害更高",
        cost: 120,
        damage: 85,
        range: 3.75,
        interval: 1.28,
        chain: { jumps: 2, range: 2.4 },
        color: "#e7c3ff",
      },
    },
  },
  ballista: {
    name: "重弩塔",
    role: "远射破甲",
    sprite: "ballista",
    tracks: true,
    flight: [0.085, 41],
    color: "#ffdbac",
    tiers: [
      { cost: 125, damage: 46, range: 4.8, interval: 1.52, armorBonus: 1.5 },
      { cost: 95, damage: 63, range: 5.05, interval: 1.43, armorBonus: 1.62 },
      { cost: 70, damage: 74, range: 5.2, interval: 1.38, armorBonus: 1.72 },
    ],
    paths: {
      piercer: {
        name: "破甲弩",
        detail: "重甲敌人承受 1.75 倍伤害",
        cost: 132,
        damage: 106,
        range: 5.5,
        interval: 1.45,
        armorBonus: 1.75,
        color: "#ffe2aa",
      },
      repeater: {
        name: "机簧弩",
        detail: "更快装填，兼顾快速小队",
        cost: 120,
        damage: 60,
        range: 5,
        interval: 0.72,
        armorBonus: 1.45,
        color: "#d5eca1",
      },
    },
  },
  net: {
    name: "缚网塔",
    role: "连续发射短矢 · 辅助捕网",
    sprite: "net",
    flight: [.085, 36],
    color: "#dcce9b",
    tiers: [
      { cost: 100, damage: 16, range: 3.6, interval: .82, net: { seconds: 1.35, cooldown: 5.2 } },
      { cost: 80, damage: 22, range: 3.8, interval: .76, net: { seconds: 1.65, cooldown: 5 } },
      { cost: 65, damage: 28, range: 4, interval: .72, net: { seconds: 1.9, cooldown: 4.7 } },
    ],
    paths: {
      sinker: {
        name: "坠索",
        detail: "重型短矢，辅助捕网使单体落地 2.9 秒",
        color: "#e2bf83",
        cost: 120, damage: 37, range: 4.2, interval: .85,
        net: { seconds: 2.9, cooldown: 5.2 },
      },
      scatter: {
        name: "散网",
        detail: "短矢发射更快，辅助捕网最多罩住 3 个飞行目标",
        color: "#bce3ad",
        cost: 125, damage: 32, range: 4.05, interval: .65,
        net: { seconds: 1.45, cooldown: 4.6, spread: 1.45 },
      },
    },
  },
  prism: {
    name: "蓄光棱镜",
    role: "锁定同一敌人，持续照射增伤",
    sprite: "prism",
    flight: [.045, 74],
    color: "#acebd2",
    tiers: [
      { cost: 115, damage: 17, range: 3.25, interval: .72, focus: { seconds: 1.8, bonus: .55 } },
      { cost: 90, damage: 23, range: 3.45, interval: .68, focus: { seconds: 1.7, bonus: .65 } },
      { cost: 70, damage: 29, range: 3.65, interval: .64, focus: { seconds: 1.6, bonus: .75 } },
    ],
    paths: {
      concentrate: {
        name: "聚束",
        detail: "1.05 秒即可蓄满，满蓄光束对重甲更有效",
        color: "#fff0ae",
        cost: 135, damage: 37, range: 3.85, interval: .66,
        focus: { seconds: 1.05, bonus: .72, armor: 1.35 },
      },
      refraction: {
        name: "折光",
        detail: "满蓄后向近邻分出一束光",
        color: "#c7e7ff",
        cost: 130, damage: 32, range: 3.75, interval: .65,
        focus: { seconds: 1.6, bonus: .70 }, chain: { jumps: 1, range: 1.5 },
      },
    },
  },
  "hail-mortar": {
    name: "冰雹迫击塔",
    role: "远距冰雹溅射与减速",
    sprite: "hail-mortar",
    flight: [0.22, 24],
    color: "#8ed8f5",
    tiers: [
      { cost: 120, damage: 34, range: 4.5, interval: 1.95, splash: 1.45, slow: 0.75, duration: 1.4 },
      { cost: 95, damage: 48, range: 4.75, interval: 1.85, splash: 1.6, slow: 0.70, duration: 1.55 },
      { cost: 75, damage: 61, range: 4.95, interval: 1.76, splash: 1.72, slow: 0.66, duration: 1.7 },
    ],
    paths: {
      avalanche: {
        name: "雪崩重臼",
        detail: "大范围冰岩砸击，强效减速整片敌群",
        color: "#a8ecff",
        cost: 135, damage: 90, range: 5.2, interval: 2.05, splash: 2.0, slow: 0.58, duration: 1.9,
      },
      glacier: {
        name: "冰裂速臼",
        detail: "装填更快，对已减速目标造成额外碎冰伤害",
        color: "#c7d4ff",
        cost: 125, damage: 61, range: 4.95, interval: 1.2, splash: 1.55, slow: 0.66, duration: 1.6, chilledDamage: 1.65,
      },
    },
  },
  "glaze-lance": {
    name: "霜枪塔",
    role: "破甲霜枪 · 追击减速目标",
    sprite: "glaze-lance",
    flight: [0.08, 44],
    color: "#bcecff",
    tiers: [
      { cost: 115, damage: 36, range: 4.1, interval: 1.15, armorBonus: 1.35, chilledDamage: 1.35 },
      { cost: 90, damage: 50, range: 4.35, interval: 1.08, armorBonus: 1.45, chilledDamage: 1.42 },
      { cost: 70, damage: 63, range: 4.55, interval: 1.02, armorBonus: 1.55, chilledDamage: 1.5 },
    ],
    paths: {
      skewer: {
        name: "贯冰长枪",
        detail: "超远距重型冰枪，专克重甲与受寒大怪",
        color: "#e0f7ff",
        cost: 135, damage: 90, range: 5.1, interval: 1.24, armorBonus: 1.65, chilledDamage: 1.55,
      },
      flurry: {
        name: "连霜齐射",
        detail: "高速冰针并向近邻弹射，压制密集编队",
        color: "#a5e8e0",
        cost: 125, damage: 42, range: 4.5, interval: 0.7, armorBonus: 1.35, chilledDamage: 1.35,
        chain: { jumps: 2, range: 1.75 },
      },
    },
  },
  "salt-caster": {
    name: "盐釉投罐塔", role: "溅射 · 盐釉降低护甲减伤", sprite: "salt-caster",
    color: "#ead6ad", flight: [.26, 10],
    tiers: [
      { cost: 115, damage: 36, range: 3.5, interval: 1.85, splash: 1, salt: { armor: .08, duration: 2.8 } },
      { cost: 90, damage: 50, range: 3.7, interval: 1.7, splash: 1.05, salt: { armor: .09, duration: 3 } },
      { cost: 70, damage: 64, range: 3.9, interval: 1.55, splash: 1.1, salt: { armor: .1, duration: 3.2 } },
    ],
    paths: {
      "thick-glaze": {
        name: "厚釉破甲", detail: "82 冲击伤害 · 护甲减伤降低 18 个百分点，持续 4 秒",
        cost: 130, damage: 82, range: 3.9, interval: 1.45, splash: 1.2,
        color: "#f0dcaa", salt: { armor: .18, duration: 4 },
      },
      "salt-rain": {
        name: "分罐盐雨", detail: "向两个不同目标投罐 · 每个敌人每轮最多承受一次冲击",
        cost: 125, damage: 64, range: 3.9, interval: 1.55, splash: 1.1, split: true,
        color: "#e7ac80", salt: { armor: .1, duration: 3.6 },
      },
    },
  },
  "spore-caster": {
    name: "孢匣塔", role: "毒孢 · 倒地后向近邻传播", sprite: "spore-caster",
    color: "#b9d879", flight: [.28, 15],
    tiers: [
      { cost: 120, damage: 28, range: 3.6, interval: 1.5,
        spore: { damagePerSecond: 8, duration: 3.4, spread: 1.6, jumps: 2 } },
      { cost: 95, damage: 39, range: 3.85, interval: 1.4,
        spore: { damagePerSecond: 11, duration: 3.6, spread: 1.6, jumps: 2 } },
      { cost: 75, damage: 52, range: 4.1, interval: 1.3,
        spore: { damagePerSecond: 14, duration: 3.8, spread: 1.6, jumps: 2 } },
    ],
    paths: {
      "burst-spores": {
        name: "爆孢", detail: "倒地爆发 34 点范围伤害 · 传播缩至最近一跳",
        cost: 130, damage: 54, range: 4.1, interval: 1.4, color: "#d7e59a",
        spore: { damagePerSecond: 9, duration: 3.4, spread: 1.15, jumps: 1, burst: { radius: 1.35, damage: 34 } },
      },
      "parasitic-spores": {
        name: "寄生", detail: "毒孢持续 5.5 秒 · 最多向近邻传播三跳",
        cost: 135, damage: 58, range: 4.25, interval: 1.28, color: "#9fd2a0",
        spore: { damagePerSecond: 12, duration: 5.5, spread: 1.75, jumps: 3 },
      },
    },
  },
  "wind-vane": {
    name: "风标回旋塔",
    role: "往返穿透 · 全气候变身风刃",
    sprite: "wind-vane",
    flight: [0.09, 12],
    color: "#c9e4c5",
    tiers: [
      { cost: 110, damage: 15, range: 3.5, interval: 1.15, boomerang: { width: 0.55 } },
      { cost: 85, damage: 21, range: 3.68, interval: 1.08, boomerang: { width: 0.6 } },
      { cost: 65, damage: 27, range: 3.85, interval: 1.02, boomerang: { width: 0.65 } },
    ],
    paths: {
      "twin-gale": {
        name: "双轮切风",
        detail: "交错甩出 2 枚风刃，形成 X 型双段交叉火力网",
        cost: 125,
        damage: 22,
        range: 3.95,
        interval: 1.06,
        color: "#a8ebd6",
        boomerang: { width: 0.56, count: 2, spreadAngle: 0.2 },
      },
      "reaper-vane": {
        name: "逆风巨镰",
        detail: "大型风刃在折返点悬停绞杀 0.85 秒后再回切",
        cost: 130,
        damage: 40,
        range: 4.15,
        interval: 1.42,
        color: "#f4d58d",
        boomerang: { width: 0.78, hoverSeconds: 0.85, hoverTicks: 2, hoverDamage: 16 },
      },
    },
  },
  "chime-belfry": {
    name: "鸣钟共鸣塔",
    role: "节拍鼓舞 · 第 4 响震退共鸣",
    sprite: "chime-belfry",
    flight: [0.08, 30],
    color: "#e8c87a",
    tiers: [
      {
        cost: 105, damage: 12, range: 2.4, interval: 1.05,
        chime: {
          radius: 2.4, auraRadius: 2.2, hasteBonus: 0.08, beatCycle: 4,
          bigDamage: 18, knockback: 0.45, bossExpose: { multiplier: 1.12, duration: 2.5 },
        },
      },
      {
        cost: 85, damage: 17, range: 2.55, interval: 1.0,
        chime: {
          radius: 2.55, auraRadius: 2.2, hasteBonus: 0.1, beatCycle: 4,
          bigDamage: 26, knockback: 0.5, bossExpose: { multiplier: 1.14, duration: 2.6 },
        },
      },
      {
        cost: 65, damage: 22, range: 2.7, interval: 0.95,
        chime: {
          radius: 2.7, auraRadius: 2.2, hasteBonus: 0.12, beatCycle: 4,
          bigDamage: 34, knockback: 0.55, bossExpose: { multiplier: 1.16, duration: 2.8 },
        },
      },
    ],
    paths: {
      "echo-bell": {
        name: "回音铜钟",
        detail: "第 4 响触发 0.5 秒双连震退，强效打断冲锋与漏线",
        cost: 125,
        damage: 26,
        range: 2.85,
        interval: 0.95,
        color: "#ffd884",
        chime: {
          radius: 2.85, auraRadius: 2.3, hasteBonus: 0.12, beatCycle: 4,
          bigDamage: 32, knockback: 0.55, bossExpose: { multiplier: 1.16, duration: 2.8 },
          doubleEcho: { delay: 0.5, damage: 24, knockback: 0.35 },
        },
      },
      "beacon-bell": {
        name: "领航灯钟",
        detail: "鼓舞扩至 2.8 格（+16% 攻速），额外缓和 20% 恶劣天气惩罚",
        cost: 130,
        damage: 20,
        range: 2.8,
        interval: 0.95,
        color: "#9be5d8",
        chime: {
          radius: 2.8, auraRadius: 2.8, hasteBonus: 0.16, beatCycle: 4,
          bigDamage: 28, knockback: 0.48, bossExpose: { multiplier: 1.18, duration: 3.0 },
          weatherMitigation: 0.2,
        },
      },
    },
  },
  "cloud-jar": {
    name: "云罐捕天塔",
    role: "采天象装罐 · 路径气象地雷",
    sprite: "cloud-jar",
    flight: [0.16, 16],
    color: "#a9d6e5",
    tiers: [
      {
        cost: 115, damage: 22, range: 3.6, interval: 3.2,
        jar: { maxJars: 3, triggerRadius: 0.55, blastRadius: 1.1, zoneDuration: 2.5 },
      },
      {
        cost: 90, damage: 32, range: 3.8, interval: 2.95,
        jar: { maxJars: 3, triggerRadius: 0.55, blastRadius: 1.2, zoneDuration: 2.7 },
      },
      {
        cost: 70, damage: 44, range: 4.0, interval: 2.75,
        jar: { maxJars: 3, triggerRadius: 0.6, blastRadius: 1.3, zoneDuration: 2.9 },
      },
    ],
    paths: {
      "chain-jars": {
        name: "连环串罐",
        detail: "上限升至 4 枚，1.35 格内多米诺连锁引爆且半径 +20%",
        cost: 130,
        damage: 48,
        range: 4.1,
        interval: 2.45,
        color: "#f5c678",
        jar: { maxJars: 4, triggerRadius: 0.62, blastRadius: 1.35, zoneDuration: 3.0, chainRadius: 1.35 },
      },
      "pressure-jar": {
        name: "高压晴雨罐",
        detail: "投掷超大高压罐：2.2 格持续 4.5 秒领域，波及低空飞行怪",
        cost: 135,
        damage: 74,
        range: 4.2,
        interval: 4.6,
        color: "#9be0ff",
        jar: { maxJars: 1, triggerRadius: 0.72, blastRadius: 2.2, zoneDuration: 4.5, hitsAir: true },
      },
    },
  },
};
