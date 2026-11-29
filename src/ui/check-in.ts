import {
  CHECK_IN_REWARDS,
  CHECK_IN_TOTAL_STARS,
  CHECK_IN_TOTAL_TOWERS,
  checkInStarsEarned,
  checkInStatus,
  checkInTowersEarned,
} from "../content/check-in.ts";
import { allTalentsMaxed, hasUpgradeableTalent } from "../content/talents.ts";
import { TOWERS } from "../content/towers.ts";
import type { ArtisanTowerId, BuildingId } from "../engine/types.ts";
import type { GameAudio } from "../platform/audio.ts";
import type { SaveStore } from "../platform/save.ts";
import { towerIcon } from "../render/tower-art.ts";
import { $ } from "./dom.ts";
import { icon } from "./icons.ts";
import type { TalentsController } from "./talents.ts";

export interface CheckInController {
  refresh(): void;
  open(): void;
  maybeAutoOpen(): boolean;
}

export interface CheckInHooks {
  readonly refreshLoadout?: () => void;
  readonly openLoadout?: (focusBuilding?: BuildingId) => void;
}

export function mountCheckIn(
  save: SaveStore,
  audio: GameAudio,
  talents: TalentsController,
  hooks: CheckInHooks = {},
): CheckInController {
  const trigger = $("open-check-in");
  const triggerBadge = $("check-in-badge");
  const dialog = $("check-in-dialog") as HTMLDialogElement;
  const grid = $("check-in-grid");
  const subtitle = $("check-in-subtitle");
  const earnedPill = $("check-in-earned-pill");
  const progressText = $("check-in-progress-text");
  const progressFill = $("check-in-progress-fill");
  const statusEl = $("check-in-status");
  const claimBtn = $("check-in-claim") as HTMLButtonElement;
  const goLoadoutBtn = $("check-in-go-loadout") as HTMLButtonElement;
  const goTalentsBtn = $("check-in-go-talents") as HTMLButtonElement;

  let justClaimedDay: number | null = null;
  let lastClaimedTower: ArtisanTowerId | null = null;
  let lastNotice = "";
  let autoPrompted = false;

  function firstUnseenArtisanTower(): ArtisanTowerId | null {
    const seen = new Set<BuildingId>(save.snapshot.seenTowers);
    for (const id of save.snapshot.unlockedArtisanTowers) {
      if (!seen.has(id)) return id;
    }
    return null;
  }

  function updateTrigger() {
    const state = save.snapshot.checkIn;
    const status = checkInStatus(state);
    const total = CHECK_IN_REWARDS.length;
    trigger.classList.toggle("can-claim", status.canClaim);
    trigger.classList.toggle("is-completed", status.reason === "completed");
    if (status.canClaim && status.nextDayIndex !== null) {
      const next = CHECK_IN_REWARDS[status.nextDayIndex];
      if (next.tower) {
        const towerName = TOWERS[next.tower].name;
        triggerBadge.textContent = "领奇匠塔";
        trigger.setAttribute("aria-label", `营地签到，今日可领第 ${next.day} 天奇匠炮塔「${towerName}」`);
      } else {
        triggerBadge.textContent = `+★${next.stars}`;
        trigger.setAttribute("aria-label", `营地签到，今日可领第 ${next.day} 天补给 ★${next.stars}`);
      }
    } else if (status.reason === "completed") {
      triggerBadge.textContent = "已圆满";
      trigger.setAttribute("aria-label", "营地签到，七日补给已全部领完");
    } else {
      triggerBadge.textContent = `${state.claimedDays}/${total}`;
      trigger.setAttribute("aria-label", `营地签到，已签 ${state.claimedDays} / ${total} 天`);
    }
  }

  function render() {
    const state = save.snapshot.checkIn;
    const status = checkInStatus(state);
    const totalDays = CHECK_IN_REWARDS.length;
    const earnedStars = checkInStarsEarned(state);
    const earnedTowers = checkInTowersEarned(state).length;
    const totalStars = save.totalStars();
    const canUpgradeTalent = hasUpgradeableTalent(save.snapshot.talents, totalStars);
    const talentsMaxed = allTalentsMaxed(save.snapshot.talents);
    const unseenArtisan = firstUnseenArtisanTower();

    subtitle.textContent = `离线累计签到 · 断签不清零 · 赠 ${CHECK_IN_TOTAL_TOWERS} 座奇匠炮塔 + ★ ${CHECK_IN_TOTAL_STARS} 星辉`;
    earnedPill.textContent = `已领 ${earnedTowers}/${CHECK_IN_TOTAL_TOWERS} 奇匠塔 · ★ ${earnedStars}/${CHECK_IN_TOTAL_STARS}`;
    earnedPill.classList.toggle("completed", status.reason === "completed");
    progressText.textContent = `已签 ${state.claimedDays} / ${totalDays} 天`;
    progressFill.style.width = `${Math.round((state.claimedDays / totalDays) * 100)}%`;

    grid.replaceChildren();
    CHECK_IN_REWARDS.forEach((reward, index) => {
      const claimed = index < state.claimedDays;
      const isToday = status.canClaim && status.nextDayIndex === index;
      const isNextWaiting = !status.canClaim && status.nextDayIndex === index;
      const isFinale = index === totalDays - 1;
      const isTower = Boolean(reward.tower);

      const card = document.createElement(isToday ? "button" : "div");
      if (card instanceof HTMLButtonElement) card.type = "button";
      card.className =
        "check-in-card" +
        (isTower ? " tower-reward" : "") +
        (claimed ? " claimed" : "") +
        (isToday ? " today" : "") +
        (isNextWaiting ? " next-waiting" : "") +
        (isFinale ? " finale" : "") +
        (justClaimedDay === reward.day ? " just-claimed" : "");
      card.style.setProperty("--checkin-accent", reward.accent);

      const head = document.createElement("div");
      head.className = "check-in-card-head";
      const dayLabel = document.createElement("span");
      dayLabel.className = "check-in-day";
      dayLabel.textContent = `第 ${reward.day} 天`;
      const stateBadge = document.createElement("span");
      stateBadge.className = "check-in-state";
      stateBadge.textContent = claimed
        ? "已领 ✓"
        : isToday
          ? "可领取"
          : isNextWaiting && status.reason === "already-claimed"
            ? "明日"
            : isTower
              ? "奇匠塔"
              : "待解锁";
      head.append(dayLabel, stateBadge);

      const body = document.createElement("div");
      body.className = "check-in-card-body";

      if (reward.tower) {
        const spec = TOWERS[reward.tower];
        const frame = document.createElement("span");
        frame.className = "check-in-tower-frame";
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = isFinale ? 52 : 44;
        canvas.setAttribute("aria-hidden", "true");
        towerIcon(canvas, reward.tower);
        frame.append(canvas);

        const info = document.createElement("div");
        info.className = "check-in-tower-info";
        const tag = document.createElement("span");
        tag.className = "check-in-tower-tag";
        tag.textContent = isFinale ? "压轴奇匠塔 · 永久解锁" : "奇匠特制 · 永久解锁";
        const name = document.createElement("strong");
        name.className = "check-in-tower-name";
        name.textContent = spec.name;
        info.append(tag, name);
        body.append(frame, info);

        const title = document.createElement("span");
        title.className = "check-in-title";
        title.textContent = spec.role;
        card.append(head, body, title);
        if (isFinale) {
          const note = document.createElement("small");
          note.className = "check-in-note";
          note.textContent = reward.note;
          card.append(note);
        }
      } else {
        const emblem = document.createElement("span");
        emblem.className = "check-in-icon";
        emblem.setAttribute("aria-hidden", "true");
        emblem.innerHTML = icon(reward.icon);
        const stars = document.createElement("strong");
        stars.className = "check-in-stars";
        stars.textContent = `★ +${reward.stars}`;
        body.append(emblem, stars);

        const title = document.createElement("span");
        title.className = "check-in-title";
        title.textContent = reward.title;
        card.append(head, body, title);
        if (isFinale) {
          const note = document.createElement("small");
          note.className = "check-in-note";
          note.textContent = reward.note;
          card.append(note);
        }
      }

      if (isToday) {
        card.addEventListener("click", () => handleClaim());
      }
      grid.append(card);
    });

    if (status.canClaim && status.nextDayIndex !== null) {
      const next = CHECK_IN_REWARDS[status.nextDayIndex];
      claimBtn.disabled = false;
      if (next.tower) {
        const towerName = TOWERS[next.tower].name;
        claimBtn.textContent = `今日签到 · 领${towerName}`;
        statusEl.textContent = lastNotice || `第 ${next.day} 天奇匠大奖「${towerName}」：${next.note}`;
      } else {
        claimBtn.textContent = `今日签到  ★ +${next.stars}`;
        statusEl.textContent = lastNotice || `${next.title}：${next.note}`;
      }
    } else if (status.reason === "completed") {
      claimBtn.disabled = true;
      claimBtn.textContent = "七日签到已圆满";
      statusEl.textContent =
        lastNotice ||
        (talentsMaxed
          ? `七日远征奖励已全部领完（${CHECK_IN_TOTAL_TOWERS} 座奇匠塔 + ★${CHECK_IN_TOTAL_STARS}），营地加护已全部满级。`
          : `七日远征奖励已全部领完（${CHECK_IN_TOTAL_TOWERS} 座奇匠塔 + ★${CHECK_IN_TOTAL_STARS}），可在编队与营地加护中自由搭配。`);
    } else if (status.reason === "clock-rollback") {
      claimBtn.disabled = true;
      claimBtn.textContent = "等待时间校准";
      statusEl.textContent = "检测到设备时间早于上次签到日期，恢复正确时间后即可继续签到。";
    } else {
      claimBtn.disabled = true;
      claimBtn.textContent = "今日已签到";
      const next = status.nextDayIndex !== null ? CHECK_IN_REWARDS[status.nextDayIndex] : null;
      statusEl.textContent =
        lastNotice ||
        (next
          ? next.tower
            ? `今日补给已收入营地，明天再来即可永久解锁第 ${next.day} 天奇匠炮塔「${TOWERS[next.tower].name}」！`
            : `今日补给已收入营地，明天再来即可领取第 ${next.day} 天「${next.title}」（★+${next.stars}）。`
          : "今日补给已收入营地。");
    }

    const showLoadoutCta = Boolean(
      hooks.openLoadout &&
      (lastClaimedTower !== null || (!canUpgradeTalent && unseenArtisan !== null)),
    );
    const showTalentsCta = canUpgradeTalent && !showLoadoutCta;
    goLoadoutBtn.hidden = !showLoadoutCta;
    goTalentsBtn.hidden = !showTalentsCta;
    justClaimedDay = null;
  }

  function handleClaim() {
    const statusBefore = checkInStatus(save.snapshot.checkIn);
    const pendingReward =
      statusBefore.canClaim && statusBefore.nextDayIndex !== null
        ? CHECK_IN_REWARDS[statusBefore.nextDayIndex]
        : null;
    const alreadyOwned = Boolean(
      pendingReward?.tower && save.snapshot.unlockedArtisanTowers.includes(pendingReward.tower),
    );
    const reward = save.claimDailyCheckIn();
    if (!reward) {
      audio.playUi("ui-denied");
      render();
      updateTrigger();
      return;
    }
    justClaimedDay = reward.day;
    if (reward.tower) {
      lastClaimedTower = reward.tower;
      const towerName = TOWERS[reward.tower].name;
      lastNotice = alreadyOwned
        ? `签到成功！奇匠炮塔「${towerName}」已在你的炮塔库中，可随时编入出战队列。`
        : `签到成功！永久解锁奇匠炮塔「${towerName}」，点「前往编队」即可编入队列上阵！`;
    } else {
      lastClaimedTower = null;
      const totalStars = save.totalStars();
      const canUpgradeTalent = hasUpgradeableTalent(save.snapshot.talents, totalStars);
      const talentsMaxed = allTalentsMaxed(save.snapshot.talents);
      lastNotice = talentsMaxed
        ? `签到成功！获得 ★+${reward.stars} 星辉（营地加护已全部满级，已存入星匣）。`
        : canUpgradeTalent
          ? `签到成功！获得 ★+${reward.stars} 星辉，现在就能前往营地加护升级！`
          : `签到成功！获得 ★+${reward.stars} 星辉，已计入营地星辉总额。`;
    }
    audio.playUi("ui-equip");
    talents.refresh();
    hooks.refreshLoadout?.();
    updateTrigger();
    render();
  }

  function open() {
    lastNotice = "";
    lastClaimedTower = null;
    audio.playUi("ui-open");
    render();
    if (!dialog.open) dialog.showModal();
  }

  function maybeAutoOpen(): boolean {
    if (autoPrompted) return false;
    // Let brand-new players finish onboarding and Stage 01 first before auto-popping;
    // returning/old players (onboardingDone or any cleared stage) enter Day 1 immediately.
    const isOldOrReturning =
      save.snapshot.onboardingDone || Object.keys(save.snapshot.ratings).length > 0;
    if (!isOldOrReturning) return false;
    if (document.querySelector("dialog[open]")) return false;
    const status = checkInStatus(save.snapshot.checkIn);
    if (!status.canClaim) return false;
    autoPrompted = true;
    lastNotice = "";
    lastClaimedTower = null;
    render();
    if (!dialog.open) dialog.showModal();
    return true;
  }

  trigger.addEventListener("click", () => open());
  claimBtn.addEventListener("click", () => handleClaim());
  goLoadoutBtn.addEventListener("click", () => {
    const focus = lastClaimedTower ?? firstUnseenArtisanTower() ?? undefined;
    if (dialog.open) dialog.close();
    hooks.openLoadout?.(focus);
  });
  goTalentsBtn.addEventListener("click", () => {
    if (dialog.open) dialog.close();
    talents.open();
  });
  dialog.addEventListener("close", () => {
    updateTrigger();
    hooks.refreshLoadout?.();
  });

  updateTrigger();
  return {
    refresh() {
      updateTrigger();
      if (dialog.open) render();
    },
    open,
    maybeAutoOpen,
  };
}
