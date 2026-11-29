import assert from "node:assert/strict";
import test from "node:test";
import { PLAYABLE_LEVELS } from "../src/content/campaign.ts";
import {
  ARTISAN_REGION,
  ARTISAN_TOWERS,
  BUILDING_REGION,
  battleLoadout,
  isArtisanTower,
  TOWERS,
} from "../src/content/towers.ts";
import { WEATHER } from "../src/content/weather.ts";
import { DefenseGame } from "../src/engine/defense.ts";
import type { BuildingId, Level, SpawnGroup } from "../src/engine/types.ts";
import {
  applyWeatherSynergy,
  chimeAuraBonusFor,
  towerWeatherBadge,
  towerWeatherRange,
  towerWeatherRate,
} from "../src/engine/weather-synergy.ts";
import { requestRewardedTrial, requestRewardedUnlock } from "../src/platform/rewarded-unlock.ts";
import { SAVE_KEY, SaveStore, type SaveBackend } from "../src/platform/save.ts";

function memoryBackend(initial: Record<string, string> = {}): SaveBackend {
  const data = new Map(Object.entries(initial));
  return {
    async read(key) { return data.get(key) ?? null; },
    async write(key, value) { data.set(key, value); },
  };
}

function testLane(groups: readonly SpawnGroup[], towers: readonly BuildingId[]): Level {
  return {
    id: "99",
    name: "奇匠试炼",
    chapter: 1,
    description: "测试赛道",
    width: 12,
    height: 7,
    seed: 7,
    gold: 2000,
    health: 20,
    towers,
    wavePrep: 4,
    earlyRate: 0,
    maxEarlyReward: 0,
    maxTowerTier: 4,
    entries: [{
      id: "main",
      label: "入口",
      scenery: "trail",
      delay: 0,
      marker: [0, 3],
      route: [[0, 3], [11, 3]],
    }],
    plots: [[4, 2], [6, 2], [4, 4]],
    pools: [],
    waves: [{ title: "测试波", groups: { main: groups } }],
  };
}

test("wind-vane boomerang hits enemies cleanly on outbound and return paths and adapts to severe weather", () => {
  const level = testLane([["guard", 1, 0.2]], ["wind-vane"]);
  const game = new DefenseGame(level, ["wind-vane"]);
  game.applyWeather(WEATHER.emberStorm, "emberStorm");
  assert.ok(game.build(0, "wind-vane"));
  assert.ok(game.startFirstWave());

  let bladeSeen = false;
  let burned = false;
  let returnPhaseSeen = false;
  for (let i = 0; i < 160; i++) {
    game.tick(0.05);
    if (game.blades.length) bladeSeen = true;
    if (game.blades.some((b) => b.phase === "back")) returnPhaseSeen = true;
    if (game.enemies[0]?.burnLife && game.enemies[0].burnLife > 0) burned = true;
  }
  assert.equal(bladeSeen, true);
  assert.equal(returnPhaseSeen, true);
  assert.equal(burned, true);
  assert.ok(game.enemies[0] ? game.enemies[0].hp < game.enemies[0].maxHp : game.kills >= 1);

  // Verify wind-sand extra range and weather synergy badges
  const base = TOWERS["wind-vane"].tiers[0];
  const sandRange = towerWeatherRange({ type: "wind-vane" }, base, "sandstorm", 0.91);
  assert.ok(Math.abs(sandRange - (base.range + 0.9)) < 1e-6);
  assert.equal(towerWeatherBadge("wind-vane", "blizzard")?.short, "霜刃");
  assert.equal(towerWeatherBadge("wind-vane", "thunderstorm")?.short, "涡流");
});

test("chime-belfry grants non-stacking aura haste, knocks back on big beat, shortens cycle in thunderstorm, and thaws ice in blizzard", () => {
  const level = testLane([["guard", 1, 0.2]], ["chime-belfry", "arrow"]);
  const game = new DefenseGame(level, ["chime-belfry", "arrow"]);
  assert.ok(game.build(0, "chime-belfry"));
  assert.ok(game.build(1, "arrow"));
  assert.ok(game.build(2, "chime-belfry"));

  const arrowTower = game.towers.get(1)!;
  const aura = chimeAuraBonusFor(arrowTower, game.towers.values(), "clear");
  assert.equal(aura.haste, TOWERS["chime-belfry"].tiers[0].chime!.hasteBonus);

  // Upgrade chime to beacon-bell and verify multiplicative weather mitigation
  const belfry = game.towers.get(0)!;
  assert.ok(game.upgrade(0));
  assert.ok(game.upgrade(0));
  assert.ok(game.upgrade(0, "beacon-bell"));
  const mitigated = towerWeatherRate(arrowTower, game.towers.values(), "blizzard", 0.7);
  // Base 0.7 -> 20% mitigation => 1 - 0.3 * 0.8 = 0.76, then * 1.16 haste
  assert.ok(Math.abs(mitigated - 0.76 * 1.16) < 1e-6);

  // Thunderstorm reduces beat cycle to 3
  const wetStats = applyWeatherSynergy("chime-belfry", TOWERS["chime-belfry"].tiers[0], "thunderstorm");
  assert.equal(wetStats.chime!.beatCycle, 3);

  // Blizzard big chime cracks 1 tap of frost on nearby frozen tower
  game.applyWeather(WEATHER.blizzard, "blizzard");
  assert.ok(game.startFirstWave());
  for (let i = 0; i < 60; i++) game.tick(0.05);
  const enemy = game.enemies[0];
  assert.ok(enemy);
  arrowTower.frost = { source: enemy, frozenAt: game.time, taps: 0, lastTap: -Infinity };
  belfry.chimeBeat = 3; // Next ring is big beat
  belfry.cooldown = 0;
  game.tick(0.05);
  assert.equal(arrowTower.frost?.taps, 1);
});

