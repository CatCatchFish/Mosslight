import { CHAPTERS, unlockedTowers } from "../content/campaign.ts";
import { artisanCheckInDay } from "../content/check-in.ts";
import {
  ALL_BUILDINGS,
  ARTISAN_GROUP,
  ARTISAN_META,
  ARTISAN_REGION,
  BUILDING_REGION,
  isArtisanTower,
  TOWERS,
} from "../content/towers.ts";
import { buildingUnlockStage } from "../content/unlock-preview.ts";
import { GUARD_BRANCHES, GUARD_BUILDINGS, isGuardPostId } from "../engine/guards.ts";
import type { BuildingId, Level } from "../engine/types.ts";
import type { GameAnalytics } from "../platform/analytics.ts";
import type { GameAudio } from "../platform/audio.ts";
import {
  isRewardedUnlockReady,
  requestRewardedTrial,
  requestRewardedUnlock,
} from "../platform/rewarded-unlock.ts";
import type { SaveStore } from "../platform/save.ts";
import { guardPostIcon } from "../render/guards.ts";
import { towerIcon } from "../render/tower-art.ts";
import { $ } from "./dom.ts";
import { icon } from "./icons.ts";

export interface TowerAtlasController {
  render(focusBuilding?: BuildingId): void;
  step(delta: -1 | 1): void;
  unlockedCount(): number;
}

