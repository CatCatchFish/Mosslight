import type { ArtisanTowerId } from "../engine/types.ts";

export type CheckInIcon =
  | "lantern"
  | "flag"
  | "coin"
  | "pick"
  | "snow"
  | "mire"
  | "sparkle";

export interface CheckInReward {
  readonly day: number;
  readonly title: string;
  readonly stars: number;
  readonly tower?: ArtisanTowerId;
  readonly icon: CheckInIcon;
  readonly accent: string;
  readonly note: string;
}

export interface CheckInState {
  readonly claimedDays: number;
  readonly lastClaimDate: string | null;
  readonly lastClaimAt: number;
}

export type CheckInStatusReason =
  | "ready"
  | "already-claimed"
  | "completed"
  | "clock-rollback";

export interface CheckInStatus {
  readonly canClaim: boolean;
  readonly reason: CheckInStatusReason;
  readonly nextDayIndex: number | null;
  readonly today: string;
}

export const CHECK_IN_REWARDS: readonly CheckInReward[] = [
  {
    day: 1,
    title: "林场灯火",
    stars: 2,
    icon: "lantern",
    accent: "#a4df7e",
    note: "启程微光补给，立即点亮首批营地加护",
  },
  {
    day: 2,
    title: "风标回旋塔",
    stars: 0,
    tower: "wind-vane",
    icon: "flag",
    accent: "#8be4d2",
    note: "永久解锁奇匠炮塔 · 全气候变身回旋双段风刃",
  },
  {
    day: 3,
    title: "河湾商船",
    stars: 3,
    icon: "coin",
    accent: "#f2cf78",
    note: "顺流而来的军饷补给，充盈营地星辉",
  },
  {
    day: 4,
    title: "鸣钟共鸣塔",
    stars: 0,
    tower: "chime-belfry",
    icon: "pick",
    accent: "#f3cb72",
    note: "永久解锁奇匠炮塔 · 节拍鼓舞友塔与第 4 响震退",
  },
  {
    day: 5,
    title: "霜脊暖炉",
    stars: 3,
    icon: "snow",
    accent: "#98d8f5",
    note: "风雪营地留下的星辉火种",
  },
  {
    day: 6,
    title: "泽域斥候",
    stars: 4,
    icon: "mire",
    accent: "#c3df7c",
    note: "迷雾沼泽斥候带回的珍稀星屑匣",
  },
  {
    day: 7,
    title: "星辉满匣",
    stars: 6,
    icon: "sparkle",
    accent: "#ffe38e",
    note: "七日远征压轴星辉大礼，满载加护直面终局领主",
  },
] as const;

export const CHECK_IN_TOTAL_STARS = CHECK_IN_REWARDS.reduce(
  (sum, reward) => sum + reward.stars,
  0,
);

export const CHECK_IN_TOWER_REWARDS: readonly {
  readonly day: number;
  readonly tower: ArtisanTowerId;
}[] = CHECK_IN_REWARDS.flatMap((reward) =>
  reward.tower ? [{ day: reward.day, tower: reward.tower }] : [],
);

export const CHECK_IN_TOTAL_TOWERS = CHECK_IN_TOWER_REWARDS.length;

export function artisanCheckInDay(id: ArtisanTowerId): number | null {
  const match = CHECK_IN_TOWER_REWARDS.find((entry) => entry.tower === id);
  return match ? match.day : null;
}

export const EMPTY_CHECK_IN: CheckInState = {
  claimedDays: 0,
  lastClaimDate: null,
  lastClaimAt: 0,
};

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK_SKEW_TOLERANCE_MS = 60_000;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * Formats a Date into local calendar YYYY-MM-DD (never UTC) so midnight reset
 * matches the player's local day.
 */
export function localDateKey(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

export function sanitizeCheckIn(raw: unknown): CheckInState {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ...EMPTY_CHECK_IN };
  }
  const record = raw as Record<string, unknown>;
  const claimedRaw =
    typeof record.claimedDays === "number" && Number.isFinite(record.claimedDays)
      ? Math.floor(record.claimedDays)
      : 0;
  const claimedDays = Math.max(0, Math.min(CHECK_IN_REWARDS.length, claimedRaw));
  if (claimedDays === 0) return { ...EMPTY_CHECK_IN };
  const lastClaimDate =
    typeof record.lastClaimDate === "string" && DATE_KEY_RE.test(record.lastClaimDate)
      ? record.lastClaimDate
      : null;
  const lastClaimAt =
    typeof record.lastClaimAt === "number" && Number.isFinite(record.lastClaimAt) && record.lastClaimAt > 0
      ? Math.floor(record.lastClaimAt)
      : 0;
  return { claimedDays, lastClaimDate, lastClaimAt };
}

export function checkInStarsEarned(state: CheckInState): number {
  const days = Math.max(0, Math.min(CHECK_IN_REWARDS.length, Math.floor(state.claimedDays)));
  let total = 0;
  for (let i = 0; i < days; i++) total += CHECK_IN_REWARDS[i].stars;
  return total;
}

export function checkInTowersEarned(state: CheckInState): ArtisanTowerId[] {
  const days = Math.max(0, Math.min(CHECK_IN_REWARDS.length, Math.floor(state.claimedDays)));
  const towers: ArtisanTowerId[] = [];
  for (let i = 0; i < days; i++) {
    const tower = CHECK_IN_REWARDS[i].tower;
    if (tower) towers.push(tower);
  }
  return towers;
}

export function isCheckInCompleted(state: CheckInState): boolean {
  return state.claimedDays >= CHECK_IN_REWARDS.length;
}

export function checkInStatus(state: CheckInState, now: Date = new Date()): CheckInStatus {
  const today = localDateKey(now);
  if (isCheckInCompleted(state)) {
    return { canClaim: false, reason: "completed", nextDayIndex: null, today };
  }
  if (state.lastClaimDate === today) {
    return {
      canClaim: false,
      reason: "already-claimed",
      nextDayIndex: state.claimedDays,
      today,
    };
  }
  const nowMs = now.getTime();
  if (
    (state.lastClaimDate !== null && today < state.lastClaimDate) ||
    (state.lastClaimAt > 0 && nowMs + CLOCK_SKEW_TOLERANCE_MS < state.lastClaimAt)
  ) {
    return {
      canClaim: false,
      reason: "clock-rollback",
      nextDayIndex: state.claimedDays,
      today,
    };
  }
  return {
    canClaim: true,
    reason: "ready",
    nextDayIndex: state.claimedDays,
    today,
  };
}

export function claimCheckIn(
  state: CheckInState,
  now: Date = new Date(),
): { readonly nextState: CheckInState; readonly reward: CheckInReward } | null {
  const status = checkInStatus(state, now);
  if (!status.canClaim || status.nextDayIndex === null) return null;
  const reward = CHECK_IN_REWARDS[status.nextDayIndex];
  if (!reward) return null;
  const nextState: CheckInState = {
    claimedDays: state.claimedDays + 1,
    lastClaimDate: status.today,
    lastClaimAt: Math.max(0, Math.floor(now.getTime())),
  };
  return { nextState, reward };
}
