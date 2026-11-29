import { Capacitor, registerPlugin } from "@capacitor/core";

export const REVIEW_PROMPT_STAGES = ["06", "12"] as const;
export type ReviewPromptStageId = (typeof REVIEW_PROMPT_STAGES)[number];

export interface ReviewPromptCopy {
  readonly kicker: string;
  readonly title: string;
  readonly lead: string;
  readonly body: string;
  readonly confirmLabel: string;
  readonly laterLabel: string;
}

export const REVIEW_PROMPT_COPY: Readonly<Record<ReviewPromptStageId, ReviewPromptCopy>> = {
  "06": {
    kicker: "微光守望来信 · 击溃裂谷领主",
    title: "河湾灯火重明，愿留下一句评价吗？",
    lead: "恭喜指挥官击溃裂谷领主，守住了林缘与河湾防线！",
    body: "《微光防线》是一款无广告、无内购的独立单机塔防。花 10 秒在 TapTap 留下一句真实感受，就能让更多策略塔防同好看见这座微光营地——夸奖、建议或卡关吐槽，开发者每条都会认真看。",
    confirmLabel: "去 TapTap 写一句",
    laterLabel: "先继续闯关",
  },
  "12": {
    kicker: "微光守望来信 · 破冰斩落凛冬麋王",
    title: "踏雪破冰至此，聊聊你的防线体验吧",
    lead: "能顶着暴风雪击溃凛冬麋王，指挥官已是身经百战的防线老手！",
    body: "如果这场无广无氪的像素远征曾让你觉得上头，欢迎顺手去 TapTap 留个脚印——你最爱用的配队、喜欢的细节，或想让我们打磨的地方，都会直接影响后续更新。",
    confirmLabel: "去 TapTap 留个脚印",
    laterLabel: "先继续闯关",
  },
};

export function reviewPromptCopyFor(stageId: ReviewPromptStageId): ReviewPromptCopy {
  return REVIEW_PROMPT_COPY[stageId];
}

export interface TapReviewResult {
  opened?: boolean;
  invoked?: boolean;
  tapInstalled?: boolean;
  reason?: string;
  message?: string;
}

export interface TapReviewBridge {
  openReview(): Promise<TapReviewResult>;
}

export function isReviewPromptStage(stageId: string): stageId is ReviewPromptStageId {
  return (REVIEW_PROMPT_STAGES as readonly string[]).includes(stageId);
}

export function sanitizeReviewPrompts(value: unknown): ReviewPromptStageId[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<ReviewPromptStageId>();
  for (const item of value) {
    if (typeof item === "string" && isReviewPromptStage(item)) seen.add(item);
  }
  return [...seen];
}

export class ReviewPromptController {
  readonly supported: boolean;
  private readonly native?: TapReviewBridge;
  private readonly enabled: () => boolean;
  private pendingStage: ReviewPromptStageId | null = null;

  constructor(native?: TapReviewBridge, enabled: () => boolean = () => true) {
    this.native = native;
    this.enabled = enabled;
    this.supported = Boolean(native);
  }

  noteStageCleared(
    stageId: string,
    prompted: readonly string[],
    opened = false,
  ): boolean {
    if (!this.enabled() || opened || !isReviewPromptStage(stageId) || prompted.includes(stageId)) return false;
    this.pendingStage = stageId;
    return true;
  }

  peekPending(prompted: readonly string[], opened = false): ReviewPromptStageId | null {
    if (!this.enabled() || opened || !this.pendingStage || prompted.includes(this.pendingStage)) return null;
    return this.pendingStage;
  }

  consumePending(prompted: readonly string[], opened = false): ReviewPromptStageId | null {
    const stage = this.peekPending(prompted, opened);
    this.pendingStage = null;
    return stage;
  }

  async openReview(): Promise<TapReviewResult> {
    if (!this.enabled()) return { opened: false, reason: "consent" };
    if (!this.native) return { opened: false, reason: "unsupported" };
    try {
      return await this.native.openReview();
    } catch (error) {
      return {
        opened: false,
        reason: "failed",
        message: error instanceof Error ? error.message : undefined,
      };
    }
  }
}

export function createReviewController(enabled: () => boolean = () => true): ReviewPromptController {
  return new ReviewPromptController(
    Capacitor.getPlatform() === "android" && Capacitor.isPluginAvailable("TapReview")
      ? registerPlugin<TapReviewBridge>("TapReview")
      : undefined,
    enabled,
  );
}