export function mountTowerAtlas(
  save: SaveStore,
  audio: GameAudio,
  analytics: GameAnalytics,
  getContext: () => {
    towerStyle?: Level["towerStyle"];
    equipped: readonly BuildingId[];
  },
  onArtisanChanged?: () => void,
  onOpenCheckIn?: () => void,
  onGoDeck?: (focusBuilding: BuildingId) => void,
): TowerAtlasController {
  const regionBar = $("atlas-regions");
  const progress = $("atlas-progress");
  const roster = $("atlas-roster");
  const sheet = $("atlas-sheet");

  let regionFilter: number | "all" = "all";
  let activeId: BuildingId = "arrow";
  let feedbackText = "";
  let feedbackFor: BuildingId | null = null;
  let busyUnlock = false;

  function regionMeta(regionIdx: number) {
    if (regionIdx === ARTISAN_REGION) return ARTISAN_GROUP;
    return CHAPTERS[regionIdx] ?? CHAPTERS[0];
  }

  function orderedList(): BuildingId[] {
    const ordered = [...ALL_BUILDINGS].sort((a, b) => {
      const ra = BUILDING_REGION[a] ?? 0;
      const rb = BUILDING_REGION[b] ?? 0;
      if (ra !== rb) return ra - rb;
      const sa = Number(buildingUnlockStage(a)?.id ?? 99);
      const sb = Number(buildingUnlockStage(b)?.id ?? 99);
      return sa - sb;
    });
    return regionFilter === "all"
      ? ordered
      : ordered.filter((id) => BUILDING_REGION[id] === regionFilter);
  }

  function currentUnlocked(): Set<BuildingId> {
    return new Set<BuildingId>([
      ...unlockedTowers(save.snapshot.ratings),
      ...save.snapshot.unlockedArtisanTowers,
    ]);
  }

  function isTrialArmed(id: BuildingId): boolean {
    return isArtisanTower(id) && save.snapshot.artisanTrialArmed.includes(id);
  }

  function isTrialUsed(id: BuildingId): boolean {
    return isArtisanTower(id) && save.snapshot.artisanTrialUsed.includes(id);
  }

  function renderRegionFilters() {
    regionBar.replaceChildren();
    const items: { id: number | "all"; label: string; color?: string; artisan?: boolean }[] = [
      { id: "all", label: "全部" },
      ...CHAPTERS.map((chapter, index) => ({
        id: index,
        label: chapter.short,
        color: chapter.color,
      })),
      { id: ARTISAN_REGION, label: ARTISAN_GROUP.name, color: ARTISAN_GROUP.color, artisan: true },
    ];
    for (const item of items) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "atlas-filter" + (item.artisan ? " artisan-filter" : "");
      btn.textContent = item.label;
      btn.setAttribute("aria-pressed", String(regionFilter === item.id));
      if (item.color) btn.style.setProperty("--region", item.color);
      btn.addEventListener("click", () => {
        if (regionFilter === item.id) return;
        regionFilter = item.id;
        audio.playUi("ui-tab");
        render();
      });
      regionBar.append(btn);
    }
  }

  function renderSheet(list: readonly BuildingId[], unlocked: ReadonlySet<BuildingId>) {
    const idx = Math.max(0, list.indexOf(activeId));
    const id = list[idx] ?? list[0];
    if (!id) {
      sheet.replaceChildren();
      return;
    }
    activeId = id;
    const isArtisan = isArtisanTower(id);
    const permanentlyUnlocked = unlocked.has(id);
    const trialArmed = isTrialArmed(id);
    const isUnlocked = permanentlyUnlocked || trialArmed;
    const isGuard = isGuardPostId(id);
    const regionIdx = BUILDING_REGION[id] ?? 0;
    const chapter = regionMeta(regionIdx);
    const unlockInfo = buildingUnlockStage(id);
    const { towerStyle, equipped } = getContext();
    const equipIdx = equipped.indexOf(id);

    sheet.className = "atlas-sheet" + (isUnlocked ? " unlocked" : " locked") + (isArtisan ? " artisan" : "");
    sheet.style.setProperty("--region", chapter.color);
    sheet.replaceChildren();

    // Header: icon + title + pager
    const head = document.createElement("div");
    head.className = "atlas-sheet-head";

    const iconFrame = document.createElement("div");
    iconFrame.className = "atlas-sheet-icon";
    const mainCanvas = document.createElement("canvas");
    mainCanvas.width = 56;
    mainCanvas.height = 56;
    mainCanvas.setAttribute("aria-hidden", "true");
    if (isGuard) guardPostIcon(mainCanvas, 1, id, towerStyle);
    else towerIcon(mainCanvas, id, null, towerStyle);
    iconFrame.append(mainCanvas);

    const titleWrap = document.createElement("div");
    titleWrap.className = "atlas-sheet-title";

    const titleRow = document.createElement("div");
    titleRow.className = "atlas-title-row";
    const h3 = document.createElement("h3");
    h3.textContent = isUnlocked || isArtisan
      ? (isGuard ? GUARD_BUILDINGS[id].name : TOWERS[id].name)
      : "未解锁炮塔";
    const regionPill = document.createElement("span");
    regionPill.className = "atlas-region-pill";
    regionPill.textContent = chapter.name;
    titleRow.append(h3, regionPill);

    if (trialArmed && !permanentlyUnlocked) {
      const trialPill = document.createElement("span");
      trialPill.className = "atlas-trial-pill";
      trialPill.textContent = "试玩已激活";
      titleRow.append(trialPill);
    }
    const checkInDay = isArtisan ? artisanCheckInDay(id) : null;
    if (isUnlocked && equipIdx >= 0) {
      const eqPill = document.createElement("span");
      eqPill.className = "atlas-equipped-pill";
      eqPill.textContent = `已编入 #${equipIdx + 1}`;
      titleRow.append(eqPill);
    } else if (!isUnlocked && isArtisan) {
      const lockPill = document.createElement("span");
      lockPill.className = "atlas-lock-pill";
      lockPill.textContent = checkInDay !== null
        ? `签到第 ${checkInDay} 天解锁`
        : isTrialUsed(id)
          ? "待永久解锁"
          : "可免费试玩 1 局";
      titleRow.append(lockPill);
    } else if (!isUnlocked && unlockInfo) {
      const lockPill = document.createElement("span");
      lockPill.className = "atlas-lock-pill";
      lockPill.textContent = `第 ${unlockInfo.id} 关解锁`;
      titleRow.append(lockPill);
    }

    const subtitle = document.createElement("p");
    subtitle.className = "atlas-sheet-sub";
    if (isUnlocked) {
      const role = isGuard ? GUARD_BUILDINGS[id].role : TOWERS[id].role;
      const cost = isGuard ? GUARD_BUILDINGS[id].base.cost : TOWERS[id].tiers[0].cost;
      const kind = isGuard ? "拦截岗哨" : isArtisan ? "奇匠拓展塔" : "远程炮塔";
      subtitle.innerHTML = `${kind} · ${role} · <span class="atlas-cost">${icon("coin")}${cost}</span>`;
    } else if (isArtisan) {
      subtitle.textContent = `奇匠拓展塔 · ${ARTISAN_META[id].tagline}`;
    } else {
      const kind = isGuard ? "拦截岗哨" : "远程炮塔";
      subtitle.textContent = unlockInfo
        ? `${kind} · 抵达第 ${unlockInfo.id} 关「${unlockInfo.name}」后揭示`
        : `${kind} · 推进主线后揭示`;
    }
    titleWrap.append(titleRow, subtitle);

    const pager = document.createElement("div");
    pager.className = "atlas-pager";
    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "atlas-page-btn";
    prevBtn.textContent = "‹";
    prevBtn.setAttribute("aria-label", "上一座炮塔");
    prevBtn.title = "上一座";
    prevBtn.disabled = list.length <= 1;
    prevBtn.addEventListener("click", () => step(-1));

    const pageNum = document.createElement("span");
    pageNum.className = "atlas-page-num";
    pageNum.textContent = `${idx + 1}/${list.length}`;

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "atlas-page-btn";
    nextBtn.textContent = "›";
    nextBtn.setAttribute("aria-label", "下一座炮塔");
    nextBtn.title = "下一座";
    nextBtn.disabled = list.length <= 1;
    nextBtn.addEventListener("click", () => step(1));

    pager.append(prevBtn, pageNum, nextBtn);
    head.append(iconFrame, titleWrap, pager);
    sheet.append(head);

    if (isArtisan) {
      const meta = ARTISAN_META[id];
      const artisanBox = document.createElement("div");
      artisanBox.className = "atlas-artisan-box";

      const desc = document.createElement("p");
      desc.className = "atlas-artisan-desc";
      desc.textContent = meta.highlight;

      const weatherLine = document.createElement("p");
      weatherLine.className = "atlas-artisan-weather";
      weatherLine.textContent = `气候联动：${meta.weatherNote}`;
      artisanBox.append(desc, weatherLine);

      if (!permanentlyUnlocked) {
        const actions = document.createElement("div");
        actions.className = "atlas-artisan-actions";
        const used = isTrialUsed(id);

        if (trialArmed) {
          const equipBtn = document.createElement("button");
          equipBtn.type = "button";
          equipBtn.className = "atlas-trial-btn";
          equipBtn.textContent = onGoDeck ? "去编队上阵（试玩中）" : "试玩已激活 · 可去编队上阵";
          if (onGoDeck) {
            equipBtn.addEventListener("click", () => {
              audio.playUi("ui-confirm");
              onGoDeck(id);
            });
          } else {
            equipBtn.disabled = true;
          }
          actions.append(equipBtn);
        } else {
          if (!used) {
            const freeTrialBtn = document.createElement("button");
            freeTrialBtn.type = "button";
            freeTrialBtn.className = "atlas-trial-btn";
            freeTrialBtn.textContent = "免费试玩 1 局";
            freeTrialBtn.addEventListener("click", () => {
              if (!save.armArtisanTrial(id)) return;
              audio.playUi("ui-confirm");
              feedbackFor = id;
              feedbackText = `已激活「${TOWERS[id].name}」1 局免费试玩！点「去编队上阵」即可编入队列。`;
              onArtisanChanged?.();
              render(id);
            });
            actions.append(freeTrialBtn);
          }

          if (isRewardedUnlockReady("trial") && (checkInDay === null || used)) {
            const adTrialBtn = document.createElement("button");
            adTrialBtn.type = "button";
            adTrialBtn.className = "atlas-ad-trial-btn";
            adTrialBtn.disabled = busyUnlock;
            adTrialBtn.textContent = "看广告试玩 1 局";
            adTrialBtn.addEventListener("click", () => {
              if (busyUnlock) return;
              busyUnlock = true;
              adTrialBtn.disabled = true;
              void requestRewardedTrial(id, analytics.consent, !used)
                .then((res) => {
                  busyUnlock = false;
                  feedbackFor = id;
                  feedbackText = res.message;
                  if (res.granted) {
                    audio.playUi("ui-confirm");
                    save.armArtisanTrial(id, { allowRepeat: true });
                    onArtisanChanged?.();
                  } else {
                    audio.playUi("ui-tab");
                  }
                  render(id);
                })
                .catch(() => {
                  busyUnlock = false;
                  render(id);
                });
            });
            actions.append(adTrialBtn);
          } else if (used) {
            const doneTrialBtn = document.createElement("button");
            doneTrialBtn.type = "button";
            doneTrialBtn.className = "atlas-trial-btn";
            doneTrialBtn.disabled = true;
            doneTrialBtn.textContent = "免费试玩已体验";
            actions.append(doneTrialBtn);
          }
        }

        if (checkInDay !== null && onOpenCheckIn && !isRewardedUnlockReady("unlock")) {
          const unlockBtn = document.createElement("button");
          unlockBtn.type = "button";
          unlockBtn.className = "atlas-unlock-btn";
          unlockBtn.textContent = `前往签到解锁（第 ${checkInDay} 天）`;
          unlockBtn.addEventListener("click", () => {
            audio.playUi("ui-confirm");
            onOpenCheckIn();
          });
          actions.append(unlockBtn);
        } else if (isRewardedUnlockReady("unlock")) {
          const unlockBtn = document.createElement("button");
          unlockBtn.type = "button";
          unlockBtn.className = "atlas-unlock-btn";
          unlockBtn.disabled = busyUnlock;
          unlockBtn.textContent = checkInDay !== null
            ? `激励视频提前解锁（或签到第 ${checkInDay} 天）`
            : "看广告永久解锁";
          unlockBtn.addEventListener("click", () => {
            if (busyUnlock) return;
            busyUnlock = true;
            unlockBtn.disabled = true;
            void requestRewardedUnlock(id, analytics.consent)
              .then((res) => {
                busyUnlock = false;
                feedbackFor = id;
                feedbackText = res.message;
                if (res.granted) {
                  audio.playUi("ui-confirm");
                  save.unlockArtisanTower(id);
                  onArtisanChanged?.();
                } else {
                  audio.playUi("ui-tab");
                }
                render(id);
              })
              .catch(() => {
                busyUnlock = false;
                render(id);
              });
          });
          actions.append(unlockBtn);
        } else if (checkInDay === null) {
          const soonNote = document.createElement("span");
          soonNote.className = "atlas-soon-note";
          soonNote.textContent = "永久解锁方式敬请期待后续版本";
          actions.append(soonNote);
        }

        artisanBox.append(actions);
      }

      if (feedbackFor === id && feedbackText) {
        const note = document.createElement("p");
        note.className = "atlas-artisan-feedback";
        note.textContent = feedbackText;
        artisanBox.append(note);
      }
      sheet.append(artisanBox);
    }

    if (isUnlocked) {
      // Base stats strip
      const stats = document.createElement("div");
      stats.className = "atlas-stats";
      const chips: [string, string][] = isGuard
        ? [
            ["基础生命", String(GUARD_BUILDINGS[id].base.health)],
            ["近战伤害", String(GUARD_BUILDINGS[id].base.damage)],
            ["补员间隔", `${GUARD_BUILDINGS[id].base.respawn}s`],
          ]
        : [
            ["基础伤害", String(TOWERS[id].tiers[0].damage)],
            ["初始射程", `${TOWERS[id].tiers[0].range}格`],
            ["攻击间隔", `${TOWERS[id].tiers[0].interval}s`],
          ];
      for (const [k, v] of chips) {
        const cell = document.createElement("span");
        cell.className = "atlas-stat-chip";
        cell.innerHTML = `<small>${k}</small><b>${v}</b>`;
        stats.append(cell);
      }
      sheet.append(stats);

      // Branches section
      const branchHeading = document.createElement("div");
      branchHeading.className = "atlas-section-label";
      branchHeading.textContent = isGuard ? "岗哨双专精分支" : "四级双专精分支";
      sheet.append(branchHeading);

      const branchGrid = document.createElement("div");
      branchGrid.className = "atlas-branches";
      if (isGuard) {
        const g = GUARD_BUILDINGS[id];
        for (const branchId of g.branches) {
          const spec = GUARD_BRANCHES[branchId];
          const card = document.createElement("article");
          card.className = "atlas-branch-card";
          const iconBox = document.createElement("span");
          iconBox.className = "atlas-branch-icon";
          const bc = document.createElement("canvas");
          bc.width = 48;
          bc.height = 48;
          bc.setAttribute("aria-hidden", "true");
          guardPostIcon(bc, branchId, id, towerStyle);
          iconBox.append(bc);

          const copy = document.createElement("div");
          copy.className = "atlas-branch-copy";
          copy.innerHTML =
            `<div class="atlas-branch-head"><strong>${spec.name}</strong><small>${icon("coin")}${spec.cost}</small></div>` +
            `<p>${spec.detail}</p>` +
            `<span class="atlas-branch-nums">生命 ${spec.health} · 伤害 ${spec.damage} · 补员 ${spec.respawn}s</span>`;
          card.append(iconBox, copy);
          branchGrid.append(card);
        }
      } else {
        const t = TOWERS[id];
        for (const [pathId, spec] of Object.entries(t.paths)) {
          const card = document.createElement("article");
          card.className = "atlas-branch-card";
          const iconBox = document.createElement("span");
          iconBox.className = "atlas-branch-icon";
          const bc = document.createElement("canvas");
          bc.width = 48;
          bc.height = 48;
          bc.setAttribute("aria-hidden", "true");
          towerIcon(bc, id, pathId, towerStyle);
          iconBox.append(bc);

          const copy = document.createElement("div");
          copy.className = "atlas-branch-copy";
          copy.innerHTML =
            `<div class="atlas-branch-head"><strong>${spec.name}</strong><small>${icon("coin")}${spec.cost}</small></div>` +
            `<p>${spec.detail}</p>` +
            `<span class="atlas-branch-nums">伤害 ${spec.damage} · 射程 ${spec.range}格 · ${spec.interval}s</span>`;
          card.append(iconBox, copy);
          branchGrid.append(card);
        }
      }
      sheet.append(branchGrid);
    } else {
      // Locked tower silhouette showcase
      if (!isArtisan) {
        const lockedBox = document.createElement("div");
        lockedBox.className = "atlas-locked-box";
        const stageText = unlockInfo
          ? `推进至第 ${unlockInfo.id} 关「${unlockInfo.name}」即可解锁该建筑。`
          : "继续推进主线关卡即可解锁该建筑。";
        lockedBox.innerHTML =
          `<strong>剪影预览 · 尚未解锁</strong>` +
          `<p>${stageText} 解锁后可编入出战队列，并在此查阅它的全部数值与双专精分支。</p>`;
        sheet.append(lockedBox);
      }

      const branchHeading = document.createElement("div");
      branchHeading.className = "atlas-section-label";
      branchHeading.textContent = isGuard
        ? "岗哨双专精分支 · 待解锁"
        : isArtisan
          ? "四级双专精预览 · 试玩或解锁后查看完整数值"
          : "四级双专精分支 · 待解锁";
      sheet.append(branchHeading);

      const branchGrid = document.createElement("div");
      branchGrid.className = "atlas-branches locked-branches";
      const entries: { draw: (c: HTMLCanvasElement) => void; previewName?: string; previewDetail?: string }[] = isGuard
        ? GUARD_BUILDINGS[id].branches.map((branchId) => ({
            draw: (c) => guardPostIcon(c, branchId, id, towerStyle),
          }))
        : Object.entries(TOWERS[id].paths).map(([pathId, spec]) => ({
            draw: (c) => towerIcon(c, id, pathId, towerStyle),
            previewName: isArtisan ? spec.name : undefined,
            previewDetail: isArtisan ? spec.detail : undefined,
          }));

      entries.forEach((entry, i) => {
        const card = document.createElement("article");
        card.className = "atlas-branch-card locked";
        const iconBox = document.createElement("span");
        iconBox.className = "atlas-branch-icon";
        const bc = document.createElement("canvas");
        bc.width = 48;
        bc.height = 48;
        bc.setAttribute("aria-hidden", "true");
        entry.draw(bc);
        iconBox.append(bc);

        const copy = document.createElement("div");
        copy.className = "atlas-branch-copy";
        copy.innerHTML = entry.previewName
          ? `<div class="atlas-branch-head"><strong>${entry.previewName}</strong></div><p>${entry.previewDetail}</p>`
          : `<div class="atlas-branch-head"><strong>分支 ${i === 0 ? "I" : "II"} · ???</strong></div>` +
            `<p>解锁该炮塔后揭示专精形态与技能效果。</p>`;
        card.append(iconBox, copy);
        branchGrid.append(card);
      });
      sheet.append(branchGrid);
    }
  }

  function render(focusBuilding?: BuildingId) {
    renderRegionFilters();
    const unlocked = currentUnlocked();
    const list = orderedList();
    if (focusBuilding && list.includes(focusBuilding)) {
      activeId = focusBuilding;
    } else if (!list.includes(activeId)) {
      activeId = list[0] ?? "arrow";
    }

    const totalUnlocked = ALL_BUILDINGS.filter((id) => unlocked.has(id)).length;
    progress.textContent = `已解锁 ${totalUnlocked} / ${ALL_BUILDINGS.length}`;

    const { towerStyle, equipped } = getContext();
    roster.replaceChildren();
    for (const id of list) {
      const isArtisan = isArtisanTower(id);
      const trialArmed = isTrialArmed(id);
      const isUnlocked = unlocked.has(id) || trialArmed;
      const isGuard = isGuardPostId(id);
      const chapter = regionMeta(BUILDING_REGION[id] ?? 0);
      const unlockInfo = buildingUnlockStage(id);
      const equipIdx = equipped.indexOf(id);

      const tile = document.createElement("button");
      tile.type = "button";
      tile.role = "option";
      tile.className = "atlas-tile" + (isUnlocked ? " unlocked" : " locked") + (isArtisan ? " artisan" : "");
      tile.dataset.building = id;
      tile.setAttribute("aria-selected", String(id === activeId));
      tile.style.setProperty("--region", chapter.color);

      const iconWrap = document.createElement("span");
      iconWrap.className = "atlas-tile-icon";
      const canvas = document.createElement("canvas");
      canvas.width = 44;
      canvas.height = 44;
      canvas.setAttribute("aria-hidden", "true");
      if (isGuard) guardPostIcon(canvas, 1, id, towerStyle);
      else towerIcon(canvas, id, null, towerStyle);
      iconWrap.append(canvas);

      const info = document.createElement("span");
      info.className = "atlas-tile-info";
      const name = document.createElement("strong");
      name.textContent = isUnlocked || isArtisan
        ? (isGuard ? GUARD_BUILDINGS[id].name : TOWERS[id].name)
        : "未解锁";
      const tileCheckInDay = isArtisan ? artisanCheckInDay(id) : null;
      const sub = document.createElement("small");
      sub.textContent = trialArmed && !unlocked.has(id)
        ? "试玩中"
        : isUnlocked
          ? chapter.short
          : isArtisan
            ? (tileCheckInDay !== null ? `签到第${tileCheckInDay}天` : isTrialUsed(id) ? "敬请期待" : "可试玩")
            : unlockInfo ? `第${unlockInfo.id}关` : chapter.short;
      info.append(name, sub);

      tile.append(iconWrap, info);
      if (isUnlocked && equipIdx >= 0) {
        const badge = document.createElement("span");
        badge.className = "atlas-tile-eq";
        badge.textContent = `#${equipIdx + 1}`;
        tile.append(badge);
      }

      tile.addEventListener("click", () => {
        if (activeId === id) return;
        activeId = id;
        audio.playUi("ui-select");
        for (const child of roster.querySelectorAll<HTMLButtonElement>(".atlas-tile")) {
          child.setAttribute("aria-selected", String(child.dataset.building === activeId));
        }
        renderSheet(list, unlocked);
      });
      roster.append(tile);
    }

    renderSheet(list, unlocked);
    const activeTile = roster.querySelector<HTMLElement>('.atlas-tile[aria-selected="true"]');
    activeTile?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  function step(delta: -1 | 1) {
    const list = orderedList();
    if (list.length <= 1) return;
    const current = Math.max(0, list.indexOf(activeId));
    const next = (current + delta + list.length) % list.length;
    activeId = list[next];
    audio.playUi("ui-select");
    const unlocked = currentUnlocked();
    for (const child of roster.querySelectorAll<HTMLButtonElement>(".atlas-tile")) {
      child.setAttribute("aria-selected", String(child.dataset.building === activeId));
    }
    renderSheet(list, unlocked);
    const activeTile = roster.querySelector<HTMLElement>('.atlas-tile[aria-selected="true"]');
    activeTile?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  return {
    render,
    step,
    unlockedCount: () => {
      const unlocked = currentUnlocked();
      return ALL_BUILDINGS.filter((id) => unlocked.has(id)).length;
    },
  };
}