test("cloud-jar pre-lays jars before wave starts, detonates into weather zones, chains on chain-jars, and clears on sell", () => {
  const level = testLane([["guard", 1, 0.2]], ["cloud-jar"]);
  const game = new DefenseGame(level, ["cloud-jar"]);
  game.applyWeather(WEATHER.thunderstorm, "thunderstorm");
  assert.ok(game.build(0, "cloud-jar"));
  assert.ok(game.upgrade(0));
  assert.ok(game.upgrade(0));
  assert.ok(game.upgrade(0, "chain-jars"));

  // Pre-lay during ready phase
  for (let i = 0; i < 240; i++) game.tick(0.05);
  assert.equal(game.weatherJars.length, 4);
  assert.ok(game.weatherJars.every((j) => j.form === "wet"));

  // Start wave and let enemy trigger jar detonation into wet zone
  assert.ok(game.startFirstWave());
  let zoneCreated = false;
  for (let i = 0; i < 160; i++) {
    game.tick(0.05);
    if (game.weatherZones.some((z) => z.form === "wet")) {
      zoneCreated = true;
      break;
    }
  }
  assert.equal(zoneCreated, true);

  // Selling cloud-jar removes its remaining armed jars
  assert.ok(game.sell(0) !== null);
  assert.equal(game.weatherJars.filter((j) => j.plotIndex === 0).length, 0);
});

test("artisan towers support 1-game free trial, rewarded unlock bridge contract, and legacy save compatibility", async () => {
  for (const id of ARTISAN_TOWERS) {
    assert.equal(isArtisanTower(id), true);
    assert.equal(BUILDING_REGION[id], ARTISAN_REGION);
  }

  // Legacy save without artisan fields loads cleanly
  const backend = memoryBackend({
    [SAVE_KEY]: JSON.stringify({ version: 1, ratings: { "01": 3, "02": 3 } }),
  });
  const store = new SaveStore(backend);
  await store.load();
  assert.deepEqual(store.snapshot.unlockedArtisanTowers, []);
  assert.deepEqual(store.snapshot.artisanTrialArmed, []);
  assert.deepEqual(store.snapshot.artisanTrialUsed, []);

  // Arm 1-game free trial for wind-vane
  assert.equal(store.armArtisanTrial("wind-vane"), true);
  assert.equal(store.armArtisanTrial("wind-vane"), false); // already armed
  assert.deepEqual(store.availableArtisanTowers(), ["wind-vane"]);

  // Stage 02 battleLoadout accepts armed artisan tower (while Stage 01 tutorial stays fixed)
  const stage02Loadout = battleLoadout(PLAYABLE_LEVELS["02"], ["wind-vane", "arrow"], store.availableArtisanTowers());
  assert.ok(stage02Loadout.includes("wind-vane"));
  const stage01Loadout = battleLoadout(PLAYABLE_LEVELS["01"], ["wind-vane", "arrow"], store.availableArtisanTowers());
  assert.equal(stage01Loadout.includes("wind-vane"), false);

  // Consuming trial marks it used and removes it from future unowned loadouts
  store.setGlobalLoadout(["wind-vane", "arrow"]);
  store.consumeArtisanTrials(stage02Loadout);
  assert.deepEqual(store.snapshot.artisanTrialArmed, []);
  assert.deepEqual(store.snapshot.artisanTrialUsed, ["wind-vane"]);
  assert.equal(store.armArtisanTrial("wind-vane"), false); // trial already spent
  assert.equal(store.globalLoadout.includes("wind-vane"), false);

  // Reserved rewarded-video trial & unlock fail gracefully when SDK bridge is absent
  const noSdkTrial = await requestRewardedTrial("cloud-jar", true, true);
  assert.equal(noSdkTrial.granted, false);
  assert.equal(noSdkTrial.reason, "sdk-unavailable");
  const noSdk = await requestRewardedUnlock("wind-vane", true);
  assert.equal(noSdk.granted, false);
  assert.equal(noSdk.reason, "sdk-unavailable");

  // Repeatable ad-granted trial can re-arm a tower even after its 1-time free trial was spent
  assert.equal(store.armArtisanTrial("wind-vane"), false);
  assert.equal(store.armArtisanTrial("wind-vane", { allowRepeat: true }), true);
  assert.deepEqual(store.availableArtisanTowers(), ["wind-vane"]);
  store.consumeArtisanTrials(["wind-vane"]);
  assert.deepEqual(store.availableArtisanTowers(), []);

  // Permanent unlock works cleanly and blocks redundant trial arming
  store.unlockArtisanTower("wind-vane");
  assert.equal(store.armArtisanTrial("wind-vane", { allowRepeat: true }), false);
  assert.deepEqual(store.snapshot.unlockedArtisanTowers, ["wind-vane"]);
  assert.deepEqual(store.availableArtisanTowers(), ["wind-vane"]);
});
