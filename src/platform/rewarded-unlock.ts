import type { ArtisanTowerId } from "../engine/types.ts";
import { DEBUG_UNLOCK_ALL } from "./debug.ts";

export type RewardedAdPlacement = "trial" | "unlock";

export interface RewardedUnlockResult {
  readonly granted: boolean;
  readonly reason: "granted" | "debug" | "sdk-unavailable" | "consent-required" | "cancelled";
  readonly message: string;
}

export interface RewardedUnlockBridge {
  isReady(placement?: RewardedAdPlacement): boolean;
  showRewardedAd(
    towerId: ArtisanTowerId,
    placement?: RewardedAdPlacement,
  ): Promise<boolean>;
}

declare global {
  interface Window {
    __mosslightRewardedBridge?: RewardedUnlockBridge;
  }
}

function activeBridge(): RewardedUnlockBridge | null {
  if (typeof window === "undefined") return null;
  const bridge = window.__mosslightRewardedBridge;
  if (bridge && typeof bridge.isReady === "function" && typeof bridge.showRewardedAd === "function") {
    return bridge;
  }
  return null;
}

/**
 * Reserved rewarded-video contract for artisan towers (1-game ad trial & permanent unlock).
 * Strictly checks privacy consent before touching any external ad SDK bridge.
 * In `debug-unlocks` mode, grants immediately for local testing.
 */
export function isRewardedUnlockReady(placement: RewardedAdPlacement = "unlock"): boolean {
  if (DEBUG_UNLOCK_ALL) return true;
  const bridge = activeBridge();
  return Boolean(bridge && bridge.isReady(placement));
}

export async function requestRewardedTrial(
  towerId: ArtisanTowerId,
  consentAccepted: boolean,
  hasFreeTrialLeft = false,
): Promise<RewardedUnlockResult> {
  if (DEBUG_UNLOCK_ALL) {
    return {
      granted: true,
      reason: "debug",
      message: "调试模式已激活 1 局奇匠炮塔试玩。",
    };
  }
  const bridge = activeBridge();
  if (!bridge || !bridge.isReady("trial")) {
    return {
      granted: false,
      reason: "sdk-unavailable",
      message: hasFreeTrialLeft
        ? "广告试玩服务即将上线，当前可先点击「免费试玩 1 局」抢先体验！"
        : "广告试玩服务即将上线，接入激励视频后即可看广告继续试玩！",
    };
  }
  if (!consentAccepted) {
    return {
      granted: false,
      reason: "consent-required",
      message: "请先在设置页同意隐私政策后再使用看广告试玩。",
    };
  }
  try {
    const granted = await bridge.showRewardedAd(towerId, "trial");
    return granted
      ? { granted: true, reason: "granted", message: "已激活 1 局广告试玩！切回「出战编队」即可编入队列。" }
      : { granted: false, reason: "cancelled", message: "未完成激励视频观看，暂未激活试玩。" };
  } catch {
    return {
      granted: false,
      reason: "sdk-unavailable",
      message: "视频加载失败，请稍后重试。",
    };
  }
}

export async function requestRewardedUnlock(
  towerId: ArtisanTowerId,
  consentAccepted: boolean,
): Promise<RewardedUnlockResult> {
  if (DEBUG_UNLOCK_ALL) {
    return {
      granted: true,
      reason: "debug",
      message: "调试模式已永久解锁该奇匠炮塔。",
    };
  }
  const bridge = activeBridge();
  if (!bridge || !bridge.isReady("unlock")) {
    return {
      granted: false,
      reason: "sdk-unavailable",
      message: "激励视频解锁服务即将开放，可先点击「免费试玩 1 局」立即体验！",
    };
  }
  if (!consentAccepted) {
    return {
      granted: false,
      reason: "consent-required",
      message: "请先在设置页同意隐私政策后再使用激励视频解锁。",
    };
  }
  try {
    const granted = await bridge.showRewardedAd(towerId, "unlock");
    return granted
      ? { granted: true, reason: "granted", message: "解锁成功！已永久加入你的奇匠炮塔库。" }
      : { granted: false, reason: "cancelled", message: "未完成激励视频观看，暂未解锁。" };
  } catch {
    return {
      granted: false,
      reason: "sdk-unavailable",
      message: "视频加载失败，请稍后重试。",
    };
  }
}
