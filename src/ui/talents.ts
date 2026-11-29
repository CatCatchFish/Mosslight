import {
  allTalentsMaxed,
  hasUpgradeableTalent,
  MAX_TALENT_RANKS,
  MAX_TALENT_STARS,
  spentStars,
  TALENTS,
  totalStarsEarned,
} from "../content/talents.ts";
import type { TalentId } from "../content/talents.ts";
import type { GameAudio } from "../platform/audio.ts";
import type { GameAnalytics } from "../platform/analytics.ts";
import type { SaveStore } from "../platform/save.ts";
import { drawCampLanternCrest, drawTalentIcon } from "../render/talent-art.ts";
import { $ } from "./dom.ts";

const ROMAN = ["I", "II", "III"] as const;

export interface TalentsController {
  refresh(): void;
  open(onClose?: () => void): void;
}

export function mountTalents(save: SaveStore, audio: GameAudio, analytics: GameAnalytics): TalentsController {
  const trigger = $("open-talents");
  const dialog = $("talents-dialog") as HTMLDialogElement;
  const grid = $("talents-grid");
  const summary = $("talents-stars");
  const resetButton = $("talents-reset") as HTMLButtonElement;
  const crest = $("talents-crest") as HTMLCanvasElement;
  const availablePill = $("talents-available-pill");
  const rankCount = $("talents-rank-count");
  const progressFill = $("talents-progress-fill");
  const tip = $("talents-tip");

  const maxTotalRanks = MAX_TALENT_RANKS;
  let lastUpgraded: TalentId | null = null;

  function starBudget() {
    const stageStars = totalStarsEarned(save.snapshot.ratings);
    const checkInStars = save.checkInStars();
    const earned = stageStars + checkInStars;
    const spent = spentStars(save.snapshot.talents);
    const available = Math.max(0, earned - spent);
    const maxedAll = allTalentsMaxed(save.snapshot.talents);
    const canUpgrade = hasUpgradeableTalent(save.snapshot.talents, earned);
    return { stageStars, checkInStars, earned, spent, available, maxedAll, canUpgrade };
  }

  function totalLitRanks() {
    let sum = 0;
    for (const spec of TALENTS) sum += save.snapshot.talents[spec.id] ?? 0;
    return sum;
  }

  function updateTrigger() {
    const { earned, available, maxedAll, canUpgrade } = starBudget();
    const badge = $("talents-total");
    if (maxedAll) {
      badge.textContent = "已满";
      trigger.classList.remove("has-unspent");
      trigger.classList.add("is-maxed");
      return;
    }
    trigger.classList.remove("is-maxed");
    badge.textContent = available > 0 ? `★${available}` : earned > 0 ? `★0` : "";
    trigger.classList.toggle("has-unspent", canUpgrade);
  }

  function render() {
    const { stageStars, checkInStars, earned, spent, available, maxedAll } = starBudget();
    const litRanks = totalLitRanks();
    const current = save.snapshot.talents;

    summary.textContent =
      checkInStars > 0
        ? `关卡 ★ ${stageStars} + 签到 ★ ${checkInStars} · 已投入 ★ ${spent}/${MAX_TALENT_STARS}`
        : `累计星辉 ★ ${earned} · 已投入 ★ ${spent}/${MAX_TALENT_STARS}`;
    if (maxedAll) {
      availablePill.textContent = "已全部满级";
      availablePill.classList.remove("empty");
      availablePill.classList.add("maxed-all");
      tip.textContent =
        available > 0
          ? `全部 ${TALENTS.length} 项加护已圆满（盈余 ★ ${available}），不再提示加点，随时可重置。`
          : `全部 ${TALENTS.length} 项加护已圆满，随时可重置。`;
    } else {
      availablePill.textContent = `★ ${available} 可用`;
      availablePill.classList.toggle("empty", available === 0);
      availablePill.classList.remove("maxed-all");
      tip.textContent = `通关与每日签到均可获星辉，满级共需 ★ ${MAX_TALENT_STARS}，随时可免费重置。`;
    }
    rankCount.textContent = `已点亮 ${litRanks} / ${maxTotalRanks} 阶`;
    progressFill.style.width = `${Math.round((litRanks / maxTotalRanks) * 100)}%`;
    drawCampLanternCrest(crest, litRanks, maxTotalRanks);

    resetButton.disabled = spent === 0;
    grid.replaceChildren();

    for (const spec of TALENTS) {
      const rank = current[spec.id] ?? 0;
      const maxed = rank >= spec.costs.length;
      const nextCost = maxed ? 0 : spec.costs[rank];
      const canBuy = !maxed && available >= nextCost;

      const card = document.createElement("div");
      card.className =
        "talent-card" +
        (rank > 0 ? " active" : "") +
        (maxed ? " maxed" : "") +
        (canBuy ? " affordable" : "") +
        (lastUpgraded === spec.id ? " just-upgraded" : "");
      card.style.setProperty("--talent-accent", spec.accent);

      // Top row: pixel-art emblem + title/category/desc
      const top = document.createElement("div");
      top.className = "talent-top";

      const iconWrap = document.createElement("div");
      iconWrap.className = "talent-icon-frame";
      const iconCanvas = document.createElement("canvas");
      iconCanvas.width = 48;
      iconCanvas.height = 48;
      iconCanvas.setAttribute("aria-hidden", "true");
      drawTalentIcon(iconCanvas, spec.id, rank);
      const levelTag = document.createElement("span");
      levelTag.className = "talent-level-tag";
      levelTag.textContent = maxed ? "MAX" : `Lv.${rank}`;
      iconWrap.append(iconCanvas, levelTag);

      const info = document.createElement("div");
      info.className = "talent-info";
      const head = document.createElement("div");
      head.className = "talent-head";
      const title = document.createElement("strong");
      title.textContent = spec.name;
      const cat = document.createElement("span");
      cat.className = "talent-cat";
      cat.textContent = spec.category;
      head.append(title, cat);

      const desc = document.createElement("p");
      desc.className = "talent-desc";
      desc.textContent = spec.summary;
      info.append(head, desc);

      top.append(iconWrap, info);

      // Middle: visual 3-tier progression stepper
      const tiers = document.createElement("div");
      tiers.className = "talent-tiers";
      tiers.setAttribute("aria-label", `${rank}/${spec.costs.length} 级`);
      spec.shortLabels.forEach((label, idx) => {
        const step = document.createElement("div");
        const state = idx < rank ? "lit" : idx === rank ? "next" : "locked";
        step.className = `talent-tier ${state}`;
        step.title = spec.labels[idx];
        const numeral = document.createElement("em");
        numeral.textContent = ROMAN[idx];
        const val = document.createElement("b");
        val.textContent = label;
        step.append(numeral, val);
        tiers.append(step);
      });

      // Bottom: action button
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = maxed ? "dialog-secondary talent-btn maxed" : "action talent-btn";
      btn.disabled = maxed;
      btn.classList.toggle("insufficient", !maxed && !canBuy);
      btn.innerHTML = maxed
        ? `<span class="talent-btn-label">已圆满</span>`
        : `<span class="talent-btn-label">${rank === 0 ? "点亮" : "进阶"}</span><span class="talent-btn-cost">★ ${nextCost}</span>`;
      btn.addEventListener("click", () => {
        if (maxed) return;
        const budget = starBudget();
        if (budget.available < nextCost) {
          audio.playUi("ui-denied");
          return;
        }
        const next: Partial<Record<TalentId, number>> = { ...save.snapshot.talents, [spec.id]: rank + 1 };
        save.setTalents(next);
        analytics.logEvent("talent_upgrade", { talent_id: spec.id, level: rank + 1 });
        lastUpgraded = spec.id;
        audio.playUi("ui-equip");
        updateTrigger();
        render();
      });

      card.append(top, tiers, btn);
      grid.append(card);
    }
    lastUpgraded = null;
  }

  let closeCallback: (() => void) | null = null;
  dialog.addEventListener("close", () => {
    updateTrigger();
    const cb = closeCallback;
    closeCallback = null;
    cb?.();
  });

  function open(onClose?: () => void) {
    closeCallback = onClose ?? null;
    audio.playUi("ui-open");
    render();
    if (!dialog.open) dialog.showModal();
  }

  trigger.addEventListener("click", () => open());

  resetButton.addEventListener("click", () => {
    if (spentStars(save.snapshot.talents) === 0) return;
    save.setTalents({});
    analytics.logEvent("talent_reset");
    lastUpgraded = null;
    audio.playUi("ui-clear");
    updateTrigger();
    render();
  });

  updateTrigger();
  return { refresh: updateTrigger, open };
}
