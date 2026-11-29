import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { SAVE_KEY, SaveStore } from "../src/platform/save.ts";
import type { SaveBackend } from "../src/platform/save.ts";
import { ONBOARDING_SLIDES } from "../src/ui/onboarding.ts";

function memoryBackend(data = new Map<string, string>()): SaveBackend {
  return {
    read: async (key) => data.get(key) ?? null,
    write: async (key, value) => {
      data.set(key, value);
    },
  };
}

test("fresh install enables sound effects by default and marks onboarding and first-stage guide as one-time pending", async () => {
  const store = new SaveStore(memoryBackend());
  await store.load();
  assert.equal(store.snapshot.sound, true);
  assert.equal(store.snapshot.music, true);
  assert.equal(store.snapshot.ambience, true);
  assert.equal(store.snapshot.onboardingDone, false);
  assert.equal(store.snapshot.firstStageGuideDone, false);

  store.markOnboardingDone();
  store.markFirstStageGuideDone();
  assert.equal(store.snapshot.onboardingDone, true);
  assert.equal(store.snapshot.firstStageGuideDone, true);
});

test("existing v1 save respects explicit sound=false and skips one-time guides once seen or cleared", async () => {
  const data = new Map<string, string>([
    [SAVE_KEY, JSON.stringify({ version: 1, sound: false, ratings: { "01": 2 } })],
  ]);
  const store = new SaveStore(memoryBackend(data));
  await store.load();
  assert.equal(store.snapshot.sound, false);
  assert.equal(store.snapshot.onboardingDone, true);
  assert.equal(store.snapshot.firstStageGuideDone, true);

  const freshSaveWithoutSoundField = new SaveStore(
    memoryBackend(new Map([[SAVE_KEY, JSON.stringify({ version: 1 })]])),
  );
  await freshSaveWithoutSoundField.load();
  assert.equal(freshSaveWithoutSoundField.snapshot.sound, true);
  assert.equal(freshSaveWithoutSoundField.snapshot.onboardingDone, false);
  assert.equal(freshSaveWithoutSoundField.snapshot.firstStageGuideDone, false);
});

test("onboarding dialog, one-time stage 01 full-screen guide, and cleaned settings are wired without spoiling hidden scenery", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const settingsTs = readFileSync(new URL("../src/ui/settings.ts", import.meta.url), "utf8");
  const campaignTs = readFileSync(new URL("../src/ui/campaign.ts", import.meta.url), "utf8");
  const onboardingTs = readFileSync(new URL("../src/ui/onboarding.ts", import.meta.url), "utf8");
  const battleTs = readFileSync(new URL("../src/ui/battle.ts", import.meta.url), "utf8");
  const sceneCss = readFileSync(new URL("../src/ui/scene.css", import.meta.url), "utf8");

  assert.match(html, /id="onboarding-dialog"/);
  assert.match(html, /id="onboarding-image"/);
  assert.match(html, /id="onboarding-caption"/);
  assert.match(html, /id="first-stage-guide"/);
  assert.match(html, /id="dismiss-first-stage-guide"/);
  assert.match(html, /id="tutorial-banner"/);
  assert.match(html, /id="audio"\s+aria-pressed="true"/);

  // Graphics detail switch and onboarding re-entry are intentionally removed from Settings.
  assert.doesNotMatch(html, /id="art-quality"/);
  assert.doesNotMatch(html, /画面细节/);
  assert.doesNotMatch(html, /id="open-onboarding"/);
  assert.doesNotMatch(settingsTs, /art-quality/);
  assert.doesNotMatch(settingsTs, /open-onboarding/);
  assert.match(settingsTs, /setArtQuality\("high"\)/);

  // Post-onboarding Stage 01 guidance is one-time and covers the full map + side panel.
  assert.match(onboardingTs, /onGuideFirstStage\(\)/);
  assert.match(campaignTs, /guideFirstStage\(\)/);
  assert.match(campaignTs, /markFirstStageGuideDone\(\)/);
  assert.match(campaignTs, /guide-first-stage/);
  assert.match(campaignTs, /guide-first-cta/);
  assert.match(sceneCss, /\.campaign\.first-stage-guide \.map-space::after/);
  assert.match(sceneCss, /\.campaign\.first-stage-guide \.map-info::after/);
  assert.match(sceneCss, /\.route-node\.guide-first-stage/);
  assert.match(sceneCss, /\.start-level\.guide-first-cta/);

  // Stage 01 top tutorial toast auto-hides after a few seconds without a countdown bar, re-appears on step changes, and disables once cleared.
  assert.match(battleTs, /level\.tutorial && save\.snapshot\.ratings\[level\.id\]/);
  assert.match(battleTs, /showTutorialBanner\(/);
  assert.match(battleTs, /hideTutorialBanner\(/);
  assert.doesNotMatch(html, /tutorial-banner-timer/);
  assert.doesNotMatch(sceneCss, /tutorial-toast-bar/);

  assert.equal(ONBOARDING_SLIDES.length, 4);
  for (const slide of ONBOARDING_SLIDES) {
    assert.equal(
      existsSync(new URL(`../public/${slide.image}`, import.meta.url)),
      true,
      `missing onboarding screenshot public/${slide.image}`,
    );
  }
  const copy = ONBOARDING_SLIDES.map(
    (s) =>
      `${s.badge} ${s.title} ${s.caption} ${s.summary} ${s.points.map((p) => `${p.label} ${p.detail}`).join(" ")}`,
  ).join("\n");
  assert.doesNotMatch(copy, /炽炉塔/);
  assert.doesNotMatch(copy, /隐藏景物|彩蛋|树屋|风车|鸟屋/);
});
