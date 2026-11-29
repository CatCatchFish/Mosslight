import type { GameAudio } from "../platform/audio.ts";
import type { SaveStore } from "../platform/save.ts";
import { $ } from "./dom.ts";
import { icon } from "./icons.ts";

type IconName = Parameters<typeof icon>[0];

interface OnboardingTip {
  readonly label: string;
  readonly detail: string;
}

interface OnboardingSlide {
  readonly badge: string;
  readonly icon: IconName;
  readonly title: string;
  readonly image: string;
  readonly imageAlt: string;
  readonly caption: string;
  readonly summary: string;
  readonly points: readonly OnboardingTip[];
}

export const ONBOARDING_SLIDES: readonly OnboardingSlide[] = [
  {
    badge: "01 / 04 · 基础布防",
    icon: "lantern",
    title: "点「＋」建塔，守住微光核心",
    image: "guide/guide-01-battle.jpg",
    imageAlt: "战斗实机画面：道路旁的加号建塔位、已建防御塔、战场机关与微光核心",
    caption: "实机画面 · 沿路「＋」建塔与战场机关",
    summary: "点击道路旁发光的「＋」空地建塔，自动拦截沿路来袭的怪物。",
    points: [
      { label: "弯道优先", detail: "在拐角建塔覆盖更长路线，搭配减速与群伤更稳健。" },
      { label: "星辉评级", detail: "守住终点微光核心即过关，剩余核心血量越高星级越多。" },
    ],
  },
  {
    badge: "02 / 04 · 专精与天气",
    icon: "hammer",
    title: "四级双专精与动态天气",
    image: "guide/guide-02-tactics.jpg",
    imageAlt: "霜脊暴风雪实机画面：燧火塔暖区融雪、四级双专精升级菜单与拦路守卫",
    caption: "实机画面 · 燧火塔暖区融雪与四级专精",
    summary: "点击已建炮塔可随时升级、择一解锁四级双专精分支或出售返还。",
    points: [
      { label: "派兵破局", detail: "【兔卫岗哨】可派兵拦路，配合滚木、矿车等战场机关扭转战局。" },
      { label: "应对天气", detail: "暴风雪会积雪降速，建造【燧火塔】可形成融雪暖区守护友塔。" },
    ],
  },
  {
    badge: "03 / 04 · 编队与图谱",
    icon: "book",
    title: "自由编队，随时查炮塔图谱",
    image: "guide/guide-03-atlas.jpg",
    imageAlt: "炮塔编队与炮塔图谱实机画面：查看已解锁炮塔属性与四级双分支专精",
    caption: "实机画面 · 5 槽位出战编队与炮塔图谱",
    summary: "随关卡进度不断解锁新炮塔，在大地图【炮塔编队】自选 5 座出战。",
    points: [
      { label: "图谱速览", detail: "切换【炮塔图谱】可随时查看数值、定位与两条四级专精路线。" },
      { label: "针对克制", detail: "遇重甲、飞行或大波怪群时，换上破甲、对空或群伤塔事半功倍。" },
    ],
  },
  {
    badge: "04 / 04 · 营地加护",
    icon: "sparkle",
    title: "点亮星辉天赋，永久强化营地",
    image: "guide/guide-04-talents.jpg",
    imageAlt: "营地微光加护实机画面：消耗通关与签到星辉升级永久天赋并支持随时免费重置",
    caption: "实机画面 · 营地微光加护（可免费重置）",
    summary: "通关与每日离线签到获得的星辉，可在【营地加护】点亮 10 条全局永久强化。",
    points: [
      { label: "全面加成", detail: "覆盖初始金币、击敌赏金、射程攻速、机关冷却、核心耐久与天气抗性。" },
      { label: "提前满级", detail: "配合签到星辉可在中后期提前升满全部加护，且随时免费重置。" },
    ],
  },
];

export interface OnboardingController {
  maybeOpenFirstRun(): boolean;
}

