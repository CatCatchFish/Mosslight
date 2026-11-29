import { CHAPTERS, STAGES } from "./campaign.ts";
import { levelTowerOptions, TOWERS } from "./towers.ts";
import { GUARD_BUILDINGS, isGuardPostId } from "../engine/guards.ts";
import type { BuildingId, Level } from "../engine/types.ts";

export type DeviceKind = NonNullable<Level["devices"]>[number]["kind"];

export interface StageUnlockPreview {
  readonly nextStageId: string;
  readonly nextStageName: string;
  readonly badge: string;
  readonly title: string;
  readonly detail: string;
  readonly building?: BuildingId;
  readonly deviceKind?: DeviceKind;
  readonly tierCap?: number;
  readonly tags: readonly string[];
}

const DEVICE_META: Readonly<Record<DeviceKind, { name: string; detail: string }>> = {
  "log-roll": { name: "滚木机关", detail: "释放原木沿直道碾压并短暂眩晕成群地面敌人" },
  sluice: { name: "河湾水闸", detail: "开闸冲刷浅滩，大幅减缓涉水敌人的推进速度" },
  "rail-cart": { name: "矿车绞盘", detail: "放出矿车沿轨道冲撞地面敌人，可打断重装蓄力" },
  "sun-mirror": { name: "日光镜阵", detail: "聚焦光照标记敌群，短时间内大幅提升受击伤害" },
  "mire-boom": { name: "沉木拦栅", detail: "升起拦栅截停多名地面敌人，为炮塔争取输出窗口" },
  "mire-backwash": { name: "倒潮闸", detail: "释放逆潮击退沿栈道推进的普通地面敌人" },
  "mire-beacon": { name: "引灯信标", detail: "点亮信标引导射程内炮塔集中火力优先集火目标" },
};

function effectiveTowerTier(level: Level): number {
  return level.maxTowerTier ?? 4;
}

const unlockStageByBuilding = new Map<BuildingId, { id: string; name: string; chapter: number }>();
for (const stage of STAGES) {
  if (!stage.level) continue;
  for (const id of levelTowerOptions(stage.level)) {
    if (!unlockStageByBuilding.has(id)) {
      unlockStageByBuilding.set(id, { id: stage.id, name: stage.level.name, chapter: stage.chapter });
    }
  }
}

export function buildingUnlockStage(id: BuildingId) {
  return unlockStageByBuilding.get(id) ?? null;
}

function buildingNameAndRole(id: BuildingId): { name: string; role: string } {
  if (isGuardPostId(id)) {
    const spec = GUARD_BUILDINGS[id];
    return { name: spec.name, role: spec.role };
  }
  const spec = TOWERS[id];
  return { name: spec.name, role: spec.role };
}

/**
 * Computes the most exciting new content that unlocks in the stage immediately
 * following `clearedStageId`, suitable for a compact pixel preview card on first clear.
 */
export function nextStageUnlockPreview(clearedStageId: string): StageUnlockPreview | null {
  const currentIndex = STAGES.findIndex((stage) => stage.id === clearedStageId);
  if (currentIndex < 0) return null;
  const nextStage = STAGES.slice(currentIndex + 1).find((stage) => stage.level);
  if (!nextStage?.level) return null;

  const seenBuildings = new Set<BuildingId>();
  const seenDevices = new Set<DeviceKind>();
  let maxSeenTier = 1;

  for (let i = 0; i <= currentIndex; i++) {
    const lv = STAGES[i].level;
    if (!lv) continue;
    for (const id of levelTowerOptions(lv)) seenBuildings.add(id);
    for (const d of lv.devices ?? []) seenDevices.add(d.kind);
    maxSeenTier = Math.max(maxSeenTier, effectiveTowerTier(lv));
  }

  const nextLevel = nextStage.level;
  const newBuildings = levelTowerOptions(nextLevel).filter((id) => !seenBuildings.has(id));
  const newDevices = [...new Set((nextLevel.devices ?? []).map((d) => d.kind))].filter(
    (kind) => !seenDevices.has(kind),
  );
  const nextTier = effectiveTowerTier(nextLevel);
  const newTierCap = nextTier > maxSeenTier ? nextTier : undefined;
  const newChapter = nextStage.chapter > STAGES[currentIndex].chapter ? CHAPTERS[nextStage.chapter] : undefined;

  if (!newBuildings.length && !newDevices.length && !newTierCap && !newChapter) {
    return null;
  }

  const tags: string[] = [];
  if (newBuildings.length > 1) {
    for (const id of newBuildings.slice(1, 3)) tags.push(buildingNameAndRole(id).name);
  }
  if (newTierCap) {
    tags.push(newTierCap === 4 ? "四级双分支专精" : `开放 ${newTierCap} 级升级`);
  }
  if (newDevices.length) {
    tags.push(DEVICE_META[newDevices[0]].name);
  }
  if (newChapter) {
    tags.push(`新区域 · ${newChapter.name}`);
  }

  // Prioritize showcasing a newly unlocked building with its real pixel sprite
  if (newBuildings.length) {
    const featured = newBuildings[0];
    const info = buildingNameAndRole(featured);
    const extraCount = newBuildings.length - 1;
    const title = extraCount > 0 ? `${info.name} 等 ${newBuildings.length} 座新建筑` : info.name;
    const detail = newTierCap === 4
      ? `${info.role}，并同步解锁全塔四级双分支专精！`
      : isGuardPostId(featured)
        ? `${info.role}，建成后可随时点击调整拦截点。`
        : `${info.role}，可在第 ${nextStage.id} 关「${nextLevel.name}」编队使用。`;
    return {
      nextStageId: nextStage.id,
      nextStageName: nextLevel.name,
      badge: "新建筑解锁",
      title,
      detail,
      building: featured,
      deviceKind: newDevices[0],
      tierCap: newTierCap,
      tags: tags.slice(0, 2),
    };
  }

  if (newDevices.length) {
    const kind = newDevices[0];
    const meta = DEVICE_META[kind];
    const tierNote = newTierCap ? ` · 同步开放 ${newTierCap} 级塔升级` : "";
    return {
      nextStageId: nextStage.id,
      nextStageName: nextLevel.name,
      badge: `下关预告 · 第 ${nextStage.id} 关`,
      title: meta.name + (newTierCap ? ` + ${newTierCap} 级升级` : ""),
      detail: meta.detail + tierNote,
      deviceKind: kind,
      tierCap: newTierCap,
      tags: tags.filter((t) => t !== meta.name).slice(0, 2),
    };
  }

  if (newTierCap) {
    const isSpec = newTierCap === 4;
    return {
      nextStageId: nextStage.id,
      nextStageName: nextLevel.name,
      badge: `下关预告 · 第 ${nextStage.id} 关`,
      title: isSpec ? "四级双分支专精开放" : `开放 ${newTierCap} 级炮塔升级`,
      detail: isSpec
        ? "满级防御塔可二选一进阶为强力专精形态，策略搭配全面升级！"
        : `第 ${nextStage.id} 关「${nextLevel.name}」可将防御塔强化至 ${newTierCap} 级。`,
      tierCap: newTierCap,
      tags: tags.slice(0, 2),
    };
  }

  return {
    nextStageId: nextStage.id,
    nextStageName: nextLevel.name,
    badge: "新区域开启",
    title: `${newChapter!.name} · ${nextLevel.name}`,
    detail: newChapter!.landscape,
    tags: [],
  };
}
