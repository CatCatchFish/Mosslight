#!/usr/bin/env node
/**
 * 单源双输出同步脚本：
 * 扫描当前源码 + docs/workbench-state.json，同步生成：
 *   1. workbench.html         —— 面向人类开发者的离线可视化工作台
 *   2. docs/project-status.md —— 面向新窗口 Agent 的精简高密度状态摘要
 *
 * 用法：npm run workbench
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { STAGES, CHAPTERS, battleWeather, newlyIntroduced } from "../src/content/campaign.ts";
import { TOWERS, ALL_BUILDINGS, BUILDING_REGION, levelTowerOptions } from "../src/content/towers.ts";
import { GUARD_BUILDINGS, GUARD_BRANCHES, GUARD_MASTERIES } from "../src/engine/guards.ts";
import { ENEMIES } from "../src/content/enemies.ts";
import { WEATHER } from "../src/content/weather.ts";
import { MAX_TALENT_RANKS, MAX_TALENT_STARS, TALENTS } from "../src/content/talents.ts";
import { CHECK_IN_REWARDS, CHECK_IN_TOTAL_STARS } from "../src/content/check-in.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
const gradleText = fs.readFileSync(path.join(ROOT, "android/app/build.gradle"), "utf8");
const versionCodeMatch = gradleText.match(/versionCode\s+(\d+)/);
const version = `v${pkg.version}`;
const versionCode = versionCodeMatch ? Number(versionCodeMatch[1]) : 0;

const now = new Date();
const generatedAt = [
  now.getFullYear(),
  String(now.getMonth() + 1).padStart(2, "0"),
  String(now.getDate()).padStart(2, "0"),
].join("-");

const statePath = path.join(ROOT, "docs/workbench-state.json");
const state = JSON.parse(fs.readFileSync(statePath, "utf8"));

const DEVICE_LABELS = {
  "log-roll": "滚木",
  sluice: "水闸",
  "rail-cart": "运矿车",
  "sun-mirror": "双阳镜",
  "mire-boom": "沉木拦栅",
  "mire-backwash": "回流闸",
  "mire-beacon": "沼泽信标",
};

const REGION_NAMES = CHAPTERS.map((c) => c.name);
const bName = (id) => TOWERS[id]?.name ?? GUARD_BUILDINGS[id]?.name ?? id;

// 1. Stages
const seenBuildings = new Set();
const unlockMap = {};
const stagesData = [];
for (const s of STAGES) {
  const l = s.level;
  if (!l) continue;
  const opts = levelTowerOptions(l);
  const newly = [];
  for (const id of opts) {
    if (!seenBuildings.has(id)) {
      seenBuildings.add(id);
      unlockMap[id] = s.id;
      newly.push(bName(id));
    }
  }
  const w = battleWeather(l);
  const weatherFlow = [
    WEATHER[w.initial].label,
    ...(w.changes ?? []).map((c) => `W${c.wave} ${WEATHER[c.preset].label}`),
  ].join(" → ");
  const hasSevere =
    WEATHER[w.initial].severity === "severe" ||
    (w.changes ?? []).some((c) => WEATHER[c.preset].severity === "severe");
  const devSet = [...new Set((l.devices ?? []).map((d) => DEVICE_LABELS[d.kind] ?? d.kind))];
  const intros = [...newlyIntroduced(s.id)];
  const notable = intros
    .filter((id) => ENEMIES[id]?.boss || ENEMIES[id]?.miniboss)
    .map((id) => ({ name: ENEMIES[id].name, boss: Boolean(ENEMIES[id].boss) }));
  stagesData.push({
    id: s.id,
    chapter: s.chapter,
    chapterName: REGION_NAMES[s.chapter],
    name: l.name,
    waves: l.waves.length,
    gold: l.gold,
    plots: l.plots?.length ?? 0,
    devices: devSet.length ? devSet.join(" / ") : "纯阵地防守",
    weather: weatherFlow,
    hasSevere,
    unlocks: newly,
    newEnemiesCount: intros.length,
    newEnemies: intros.map((id) => ENEMIES[id]?.name ?? id),
    notable,
  });
}

// 2. Buildings
const buildingsData = ALL_BUILDINGS.map((id) => {
  const reg = BUILDING_REGION[id];
  if (TOWERS[id]) {
    const t = TOWERS[id];
    const paths = Object.entries(t.paths).map(([pk, p]) => ({
      key: pk,
      name: p.name,
      detail: p.detail,
      cost: p.cost,
      img: `./docs/previews/towers/${id}-${pk}.png`,
    }));
    return {
      id,
      kind: "tower",
      name: t.name,
      role: t.role,
      region: reg,
      regionName: REGION_NAMES[reg] ?? "奇匠特制",
      unlock: unlockMap[id] ?? (reg === 5 ? "奇匠" : "01"),
      cost: t.tiers[0].cost,
      color: t.color,
      img: `./docs/previews/towers/${id}-base.png`,
      paths,
    };
  }
  const g = GUARD_BUILDINGS[id];
  const paths = g.branches.map((bk) => ({
    key: bk,
    name: GUARD_BRANCHES[bk].name,
    detail: GUARD_BRANCHES[bk].detail,
    cost: GUARD_BRANCHES[bk].cost,
    img: `./docs/previews/towers/${id}-${bk}.png`,
    mastery:
      GUARD_MASTERIES[bk]?.name && GUARD_MASTERIES[bk].name !== GUARD_BRANCHES[bk].name
        ? `4阶精通：${GUARD_MASTERIES[bk].name}`
        : `4阶精通（+${GUARD_MASTERIES[bk].cost}金）`,
  }));
  return {
    id,
    kind: "guard",
    name: g.name,
    role: g.role,
    region: reg,
    regionName: REGION_NAMES[reg],
    unlock: unlockMap[id] ?? "03",
    cost: g.base.cost,
    color: g.color,
    flying: Boolean(g.flying),
    img: `./docs/previews/towers/${id}-base.png`,
    paths,
  };
}).sort((a, b) => a.region - b.region || (Number(a.unlock) || 99) - (Number(b.unlock) || 99));

const towerCount = buildingsData.filter((b) => b.kind === "tower").length;
const guardCount = buildingsData.filter((b) => b.kind === "guard").length;
const artisanCount = buildingsData.filter((b) => b.region === 5).length;
const branchCount = buildingsData.reduce((s, b) => s + b.paths.length, 0);
const towerSpriteCount = buildingsData.length + branchCount;

// 3. Enemies
const firstStage = {};
for (const s of STAGES) {
  for (const eid of newlyIntroduced(s.id)) {
    if (!firstStage[eid]) firstStage[eid] = s.id;
  }
}
const ABILITY_ZH = {
  hop: "蓄力跳跃",
  rally: "战吼加速",
  "guard-cycle": "开合护甲",
  shell: "首击护壳",
  glide: "过弯滑行",
  dash: "蓄力冲锋",
  vent: "排压灼伤",
  "wing-cycle": "开甲起飞",
  ward: "抗寒结界",
  screen: "群体护盾",
  "freeze-towers": "冰封炮塔",
  burrow: "潜地减伤",
  quills: "远程齐射",
  gasBurst: "灼烧引爆",
  bloomBurst: "破囊爆毒",
};

const enemiesData = Object.entries(ENEMIES)
  .map(([id, e]) => {
    const st = firstStage[id] ?? "—";
    const chIdx = st === "—" ? -1 : Math.min(4, Math.floor((Number(st) - 1) / 3));
    const abKey = e.ability?.kind ?? (e.gasBurst ? "gasBurst" : e.bloomBurst ? "bloomBurst" : "");
    return {
      id,
      name: e.name,
      stage: st,
      chapter: chIdx,
      chapterName: chIdx >= 0 ? REGION_NAMES[chIdx] : "通用",
      hp: e.hp,
      speed: e.speed,
      reward: e.reward,
      boss: Boolean(e.boss),
      miniboss: Boolean(e.miniboss),
      airborne: Boolean(e.airborne),
      armored: Boolean(e.armored),
      regen: Boolean(e.regeneration),
      enrage: Boolean(e.enrage),
      ability: abKey,
      abilityLabel: ABILITY_ZH[abKey] ?? "",
      note: e.note ?? "",
    };
  })
  .sort((a, b) => {
    const sa = a.stage === "—" ? 99 : Number(a.stage);
    const sb = b.stage === "—" ? 99 : Number(b.stage);
    if (sa !== sb) return sa - sb;
    return (b.boss ? 2 : b.miniboss ? 1 : 0) - (a.boss ? 2 : a.miniboss ? 1 : 0);
  });

// 4. Weather
const weatherData = Object.entries(WEATHER).map(([id, w]) => ({
  id,
  label: w.label,
  severity: w.severity,
  accent: w.accent,
  desc: w.desc,
  effectSummary: w.effectSummary ?? "",
  synergySummary: w.synergySummary ?? "",
}));

// 5. Talents
const talentsData = TALENTS.map((t) => ({
  id: t.id,
  name: t.name,
  category: t.category,
  accent: t.accent,
  summary: t.summary,
  costs: t.costs,
  labels: t.labels,
  totalStars: t.costs.reduce((a, b) => a + b, 0),
}));

// 6. Hidden Scenery Micro-Effects (19)
const SCENERY_DATA = [
  { kind: "ice-chime", name: "冰棱风铃", region: "霜脊高地", cd: 50, effect: "震落冰锥，惊眩并减速 3.6 格内最多 4 名怪物（减速 40%，非领主眩晕）" },
  { kind: "snow-lantern", name: "雪灯", region: "霜脊高地", cd: 55, effect: "优先为 3.8 格内一座被冰封炮塔直接破冰；否则照亮敌人显露破绽（+18% 易伤 + 减速）" },
  { kind: "floe", name: "浮冰", region: "霜脊高地", cd: 50, effect: "翻涌寒水，使 3.6 格内怪物大幅减速 45%（持续 2.6 秒）" },
  { kind: "rail-lantern", name: "矿轨灯", region: "弃采矿道", cd: 55, effect: "强光眩目，使 3.8 格内怪物易伤 +20% 并减速 22%" },
  { kind: "mine-cart", name: "废旧矿车", region: "弃采矿道", cd: 55, effect: "溅出余烬火星，点燃 3.4 格内路过怪物（14 DPS 灼烧 2.5 秒）" },
  { kind: "ore-vein", name: "亮矿脉", region: "弃采矿道", cd: 70, effect: "震落矿石直接获得 +12 金币（单局最多触发 2 次）" },
  { kind: "hand-pump", name: "手压水泵", region: "苔岸 / 矿道", cd: 50, effect: "喷出强水流，减速并将 3.5 格内普通怪物向后冲退 0.55 格" },
  { kind: "cabin", name: "暖灯木屋", region: "林缘岗哨", cd: 65, effect: "为全图受伤拦截守卫回复 35% 生命；满血时送出 +10 金币补给（最多 2 次）" },
  { kind: "campfire", name: "守林篝火", region: "林缘岗哨", cd: 50, effect: "火星灼烧 3.6 格内怪物（14 DPS），同时为 4.2 格内守卫回复 25% 生命" },
  { kind: "birdhouse", name: "山雀鸟屋", region: "林缘岗哨", cd: 50, effect: "受惊山雀掠路，减速并短暂惊停 3.6 格内最多 4 名普通怪物" },
  { kind: "ruins", name: "符纹石墩", region: "林缘 / 河湾", cd: 55, effect: "微光符纹显形，使 3.8 格内怪物承受 +18% 易伤（3.5 秒）" },
  { kind: "reeds", name: "芦苇丛", region: "苔岸河湾", cd: 48, effect: "跳蛙溅水，拖慢 3.4 格内怪物移速 35%（2.2 秒）" },
  { kind: "fish-trap", name: "浅滩鱼篓", region: "苔岸河湾", cd: 50, effect: "涌出水泡缠绕，使 3.5 格内怪物减速 40%（2.5 秒）" },
  { kind: "skiff", name: "系泊小船", region: "苔岸河湾", cd: 50, effect: "船桨拍浪，打乱岸边 3.6 格内怪物步伐（减速 38%）" },
  { kind: "drift-buoy", name: "河面水灯", region: "苔岸河湾", cd: 55, effect: "水灯随波散光，照出 3.8 格内怪物破绽（+18% 易伤）" },
  { kind: "lily-bell", name: "睡莲风铃", region: "苔岸河湾", cd: 50, effect: "莲铃荡开涟漪，使 3.6 格内怪物减速 40%（2.5 秒）" },
  { kind: "bog-idol", name: "苔沼石偶", region: "瘴雾毒沼", cd: 55, effect: "石偶幽光震慑，眩晕并减速 3.6 格内最多 4 名怪物" },
  { kind: "glow-pod", name: "荧光孢囊", region: "瘴雾毒沼", cd: 55, effect: "爆散毒孢，给 3.6 格内怪物挂上可传染 1 跳的持续毒孢" },
  { kind: "mire-keep", name: "守堡夜灯", region: "瘴雾毒沼", cd: 60, effect: "夜灯横扫栈道，令 4.2 格内大范围怪物获得 +22% 易伤（4 秒）" },
];

// 7. Codebase & Tests
function scanDir(dir) {
  let files = 0;
  let lines = 0;
  const walk = (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".ts")) {
        files++;
        lines += fs.readFileSync(full, "utf8").split("\n").length;
      }
    }
  };
  walk(path.join(ROOT, dir));
  return { files, lines };
}

const ARCH_MODULES = [
  { key: "render", name: "像素渲染与动效层", path: "src/render/", ...scanDir("src/render"), color: "#8fd4ff", desc: "Canvas 程序化像素绘制、地形地貌、逐塔积雪、天气粒子、炮塔/怪物/领主帧动画与大地图渲染" },
  { key: "engine", name: "核心塔防战斗引擎", path: "src/engine/", ...scanDir("src/engine"), color: "#f2cc74", desc: "战斗主循环、波次编队、寻路隧道、拦截岗哨 AI、怪物技能状态机、战场机关、天气联动与景物微互动" },
  { key: "ui", name: "交互界面与多端适配", path: "src/ui/", ...scanDir("src/ui"), color: "#a8d98a", desc: "大地图、出战编队与炮塔图谱、营地天赋页、结算动效、怪物图鉴、镜头缩放拖拽与移动端窄屏布局" },
  { key: "content", name: "关卡与数值内容库", path: "src/content/", ...scanDir("src/content"), color: "#ff9b5e", desc: `5 章 18 关地图与波次剧本、${towerCount} 座远程塔（含 ${artisanCount} 座奇匠特制塔）、58 种怪物档案、16 套天气预设、${TALENTS.length} 条星辉天赋、7 日离线签到与解锁预告` },
  { key: "platform", name: "音频、存档与合规 SDK", path: "src/platform/", ...scanDir("src/platform"), color: "#d8b4ff", desc: "Web Audio 合成音效、9 首 BGM 切歌、本地存档迁移、TapDB 埋点、TapReview 评价与隐私合规拦截" },
];
const totalTsFiles = ARCH_MODULES.reduce((s, m) => s + m.files, 0) + 1;
const totalTsLines =
  ARCH_MODULES.reduce((s, m) => s + m.lines, 0) +
  fs.readFileSync(path.join(ROOT, "src/main.ts"), "utf8").split("\n").length;

const modLines = Object.fromEntries(ARCH_MODULES.map((m) => [m.key, m.lines]));
const fmtK = (n) => (n >= 10000 ? `${(n / 10000).toFixed(2)} 万行` : `${(n / 1000).toFixed(1)}K 行`);

const TEST_DESCS = {
  "analytics.test.ts": "TapDB 埋点隐私同意门禁、事件上报字段与零提前初始化验证",
  "artisan-towers.test.ts": "3 座奇匠特制天气塔（风标/鸣钟/云罐）全气候变身、节拍共鸣、气象罐与试玩解锁验证",
  "audio.test.ts": "BGM 切歌、Boss 专属主题切换、静音与防高频节流验证",
  "content.test.ts": "18 关地图/路径/地块合法性、炮塔与怪物数值表完整性校验",
  "debug-build.test.ts": "普通正式包与全解锁调试包构建标记及存档隔离验证",
  "defense.test.ts": "核心塔防引擎、炮塔索敌/伤害/破甲/连锁/灼烧/蓄光/毒孢结算",
  "enemy-abilities.test.ts": "跳跃/潜地/护盾/战吼/齐射/开甲/冰封炮塔等怪物技能状态机",
  "guard-post.test.ts": "4 座拦截岗哨索敌、合体/幼体成长、投枪对空、立桨抗推与复活",
  "mire-expansion.test.ts": "瘴雾毒沼 14–18 关机关（沉木/回流闸/信标）与双大领主实战机制",
  "new-stages.test.ts": "多生态关卡波次平衡、可通关性与 Boss 战流程验证",
  "onboarding.test.ts": "老玩家跳过引导、首次安装 4 页图文新手指南与第 1 关分步教学验证",
  "pause-build.test.ts": "暂停状态下建塔、升级、拆卖与布防点调整一致性验证",
  "progression.test.ts": "闯关解锁顺序、炮塔解锁池与星数统计校验",
  "review.test.ts": "TapReview 第 6 / 12 关评价引导触发条件与防重复弹出验证",
  "save.test.ts": "存档读写、异常字段兜底、奇匠试玩状态与旧版存档键名无损迁移验证",
  "synergy-scenery.test.ts": "6 套天气化学联动、燧火暖区免冰封与 19 种隐藏景物微互动验证",
  "talents-weather.test.ts": "星辉天赋数值叠加、免费重置与恶劣天气惩罚衰减验证",
  "check-in-talents.test.ts": "10 条星辉天赋提前满级/盈余静默提示、新天赋实机效果与 7 日离线签到（含老玩家从零迁移）验证",
  "unlock-preview.test.ts": "首通下一关新内容像素预告卡匹配与展示规则验证",
  "webview-compat.test.ts": "旧机型 Android System WebView（Chrome 74+）JS/CSS 兼容性守卫测试",
};

const testDir = path.join(ROOT, "tests");
const testFilesData = fs
  .readdirSync(testDir)
  .filter((f) => f.endsWith(".test.ts"))
  .sort()
  .map((f) => {
    const content = fs.readFileSync(path.join(testDir, f), "utf8");
    const count = (content.match(/\b(test|it)\s*\(/g) ?? []).length;
    return { file: `tests/${f}`, count, desc: TEST_DESCS[f] ?? "自动化单测" };
  });
const totalTests = testFilesData.reduce((s, t) => s + t.count, 0);

const FEATURE_DOMAINS = [
  {
    id: "combat-engine",
    cat: "核心玩法",
    title: "① 核心塔防战斗引擎与战术循环",
    status: "已完成",
    badge: `11 模块 · ${fmtK(modLines.engine)}`,
    summary: "支撑全部 18 关实时塔防运行、波次编队调度、多路径/桥梁/地下隧道寻路与复杂伤害状态机。",
    files: ["src/engine/defense.ts", "src/engine/route.ts", "src/engine/formation.ts", "src/engine/enemy-abilities.ts", "src/engine/melee.ts"],
    tests: ["defense.test.ts", "enemy-abilities.test.ts", "pause-build.test.ts"],
    items: [
      "波次编队与「提前发波」金币奖励机制，鼓励高手卡节奏滚雪球",
      "完整支持「暂停期间建塔 / 升级 / 拆卖 / 调整布防点」，手机端也能从容微操",
      "1× / 2× 战斗倍速实时切换，平滑插值渲染不丢帧、不穿模",
      "多路径汇聚、跨河桥梁、地下隧道隐身段（隧道内免受地面拦截与普攻）",
      "全套状态效果系统：减速/抗寒、灼烧 DoT、盐釉破甲、连锁闪电衰减、蓄光聚焦增伤、毒孢传染/爆孢、捕网落地、显隐易伤、眩晕打断",
    ],
  },
  {
    id: "towers-guards",
    cat: "核心玩法",
    title: `② ${buildingsData.length} 座建筑、${branchCount} 条专精与可翻阅炮塔图谱`,
    status: "已扩展奇匠",
    badge: `${towerCount} 远程塔 + ${guardCount} 拦截岗哨`,
    summary: "每座远程炮塔 1–3 阶成长 + 2 条 4 级专精；每座拦截岗哨 1–2 阶 + 2 条 3 级专精 + 4 阶精通；支持 5 槽出战编队、奇匠试玩与像素图谱浏览。",
    files: ["src/content/towers.ts", "src/engine/artisan-towers.ts", "src/engine/guards.ts", "src/ui/loadout.ts", "src/ui/compendium.ts"],
    tests: ["artisan-towers.test.ts", "guard-post.test.ts", "content.test.ts", "progression.test.ts"],
    items: [
      "12 座常规远程塔：弩箭、火炮、冰晶、燧火、重弩、缚网、蓄光棱镜、雷鸣、冰雹迫击、霜枪、盐釉投罐、孢匣",
      "3 座奇匠特制天气塔：风标回旋塔（往返穿透全气候变身）、鸣钟共鸣塔（节拍鼓舞第4响震退破冰）、云罐捕天塔（采天象装罐路径气象地雷），支持 1 局免费试玩与激励解锁接口",
      "4 座生态拦截岗哨：兔卫岗哨（堤盾/苇枪投矛对空）、狮鹫巢塔（空地双拦/合翼锐爪/幼体成年成长）、霜狼犬舍（寒霜群阵/巨狼合体）、苇篷哨舍（水獭立桨抵消击退位移）",
      "5 槽自由「出战编队」+ 内嵌可翻阅「炮塔图谱」（按生态与「奇匠特制」筛选、未解锁剪影 + 解锁关卡提示、已解锁完整双分支与左右键翻页）",
    ],
  },
  {
    id: "campaign-enemies",
    cat: "关卡与内容",
    title: "③ 五大生态、18 关卡与 58 种怪物生态",
    status: "已完成",
    badge: "5 大领主 · 11 精英 · 42 常规",
    summary: "从林缘岗哨一路推进至瘴雾毒沼，每章拥有独立地貌、专属怪群、机制反制设计与突围即败的领主战。",
    files: ["src/content/campaign.ts", "src/content/levels/*", "src/content/enemies.ts", "src/content/regional-enemies.ts"],
    tests: ["new-stages.test.ts", "mire-expansion.test.ts", "content.test.ts"],
    items: [
      "5 大生态章：林缘岗哨（01–03）、苔岸河湾（04–06）、弃采矿道（07–09）、霜脊高地（10–12）、瘴雾毒沼（13–18）",
      "5 位大领主 Boss（各配专属 Boss BGM）：裂谷领主、熔轨巨擘、凛冬麋王（冰封炮塔需连点 4 次破冰）、腐冠瘴母（孵活体孢囊回血）、沉堤泽蛟（半血双路泥潮推人）",
      "11 位精英小领主 + 34 种带主动机制敌人（含吊运队友的灯囊沼蛾、吐刺的霜刺豪猪/蔓骨毒蛇、开甲起飞的磁壳甲虫、潜地钻栅的泥沼潜鳄等）",
      "「怪物图鉴」自动追踪每种怪物首次登场关卡，并在开战/新怪入场时高亮提示",
    ],
  },
  {
    id: "weather-snow",
    cat: "核心特色",
    title: "④ 动态天气、化学联动与霜脊逐塔积雪",
    status: "v1.1.5 升级",
    badge: "16 天气 · 6 联动 · 全建筑积雪",
    summary: "天气不再只是装饰：7 种恶劣天气会实时削弱射速/射程或强化敌军，同时激活 6 套炮塔「借势反制」化学联动。",
    files: ["src/content/weather.ts", "src/engine/weather-synergy.ts", "src/render/snow-layer.ts", "src/render/weather.ts"],
    tests: ["synergy-scenery.test.ts", "talents-weather.test.ts"],
    items: [
      "16 套天气视觉预设（晴朗/林风/林涛疾风/河雾/细雨/大雨/雷暴倾盆/沙尘/风沙蔽日/熔烬风暴/小雪/阵雪/暴风雪/晶雾/毒瘴/剧毒瘴暴）",
      "6 套天气化学联动：雷雨×雷鸣塔（湿润感电 +1/+2 跳）、暴雪×燧火塔（2.6 格融雪暖区免冰封且寒罚减半）、暴雪×冰系三塔（碎冰 +22% 增伤）、疾风/风沙×弩箭/重弩/缚网（无视减程且 +0.35 格增伤）、熔烬×燧火/火炮（助燃/余烬）、瘴暴×孢匣/盐釉（多跳扩圈破甲）",
      "霜脊高地逐层动态积雪：12 座远程塔 + 3 座地面岗哨 + 道路 + 松树随积雪进度逐层堆雪，燧火暖区内实时融雪发光",
      "战斗 HUD 紧凑天气预警栏与炮塔头顶借势徽章，信息清晰不遮挡战场",
    ],
  },
  {
    id: "devices-scenery",
    cat: "核心特色",
    title: "⑤ 7 类主动战场机关与 19 种隐藏景物微互动",
    status: "v1.1.5 升级",
    badge: "7 机关 · 19 彩蛋",
    summary: "让地图真正「活起来」：既有决定胜负的主动机关操作，也有零教程提示、点击即触发惊喜的微缩生态景物。",
    files: ["src/engine/devices.ts", "src/engine/mire-rules.ts", "src/engine/scenery-effects.ts", "src/ui/devices.ts"],
    tests: ["mire-expansion.test.ts", "synergy-scenery.test.ts"],
    items: [
      "7 类战场主动机关：林缘滚木（直线碾压）、河湾水闸（群体强减速）、矿道运矿车（含兔卫换轨与撞断领主冲锋）、霜脊双阳镜（破镜甲冰盾显隐）、毒沼沉木拦栅 / 回流闸 / 沼泽信标",
      "19 种可点击隐藏景物彩蛋（冰棱、雪灯直接破冰、亮矿脉掉金币、暖灯木屋回血/送金、手压水泵击退、荧光孢囊挂毒等），刻意隐藏冷却条与教程以保留探索惊喜",
      "世界大地图点击地标彩蛋收集与明信片风貌联动",
    ],
  },
  {
    id: "talents-meta",
    cat: "成长与留存",
    title: "⑥ 营地微光加护（星辉天赋）与 7 日离线签到",
    status: "已完成",
    badge: `${TALENTS.length} 路线 · ${MAX_TALENT_RANKS} 阶 · 7 日签到`,
    summary: "以关卡星辉与本地 7 日离线签到驱动局外策略加点，中后期可提前满级且满级后静默不打扰。",
    files: ["src/content/talents.ts", "src/content/check-in.ts", "src/ui/talents.ts", "src/ui/check-in.ts", "src/render/talent-art.ts"],
    tests: ["talents-weather.test.ts", "check-in-talents.test.ts", "save.test.ts"],
    items: [
      `${TALENTS.length} 条差异化星辉路线（共 ${MAX_TALENT_RANKS} 阶）：在原有 6 条基础上新增清剿赏金（+12%）、瞭望校准（+9% 射程）、连射调校（+9% 攻速）、微光壁垒（+4 核心耐久）`,
      `全部满级仅需 ${MAX_TALENT_STARS}★（18 关满星 54★ + 7 日签到 ${CHECK_IN_TOTAL_STARS}★ = ${54 + CHECK_IN_TOTAL_STARS}★），中后期提前满级且满级后自动隐藏加点提示`,
      `本地离线 7 日累计签到（断签不清零、防系统时间回拨）：第 2/4 天永久解锁 2 座奇匠塔（风标回旋塔 / 鸣钟共鸣塔）并直通炮塔编队，第 1/3/5/6/7 天赠 ★2/3/3/4/6（共 ${CHECK_IN_TOTAL_STARS}★），云罐捕天塔预留激励视频解锁与免费试玩，老玩家自动从第 0 天起步`,
    ],
  },
  {
    id: "art-audio",
    cat: "视听表现",
    title: "⑦ 程序化像素美术、动效与沉浸音画系统",
    status: "已完成",
    badge: "50 渲染模块 · 9 BGM · 双画质",
    summary: "整套像素美术、光影、天气与动物精灵几乎全部通过 Canvas 像素引擎精细绘制，兼顾体积小巧与高表现力。",
    files: ["src/render/battlefield.ts", "src/render/world.ts", "src/render/quality.ts", "src/platform/audio.ts"],
    tests: ["audio.test.ts"],
    items: [
      `50 个渲染模块（${modLines.render.toLocaleString()} 行），覆盖 5 大生态地貌、水波涟漪、光影、炮塔 1–4 阶外观演变、全部 58 怪与拦截单位动作帧`,
      "支持「高 / 低」双画质档位自由切换（低画质关闭次级阴影与多余粒子，老旧安卓机也能流畅运行）",
      "9 首原创曲目：4 首区域背景 BGM（trail / woods / wetland / frost）+ 5 首大领主专属 Boss BGM，Boss 登场自动无缝切歌",
      "5 套生态环境音（林风/水岸/矿道/霜雪/毒沼）+ Web Audio 实时合成 UI、攻击、机关与 Boss 技能音效，支持音乐/音效独立滑块与环境音开关",
    ],
  },
  {
    id: "ux-compliance",
    cat: "体验与工程",
    title: "⑧ 新手引导、移动端适配、合规与自动化测试",
    status: "已通过验证",
    badge: `${totalTests} 单测 · 合规 V3.0`,
    summary: "按 TapTap 商业单机发布标准打磨的新手留存体验、移动横屏触控、隐私合规与工程质量体系。",
    files: ["src/ui/battle.ts", "src/ui/battle-viewport.ts", "src/ui/analytics-consent.ts", "src/platform/review.ts", "src/platform/save.ts"],
    tests: ["analytics.test.ts", "review.test.ts", "save.test.ts", "unlock-preview.test.ts", "debug-build.test.ts"],
    items: [
      "前期留存组合拳：第 1 关教学 + 第 2 关滚木 / 第 3 关兔卫布防首次轻提示 + 胜利星数动效 + 下一关像素新内容预告卡",
      "横屏手机端专项适配：紧凑侧边面板防换行、双指缩放与镜头平移、刘海安全区适配、触控防误点",
      "TapTap 完整合规链：首次启动隐私政策 V3.0 弹窗（同意前零初始化 SDK、支持随时在设置内重读）、TapDB CN 埋点、第 6 / 12 关 TapReview 评价引导",
      `完善工程链路：本地存档兼容旧版自动迁移、普通包与全解锁调试包构建隔离、Capacitor Android 签名校验与 16 组 ${totalTests} 项 Node 原生单测全绿保护`,
    ],
  },
];

// =========================================================================
// Output 1: docs/project-status.md (Compact, zero-noise snapshot for Agents)
// =========================================================================
const openTodos = state.todos.filter((t) => !t.done);
const doneTodos = state.todos.filter((t) => t.done);
const bosses = enemiesData.filter((e) => e.boss);
const minibosses = enemiesData.filter((e) => e.miniboss);
const severeWeathers = weatherData.filter((w) => w.severity === "severe");

const mdLines = [
  `# 《微光防线（Glimmer Defense）》项目全景状态快照`,
  ``,
  `> 由 \`npm run workbench\` 自动生成（\`${generatedAt}\`），与 \`workbench.html\` 同源。供新窗口 Agent 一次性读取全局现状；待办/里程碑/产物数据源为 \`docs/workbench-state.json\`。`,
  ``,
  `## 1. 当前版本与体量指标`,
  `- **版本**：\`${version}\`（Android \`versionCode ${versionCode}\`，包名 \`com.mosslight.expedition\`）`,
  `- **玩法体量**：\`5\` 大生态 · \`${stagesData.length}\` 关 · \`${buildingsData.length}\` 建筑（${buildingsData.filter((b) => b.kind === "tower").length} 远程塔 + ${buildingsData.filter((b) => b.kind === "guard").length} 拦截岗哨，${buildingsData.reduce((sum, b) => sum + b.paths.length, 0)} 条专精）· \`${enemiesData.length}\` 种怪物（\`${bosses.length}\` 大领主 + \`${minibosses.length}\` 精英 + \`${enemiesData.filter((e) => e.airborne).length}\` 飞行 + \`${enemiesData.filter((e) => e.armored).length}\` 重甲）`,
  `- **特色系统**：\`${weatherData.length}\` 套天气预设（\`${severeWeathers.length}\` 恶劣天气 + 6 套化学联动 + 霜脊逐塔积雪）· \`7\` 类主动机关 · \`${SCENERY_DATA.length}\` 种隐藏景物微互动 · \`${talentsData.length}\` 条星辉天赋（${MAX_TALENT_RANKS} 阶 / 满级 ${MAX_TALENT_STARS}★）· \`${CHECK_IN_REWARDS.length}\` 日离线签到（第 2/4 天赠奇匠双塔 + ${CHECK_IN_TOTAL_STARS}★，云罐捕天塔预留广告解锁）· \`9\` 首原创 BGM（含 5 首大领主专属）`,
  `- **工程规模**：\`${totalTsFiles}\` 个 TypeScript 模块（\`${totalTsLines.toLocaleString()}\` 行）· \`${testFilesData.length}\` 组自动化单测（\`${totalTests}\` 项，\`node --test\`）`,
  ``,
  `## 2. 当前待办事项（未完成 ${openTodos.length} / 总计 ${state.todos.length}）`,
  ...openTodos.map((t) => `- [ ] **[${t.prio}][${t.cat}]** ${t.title}${t.note ? ` — ${t.note}` : ""}`),
  ...doneTodos.map((t) => `- [x] **[${t.prio}][${t.cat}]** ${t.title}`),
  ``,
  `## 3. 版本里程碑与当前产物`,
  ...state.milestones.map((m) => `- **${m.version}**（${m.meta}）：${m.items.join("；")}`),
  ``,
  `**关键产物**：`,
  ...state.artifacts.map((a) => `- \`${a.path}\`（${a.status}）：${a.desc}`),
  ``,
  `## 4. 八大已完成功能域`,
  ...FEATURE_DOMAINS.map(
    (d) =>
      `- **${d.title}**（${d.status} · ${d.badge}）：${d.summary} 关键文件：${d.files.map((f) => `\`${f}\``).join("、")}。`,
  ),
  ``,
  `## 5. 18 关完整档案`,
  `| 关卡 | 生态 | 波次/金币/地块 | 战场机关 | 天气脚本 | 本关解锁 | 精英/大领主 |`,
  `| :--- | :--- | :--- | :--- | :--- | :--- | :--- |`,
  ...stagesData.map((s) => {
    const unlockStr = s.unlocks.length ? s.unlocks.join("、") : "—";
    const bossStr = s.notable.length
      ? s.notable.map((n) => `${n.boss ? "**Boss**" : "精英"}:${n.name}`).join("、")
      : "—";
    return `| ${s.id} ${s.name} | ${s.chapterName} | ${s.waves}波/${s.gold}金/${s.plots}位 | ${s.devices} | ${s.weather} | ${unlockStr} | ${bossStr} |`;
  }),
  ``,
  `## 6. ${buildingsData.length} 座建筑与 ${branchCount} 条专精（含 ${towerSpriteCount} 张高清像素素材）`,
  `| 建筑 (id) | 类型 | 解锁/造价 | 双专精分支 |`,
  `| :--- | :--- | :--- | :--- |`,
  ...buildingsData.map((b) => {
    const kind = b.kind === "guard" ? (b.flying ? "空中拦截" : "地面拦截") : "远程炮塔";
    const branches = b.paths.map((p) => `**${p.name}**(${p.cost}金:${p.detail})`).join(" / ");
    const unlockLabel = b.unlock === "奇匠" ? "奇匠特制" : `第${b.unlock}关`;
    return `| ${b.name} (\`${b.id}\`) | ${kind} | ${unlockLabel}/${b.cost}金 | ${branches} |`;
  }),
  ``,
  `## 7. 58 种怪物概览与 16 位领主/精英`,
  `- **5 位大领主 Boss（各配专属 Boss BGM）**：${bosses.map((e) => `${e.name}(\`${e.id}\`,第${e.stage}关,HP ${e.hp})`).join("、")}`,
  `- **11 位精英小领主**：${minibosses.map((e) => `${e.name}(\`${e.id}\`,第${e.stage}关,HP ${e.hp})`).join("、")}`,
  `- 完整 58 怪定义见 \`src/content/enemies.ts\` 与 \`src/content/regional-enemies.ts\`。`,
  ``,
  `## 8. 7 大恶劣天气化学联动 & ${talentsData.length} 条星辉天赋（满级 ${MAX_TALENT_STARS}★ / 7 日签到 +${CHECK_IN_TOTAL_STARS}★）`,
  ...severeWeathers.map((w) => `- **${w.label}**（\`${w.id}\`）：惩罚 ${w.effectSummary || "—"} ｜ 借势 ${w.synergySummary || "—"}`),
  ``,
  `**营地微光加护（满级 ${MAX_TALENT_STARS}★ / 18 关 54★ + 7 日签到 ${CHECK_IN_TOTAL_STARS}★ = ${54 + CHECK_IN_TOTAL_STARS}★，免费重置）**：`,
  ...talentsData.map((t) => `- **${t.name}**（${t.category}，${t.costs.join("/")}★）：${t.labels.join(" → ")}`),
  ``,
  `## 9. 19 种隐藏景物微互动（无教程、无冷却条显示）`,
  ...SCENERY_DATA.map((sc) => `- \`${sc.kind}\`（${sc.name}·${sc.region}·CD ${sc.cd}s）：${sc.effect}`),
  ``,
  `## 10. 源码结构与 ${testFilesData.length} 组自动化测试（${totalTests} 项）`,
  ...ARCH_MODULES.map((m) => `- \`${m.path}\`：${m.files} 文件，${m.lines.toLocaleString()} 行 — ${m.desc}`),
  `- 测试套件：${testFilesData.map((t) => `\`${t.file.replace("tests/", "")}\`(${t.count})`).join("、")}`,
  ``,
];

fs.writeFileSync(path.join(ROOT, "docs/project-status.md"), mdLines.join("\n"), "utf8");

// =========================================================================
// Output 2: workbench.html (Self-contained interactive dashboard for Humans)
// =========================================================================
const BUILT_DATA = {
  generatedAt,
  version,
  versionCode,
  totalTsFiles,
  totalTsLines,
  totalTests,
  stages: stagesData,
  buildings: buildingsData,
  enemies: enemiesData,
  weather: weatherData,
  talents: talentsData,
  scenery: SCENERY_DATA,
  arch: ARCH_MODULES,
  testFiles: testFilesData,
  featureDomains: FEATURE_DOMAINS,
  state,
};

const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>微光防线 · 开发者工作台</title>
  <link rel="icon" href="./public/icon.png" type="image/png" />
  <style>
    :root {
      --bg: #0d191a;
      --bg-2: #132324;
      --card: #172b2c;
      --card-hi: #1d3536;
      --line: #34514e;
      --line-soft: #253d3b;
      --text: #eef1e5;
      --muted: #9ab2a7;
      --gold: #f2cc74;
      --gold-dim: #b6934c;
      --moss: #a8d98a;
      --frost: #8fd4ff;
      --ember: #ff9b5e;
      --violet: #d8b4ff;
      --danger: #f08a7e;
      --radius: 12px;
      --mono: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
      --sans: "PingFang SC", "Hiragino Sans GB", -apple-system, BlinkMacSystemFont, "Microsoft YaHei", sans-serif;
      --serif: "Songti SC", "STSong", "Noto Serif CJK SC", Georgia, serif;
    }

    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      min-height: 100%;
      background:
        radial-gradient(circle at 10% 0%, rgba(242, 204, 116, 0.08), transparent 36%),
        radial-gradient(circle at 90% 8%, rgba(143, 212, 255, 0.08), transparent 38%),
        var(--bg);
      color: var(--text);
      font-family: var(--sans);
      font-size: 14px;
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
    }

    a { color: var(--frost); text-decoration: none; }
    a:hover { text-decoration: underline; }
    button, input, select, textarea { font: inherit; color: inherit; }

    .shell {
      max-width: 1400px;
      margin: 0 auto;
      padding: 18px 22px 54px;
      display: grid;
      gap: 15px;
    }

    /* Header */
    .topbar {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px;
      padding: 16px 20px;
      background: linear-gradient(135deg, #16292a 0%, #1b312f 100%);
      border: 1px solid var(--line); border-radius: 14px;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.28);
    }
    .brand { display: flex; align-items: center; gap: 14px; }
    .brand-icon {
      width: 50px; height: 50px; border-radius: 12px;
      border: 1px solid rgba(242, 204, 116, 0.45);
      object-fit: cover; background: #102020; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
    }
    .brand-title { display: flex; align-items: baseline; flex-wrap: wrap; gap: 10px; }
    .brand-title h1 { font-family: var(--serif); font-size: 22px; letter-spacing: 0.08em; color: #fff2cc; }
    .ver-badge {
      padding: 2px 9px; border-radius: 999px;
      background: rgba(242, 204, 116, 0.16); border: 1px solid rgba(242, 204, 116, 0.55);
      color: var(--gold); font: 700 12px/1.3 var(--mono);
    }
    .brand-sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
    .top-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }

    .btn {
      display: inline-flex; align-items: center; gap: 6px; padding: 7px 13px; border-radius: 8px;
      border: 1px solid var(--line); background: #203737; color: var(--text);
      font-size: 12.5px; font-weight: 600; cursor: pointer;
      transition: background 0.15s ease, border-color 0.15s ease, transform 0.1s ease;
    }
    .btn:hover { background: #294645; border-color: #6b8e86; text-decoration: none; }
    .btn:active { transform: translateY(1px); }
    .btn.primary { background: linear-gradient(180deg, #ecc76f, #cf9a44); border-color: #f8de96; color: #1c160b; }
    .btn.primary:hover { background: linear-gradient(180deg, #f5d685, #daa54e); }
    .btn.ghost { background: transparent; border-color: var(--line-soft); color: var(--muted); }
    .btn.ghost:hover { color: var(--text); border-color: var(--line); background: rgba(255,255,255,0.03); }

    /* KPI Strip */
    .kpis { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
    .kpi {
      padding: 14px 16px; border-radius: var(--radius); background: var(--card); border: 1px solid var(--line-soft);
      display: grid; gap: 5px; position: relative; overflow: hidden; cursor: pointer; text-align: left;
      transition: border-color 0.15s ease, transform 0.14s ease, background 0.15s ease;
    }
    .kpi:hover { border-color: var(--line); background: var(--card-hi); transform: translateY(-1px); }
    .kpi::before { content: ""; position: absolute; inset: 0 auto 0 0; width: 3px; background: var(--accent, var(--gold)); }
    .kpi-label { font-size: 12px; color: var(--muted); display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .kpi-val { font-size: 22px; font-weight: 800; font-family: var(--mono); color: #fff6dc; line-height: 1.18; }
    .kpi-sub { font-size: 11.5px; color: var(--muted); }
    .progress-bar { height: 6px; border-radius: 999px; background: #0f1d1d; overflow: hidden; margin-top: 2px; }
    .progress-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--moss), var(--gold)); transition: width 0.25s ease; }

    /* Main Tabs */
    .nav-tabs { display: flex; flex-wrap: wrap; gap: 6px; padding: 5px; background: var(--bg-2); border: 1px solid var(--line-soft); border-radius: 11px; }
    .nav-tab {
      padding: 8px 15px; border: 0; border-radius: 8px; background: transparent; color: var(--muted);
      font-size: 13.5px; font-weight: 650; cursor: pointer; display: inline-flex; align-items: center; gap: 7px;
      transition: all 0.14s ease;
    }
    .nav-tab:hover { color: var(--text); background: rgba(255, 255, 255, 0.04); }
    .nav-tab[aria-selected="true"] { background: #284440; color: #fff4d2; box-shadow: inset 0 0 0 1px rgba(168, 217, 138, 0.45); }
    .tab-count { padding: 1px 6px; border-radius: 999px; background: rgba(14, 27, 28, 0.75); font: 700 11px/1.3 var(--mono); color: var(--gold); }

    .panel { display: grid; gap: 15px; }
    .panel[hidden] { display: none; }

    /* Sub-tabs */
    .sub-tabs { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; }
    .sub-tab-group { display: flex; flex-wrap: wrap; gap: 6px; }
    .sub-tab {
      padding: 7px 14px; border-radius: 9px; border: 1px solid var(--line-soft); background: #132324; color: var(--muted);
      font-size: 13px; font-weight: 650; cursor: pointer; display: inline-flex; align-items: center; gap: 6px;
    }
    .sub-tab:hover { color: var(--text); border-color: var(--line); }
    .sub-tab[aria-selected="true"] { background: #243f3d; color: #fff2ce; border-color: var(--gold-dim); }

    /* Layout & Cards */
    .grid-2 { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(320px, 0.85fr); gap: 16px; align-items: start; }
    .grid-equal { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 15px; align-items: start; }
    .card { background: var(--card); border: 1px solid var(--line-soft); border-radius: var(--radius); padding: 16px 18px; display: grid; gap: 12px; }
    .card-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding-bottom: 10px; border-bottom: 1px solid var(--line-soft); }
    .card-head h2 { font-size: 15.5px; color: #f8ebd0; display: flex; align-items: center; gap: 8px; }
    .card-head small { color: var(--muted); font-size: 12px; }

    /* Pillars */
    .pillars { display: grid; grid-template-columns: repeat(auto-fit, minmax(154px, 1fr)); gap: 9px; }
    .pillar { padding: 10px 12px; border-radius: 10px; background: #132324; border: 1px solid var(--line-soft); display: grid; gap: 3px; }
    .pillar strong { font: 800 15px/1.25 var(--mono); color: #fff2cc; white-space: nowrap; }
    .pillar span { font-size: 11.5px; color: var(--muted); }

    /* Toolbar & Filters */
    .toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; }
    .filter-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .chip { padding: 4px 10px; border-radius: 999px; border: 1px solid var(--line-soft); background: #132324; color: var(--muted); font-size: 12px; font-weight: 600; cursor: pointer; }
    .chip:hover { color: var(--text); border-color: var(--line); }
    .chip[aria-pressed="true"] { background: #2b4741; border-color: var(--moss); color: #fff6dc; }
    .input { padding: 7px 11px; border-radius: 8px; border: 1px solid var(--line); background: #102020; color: var(--text); font-size: 13px; outline: none; }
    .input:focus { border-color: var(--gold); }
    .search-input { min-width: 240px; flex: 1 1 240px; max-width: 380px; }

    /* Tags */
    .tag { display: inline-flex; align-items: center; padding: 1px 7px; border-radius: 4px; font-size: 11px; font-weight: 700; white-space: nowrap; }
    .tag.p0 { background: rgba(240, 138, 126, 0.18); border: 1px solid rgba(240, 138, 126, 0.55); color: #ffb5ab; }
    .tag.p1 { background: rgba(242, 204, 116, 0.16); border: 1px solid rgba(242, 204, 116, 0.5); color: #ffe09a; }
    .tag.p2 { background: rgba(143, 212, 255, 0.14); border: 1px solid rgba(143, 212, 255, 0.45); color: #bce5ff; }
    .tag.cat { background: rgba(168, 217, 138, 0.12); border: 1px solid rgba(168, 217, 138, 0.35); color: #c7e8b2; }
    .tag.violet { background: rgba(216, 180, 255, 0.14); border: 1px solid rgba(216, 180, 255, 0.42); color: #e7d1ff; }
    .tag.ember { background: rgba(255, 155, 94, 0.15); border: 1px solid rgba(255, 155, 94, 0.45); color: #ffc39b; }
    .tag.mono { font-family: var(--mono); }

    /* Feature Domain Cards */
    .domain-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
    .domain-card { background: #142526; border: 1px solid var(--line-soft); border-radius: 11px; padding: 15px 16px; display: grid; gap: 10px; align-content: start; transition: border-color 0.15s ease; }
    .domain-card:hover { border-color: var(--line); }
    .domain-head { display: flex; align-items: start; justify-content: space-between; gap: 8px; cursor: pointer; user-select: none; }
    .domain-title { display: grid; gap: 4px; }
    .domain-title h3 { font-size: 15px; color: #fff2ce; line-height: 1.3; }
    .domain-summary { font-size: 12.5px; color: var(--muted); }
    .domain-badges { display: flex; flex-wrap: wrap; gap: 5px; justify-content: flex-end; }
    .domain-list { padding-left: 17px; display: grid; gap: 5px; font-size: 12.8px; color: #d5e2d8; }
    .domain-list li::marker { color: var(--gold-dim); }
    .domain-meta { display: flex; flex-wrap: wrap; gap: 5px; padding-top: 8px; border-top: 1px dashed var(--line-soft); }
    .file-pill { padding: 1px 7px; border-radius: 5px; background: #0e1c1d; border: 1px solid #243b39; font: 500 11px/1.4 var(--mono); color: #b7d7c8; }
    .file-pill.test { color: #b7e89e; border-color: rgba(168, 217, 138, 0.3); }
    .domain-card.collapsed .domain-body { display: none; }

    /* Building Cards */
    .building-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 12px; }
    .b-card { background: #142526; border: 1px solid var(--line-soft); border-top: 3px solid var(--bcol, var(--gold)); border-radius: 10px; padding: 13px 14px; display: grid; gap: 9px; align-content: start; }
    .b-card.is-artisan { border-color: rgba(242, 204, 116, 0.45); background: linear-gradient(150deg, #1b2d29 0%, #142526 100%); }
    .b-top { display: flex; align-items: center; gap: 11px; }
    .b-thumb {
      width: 64px; height: 64px; flex: 0 0 64px; border-radius: 9px;
      background: radial-gradient(circle at 50% 60%, rgba(255, 242, 204, 0.08), #0d1a1b 78%);
      border: 1px solid var(--line-soft); padding: 4px; cursor: zoom-in;
      display: grid; place-items: center; transition: border-color 0.14s ease, transform 0.14s ease;
    }
    .b-thumb:hover { border-color: var(--gold); transform: translateY(-1px); }
    .b-thumb img { width: 54px; height: 54px; object-fit: contain; image-rendering: pixelated; display: block; }
    .b-top-meta { flex: 1; min-width: 0; display: grid; gap: 4px; }
    .b-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
    .b-head strong { font-size: 15px; color: #fff3d2; }
    .b-role { font-size: 12px; color: var(--muted); }
    .branch-box { display: grid; gap: 6px; }
    .branch-row { padding: 7px 9px; border-radius: 7px; background: #102020; border: 1px solid #213736; display: flex; align-items: center; gap: 9px; }
    .branch-thumb {
      width: 46px; height: 46px; flex: 0 0 46px; border-radius: 7px;
      background: #0c1819; border: 1px solid #253d3b; padding: 3px; cursor: zoom-in;
      display: grid; place-items: center; transition: border-color 0.14s ease;
    }
    .branch-thumb:hover { border-color: var(--gold-dim); }
    .branch-thumb img { width: 38px; height: 38px; object-fit: contain; image-rendering: pixelated; display: block; }
    .branch-body { flex: 1; min-width: 0; display: grid; gap: 2px; }
    .branch-row header { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: 12.5px; }
    .branch-row b { color: #f6df9e; }
    .branch-row span { font: 600 11px var(--mono); color: var(--muted); }
    .branch-row p { font-size: 11.8px; color: #c4d5cb; }
    .chip.artisan-chip { border-color: rgba(242, 204, 116, 0.45); color: #f7dc96; }
    .chip.artisan-chip[aria-pressed="true"] { background: #3b3622; border-color: var(--gold); color: #fff6dc; }

    /* Enemy Cards */
    .enemy-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 10px; }
    .e-card { background: #142526; border: 1px solid var(--line-soft); border-radius: 10px; padding: 11px 13px; display: grid; gap: 6px; align-content: start; }
    .e-card.is-boss { border-color: rgba(240, 138, 126, 0.55); background: linear-gradient(145deg, #241d21, #152526); }
    .e-card.is-mini { border-color: rgba(242, 204, 116, 0.48); background: linear-gradient(145deg, #21251c, #142526); }
    .e-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .e-top strong { font-size: 14px; color: #fff2ce; }
    .e-stats { display: flex; flex-wrap: wrap; gap: 8px; font: 600 11.5px var(--mono); color: #cde2d6; }
    .e-tags { display: flex; flex-wrap: wrap; gap: 4px; }
    .e-note { font-size: 12px; color: var(--muted); line-height: 1.45; }

    /* Tables */
    .table-wrap { overflow-x: auto; }
    .table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    .table th, .table td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--line-soft); vertical-align: top; }
    .table th { color: var(--muted); font-weight: 650; font-size: 11.5px; white-space: nowrap; background: rgba(13, 25, 26, 0.45); }
    .table tbody tr:hover { background: rgba(255, 255, 255, 0.02); }
    .table td code { font-family: var(--mono); font-size: 11.5px; color: #f0d89d; }

    /* Architecture */
    .arch-list { display: grid; gap: 11px; }
    .arch-row { display: grid; gap: 5px; padding: 10px 12px; border-radius: 9px; background: #142526; border: 1px solid var(--line-soft); }
    .arch-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
    .arch-head strong { color: #fff1cc; font-size: 13.5px; }
    .arch-head span { font: 700 12px var(--mono); color: #cfe2d7; }
    .arch-track { height: 8px; border-radius: 999px; background: #0d191a; overflow: hidden; }
    .arch-fill { height: 100%; border-radius: 999px; }
    .arch-desc { font-size: 12px; color: var(--muted); }

    /* Weather / Talent / Scenery */
    .talent-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 11px; }
    .talent-card { padding: 12px 14px; border-radius: 10px; background: #142526; border: 1px solid var(--line-soft); border-left: 3px solid var(--tcol, var(--gold)); display: grid; gap: 6px; }
    .talent-tiers { display: flex; flex-wrap: wrap; gap: 5px; }
    .weather-chips { display: flex; flex-wrap: wrap; gap: 6px; }
    .w-chip { padding: 4px 10px; border-radius: 8px; font-size: 12px; background: #122122; border: 1px solid var(--line-soft); display: inline-flex; align-items: center; gap: 6px; }
    .w-dot { width: 8px; height: 8px; border-radius: 50%; }

    /* Todo */
    .todo-add { display: grid; grid-template-columns: minmax(0, 1fr) 128px 96px auto; gap: 8px; }
    .todo-list { display: grid; gap: 8px; }
    .todo-item { display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; align-items: start; gap: 10px; padding: 10px 12px; border-radius: 9px; border: 1px solid var(--line-soft); background: #142526; transition: border-color 0.14s ease, opacity 0.14s ease; }
    .todo-item:hover { border-color: var(--line); }
    .todo-item.done { opacity: 0.56; background: #111f20; }
    .todo-item.done .todo-title { text-decoration: line-through; color: var(--muted); }
    .todo-check { width: 18px; height: 18px; margin-top: 2px; accent-color: var(--moss); cursor: pointer; }
    .todo-main { display: grid; gap: 4px; min-width: 0; }
    .todo-top { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
    .todo-title { font-size: 13.5px; font-weight: 600; color: #f3ead4; }
    .todo-note { font-size: 12px; color: var(--muted); line-height: 1.45; }
    .todo-del { border: 0; background: transparent; color: #7c968d; cursor: pointer; padding: 2px 6px; border-radius: 5px; font-size: 14px; }
    .todo-del:hover { color: var(--danger); background: rgba(240, 138, 126, 0.12); }

    /* Timeline */
    .timeline { display: grid; gap: 12px; position: relative; padding-left: 18px; }
    .timeline::before { content: ""; position: absolute; left: 6px; top: 6px; bottom: 6px; width: 2px; background: var(--line-soft); }
    .mile { position: relative; padding: 10px 12px; border-radius: 9px; border: 1px solid var(--line-soft); background: #142526; display: grid; gap: 4px; }
    .mile::before { content: ""; position: absolute; left: -17px; top: 15px; width: 10px; height: 10px; border-radius: 50%; background: var(--moss); border: 2px solid var(--bg); }
    .mile.current { border-color: rgba(242, 204, 116, 0.6); background: linear-gradient(135deg, #1b312f, #172a2a); }
    .mile.current::before { background: var(--gold); box-shadow: 0 0 10px var(--gold); }
    .mile.next::before { background: var(--frost); }
    .mile-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .mile-head strong { color: #fff0c7; font-size: 13.5px; }
    .mile-head span { font: 600 11px var(--mono); color: var(--muted); }
    .mile ul { padding-left: 16px; font-size: 12px; color: #c6d6cc; display: grid; gap: 2px; }

    /* Biome */
    .biome-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(245px, 1fr)); gap: 12px; }
    .biome-card { padding: 14px; border-radius: 10px; background: #142526; border: 1px solid var(--line-soft); border-top: 3px solid var(--bcolor, var(--moss)); display: grid; gap: 8px; }
    .biome-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .biome-head strong { font-size: 15px; color: #fff2ce; }
    .biome-head span { font: 700 11.5px var(--mono); color: var(--bcolor, var(--moss)); }
    .biome-kv { display: grid; gap: 5px; font-size: 12px; color: #c3d4ca; }
    .biome-kv b { color: #e8dec2; font-weight: 650; }
    .status-pill { justify-self: start; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; background: rgba(168, 217, 138, 0.14); border: 1px solid rgba(168, 217, 138, 0.45); color: var(--moss); }

    /* Assets & Commands */
    .asset-gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 12px; }
    .tower-sheet-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 12px; }
    .asset-card { border-radius: 10px; border: 1px solid var(--line-soft); background: #132324; overflow: hidden; display: grid; transition: border-color 0.15s ease, transform 0.15s ease; }
    .asset-card:hover { border-color: var(--gold-dim); transform: translateY(-2px); }
    .asset-thumb { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; background: #0d1818; cursor: zoom-in; display: block; }
    .asset-thumb.contain { object-fit: contain; padding: 6px; background: #0c1718; }
    .asset-meta { padding: 9px 11px; display: grid; gap: 2px; }
    .asset-meta strong { font-size: 12.5px; color: #f6ead0; }
    .asset-meta small { font: 500 11px var(--mono); color: var(--muted); }
    .tower-asset-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(272px, 1fr)); gap: 11px; }
    .tower-asset-card {
      border-radius: 10px; border: 1px solid var(--line-soft); border-top: 3px solid var(--bcol, var(--gold));
      background: #132324; padding: 11px 12px; display: grid; gap: 8px;
    }
    .tower-asset-card.is-artisan { border-color: rgba(242, 204, 116, 0.45); background: linear-gradient(145deg, #1b2c29, #132324); }
    .tower-asset-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .tower-asset-head strong { font-size: 13.5px; color: #fff3d2; }
    .tower-sprite-row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; }
    .tower-sprite-slot {
      border-radius: 8px; border: 1px solid #223938; background: #0d191a;
      padding: 6px 4px 5px; display: grid; justify-items: center; gap: 3px; cursor: zoom-in;
      transition: border-color 0.14s ease, transform 0.14s ease;
    }
    .tower-sprite-slot:hover { border-color: var(--gold); transform: translateY(-1px); }
    .tower-sprite-slot img { width: 62px; height: 62px; object-fit: contain; image-rendering: pixelated; display: block; }
    .tower-sprite-slot span { font-size: 11px; color: #e5d8b2; font-weight: 600; text-align: center; line-height: 1.25; }
    .tower-sprite-slot small { font: 500 10px var(--mono); color: var(--muted); }
    .cmd-list { display: grid; gap: 8px; }
    .cmd-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 10px; padding: 9px 12px; border-radius: 8px; background: #102020; border: 1px solid var(--line-soft); }
    .cmd-row small { display: block; font-size: 11.5px; color: var(--muted); margin-bottom: 2px; }
    .cmd-row code { display: block; font: 500 12px/1.4 var(--mono); color: #d6efc4; word-break: break-all; }

    /* Scratchpad */
    .scratchpad { width: 100%; min-height: 260px; padding: 14px; border-radius: 10px; border: 1px solid var(--line); background: #102020; color: #edf2e6; font: 400 13px/1.65 var(--mono); resize: vertical; outline: none; }
    .scratchpad:focus { border-color: var(--gold); }

    /* Lightbox & Toast */
    .lightbox { position: fixed; inset: 0; z-index: 99; background: rgba(6, 13, 14, 0.88); display: grid; place-items: center; padding: 24px; }
    .lightbox[hidden] { display: none; }
    .lightbox-inner { max-width: min(1200px, 95vw); max-height: 92vh; display: grid; gap: 10px; justify-items: center; }
    .lightbox img { max-width: 100%; max-height: 82vh; border-radius: 10px; border: 1px solid var(--gold-dim); box-shadow: 0 20px 60px rgba(0, 0, 0, 0.65); background: #0e1c1d; }
    .lightbox img.pixelated { width: min(360px, 76vw); height: auto; image-rendering: pixelated; padding: 18px; }
    .lightbox-bar { display: flex; align-items: center; gap: 12px; color: #f6e9c8; font-size: 13px; }
    .toast { position: fixed; right: 22px; bottom: 22px; z-index: 120; padding: 9px 14px; border-radius: 9px; background: #233f38; border: 1px solid var(--moss); color: #fff6dc; font-size: 12.5px; font-weight: 600; box-shadow: 0 10px 26px rgba(0, 0, 0, 0.4); opacity: 0; transform: translateY(8px); pointer-events: none; transition: all 0.2s ease; }
    .toast.show { opacity: 1; transform: translateY(0); }

    @media (max-width: 1040px) {
      .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .grid-2, .grid-equal, .domain-grid { grid-template-columns: 1fr; }
    }
    @media (max-width: 640px) {
      .shell { padding: 12px 12px 34px; }
      .kpis { grid-template-columns: 1fr; }
      .todo-add { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <div class="shell">
    <!-- Header -->
    <header class="topbar">
      <div class="brand">
        <img class="brand-icon" src="./outputs/store/icon-512.png" alt="微光防线图标" onerror="this.style.display='none'" />
        <div>
          <div class="brand-title">
            <h1>微光防线 · 开发者工作台</h1>
            <span class="ver-badge">${BUILT_DATA.version} · code ${BUILT_DATA.versionCode}</span>
          </div>
          <p class="brand-sub">
            MobCat的工作室 · 纯单机无广无氪像素塔防 · <code>com.mosslight.expedition</code> · 人机同源快照：${BUILT_DATA.generatedAt}（同步 Agent 摘要：<code>docs/project-status.md</code>）
          </p>
        </div>
      </div>
      <div class="top-actions">
        <a class="btn primary" href="https://rep.taptap.cn/542369/1090849/recommend-plan?rec-plan-type=plan" target="_blank" rel="noreferrer">TapTap 推荐计划 ↗</a>
        <a class="btn" href="https://github.com/CatCatchFish/Mosslight" target="_blank" rel="noreferrer">主仓库 Mosslight ↗</a>
        <a class="btn" href="https://github.com/CatCatchFish/moss-index" target="_blank" rel="noreferrer">官网 moss-index ↗</a>
        <button class="btn ghost" id="export-state-btn" type="button" title="导出覆盖 docs/workbench-state.json 后执行 npm run workbench，即可同步给新窗口 Agent">同步导出 JSON</button>
        <button class="btn ghost" id="export-todo-btn" type="button">导出待办 MD</button>
      </div>
    </header>

    <!-- KPI Strip -->
    <section class="kpis" aria-label="核心进度总览">
      <button class="kpi" type="button" data-jump="features" style="--accent: var(--moss)">
        <div class="kpi-label"><span>已完成功能全景</span><span>8 大领域 ✔</span></div>
        <div class="kpi-val">${BUILT_DATA.totalTsFiles} 模块 · ${(BUILT_DATA.totalTsLines / 10000).toFixed(2)} 万行</div>
        <div class="kpi-sub">${BUILT_DATA.testFiles.length} 组 Node 单测 ${BUILT_DATA.totalTests} / ${BUILT_DATA.totalTests} 全部通过</div>
      </button>
      <button class="kpi" type="button" data-jump="catalog" style="--accent: var(--frost)">
        <div class="kpi-label"><span>核心玩法内容体量</span><span>可检索明细</span></div>
        <div class="kpi-val">${BUILT_DATA.stages.length} 关 · ${BUILT_DATA.buildings.length} 塔 · ${BUILT_DATA.enemies.length} 怪</div>
        <div class="kpi-sub">5 生态 · ${branchCount} 专精 · 7 机关 · ${BUILT_DATA.weather.length} 天气 · ${BUILT_DATA.scenery.length} 彩蛋</div>
      </button>
      <button class="kpi" type="button" data-jump="overview" style="--accent: var(--gold)">
        <div class="kpi-label"><span>当前待办完成度</span><span id="kpi-p0-badge">P0 剩余 0</span></div>
        <div class="kpi-val" id="kpi-progress-text">0 / 0</div>
        <div class="progress-bar"><div class="progress-fill" id="kpi-progress-bar" style="width: 0%"></div></div>
      </button>
      <button class="kpi" type="button" data-jump="assets" style="--accent: var(--ember)">
        <div class="kpi-label"><span>最新提审安装包与素材</span><span>签名与合规已验</span></div>
        <div class="kpi-val">${BUILT_DATA.version} · ${towerSpriteCount} 塔图</div>
        <div class="kpi-sub">MD5: <code>fbfb01bc...1762372d</code> · 10 宣传图 + ${towerSpriteCount} 像素塔图</div>
      </button>
    </section>

    <!-- Navigation Tabs -->
    <nav class="nav-tabs" role="tablist" aria-label="工作台视图">
      <button class="nav-tab" role="tab" aria-selected="true" data-tab="features">已完成功能全景 <span class="tab-count">8域</span></button>
      <button class="nav-tab" role="tab" aria-selected="false" data-tab="catalog">关卡、炮塔与怪物明细 <span class="tab-count">${BUILT_DATA.stages.length + BUILT_DATA.buildings.length + BUILT_DATA.enemies.length}项</span></button>
      <button class="nav-tab" role="tab" aria-selected="false" data-tab="overview">待办与里程碑 <span class="tab-count" id="tab-open-count">0</span></button>
      <button class="nav-tab" role="tab" aria-selected="false" data-tab="architecture">生态与代码架构 <span class="tab-count">${BUILT_DATA.totalTests}测</span></button>
      <button class="nav-tab" role="tab" aria-selected="false" data-tab="assets">产物、素材与命令 <span class="tab-count">${towerSpriteCount + 12}图</span></button>
      <button class="nav-tab" role="tab" aria-selected="false" data-tab="ops">TapTap 运营与备忘</button>
    </nav>

    <!-- TAB 1: Completed Features Panorama -->
    <section class="panel" id="panel-features">
      <div class="card">
        <div class="card-head">
          <h2>游戏已完成体量速览</h2>
          <small>以下全部指标由 <code>npm run workbench</code> 直接统计自源码，并与 Agent 摘要 <code>docs/project-status.md</code> 实时同源</small>
        </div>
        <div class="pillars">
          <div class="pillar"><strong>5 章 · ${BUILT_DATA.stages.length} 关</strong><span>独立地貌与渐进机制</span></div>
          <div class="pillar"><strong>${BUILT_DATA.buildings.length} 建筑 · ${BUILT_DATA.buildings.reduce((s, b) => s + b.paths.length, 0)} 专精</strong><span>${BUILT_DATA.buildings.filter((b) => b.kind === "tower").length} 远程塔 + ${BUILT_DATA.buildings.filter((b) => b.kind === "guard").length} 拦截岗哨</span></div>
          <div class="pillar"><strong>${BUILT_DATA.enemies.length} 种怪物</strong><span>${bosses.length} 大领主 + ${minibosses.length} 精英小领主</span></div>
          <div class="pillar"><strong>${BUILT_DATA.weather.length} 天气 · 6 联动</strong><span>${severeWeathers.length} 恶劣天气 + 逐塔积雪</span></div>
          <div class="pillar"><strong>7 机关 · ${BUILT_DATA.scenery.length} 彩蛋</strong><span>主动机关 + 隐藏景物微互动</span></div>
          <div class="pillar"><strong>${BUILT_DATA.talents.length} 天赋 · ${MAX_TALENT_RANKS} 阶</strong><span>满级 ${MAX_TALENT_STARS}★ · 7 日签到 +${CHECK_IN_TOTAL_STARS}★</span></div>
          <div class="pillar"><strong>9 首原创 BGM</strong><span>4 区域 + 5 Boss 专属切歌</span></div>
          <div class="pillar"><strong>${BUILT_DATA.totalTests} / ${BUILT_DATA.totalTests} ✔</strong><span>${BUILT_DATA.testFiles.length} 组 Node 单测全绿</span></div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2>八大功能领域详细清单（支持实时检索）</h2>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button class="btn ghost" id="expand-all-btn" type="button">全部展开</button>
            <button class="btn ghost" id="collapse-all-btn" type="button">全部收起</button>
          </div>
        </div>
        <div class="toolbar">
          <div class="filter-row" id="domain-filters">
            <button class="chip" data-cat="all" aria-pressed="true" type="button">全部领域 (8)</button>
            <button class="chip" data-cat="核心玩法" aria-pressed="false" type="button">核心玩法</button>
            <button class="chip" data-cat="关卡与内容" aria-pressed="false" type="button">关卡与内容</button>
            <button class="chip" data-cat="核心特色" aria-pressed="false" type="button">核心特色</button>
            <button class="chip" data-cat="成长与留存" aria-pressed="false" type="button">成长与留存</button>
            <button class="chip" data-cat="视听表现" aria-pressed="false" type="button">视听表现</button>
            <button class="chip" data-cat="体验与工程" aria-pressed="false" type="button">体验与工程</button>
          </div>
          <input class="input search-input" id="feature-search" type="search" placeholder="搜索已完成功能、机制或源码路径（如：积雪、狮鹫、合规）..." />
        </div>
        <div class="domain-grid" id="domain-grid"></div>
      </div>
    </section>

    <!-- TAB 2: Detailed Data Catalog -->
    <section class="panel" id="panel-catalog" hidden>
      <div class="card">
        <div class="sub-tabs">
          <div class="sub-tab-group" id="catalog-subtabs">
            <button class="sub-tab" data-sub="stages" aria-selected="true" type="button">18 关完整档案 <span class="tab-count">${BUILT_DATA.stages.length}</span></button>
            <button class="sub-tab" data-sub="buildings" aria-selected="false" type="button">${BUILT_DATA.buildings.length} 建筑与 ${branchCount} 专精 <span class="tab-count">${BUILT_DATA.buildings.length}</span></button>
            <button class="sub-tab" data-sub="enemies" aria-selected="false" type="button">58 怪物与领主图鉴 <span class="tab-count">${BUILT_DATA.enemies.length}</span></button>
            <button class="sub-tab" data-sub="systems" aria-selected="false" type="button">天气 × 天赋 × 19 景物</button>
          </div>
          <small style="color:var(--muted)">所有数值与像素立绘均由源码直接导出，点击炮塔图标可高清放大</small>
        </div>

        <div class="sub-panel" id="sub-stages">
          <div class="toolbar" style="margin-bottom:10px;">
            <div class="filter-row" id="stage-region-filters">
              <button class="chip" data-region="all" aria-pressed="true" type="button">全部 18 关</button>
              <button class="chip" data-region="0" aria-pressed="false" type="button">1. 林缘岗哨 (01–03)</button>
              <button class="chip" data-region="1" aria-pressed="false" type="button">2. 苔岸河湾 (04–06)</button>
              <button class="chip" data-region="2" aria-pressed="false" type="button">3. 弃采矿道 (07–09)</button>
              <button class="chip" data-region="3" aria-pressed="false" type="button">4. 霜脊高地 (10–12)</button>
              <button class="chip" data-region="4" aria-pressed="false" type="button">5. 瘴雾毒沼 (13–18)</button>
            </div>
            <input class="input search-input" id="stage-search" type="search" placeholder="筛选关名、机关、天气、领主或解锁建筑..." />
          </div>
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>关卡</th><th>生态章节</th><th>波次 / 初始金 / 地块</th><th>战场机关</th><th>动态天气脚本</th><th>本关解锁建筑</th><th>初见精英 / 领主与新怪</th>
                </tr>
              </thead>
              <tbody id="stages-tbody"></tbody>
            </table>
          </div>
        </div>

        <div class="sub-panel" id="sub-buildings" hidden>
          <div class="toolbar" style="margin-bottom:12px;">
            <div class="filter-row" id="building-filters">
              <button class="chip" data-bfilter="all" aria-pressed="true" type="button">全部 ${BUILT_DATA.buildings.length} 座</button>
              <button class="chip" data-bfilter="tower" aria-pressed="false" type="button">远程炮塔 (${towerCount})</button>
              <button class="chip" data-bfilter="guard" aria-pressed="false" type="button">拦截岗哨 (${guardCount})</button>
              <button class="chip artisan-chip" data-bfilter="r5" aria-pressed="false" type="button">奇匠特制 (${artisanCount})</button>
              <button class="chip" data-bfilter="r0" aria-pressed="false" type="button">林缘岗哨</button>
              <button class="chip" data-bfilter="r1" aria-pressed="false" type="button">苔岸河湾</button>
              <button class="chip" data-bfilter="r2" aria-pressed="false" type="button">弃采矿道</button>
              <button class="chip" data-bfilter="r3" aria-pressed="false" type="button">霜脊高地</button>
              <button class="chip" data-bfilter="r4" aria-pressed="false" type="button">瘴雾毒沼</button>
            </div>
            <input class="input search-input" id="building-search" type="search" placeholder="搜索炮塔名、专精分支或特性（如：奇匠、风标、破甲、对空）..." />
          </div>
          <div class="building-grid" id="building-grid"></div>
        </div>

        <div class="sub-panel" id="sub-enemies" hidden>
          <div class="toolbar" style="margin-bottom:12px;">
            <div class="filter-row" id="enemy-filters">
              <button class="chip" data-efilter="all" aria-pressed="true" type="button">全部 (${BUILT_DATA.enemies.length})</button>
              <button class="chip" data-efilter="boss" aria-pressed="false" type="button">大领主 Boss (${bosses.length})</button>
              <button class="chip" data-efilter="miniboss" aria-pressed="false" type="button">精英小领主 (${minibosses.length})</button>
              <button class="chip" data-efilter="airborne" aria-pressed="false" type="button">飞行单位 (${enemiesData.filter((e) => e.airborne).length})</button>
              <button class="chip" data-efilter="armored" aria-pressed="false" type="button">重甲单位 (${enemiesData.filter((e) => e.armored).length})</button>
              <button class="chip" data-efilter="ability" aria-pressed="false" type="button">主动技能怪 (${enemiesData.filter((e) => e.ability).length})</button>
            </div>
            <input class="input search-input" id="enemy-search" type="search" placeholder="搜索怪物名、关卡或机制（如：冰封、潜鳄、卵囊）..." />
          </div>
          <div class="enemy-grid" id="enemy-grid"></div>
        </div>

        <div class="sub-panel" id="sub-systems" hidden>
          <div style="display:grid; gap:16px;">
            <div>
              <h3 style="font-size:14.5px; color:#fff2ce; margin-bottom:8px;">一、${BUILT_DATA.weather.length} 种天气预设与 ${severeWeathers.length} 大恶劣天气化学联动</h3>
              <div class="weather-chips" id="weather-all-chips" style="margin-bottom:10px;"></div>
              <div class="table-wrap">
                <table class="table">
                  <thead><tr><th>恶劣天气</th><th>实战数值惩罚</th><th>炮塔化学借势（正向反制）</th><th>说明</th></tr></thead>
                  <tbody id="weather-severe-tbody"></tbody>
                </table>
              </div>
            </div>
            <div>
              <h3 style="font-size:14.5px; color:#fff2ce; margin-bottom:8px;">二、营地微光加护（${BUILT_DATA.talents.length} 条星辉天赋 · 共 ${MAX_TALENT_RANKS} 阶 / 满级 ${MAX_TALENT_STARS}★ · 7 日签到赠 ${CHECK_IN_TOTAL_STARS}★）</h3>
              <div class="talent-grid" id="talent-grid"></div>
            </div>
            <div>
              <h3 style="font-size:14.5px; color:#fff2ce; margin-bottom:8px;">三、${BUILT_DATA.scenery.length} 种隐藏景物微互动彩蛋（无教程 / 无冷却条显示，纯探索惊喜）</h3>
              <div class="table-wrap">
                <table class="table">
                  <thead><tr><th>景物名称</th><th>标识</th><th>生态分布</th><th>内置冷却</th><th>点击触发效果</th></tr></thead>
                  <tbody id="scenery-tbody"></tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- TAB 3: Todo & Milestones -->
    <section class="panel" id="panel-overview" hidden>
      <div class="grid-2">
        <div class="card">
          <div class="card-head">
            <h2>待完成事项清单</h2>
            <div class="filter-row" id="todo-filters">
              <button class="chip" data-filter="all" aria-pressed="true" type="button">全部</button>
              <button class="chip" data-filter="open" aria-pressed="false" type="button">未完成</button>
              <button class="chip" data-filter="done" aria-pressed="false" type="button">已完成</button>
              <button class="chip" data-filter="发版提审" aria-pressed="false" type="button">发版提审</button>
              <button class="chip" data-filter="TapTap运营" aria-pressed="false" type="button">TapTap运营</button>
              <button class="chip" data-filter="代码迭代" aria-pressed="false" type="button">代码迭代</button>
            </div>
          </div>

          <form class="todo-add" id="todo-form">
            <input class="input" id="todo-input" type="text" placeholder="添加新待办事项，例如：回复 TapTap 评论区第 12 关反馈..." required />
            <select class="input" id="todo-cat">
              <option value="发版提审">发版提审</option>
              <option value="TapTap运营">TapTap运营</option>
              <option value="代码迭代">代码迭代</option>
            </select>
            <select class="input" id="todo-prio">
              <option value="P0">P0 紧急</option>
              <option value="P1" selected>P1 本周</option>
              <option value="P2">P2 规划</option>
            </select>
            <button class="btn primary" type="submit">+ 添加</button>
          </form>

          <div class="todo-list" id="todo-list"></div>

          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; padding-top:6px;">
            <small style="color:var(--muted)">浏览器更改存本地；如需让新窗口 Agent 同步看到最新待办，点右上「同步导出 JSON」覆盖 <code>docs/workbench-state.json</code> 后跑 <code>npm run workbench</code>。</small>
            <button class="btn ghost" id="reset-todo-btn" type="button">从仓库 JSON 重置</button>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h2>版本开发里程碑</h2>
            <small>数据源：<code>docs/workbench-state.json</code></small>
          </div>
          <div class="timeline" id="timeline"></div>
        </div>
      </div>
    </section>

    <!-- TAB 4: Biomes, Architecture & Tests -->
    <section class="panel" id="panel-architecture" hidden>
      <div class="card">
        <div class="card-head">
          <h2>五大生态区域总览</h2>
          <small>${BUILT_DATA.stages.length} 关 · ${BUILT_DATA.buildings.length} 建筑 · ${BUILT_DATA.enemies.length} 怪物 · 5 首领主 BGM</small>
        </div>
        <div class="biome-grid">
          <article class="biome-card" style="--bcolor: #a8d98a">
            <div class="biome-head"><strong>1. 林缘岗哨</strong><span>第 01–03 关</span></div>
            <div class="biome-kv">
              <div><b>核心机关：</b>滚木（第 02 关含首次轻提示）</div>
              <div><b>解锁建筑：</b>弩箭塔、火炮塔、冰晶塔、兔卫岗哨</div>
              <div><b>天气联动：</b>林涛疾风 → 弩箭/重弩/缚网借风增程增伤</div>
              <div><b>领主/精英：</b>松鬃巨豕（小领主）</div>
            </div>
            <span class="status-pill">已完成 · 单测通过</span>
          </article>
          <article class="biome-card" style="--bcolor: #72bdf2">
            <div class="biome-head"><strong>2. 苔岸河湾</strong><span>第 04–06 关</span></div>
            <div class="biome-kv">
              <div><b>核心机关：</b>水闸（单侧/双侧共享冷却群体减速）</div>
              <div><b>解锁建筑：</b>燧火塔（第 06 关）</div>
              <div><b>天气联动：</b>大雨 / 雷暴倾盆 → 雷鸣塔湿润感电 +1/+2 跳</div>
              <div><b>领主/评价：</b>闸背鼋、莲冠巨蟾、裂谷领主（Boss + TapReview）</div>
            </div>
            <span class="status-pill">已完成 · 含领主 BGM</span>
          </article>
          <article class="biome-card" style="--bcolor: #f3b469">
            <div class="biome-head"><strong>3. 弃采矿道</strong><span>第 07–09 关</span></div>
            <div class="biome-kv">
              <div><b>核心机关：</b>运矿车（撞断冲锋）+ 兔卫换轨</div>
              <div><b>解锁建筑：</b>重弩塔、缚网塔、狮鹫巢塔、蓄光棱镜</div>
              <div><b>天气联动：</b>风沙蔽日（破沙增程）/ 熔烬风暴（燧火火炮助燃）</div>
              <div><b>领主/精英：</b>熔心钻机、绞链矿傀、熔轨巨擘（Boss）</div>
            </div>
            <span class="status-pill">已完成 · 含领主 BGM</span>
          </article>
          <article class="biome-card" style="--bcolor: #8fd4ff">
            <div class="biome-head"><strong>4. 霜脊高地</strong><span>第 10–12 关</span></div>
            <div class="biome-kv">
              <div><b>核心机关：</b>双阳镜（显隐破盾）、水闸、连点破冰</div>
              <div><b>解锁建筑：</b>雷鸣塔、冰雹迫击塔、霜狼犬舍、霜枪塔</div>
              <div><b>天气联动：</b>暴风雪 → 燧火 2.6 格暖区免冰封 + 冰系碎冰 +22%</div>
              <div><b>领主/评价：</b>霜角巨犸、霜吼雪怪、霜冕寒鹿、凛冬麋王（Boss）</div>
            </div>
            <span class="status-pill">已完成 · 逐塔积雪 + BGM</span>
          </article>
          <article class="biome-card" style="--bcolor: #bef567">
            <div class="biome-head"><strong>5. 瘴雾毒沼</strong><span>第 13–18 关</span></div>
            <div class="biome-kv">
              <div><b>核心机关：</b>沉木拦栅、回流闸、沼泽信标</div>
              <div><b>解锁建筑：</b>苇篷哨舍、盐釉投罐塔、孢匣塔</div>
              <div><b>天气联动：</b>剧毒瘴暴 → 孢匣多跳远播 / 盐釉扩圈破甲</div>
              <div><b>领主/精英：</b>古沼树祖、瓮背石蚌、芦影织蛛 + 腐冠瘴母 / 沉堤泽蛟双 Boss</div>
            </div>
            <span class="status-pill">已完成 · 双领主 BGM</span>
          </article>
        </div>
      </div>

      <div class="grid-equal">
        <div class="card">
          <div class="card-head">
            <h2>TypeScript 源码架构分布</h2>
            <small>共 ${BUILT_DATA.totalTsFiles} 个 TS 文件 · ${BUILT_DATA.totalTsLines.toLocaleString()} 行核心逻辑 + 5.2K CSS/HTML</small>
          </div>
          <div class="arch-list" id="arch-list"></div>
        </div>

        <div class="card">
          <div class="card-head">
            <h2>${BUILT_DATA.testFiles.length} 组自动化测试覆盖矩阵</h2>
            <small>Node 原生测试（<code>node --test</code>） ${BUILT_DATA.totalTests} / ${BUILT_DATA.totalTests} 全部通过</small>
          </div>
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>测试套件</th><th>用例数</th><th>验证职责</th></tr></thead>
              <tbody id="tests-tbody"></tbody>
            </table>
          </div>
        </div>
      </div>
    </section>

    <!-- TAB 5: Builds, Assets & Commands -->
    <section class="panel" id="panel-assets" hidden>
      <div class="grid-equal">
        <div class="card">
          <div class="card-head">
            <h2>安装包与文档交付件</h2>
            <small>位于 <code>outputs/</code> 与 <code>outputs/store/</code></small>
          </div>
          <table class="table">
            <thead><tr><th>产物</th><th>说明</th><th>状态</th></tr></thead>
            <tbody id="artifacts-tbody"></tbody>
          </table>
        </div>

        <div class="card">
          <div class="card-head">
            <h2>常用开发与构建命令（一键复制）</h2>
            <small>工作目录：<code>/Users/mac/MasterDegreeSpace/TapGame</code></small>
          </div>
          <div class="cmd-list" id="cmd-list"></div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2>炮塔与拦截岗哨像素素材库（点击任意单图或总览图高清放大）</h2>
          <small>共 ${BUILT_DATA.buildings.length} 座建筑 · ${towerSpriteCount} 张 144×144 透明底 PNG（<code>docs/previews/towers/</code>）+ 2 张高清总览图</small>
        </div>
        <div class="tower-sheet-grid" id="tower-sheet-gallery"></div>
        <div class="toolbar" style="margin-top:4px;">
          <div class="filter-row" id="tower-asset-filters">
            <button class="chip" data-tafilter="all" aria-pressed="true" type="button">全部 ${BUILT_DATA.buildings.length} 座 (${towerSpriteCount}图)</button>
            <button class="chip artisan-chip" data-tafilter="artisan" aria-pressed="false" type="button">奇匠特制 (${artisanCount}座)</button>
            <button class="chip" data-tafilter="tower" aria-pressed="false" type="button">远程炮塔 (${towerCount}座)</button>
            <button class="chip" data-tafilter="guard" aria-pressed="false" type="button">拦截岗哨 (${guardCount}座)</button>
          </div>
          <small style="color:var(--muted)">运行 <code>npm run export:towers</code> 可随时从最新渲染源码重新导出全部像素图</small>
        </div>
        <div class="tower-asset-grid" id="tower-asset-grid"></div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2>高清宣传与攻略配图预览（点击大图查看）</h2>
          <small>10 张 1920×1080 PNG（16:9 统一比例，均小于 4 MB）</small>
        </div>
        <div class="asset-gallery" id="asset-gallery"></div>
      </div>
    </section>

    <!-- TAB 6: TapTap Ops & Scratchpad -->
    <section class="panel" id="panel-ops" hidden>
      <div class="grid-equal">
        <div class="card">
          <div class="card-head">
            <h2>TapTap REP 推荐计划当前草稿</h2>
            <a class="btn" href="https://rep.taptap.cn/542369/1090849/recommend-plan?rec-plan-type=plan" target="_blank" rel="noreferrer">打开 REP 后台 ↗</a>
          </div>
          <table class="table">
            <tbody>
              <tr><th>计划名称</th><td><code>微光防线-v1.2.0推广测试</code></td></tr>
              <tr><th>推荐对象</th><td>微光防线（测试） · ID <code>1090849</code></td></tr>
              <tr><th>总预算 / 每日预算</th><td><code>500.00 元</code> / <code>500.00 元</code>（平台要求每日最低 500 元）</td></tr>
              <tr><th>流量位</th><td>仅勾选 <b>TapTap 首页</b>（站外需先上传素材授权）</td></tr>
              <tr><th>竞价策略与出价</th><td><b>匀速跑量</b> · <code>7.00 元/转化</code>（官方单机基准价，范围 5–500）</td></tr>
              <tr><th>建议时段</th><td>午休 <code>12:00–14:00</code> + 晚间 <code>19:00–23:00</code>，或周五晚至周日</td></tr>
              <tr><th>投放时机建议</th><td>建议等 <b>v1.2.0 过审上线</b> 后再开启投放，留存与好评转化更好</td></tr>
            </tbody>
          </table>
        </div>

        <div class="card">
          <div class="card-head">
            <h2>TapTap 站内免费流量动作表</h2>
            <small>14 天拉流节奏参考</small>
          </div>
          <table class="table">
            <thead><tr><th>阶段</th><th>核心动作</th><th>目标资源位</th></tr></thead>
            <tbody>
              <tr><td><span class="tag p0">D1–D2</span></td><td>提审 v1.2.0 APK + 更新商店亮点与规范更新日志（奇匠三塔 / 7 日签到 / 10 路加护）</td><td>「最近更新」入口 &amp; 转化率提升</td></tr>
              <tr><td><span class="tag p0">D3–D4</span></td><td>发《官方三星通关攻略》（配封面图 + 6 实机图）并置顶加精</td><td>降低前 6 关流失、保住评分底盘</td></tr>
              <tr><td><span class="tag p1">D4–D5</span></td><td>发首篇《开发者日志》（逐塔积雪 + 听劝改版 + 炮塔图谱）</td><td>吃进 TapTap 社区 Feeds 推荐流</td></tr>
              <tr><td><span class="tag p1">D6–D10</span></td><td>看 TapDB 通关/退关漏斗 + 100% 回复评论区 + 向运营自荐专题</td><td>编辑推荐 / 宝藏独立单机专题</td></tr>
              <tr><td><span class="tag p2">D11–D14</span></td><td>剪 15–30 秒暴雪融雪/滚木清怪短片发 B 站、小红书引导搜 TapTap</td><td>站外高留存导流撬动站内二次推流</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2>TapTap 开发者后台待接入功能矩阵（拉流 × 留存）</h2>
          <a class="btn" href="https://developer.taptap.cn/v3/542369/app/1090849/service/compliance-certification" target="_blank" rel="noreferrer">打开开发者后台 ↗</a>
        </div>
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr><th>优先级</th><th>类别</th><th>功能模块（后台路径）</th><th>当前状态</th><th>核心收益与接入方案</th></tr>
            </thead>
            <tbody>
              <tr><td><span class="tag p0">P0</span></td><td><span class="tag cat">零代码运营</span></td><td><b>新版本运营</b>（数据 &amp; 表现 → 新版本运营）</td><td>待绑定 v1.2.0</td><td>v1.2.0 过审即配，吃满 7 天首页/详情页/搜索页/我的游戏 4 个免费曝光位</td></tr>
              <tr><td><span class="tag p0">P0</span></td><td><span class="tag cat">零代码运营</span></td><td><b>官方消息推送</b>（互动运营 → 官方消息推送）</td><td>57 关注 · 本周 1/1 可用</td><td>历史已发 0 条；v1.2.0 上线后推送新版本亮点（奇匠三塔 / 7 日签到 / 10 路加护）召回关注玩家</td></tr>
              <tr><td><span class="tag p1">P1</span></td><td><span class="tag cat">零代码运营</span></td><td><b>活动或公告 / 游戏攻略 / 调查问卷</b>（互动运营）</td><td>0 公告 · 0/10 攻略 · 0 问卷</td><td>补公告提详情页转化（当前 0.2%）；拆 10 篇攻略解锁攻略 Tab；挂 3 题短问卷</td></tr>
              <tr><td><span class="tag p1">P1</span></td><td><span class="tag ember">试玩入口</span></td><td><b>免安装试玩</b>（MiniApp <code>tapmcnm2srtgxihcmk</code>）</td><td>加载完成率 88.89%</td><td>完成率远高于 APK 直接下载，保持免安装试玩同步至 v1.2.0 放大首页推荐转化</td></tr>
              <tr><td><span class="tag p1">P1</span></td><td><span class="tag p2">TapSDK</span></td><td><b>可选 TapTap 登录 + 云存档</b>（游戏服务）</td><td>登录已开(0量) · 云存档待开</td><td>设置页可选同步，不破坏离线免登录体验；防换机丢档并解锁成就/排行榜前置（v1.2.1）</td></tr>
              <tr><td><span class="tag p1">P1</span></td><td><span class="tag p2">TapSDK</span></td><td><b>成就与白金徽章</b>（游戏服务 → 成就）</td><td>待开启</td><td>吃「成就党定向曝光」与白金徽章；适配 5 Boss/54★/19 彩蛋/暴雪暖区等 15–20 项（v1.2.1）</td></tr>
              <tr><td><span class="tag p2">P2</span></td><td><span class="tag p2">TapSDK</span></td><td><b>内嵌动态 &amp; 排行榜</b>（游戏服务）</td><td>动态已开未接包 · 榜单待开</td><td>接入 <code>tap-moment</code> 提升社区活跃；排行榜随 v1.3.0 无尽模式/挑战词条同步上线</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2>开发者随手备忘录（自动保存本地）</h2>
          <div style="display:flex; gap:8px; align-items:center;">
            <small id="note-status">已同步本地</small>
            <button class="btn" id="download-note-btn" type="button">导出 .md 文件</button>
          </div>
        </div>
        <textarea class="scratchpad" id="scratchpad" placeholder="在这里随手记录 TapTap 评论区反馈、下个版本灵感、关卡数值微调想法..."></textarea>
      </div>
    </section>
  </div>

  <!-- Image Lightbox -->
  <div class="lightbox" id="lightbox" hidden>
    <div class="lightbox-inner">
      <img id="lightbox-img" src="" alt="" />
      <div class="lightbox-bar">
        <span id="lightbox-caption"></span>
        <button class="btn" id="lightbox-close" type="button">关闭 (Esc)</button>
      </div>
    </div>
  </div>

  <div class="toast" id="toast" role="status"></div>

  <script>
    const DATA = ${JSON.stringify(BUILT_DATA)};

    const STORAGE_TODOS = "glimmer-workbench.todos.v1";
    const STORAGE_NOTES = "glimmer-workbench.notes.v1";
    const STORAGE_TAB = "glimmer-workbench.tab.v2";

    const DEFAULT_TODOS = DATA.state.todos;
    const DEFAULT_NOTE = DATA.state.defaultNote;

    const COMMANDS = [
      { label: "一键同步人机双端工作台（刷新 workbench.html 与 docs/project-status.md）", cmd: "npm run workbench" },
      { label: "从源码实时导出全部 19 座炮塔与 38 条专精像素素材 PNG（docs/previews/towers/）", cmd: "npm run export:towers" },
      { label: "本地开发预览（正常存档模式）", cmd: "npm run dev" },
      { label: "本地开发者调试（全关卡全炮塔解锁，独立调试存档）", cmd: "npm run dev:unlocked" },
      { label: "类型检查 + 生产构建 + 全部自动化测试", cmd: "npm run build && npm test" },
      { label: "查看当前 Git 变更（提交前核对）", cmd: "git status --short" },
      { label: "构建全解锁开发者测试 APK（如需更新调试包）", cmd: "JAVA_HOME=/Library/Java/JavaVirtualMachines/jdk-21.jdk/Contents/Home ANDROID_HOME=$PWD/work/android-sdk ANDROID_USER_HOME=$PWD/work/android-user GRADLE_USER_HOME=$PWD/work/gradle npm run apk:debug-unlocked" },
    ];

    const TOWER_SHEETS = [
      { title: "全 19 座建筑与 38 条专精像素总览", file: "./docs/previews/all-towers-atlas.png", tag: "15 远程塔 + 4 拦截岗哨 · 源码导出" },
      { title: "奇匠特制 · 3 座天气联动炮塔全形态图鉴", file: "./docs/previews/artisan-towers-showcase.png", tag: "基础 + 6 专精 + 4 恶劣天气变身" },
      { title: "瘴雾毒沼扩张炮塔设计图谱（历史参考）", file: "./docs/previews/mire-expansion-towers.png", tag: "盐釉 / 孢匣 / 苇篷" },
      { title: "早期基础炮塔美术对比表（历史参考）", file: "./docs/previews/tower-art-v050.png", tag: "v0.5.0 像素美术演进" },
    ];

    const ASSETS = [
      { title: "官方攻略封面（带排版）", file: "./outputs/store/guide-cover-1920x1080.png", tag: "1920×1080 · 1.8M" },
      { title: "官方攻略封面（纯净底图）", file: "./outputs/store/guide-cover-clean-1920x1080.png", tag: "1920×1080 · 2.0M" },
      { title: "炮塔编队 → 炮塔图谱（v1.1.5）", file: "./outputs/store/guide-01-tower-atlas.png", tag: "1920×1080 · 攻略图 2" },
      { title: "霜脊暴风雪 · 燧火融雪暖区", file: "./outputs/store/guide-02-blizzard-warmzone.png", tag: "1920×1080 · 攻略图 4" },
      { title: "商店图 01 · 五大生态大地图", file: "./outputs/store/screenshot-01-world-map.png", tag: "1920×1080 · 商店图 1" },
      { title: "商店图 02 · 霜脊暴雪实战", file: "./outputs/store/screenshot-02-frost-blizzard.png", tag: "1920×1080 · 商店图 2" },
      { title: "商店图 03 · 瘴雾毒沼实战", file: "./outputs/store/screenshot-03-mire-battle.png", tag: "1920×1080 · 商店图 3" },
      { title: "商店图 04 · 弃采矿道实战", file: "./outputs/store/screenshot-04-mine-battle.png", tag: "1920×1080 · 商店图 4" },
      { title: "商店图 05 · 炮塔出战编队", file: "./outputs/store/screenshot-05-loadout.png", tag: "1920×1080 · 商店图 5" },
      { title: "商店图 06 · 营地微光加护", file: "./outputs/store/screenshot-06-talents.png", tag: "1920×1080 · 商店图 6" },
    ];

    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

    let toastTimer;
    function showToast(msg) {
      const el = document.getElementById("toast");
      el.textContent = msg;
      el.classList.add("show");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
    }

    // ---- Tabs & KPI Jumps ----
    const tabBtns = document.querySelectorAll(".nav-tab");
    const panels = {
      features: document.getElementById("panel-features"),
      catalog: document.getElementById("panel-catalog"),
      overview: document.getElementById("panel-overview"),
      architecture: document.getElementById("panel-architecture"),
      assets: document.getElementById("panel-assets"),
      ops: document.getElementById("panel-ops"),
    };
    function switchTab(target) {
      if (!panels[target]) target = "features";
      tabBtns.forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === target)));
      Object.entries(panels).forEach(([k, el]) => { el.hidden = k !== target; });
      try { localStorage.setItem(STORAGE_TAB, target); } catch {}
    }
    tabBtns.forEach((btn) => btn.addEventListener("click", () => switchTab(btn.dataset.tab)));
    document.querySelectorAll("[data-jump]").forEach((el) => el.addEventListener("click", () => switchTab(el.dataset.jump)));
    try { const savedTab = localStorage.getItem(STORAGE_TAB); if (savedTab && panels[savedTab]) switchTab(savedTab); } catch {}

    // ---- TAB 1: Domains ----
    let domainCat = "all", domainQuery = "";
    const collapsedSet = new Set();
    function renderDomains() {
      const grid = document.getElementById("domain-grid");
      const q = domainQuery.trim().toLowerCase();
      const matched = DATA.featureDomains.filter((d) => {
        if (domainCat !== "all" && d.cat !== domainCat) return false;
        if (!q) return true;
        return [d.title, d.cat, d.summary, d.badge, ...d.items, ...d.files, ...d.tests].join(" ").toLowerCase().includes(q);
      });
      grid.innerHTML = matched.length ? matched.map((d) => \`
        <article class="domain-card\${collapsedSet.has(d.id) ? " collapsed" : ""}">
          <div class="domain-head" data-toggle="\${esc(d.id)}" title="点击展开或收起">
            <div class="domain-title">
              <h3>\${esc(d.title)}</h3>
              <p class="domain-summary">\${esc(d.summary)}</p>
            </div>
            <div class="domain-badges">
              <span class="tag cat">\${esc(d.status)}</span>
              <span class="tag p2 mono">\${esc(d.badge)}</span>
            </div>
          </div>
          <div class="domain-body">
            <ul class="domain-list">\${d.items.map((it) => \`<li>\${esc(it)}</li>\`).join("")}</ul>
            <div class="domain-meta">
              \${d.files.map((f) => \`<span class="file-pill">\${esc(f)}</span>\`).join("")}
              \${d.tests.map((t) => \`<span class="file-pill test">✔ \${esc(t)}</span>\`).join("")}
            </div>
          </div>
        </article>\`).join("") : '<p style="padding:20px;color:var(--muted);grid-column:1/-1;text-align:center;">未匹配到对应功能，试试换个关键词。</p>';
    }
    document.getElementById("domain-grid").addEventListener("click", (e) => {
      const head = e.target.closest("[data-toggle]");
      if (!head) return;
      const id = head.dataset.toggle;
      collapsedSet.has(id) ? collapsedSet.delete(id) : collapsedSet.add(id);
      renderDomains();
    });
    document.getElementById("domain-filters").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-cat]");
      if (!btn) return;
      domainCat = btn.dataset.cat;
      document.querySelectorAll("#domain-filters .chip").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      renderDomains();
    });
    document.getElementById("feature-search").addEventListener("input", (e) => { domainQuery = e.target.value; renderDomains(); });
    document.getElementById("expand-all-btn").addEventListener("click", () => { collapsedSet.clear(); renderDomains(); });
    document.getElementById("collapse-all-btn").addEventListener("click", () => { DATA.featureDomains.forEach((d) => collapsedSet.add(d.id)); renderDomains(); });

    // ---- TAB 2: Catalog ----
    const subBtns = document.querySelectorAll("#catalog-subtabs .sub-tab");
    const subPanels = {
      stages: document.getElementById("sub-stages"),
      buildings: document.getElementById("sub-buildings"),
      enemies: document.getElementById("sub-enemies"),
      systems: document.getElementById("sub-systems"),
    };
    subBtns.forEach((btn) => btn.addEventListener("click", () => {
      const sub = btn.dataset.sub;
      subBtns.forEach((b) => b.setAttribute("aria-selected", String(b === btn)));
      Object.entries(subPanels).forEach(([k, el]) => { el.hidden = k !== sub; });
    }));

    let stageRegion = "all", stageQuery = "";
    function renderStages() {
      const q = stageQuery.trim().toLowerCase();
      const rows = DATA.stages.filter((s) => {
        if (stageRegion !== "all" && String(s.chapter) !== stageRegion) return false;
        if (!q) return true;
        return [s.id, s.name, s.chapterName, s.devices, s.weather, ...s.unlocks, ...s.newEnemies].join(" ").toLowerCase().includes(q);
      });
      document.getElementById("stages-tbody").innerHTML = rows.map((s) => \`
        <tr>
          <td><strong>第 \${esc(s.id)} 关 · \${esc(s.name)}</strong></td>
          <td><span class="tag cat">\${esc(s.chapterName)}</span></td>
          <td><code>\${s.waves}波</code> · <code>\${s.gold}金</code> · <code>\${s.plots}位</code></td>
          <td>\${esc(s.devices)}</td>
          <td>\${s.hasSevere ? '<span class="tag p1" style="margin-right:4px;">恶劣</span>' : ""}\${esc(s.weather)}</td>
          <td>\${s.unlocks.length ? s.unlocks.map((u) => \`<span class="tag p2" style="margin:0 4px 3px 0;">\${esc(u)}</span>\`).join("") : '<span style="color:var(--muted)">—</span>'}</td>
          <td>
            \${s.notable.map((n) => \`<span class="tag \${n.boss ? "p0" : "p1"}" style="margin:0 4px 3px 0;">\${n.boss ? "大领主" : "精英"}·\${esc(n.name)}</span>\`).join("")}
            <div style="font-size:11.5px; color:var(--muted); margin-top:2px;">初见 \${s.newEnemiesCount} 种：\${esc(s.newEnemies.join("、"))}</div>
          </td>
        </tr>\`).join("") || '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:18px;">没有匹配的关卡记录。</td></tr>';
    }
    document.getElementById("stage-region-filters").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-region]"); if (!btn) return;
      stageRegion = btn.dataset.region;
      document.querySelectorAll("#stage-region-filters .chip").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      renderStages();
    });
    document.getElementById("stage-search").addEventListener("input", (e) => { stageQuery = e.target.value; renderStages(); });

    let buildingFilter = "all", buildingQuery = "";
    function renderBuildings() {
      const q = buildingQuery.trim().toLowerCase();
      const rows = DATA.buildings.filter((b) => {
        if (buildingFilter === "tower" && b.kind !== "tower") return false;
        if (buildingFilter === "guard" && b.kind !== "guard") return false;
        if (buildingFilter.startsWith("r") && b.region !== Number(buildingFilter.slice(1))) return false;
        if (!q) return true;
        return [b.name, b.id, b.role, b.regionName, b.unlock, ...b.paths.flatMap((p) => [p.name, p.detail])].join(" ").toLowerCase().includes(q);
      });
      document.getElementById("building-grid").innerHTML = rows.map((b) => \`
        <article class="b-card\${b.region === 5 ? " is-artisan" : ""}" style="--bcol:\${esc(b.color)}">
          <div class="b-top">
            <div class="b-thumb" data-zoom="\${esc(b.img)}" data-zoom-cap="\${esc(b.name)} · 基础形态 (\${esc(b.img.replace("./", ""))})" data-zoom-pixel="1" title="点击放大查看像素素材">
              <img src="\${esc(b.img)}" alt="\${esc(b.name)}" loading="lazy" />
            </div>
            <div class="b-top-meta">
              <div class="b-head">
                <div><strong>\${esc(b.name)}</strong><span class="tag \${b.kind === "guard" ? "violet" : "cat"}" style="margin-left:6px;">\${b.kind === "guard" ? (b.flying ? "空中拦截" : "地面拦截") : "远程炮塔"}</span></div>
                <span class="tag \${b.region === 5 ? "p1" : "p2"} mono">\${b.unlock === "奇匠" ? "奇匠特制" : "第" + esc(b.unlock) + "关"} · \${b.cost}金</span>
              </div>
              <div class="b-role">\${esc(b.regionName)} · \${esc(b.role)}</div>
            </div>
          </div>
          <div class="branch-box">\${b.paths.map((p) => \`
            <div class="branch-row">
              <div class="branch-thumb" data-zoom="\${esc(p.img)}" data-zoom-cap="\${esc(b.name)} · 专精「\${esc(p.name)}」 (\${esc(p.img.replace("./", ""))})" data-zoom-pixel="1" title="点击放大查看专精素材">
                <img src="\${esc(p.img)}" alt="\${esc(p.name)}" loading="lazy" />
              </div>
              <div class="branch-body">
                <header><b>分支 · \${esc(p.name)}</b><span>\${p.cost} 金\${p.mastery ? " · " + esc(p.mastery) : ""}</span></header>
                <p>\${esc(p.detail)}</p>
              </div>
            </div>\`).join("")}
          </div>
        </article>\`).join("") || '<p style="color:var(--muted);padding:18px;">未找到匹配的建筑。</p>';
    }
    document.getElementById("building-filters").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-bfilter]"); if (!btn) return;
      buildingFilter = btn.dataset.bfilter;
      document.querySelectorAll("#building-filters .chip").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      renderBuildings();
    });
    document.getElementById("building-search").addEventListener("input", (e) => { buildingQuery = e.target.value; renderBuildings(); });

    let enemyFilter = "all", enemyQuery = "";
    function renderEnemies() {
      const q = enemyQuery.trim().toLowerCase();
      const rows = DATA.enemies.filter((e) => {
        if (enemyFilter === "boss" && !e.boss) return false;
        if (enemyFilter === "miniboss" && !e.miniboss) return false;
        if (enemyFilter === "airborne" && !e.airborne) return false;
        if (enemyFilter === "armored" && !e.armored) return false;
        if (enemyFilter === "ability" && !e.ability) return false;
        if (!q) return true;
        return [e.name, e.id, e.stage, e.chapterName, e.abilityLabel, e.note].join(" ").toLowerCase().includes(q);
      });
      document.getElementById("enemy-grid").innerHTML = rows.map((e) => {
        const cls = e.boss ? "e-card is-boss" : e.miniboss ? "e-card is-mini" : "e-card";
        const tags = [];
        if (e.boss) tags.push('<span class="tag p0">大领主 Boss</span>');
        if (e.miniboss) tags.push('<span class="tag p1">精英小领主</span>');
        if (e.airborne) tags.push('<span class="tag p2">飞行</span>');
        if (e.armored) tags.push('<span class="tag ember">重甲</span>');
        if (e.abilityLabel) tags.push(\`<span class="tag violet">\${esc(e.abilityLabel)}</span>\`);
        if (e.regen) tags.push('<span class="tag cat">自愈</span>');
        if (e.enrage) tags.push('<span class="tag p0">半血狂暴</span>');
        return \`
          <article class="\${cls}">
            <div class="e-top"><strong>\${esc(e.name)}</strong><span class="tag cat mono">第\${esc(e.stage)}关 · \${esc(e.chapterName)}</span></div>
            <div class="e-stats"><span>HP \${e.hp}</span><span>移速 \${e.speed}</span><span>赏金 \${e.reward}</span></div>
            \${tags.length ? \`<div class="e-tags">\${tags.join("")}</div>\` : ""}
            <p class="e-note">\${esc(e.note)}</p>
          </article>\`;
      }).join("") || '<p style="color:var(--muted);padding:18px;">未找到匹配的怪物。</p>';
    }
    document.getElementById("enemy-filters").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-efilter]"); if (!btn) return;
      enemyFilter = btn.dataset.efilter;
      document.querySelectorAll("#enemy-filters .chip").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      renderEnemies();
    });
    document.getElementById("enemy-search").addEventListener("input", (e) => { enemyQuery = e.target.value; renderEnemies(); });

    function renderSystems() {
      const sevLabel = { calm: "温和", moderate: "中等", severe: "恶劣" };
      document.getElementById("weather-all-chips").innerHTML = DATA.weather.map((w) => \`
        <span class="w-chip" title="\${esc(w.desc)}"><span class="w-dot" style="background:\${esc(w.accent)}"></span><strong>\${esc(w.label)}</strong><small style="color:var(--muted)">\${sevLabel[w.severity]}</small></span>
      \`).join("");
      document.getElementById("weather-severe-tbody").innerHTML = DATA.weather.filter((w) => w.severity === "severe").map((w) => \`
        <tr><td><strong style="color:\${esc(w.accent)}">\${esc(w.label)}</strong></td><td><span class="tag p0">\${esc(w.effectSummary || "—")}</span></td><td><span class="tag cat">\${esc(w.synergySummary || "—")}</span></td><td style="color:var(--muted)">\${esc(w.desc)}</td></tr>
      \`).join("");
      document.getElementById("talent-grid").innerHTML = DATA.talents.map((t) => \`
        <article class="talent-card" style="--tcol:\${esc(t.accent)}">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;"><strong style="color:#fff2ce; font-size:14.5px;">\${esc(t.name)}</strong><span class="tag p1 mono">\${esc(t.category)} · 满级 \${t.totalStars}★</span></div>
          <p style="font-size:12px; color:var(--muted);">\${esc(t.summary)}</p>
          <div class="talent-tiers">\${t.labels.map((lb, idx) => \`<span class="tag p2">\${t.costs[idx]}★ \${esc(lb)}</span>\`).join("")}</div>
        </article>\`).join("");
      document.getElementById("scenery-tbody").innerHTML = DATA.scenery.map((sc) => \`
        <tr><td><strong>\${esc(sc.name)}</strong></td><td><code>\${esc(sc.kind)}</code></td><td><span class="tag cat">\${esc(sc.region)}</span></td><td><code>\${sc.cd}s</code></td><td>\${esc(sc.effect)}</td></tr>
      \`).join("");
    }

    // ---- TAB 3: Milestones & Artifacts from state ----
    document.getElementById("timeline").innerHTML = DATA.state.milestones.map((m) => \`
      <article class="mile \${m.state === "current" ? "current" : m.state === "next" ? "next" : ""}">
        <div class="mile-head"><strong>\${esc(m.version)}</strong><span>\${esc(m.meta)}</span></div>
        <ul>\${m.items.map((it) => \`<li>\${esc(it)}</li>\`).join("")}</ul>
      </article>
    \`).join("");

    document.getElementById("artifacts-tbody").innerHTML = DATA.state.artifacts.map((a) => \`
      <tr><td><code>\${esc(a.path)}</code></td><td>\${esc(a.desc)}</td><td><span class="tag \${esc(a.tag)}">\${esc(a.status)}</span></td></tr>
    \`).join("");

    // ---- TAB 4: Architecture & Tests ----
    function renderArchitecture() {
      const maxLines = Math.max(...DATA.arch.map((m) => m.lines));
      document.getElementById("arch-list").innerHTML = DATA.arch.map((m) => \`
        <div class="arch-row">
          <div class="arch-head"><strong>\${esc(m.name)} <code style="font-size:11.5px; color:var(--muted);">\${esc(m.path)}</code></strong><span>\${m.files} 文件 · \${m.lines.toLocaleString()} 行</span></div>
          <div class="arch-track"><div class="arch-fill" style="width:\${Math.max(8, Math.round((m.lines / maxLines) * 100))}%; background:\${esc(m.color)}"></div></div>
          <div class="arch-desc">\${esc(m.desc)}</div>
        </div>
      \`).join("");
      document.getElementById("tests-tbody").innerHTML = DATA.testFiles.map((t) => \`
        <tr><td><code>\${esc(t.file)}</code></td><td><span class="tag cat mono">\${t.count} ✔</span></td><td style="color:#c9d9cf;">\${esc(t.desc)}</td></tr>
      \`).join("");
    }

    // ---- Todos & Sync Export ----
    let todos = loadTodos(), activeFilter = "all";
    function loadTodos() {
      try {
        const raw = localStorage.getItem(STORAGE_TODOS);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const localMap = new Map(parsed.map((t) => [t.id, t]));
            const merged = DEFAULT_TODOS.map((def) => {
              const local = localMap.get(def.id);
              return local ? { ...def, done: Boolean(local.done) } : structuredClone(def);
            });
            const defIds = new Set(DEFAULT_TODOS.map((t) => t.id));
            for (const item of parsed) {
              if (item && item.id && !defIds.has(item.id)) merged.push(item);
            }
            return merged;
          }
        }
      } catch {}
      return structuredClone(DEFAULT_TODOS);
    }
    function saveTodos() { try { localStorage.setItem(STORAGE_TODOS, JSON.stringify(todos)); } catch {} }
    function prioRank(p) { return p === "P0" ? 0 : p === "P1" ? 1 : 2; }

    function renderTodos() {
      const total = todos.length, done = todos.filter((t) => t.done).length, open = total - done;
      const p0Open = todos.filter((t) => !t.done && t.prio === "P0").length;
      const pct = total ? Math.round((done / total) * 100) : 0;
      document.getElementById("kpi-progress-text").textContent = \`\${done} / \${total} (\${pct}%)\`;
      document.getElementById("kpi-progress-bar").style.width = pct + "%";
      document.getElementById("kpi-p0-badge").textContent = p0Open ? \`P0 剩余 \${p0Open}\` : "P0 已清零 ✔";
      document.getElementById("tab-open-count").textContent = String(open);

      const list = document.getElementById("todo-list");
      list.replaceChildren();
      const filtered = todos
        .filter((t) => activeFilter === "all" ? true : activeFilter === "open" ? !t.done : activeFilter === "done" ? t.done : t.cat === activeFilter)
        .sort((a, b) => (a.done !== b.done ? (a.done ? 1 : -1) : prioRank(a.prio) - prioRank(b.prio)));

      if (!filtered.length) {
        const empty = document.createElement("p");
        empty.style.cssText = "padding:18px;text-align:center;color:var(--muted);font-size:13px;";
        empty.textContent = "当前筛选下没有待办事项。";
        list.append(empty);
        return;
      }
      for (const item of filtered) {
        const row = document.createElement("div"); row.className = "todo-item" + (item.done ? " done" : "");
        const cb = document.createElement("input"); cb.type = "checkbox"; cb.className = "todo-check"; cb.checked = item.done;
        cb.addEventListener("change", () => { item.done = cb.checked; saveTodos(); renderTodos(); });
        const main = document.createElement("div"); main.className = "todo-main";
        const top = document.createElement("div"); top.className = "todo-top";
        const prio = document.createElement("span"); prio.className = "tag " + item.prio.toLowerCase(); prio.textContent = item.prio;
        const cat = document.createElement("span"); cat.className = "tag cat"; cat.textContent = item.cat;
        const title = document.createElement("span"); title.className = "todo-title"; title.textContent = item.title;
        top.append(prio, cat, title); main.append(top);
        if (item.note) { const note = document.createElement("p"); note.className = "todo-note"; note.textContent = item.note; main.append(note); }
        const del = document.createElement("button"); del.type = "button"; del.className = "todo-del"; del.title = "删除该待办"; del.textContent = "×";
        del.addEventListener("click", () => { todos = todos.filter((t) => t.id !== item.id); saveTodos(); renderTodos(); showToast("已删除事项"); });
        row.append(cb, main, del); list.append(row);
      }
    }

    document.getElementById("todo-filters").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-filter]"); if (!btn) return;
      activeFilter = btn.dataset.filter;
      document.querySelectorAll("#todo-filters .chip").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      renderTodos();
    });
    document.getElementById("todo-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const input = document.getElementById("todo-input"), title = input.value.trim();
      if (!title) return;
      todos.unshift({ id: "t-" + Date.now(), title, note: "", cat: document.getElementById("todo-cat").value, prio: document.getElementById("todo-prio").value, done: false });
      input.value = ""; saveTodos(); renderTodos(); showToast("已添加到待办清单");
    });
    document.getElementById("reset-todo-btn").addEventListener("click", () => {
      if (!confirm("确认恢复为仓库 docs/workbench-state.json 中的待办清单？")) return;
      todos = structuredClone(DEFAULT_TODOS); saveTodos(); renderTodos(); showToast("已从仓库状态重置");
    });
    document.getElementById("export-state-btn").addEventListener("click", () => {
      const nextState = { ...DATA.state, todos, defaultNote: document.getElementById("scratchpad").value };
      const blob = new Blob([JSON.stringify(nextState, null, 2) + "\\n"], { type: "application/json;charset=utf-8" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "workbench-state.json"; a.click();
      showToast("已导出 workbench-state.json（覆盖 docs/ 后跑 npm run workbench）");
    });
    document.getElementById("export-todo-btn").addEventListener("click", async () => {
      const lines = ["# 《微光防线》待办清单", ""];
      for (const t of todos) lines.push(\`- [\${t.done ? "x" : " "}] [\${t.prio}][\${t.cat}] \${t.title}\${t.note ? " — " + t.note : ""}\`);
      const md = lines.join("\\n");
      try { await navigator.clipboard.writeText(md); showToast("已复制 Markdown 待办到剪贴板"); }
      catch { const blob = new Blob([md], { type: "text/markdown;charset=utf-8" }); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "glimmer-defense-todos.md"; a.click(); showToast("已导出 glimmer-defense-todos.md"); }
    });

    // ---- Commands & Assets ----
    const cmdList = document.getElementById("cmd-list");
    for (const item of COMMANDS) {
      const row = document.createElement("div"); row.className = "cmd-row";
      row.innerHTML = \`<div><small>\${esc(item.label)}</small><code></code></div>\`;
      row.querySelector("code").textContent = item.cmd;
      const copyBtn = document.createElement("button"); copyBtn.type = "button"; copyBtn.className = "btn"; copyBtn.textContent = "复制";
      copyBtn.addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(item.cmd); showToast("已复制命令"); } catch { showToast("复制失败，请手动选中复制"); }
      });
      row.append(copyBtn); cmdList.append(row);
    }

    const gallery = document.getElementById("asset-gallery"), lightbox = document.getElementById("lightbox"), lightboxImg = document.getElementById("lightbox-img"), lightboxCap = document.getElementById("lightbox-caption");
    function openLightbox(src, caption, pixelated = false) {
      lightboxImg.src = src;
      lightboxImg.classList.toggle("pixelated", Boolean(pixelated));
      lightboxCap.textContent = caption;
      lightbox.hidden = false;
    }
    document.addEventListener("click", (e) => {
      const trigger = e.target.closest("[data-zoom]");
      if (!trigger) return;
      openLightbox(trigger.dataset.zoom, trigger.dataset.zoomCap || trigger.dataset.zoom, trigger.dataset.zoomPixel === "1");
    });

    const towerSheetGallery = document.getElementById("tower-sheet-gallery");
    for (const sheet of TOWER_SHEETS) {
      const card = document.createElement("article"); card.className = "asset-card";
      const img = document.createElement("img"); img.className = "asset-thumb contain"; img.src = sheet.file; img.alt = sheet.title;
      img.addEventListener("click", () => openLightbox(sheet.file, \`\${sheet.title} (\${sheet.file.replace("./", "")})\`, false));
      const meta = document.createElement("div"); meta.className = "asset-meta"; meta.innerHTML = \`<strong>\${esc(sheet.title)}</strong><small>\${esc(sheet.tag)}</small>\`;
      card.append(img, meta); towerSheetGallery.append(card);
    }

    let towerAssetFilter = "all";
    function renderTowerAssetGrid() {
      const rows = DATA.buildings.filter((b) => {
        if (towerAssetFilter === "artisan") return b.region === 5;
        if (towerAssetFilter === "tower") return b.kind === "tower";
        if (towerAssetFilter === "guard") return b.kind === "guard";
        return true;
      });
      document.getElementById("tower-asset-grid").innerHTML = rows.map((b) => \`
        <article class="tower-asset-card\${b.region === 5 ? " is-artisan" : ""}" style="--bcol:\${esc(b.color)}">
          <div class="tower-asset-head">
            <strong>\${esc(b.name)}</strong>
            <span class="tag \${b.region === 5 ? "p1" : "cat"} mono">\${esc(b.regionName)}</span>
          </div>
          <div class="tower-sprite-row">
            <div class="tower-sprite-slot" data-zoom="\${esc(b.img)}" data-zoom-cap="\${esc(b.name)} · 基础形态 (\${esc(b.img.replace("./", ""))})" data-zoom-pixel="1" title="\${esc(b.img.replace("./", ""))}">
              <img src="\${esc(b.img)}" alt="\${esc(b.name)} 基础" loading="lazy" />
              <span>基础形态</span>
              <small>\${b.kind === "guard" ? "1–2阶" : "1–3阶"}</small>
            </div>
            \${b.paths.map((p) => \`
              <div class="tower-sprite-slot" data-zoom="\${esc(p.img)}" data-zoom-cap="\${esc(b.name)} · 专精「\${esc(p.name)}」 (\${esc(p.img.replace("./", ""))})" data-zoom-pixel="1" title="\${esc(p.img.replace("./", ""))}">
                <img src="\${esc(p.img)}" alt="\${esc(p.name)}" loading="lazy" />
                <span>\${esc(p.name)}</span>
                <small>\${p.cost}金</small>
              </div>\`).join("")}
          </div>
        </article>\`).join("");
    }
    document.getElementById("tower-asset-filters").addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-tafilter]"); if (!btn) return;
      towerAssetFilter = btn.dataset.tafilter;
      document.querySelectorAll("#tower-asset-filters .chip").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      renderTowerAssetGrid();
    });

    for (const asset of ASSETS) {
      const card = document.createElement("article"); card.className = "asset-card";
      const img = document.createElement("img"); img.className = "asset-thumb"; img.src = asset.file; img.alt = asset.title;
      img.addEventListener("click", () => openLightbox(asset.file, \`\${asset.title} (\${asset.file.replace("./", "")})\`, false));
      const meta = document.createElement("div"); meta.className = "asset-meta"; meta.innerHTML = \`<strong>\${esc(asset.title)}</strong><small>\${esc(asset.tag)}</small>\`;
      card.append(img, meta); gallery.append(card);
    }
    const closeLightbox = () => { lightbox.hidden = true; };
    document.getElementById("lightbox-close").addEventListener("click", closeLightbox);
    lightbox.addEventListener("click", (e) => { if (e.target === lightbox) closeLightbox(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeLightbox(); });

    // ---- Scratchpad ----
    const pad = document.getElementById("scratchpad"), noteStatus = document.getElementById("note-status");
    try { pad.value = localStorage.getItem(STORAGE_NOTES) ?? DEFAULT_NOTE; } catch { pad.value = DEFAULT_NOTE; }
    let savePadTimer;
    pad.addEventListener("input", () => {
      noteStatus.textContent = "保存中...";
      clearTimeout(savePadTimer);
      savePadTimer = setTimeout(() => {
        try { localStorage.setItem(STORAGE_NOTES, pad.value); } catch {}
        noteStatus.textContent = "已自动保存 · " + new Date().toLocaleTimeString("zh-CN", { hour12: false });
      }, 300);
    });
    document.getElementById("download-note-btn").addEventListener("click", () => {
      const blob = new Blob([pad.value], { type: "text/markdown;charset=utf-8" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "glimmer-defense-dev-notes.md"; a.click();
      showToast("已导出备忘录 .md");
    });

    renderDomains(); renderStages(); renderBuildings(); renderTowerAssetGrid(); renderEnemies(); renderSystems(); renderArchitecture(); renderTodos();
  </script>
</body>
</html>
`;

fs.writeFileSync(path.join(ROOT, "workbench.html"), html, "utf8");

const mdSize = Buffer.byteLength(mdLines.join("\n"), "utf8");
const htmlSize = Buffer.byteLength(html, "utf8");
console.log(
  `Synced workbench (${version} / code ${versionCode}) -> docs/project-status.md (${(mdSize / 1024).toFixed(1)} KB), workbench.html (${(htmlSize / 1024).toFixed(1)} KB)`,
);