export function mountOnboarding(
  save: SaveStore,
  audio: GameAudio,
  onGuideFirstStage: () => void,
): OnboardingController {
  const dialog = $("onboarding-dialog");
  const mark = $("onboarding-mark");
  const badge = $("onboarding-badge");
  const title = $("onboarding-title");
  const image = $("onboarding-image");
  const caption = $("onboarding-caption");
  const summary = $("onboarding-summary");
  const list = $("onboarding-points");
  const dots = $("onboarding-dots");
  const secondary = $("onboarding-skip");
  const primary = $("onboarding-next");
  const baseUrl = import.meta.env?.BASE_URL ?? "/";

  let step = 0;
  let preloaded = false;
  let notifiedAfterClose = false;
  let touchStartX = 0;
  let touchStartY = 0;

  function resolveAsset(relPath: string) {
    return `${baseUrl}${relPath}`;
  }

  function preloadImages() {
    if (preloaded) return;
    preloaded = true;
    for (const slide of ONBOARDING_SLIDES) {
      const img = new Image();
      img.src = resolveAsset(slide.image);
    }
  }

  function complete() {
    save.markOnboardingDone();
    if (dialog.open) dialog.close();
  }

  function goTo(nextStep: number) {
    const clamped = Math.max(0, Math.min(ONBOARDING_SLIDES.length - 1, nextStep));
    if (clamped === step) return;
    step = clamped;
    audio.playUi("ui-tab");
    render(true);
  }

  function render(animate = false) {
    const slide = ONBOARDING_SLIDES[step];
    const isLast = step === ONBOARDING_SLIDES.length - 1;

    mark.innerHTML = icon(slide.icon);
    badge.textContent = slide.badge;
    title.textContent = slide.title;
    image.src = resolveAsset(slide.image);
    image.alt = slide.imageAlt;
    caption.textContent = slide.caption;
    summary.textContent = slide.summary;
    list.replaceChildren(
      ...slide.points.map((tip) => {
        const li = document.createElement("li");
        const tag = document.createElement("strong");
        tag.className = "onboarding-tip-tag";
        tag.textContent = tip.label;
        const text = document.createElement("span");
        text.textContent = tip.detail;
        li.append(tag, text);
        return li;
      }),
    );

    if (animate) {
      dialog.classList.remove("slide-swap");
      void dialog.offsetWidth;
      dialog.classList.add("slide-swap");
    }

    dots.replaceChildren(
      ...ONBOARDING_SLIDES.map((_, index) => {
        const dot = document.createElement("button");
        dot.type = "button";
        dot.className = "onboarding-dot";
        dot.setAttribute("aria-label", `第 ${index + 1} 页`);
        dot.setAttribute("aria-current", index === step ? "step" : "false");
        dot.addEventListener("click", () => goTo(index));
        return dot;
      }),
    );

    secondary.textContent = step === 0 ? "跳过" : "上一页";
    primary.textContent = isLast ? "准备出发" : "下一步";
  }

  secondary.addEventListener("click", () => {
    if (step > 0) {
      goTo(step - 1);
      return;
    }
    audio.playUi("ui-close");
    complete();
  });

  primary.addEventListener("click", () => {
    const isLast = step === ONBOARDING_SLIDES.length - 1;
    if (!isLast) {
      goTo(step + 1);
      return;
    }
    audio.playUi("ui-confirm");
    complete();
  });

  dialog.addEventListener(
    "touchstart",
    (event) => {
      if (event.touches.length !== 1) return;
      touchStartX = event.touches[0].clientX;
      touchStartY = event.touches[0].clientY;
    },
    { passive: true },
  );

  dialog.addEventListener(
    "touchend",
    (event) => {
      if (!event.changedTouches.length) return;
      const dx = event.changedTouches[0].clientX - touchStartX;
      const dy = event.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) < 42 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      if (dx < 0 && step < ONBOARDING_SLIDES.length - 1) goTo(step + 1);
      else if (dx > 0 && step > 0) goTo(step - 1);
    },
    { passive: true },
  );

  dialog.addEventListener("close", () => {
    save.markOnboardingDone();
    if (notifiedAfterClose) return;
    notifiedAfterClose = true;
    if (!save.snapshot.firstStageGuideDone && Object.keys(save.snapshot.ratings).length === 0) {
      onGuideFirstStage();
    }
  });

  function maybeOpenFirstRun(): boolean {
    if (save.snapshot.onboardingDone || Object.keys(save.snapshot.ratings).length > 0) {
      return false;
    }
    preloadImages();
    step = 0;
    notifiedAfterClose = false;
    render(false);
    if (!dialog.open) dialog.showModal();
    primary.focus({ preventScroll: true });
    return true;
  }

  return { maybeOpenFirstRun };
}
