import assert from "node:assert/strict";
import test from "node:test";
import { PLAYABLE_LEVELS } from "../src/content/campaign.ts";
import {
  artisanCheckInDay,
  CHECK_IN_REWARDS,
  CHECK_IN_TOTAL_STARS,
  CHECK_IN_TOTAL_TOWERS,
  checkInStarsEarned,
  checkInStatus,
  checkInTowersEarned,
  claimCheckIn,
  EMPTY_CHECK_IN,
  isCheckInCompleted,
  localDateKey,
} from "../src/content/check-in.ts";
import {
  allTalentsMaxed,
  hasUpgradeableTalent,
  MAX_TALENT_RANKS,
  MAX_TALENT_STARS,
  minNextTalentCost,
  resolveTalentEffects,
  spentStars,
  TALENTS,
  totalStarsEarned,
} from "../src/content/talents.ts";
import type { TalentLevels } from "../src/content/talents.ts";
import { ENEMIES } from "../src/content/enemies.ts";
import { battleLoadout, levelTowerOptions, TOWERS } from "../src/content/towers.ts";
import { WEATHER } from "../src/content/weather.ts";
import { DefenseGame } from "../src/engine/defense.ts";
import { GUARD_BUILDINGS } from "../src/engine/guards.ts";
import type { Level } from "../src/engine/types.ts";
import { SAVE_KEY, SaveStore } from "../src/platform/save.ts";
import type { SaveBackend } from "../src/platform/save.ts";

function memoryBackend(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage: SaveBackend = {
    async read(key) {
      return data.get(key) ?? null;
    },
    async write(key, value) {
      data.set(key, value);
    },
  };
  return { data, storage };
}

function simpleLane(enemyType: keyof typeof ENEMIES, rangeDistance: number): Level {
  return {
    id: "98",
    name: "天赋校验道",
    chapter: 1,
    description: "测试赛道",
    width: 12,
    height: 7,
    seed: 1,
    gold: 1000,
    health: 20,
    towers: ["arrow"],
    wavePrep: 2,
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
    plots: [[5, 3 - rangeDistance]],
    pools: [],
    waves: [{ title: "测试波", groups: { main: [[enemyType, 1, 0.2]] } }],
  };
}

test("expanded 10-talent tree allows early maxing with surplus stars and suppresses prompts once maxed", () => {
  assert.equal(TALENTS.length, 10);
  assert.equal(MAX_TALENT_RANKS, 30);
  assert.equal(MAX_TALENT_STARS, 45);
  assert.equal(CHECK_IN_REWARDS.length, 7);
  assert.equal(CHECK_IN_TOTAL_STARS, 18);
  assert.equal(CHECK_IN_TOTAL_TOWERS, 2);
  assert.equal(artisanCheckInDay("wind-vane"), 2);
  assert.equal(artisanCheckInDay("chime-belfry"), 4);
  assert.equal(artisanCheckInDay("cloud-jar"), null);

  // Maxing all talents requires 45★, well below 54★ campaign + 18★ check-in = 72★
  const campaignMax = Object.keys(PLAYABLE_LEVELS).length * 3;
  assert.equal(campaignMax, 54);
  assert(MAX_TALENT_STARS < campaignMax, "campaign stars alone should leave surplus after maxing");
  // Clearing Chapters 1-3 (9 stages * 3★ = 27★) + 7-day check-in (18★) = 45★ === MAX_TALENT_STARS
  assert(27 + CHECK_IN_TOTAL_STARS >= MAX_TALENT_STARS, "players with check-in should max out by Chapter 3-4");

  const maxed = Object.fromEntries(TALENTS.map((t) => [t.id, t.costs.length])) as TalentLevels;
  assert.equal(spentStars(maxed), MAX_TALENT_STARS);
  assert.equal(allTalentsMaxed(maxed), true);
  assert.equal(minNextTalentCost(maxed), Infinity);
  // Even with huge surplus stars, no upgrade prompt should be shown once maxed
  assert.equal(hasUpgradeableTalent(maxed, campaignMax + CHECK_IN_TOTAL_STARS), false);

  // Partial talents: only prompt when available stars can afford at least one upgrade
  const partial: TalentLevels = { supply: 1 };
  assert.equal(allTalentsMaxed(partial), false);
  assert.equal(hasUpgradeableTalent(partial, 1), false);
  assert.equal(hasUpgradeableTalent(partial, 2), true);

  // If all remaining upgrades cost 2★, having 1★ unspent should NOT prompt
  const almostMaxed = Object.fromEntries(TALENTS.map((t) => [t.id, 2])) as TalentLevels;
  const spent = spentStars(almostMaxed);
  assert.equal(minNextTalentCost(almostMaxed), 2);
  assert.equal(hasUpgradeableTalent(almostMaxed, spent + 1), false);
  assert.equal(hasUpgradeableTalent(almostMaxed, spent + 2), true);
});

test("new talents (core-bastion, bounty-hunter, tower-sight, fire-focus) apply cleanly in DefenseGame", () => {
  const level = PLAYABLE_LEVELS["04"];
  const base = new DefenseGame(level);
  const bolstered = new DefenseGame(level, undefined, {
    "core-bastion": 3,
    "bounty-hunter": 3,
    "tower-sight": 3,
    "fire-focus": 3,
  });

  // Core bastion increases both maxHealth and initial health
  assert.equal(bolstered.maxHealth, base.maxHealth + 4);
  assert.equal(bolstered.health, base.health + 4);

  // Fire focus increases attack speed (shorter cooldown), while preserving blizzard weather penalty
  const fireBase = new DefenseGame(simpleLane("guard", 1), ["arrow"]);
  const fireBoost = new DefenseGame(simpleLane("guard", 1), ["arrow"], { "fire-focus": 3 });
  fireBase.applyWeather(WEATHER.blizzard, "blizzard");
  fireBoost.applyWeather(WEATHER.blizzard, "blizzard");
  assert(fireBase.build(0, "arrow"));
  assert(fireBoost.build(0, "arrow"));
  assert(fireBase.startFirstWave());
  assert(fireBoost.startFirstWave());

  for (let i = 0; i < 120; i++) {
    fireBase.tick(0.05);
    fireBoost.tick(0.05);
    if (fireBase.towers.get(0)!.fired > 0 && fireBoost.towers.get(0)!.fired > 0) break;
  }
  const baseCd = fireBase.towers.get(0)!.cooldown;
  const boostCd = fireBoost.towers.get(0)!.cooldown;
  assert(baseCd > 0 && boostCd > 0 && boostCd < baseCd, "fire-focus should shorten tower firing cooldown");
  // Even at max fire-focus (+9%), blizzard's 0.70 rate must still leave cooldown longer than clear-weather base interval
  assert(boostCd > TOWERS.arrow.tiers[0].interval * 1.2, "fire-focus must not erase severe weather penalty");

  // Tower sight allows firing at targets beyond base range (ballista 4.8 -> 5.232 at +9%)
  const baseBallistaRange = TOWERS.ballista.tiers[0].range;
  const sightLevel: Level = {
    ...simpleLane("guard", 1),
    towers: ["ballista"],
    plots: [[0, 3]],
    entries: [{
      id: "main",
      label: "入口",
      scenery: "trail",
      delay: 0,
      marker: [baseBallistaRange + 0.18, 3],
      route: [[baseBallistaRange + 0.18, 3], [11, 3]],
    }],
  };
  const noSight = new DefenseGame(sightLevel, ["ballista"]);
  const withSight = new DefenseGame(sightLevel, ["ballista"], { "tower-sight": 3 });
  assert(noSight.build(0, "ballista"));
  assert(withSight.build(0, "ballista"));
  assert(noSight.startFirstWave());
  assert(withSight.startFirstWave());
  for (let i = 0; i < 60; i++) {
    noSight.tick(0.05);
    withSight.tick(0.05);
  }
  assert.equal(noSight.towers.get(0)!.fired, -Infinity, "tower without sight should not reach beyond base range");
  assert(withSight.towers.get(0)!.fired > 0, "tower-sight should extend range to reach target");

  // Bounty hunter boosts enemy kill gold
  const bountyLevel = simpleLane("slime", 1);
  const normalKill = new DefenseGame(bountyLevel, ["arrow"]);
  const bountyKill = new DefenseGame(bountyLevel, ["arrow"], { "bounty-hunter": 3 });
  assert(normalKill.build(0, "arrow"));
  assert(bountyKill.build(0, "arrow"));
  const normalStartGold = normalKill.gold;
  const bountyStartGold = bountyKill.gold;
  assert(normalKill.startFirstWave());
  assert(bountyKill.startFirstWave());
  for (let i = 0; i < 300; i++) {
    normalKill.tick(0.05);
    bountyKill.tick(0.05);
    if (normalKill.kills >= 1 && bountyKill.kills >= 1) break;
  }
  assert.equal(normalKill.kills, 1);
  assert.equal(bountyKill.kills, 1);
  assert(bountyKill.gold - bountyStartGold > normalKill.gold - normalStartGold);

  const effects = resolveTalentEffects({
    "bounty-hunter": 2,
    "tower-sight": 2,
    "fire-focus": 2,
    "core-bastion": 2,
  });
  assert.equal(effects.killRewardFactor, 1.08);
  assert.equal(effects.towerRangeFactor, 1.06);
  assert.equal(effects.towerRateFactor, 1.06);
  assert.equal(effects.coreHealthBonus, 2);
});

test("old players migrate cleanly to day 0 check-in and can claim all 7 cumulative offline days", async () => {
  // Simulate an existing veteran player save without any checkIn field
  const legacyVeteranSave = JSON.stringify({
    version: 1,
    ratings: { "01": 3, "02": 3, "06": 3, "12": 3, "18": 3 },
    landmarks: ["hut", "ferry"],
    sound: true,
    music: true,
    ambience: true,
    talents: { supply: 3, salvage: 3 },
    onboardingDone: true,
    firstStageGuideDone: true,
  });
  const { storage } = memoryBackend({ [SAVE_KEY]: legacyVeteranSave });
  const save = new SaveStore(storage);
  await save.load();

  // Veteran starts at day 0 and can immediately claim Day 1
  assert.deepEqual(save.snapshot.checkIn, EMPTY_CHECK_IN);
  assert.equal(save.checkInStars(), 0);
  const day1Date = new Date(2026, 10, 1, 10, 0, 0);
  assert.equal(checkInStatus(save.snapshot.checkIn, day1Date).canClaim, true);
  assert.equal(checkInStatus(save.snapshot.checkIn, day1Date).nextDayIndex, 0);

  const r1 = save.claimDailyCheckIn(day1Date);
  assert(r1 !== null);
  assert.equal(r1.day, 1);
  assert.equal(r1.stars, CHECK_IN_REWARDS[0].stars);
  assert.equal(save.snapshot.checkIn.claimedDays, 1);
  assert.equal(save.snapshot.checkIn.lastClaimDate, localDateKey(day1Date));
  assert.equal(save.checkInStars(), CHECK_IN_REWARDS[0].stars);
  assert.equal(
    save.totalStars(),
    totalStarsEarned(save.snapshot.ratings) + CHECK_IN_REWARDS[0].stars,
  );

  // Same day cannot claim twice
  assert.equal(save.claimDailyCheckIn(new Date(2026, 10, 1, 22, 30, 0)), null);
  assert.equal(
    checkInStatus(save.snapshot.checkIn, new Date(2026, 10, 1, 22, 30, 0)).reason,
    "already-claimed",
  );

  // Clock rollback is blocked
  const rollbackDate = new Date(2026, 9, 31, 12, 0, 0);
  assert.equal(checkInStatus(save.snapshot.checkIn, rollbackDate).reason, "clock-rollback");
  assert.equal(save.claimDailyCheckIn(rollbackDate), null);

  // Skipping several days does NOT reset cumulative progress (Day 2 unlocks wind-vane!)
  // Even if the player previously armed a free trial for wind-vane, claiming Day 2 converts it to permanent unlock.
  assert.equal(save.armArtisanTrial("wind-vane"), true);
  assert.deepEqual(save.snapshot.artisanTrialArmed, ["wind-vane"]);
  const day2Date = new Date(2026, 10, 5, 9, 0, 0);
  const r2 = save.claimDailyCheckIn(day2Date);
  assert(r2 !== null && r2.day === 2 && r2.tower === "wind-vane" && r2.stars === 0);
  assert.deepEqual(save.snapshot.unlockedArtisanTowers, ["wind-vane"]);
  assert.deepEqual(save.snapshot.artisanTrialArmed, []);
  assert.deepEqual(save.availableArtisanTowers(), ["wind-vane"]);
  // Verify immediate integration with loadout options & battle loadout
  const stage02 = PLAYABLE_LEVELS["02"];
  assert(levelTowerOptions(stage02, save.availableArtisanTowers()).includes("wind-vane"));
  assert(battleLoadout(stage02, ["wind-vane", "arrow", "cannon"], save.availableArtisanTowers()).includes("wind-vane"));
  // Even without a saved custom loadout, Stage 02 (<5 base towers) auto-includes wind-vane in slot 5
  assert(battleLoadout(stage02, undefined, save.availableArtisanTowers()).includes("wind-vane"));

  // Claim remaining Days 3..7 (Day 4 unlocks chime-belfry, Day 7 grants finale ★+6; cloud-jar stays reserved for rewarded ads)
  for (let d = 3; d <= 7; d++) {
    const nextDate = new Date(2026, 10, 5 + (d - 2), 10, 0, 0);
    const reward = save.claimDailyCheckIn(nextDate);
    assert(reward !== null && reward.day === d);
    if (d === 7) {
      assert.equal(reward.stars, 6);
      assert.equal(reward.tower, undefined);
    }
  }
  assert.equal(isCheckInCompleted(save.snapshot.checkIn), true);
  assert.equal(save.checkInStars(), CHECK_IN_TOTAL_STARS);
  assert.equal(checkInStarsEarned(save.snapshot.checkIn), 18);
  assert.deepEqual(checkInTowersEarned(save.snapshot.checkIn), [
    "wind-vane",
    "chime-belfry",
  ]);
  assert.deepEqual(save.snapshot.unlockedArtisanTowers, [
    "wind-vane",
    "chime-belfry",
  ]);

  // Verify the 2 check-in artisan towers can be equipped into global loadout and used in battle,
  // while cloud-jar remains locked until rewarded unlock / trial
  save.setGlobalLoadout(["wind-vane", "chime-belfry", "arrow", "cannon", "guard-post"]);
  const stage06Loadout = battleLoadout(
    PLAYABLE_LEVELS["06"],
    save.globalLoadout,
    save.availableArtisanTowers(),
  );
  assert.deepEqual(stage06Loadout, ["wind-vane", "chime-belfry", "arrow", "cannon", "guard-post"]);
  assert.equal(levelTowerOptions(PLAYABLE_LEVELS["06"], save.availableArtisanTowers()).includes("cloud-jar"), false);
  const battle = new DefenseGame(
    PLAYABLE_LEVELS["06"],
    save.globalLoadout,
    save.snapshot.talents,
    save.availableArtisanTowers(),
  );
  assert.deepEqual(battle.loadout, stage06Loadout);

  // Day 8 returns null with completed reason
  const day8Date = new Date(2026, 10, 20, 10, 0, 0);
  assert.equal(checkInStatus(save.snapshot.checkIn, day8Date).reason, "completed");
  assert.equal(save.claimDailyCheckIn(day8Date), null);

  // Spend check-in stars on talents and verify reload keeps both talents and artisan towers!
  const spentBefore = spentStars(save.snapshot.talents);
  const totalBudget = save.totalStars();
  assert(totalBudget >= spentBefore + 18);
  save.setTalents({
    supply: 3,
    salvage: 3,
    "bounty-hunter": 3,
    "tower-sight": 3,
    "fire-focus": 3,
    "core-bastion": 3,
  });
  await save.settled();

  const reloaded = new SaveStore(storage);
  await reloaded.load();
  assert.equal(reloaded.snapshot.checkIn.claimedDays, 7);
  assert.equal(reloaded.checkInStars(), 18);
  assert.deepEqual(reloaded.snapshot.talents, save.snapshot.talents);
  assert.deepEqual(reloaded.snapshot.unlockedArtisanTowers, [
    "wind-vane",
    "chime-belfry",
  ]);
  assert.deepEqual(reloaded.globalLoadout, [
    "wind-vane",
    "chime-belfry",
    "arrow",
    "cannon",
    "guard-post",
  ]);

  // Consistency check: a save with claimedDays=4 but missing unlockedArtisanTowers self-heals on load
  const { storage: healStorage } = memoryBackend({
    [SAVE_KEY]: JSON.stringify({
      version: 1,
      ratings: { "01": 3 },
      checkIn: { claimedDays: 4, lastClaimDate: "2026-11-08", lastClaimAt: 1 },
      unlockedArtisanTowers: [],
      artisanTrialArmed: ["wind-vane", "cloud-jar"],
    }),
  });
  const healed = new SaveStore(healStorage);
  await healed.load();
  assert.deepEqual(healed.snapshot.unlockedArtisanTowers, ["wind-vane", "chime-belfry"]);
  assert.deepEqual(healed.snapshot.artisanTrialArmed, ["cloud-jar"]);

  // Pure function check on fresh state
  const freshClaim = claimCheckIn(EMPTY_CHECK_IN, day1Date);
  assert(freshClaim !== null && freshClaim.nextState.claimedDays === 1);
});

test("old players with previously maxed 6 talents keep all ranks and receive automatic star refund for the 4 new talents", async () => {
  // Old v1.1.7 player: 17 stages 3-starred (51★), spent 50★ maxing all 6 old talents
  const oldRatings: Record<string, 3> = {};
  for (let i = 1; i <= 17; i++) oldRatings[String(i).padStart(2, "0")] = 3;
  const oldMaxed6: TalentLevels = {
    supply: 3,
    "swift-dispatch": 3,
    "device-craft": 3,
    "guard-spirit": 3,
    salvage: 3,
    "weather-ward": 3,
  };
  const { storage } = memoryBackend({
    [SAVE_KEY]: JSON.stringify({
      version: 1,
      ratings: oldRatings,
      talents: oldMaxed6,
      onboardingDone: true,
    }),
  });
  const save = new SaveStore(storage);
  await save.load();

  // All 6 old talent ranks stay 100% intact (zero downgrade)
  assert.deepEqual(save.snapshot.talents, oldMaxed6);
  // Under new lower costs, those 6 talents cost 26★ (5+4+4+4+4+5), freeing 25★ from 51★ earned!
  assert.equal(spentStars(save.snapshot.talents), 26);
  assert.equal(save.totalStars(), 51);
  const freed = save.totalStars() - spentStars(save.snapshot.talents);
  assert.equal(freed, 25);
  assert.equal(hasUpgradeableTalent(save.snapshot.talents, save.totalStars()), true);

  // Freed 25★ is already more than enough to max all 4 new talents (5+5+5+4 = 19★)
  const allTenMaxed: TalentLevels = {
    ...oldMaxed6,
    "bounty-hunter": 3,
    "tower-sight": 3,
    "fire-focus": 3,
    "core-bastion": 3,
  };
  save.setTalents(allTenMaxed);
  assert.equal(allTalentsMaxed(save.snapshot.talents), true);
  assert.equal(spentStars(save.snapshot.talents), 45);
  assert.equal(hasUpgradeableTalent(save.snapshot.talents, save.totalStars()), false);
});

test("DefenseGame.reset(talents) applies newly upgraded talents on retry, salvage applies to guard posts, and chime-belfry respects tower-sight", () => {
  // 1. Upgrading talents from the result dialog and retrying refreshes maxHealth, starting gold, and salvage refund
  const stage03 = PLAYABLE_LEVELS["03"];
  const game = new DefenseGame(stage03, ["arrow", "guard-post"], {});
  const baseGold = game.gold;
  const baseHealth = game.maxHealth;
  const guardCost = GUARD_BUILDINGS["guard-post"].base.cost;
  assert.ok(game.build(0, "guard-post"));
  const baseGuardRefund = game.towerSaleValue(0)!;
  assert.equal(baseGuardRefund, Math.floor(guardCost * 0.6));

  // Simulate player upgrading supply Lv.3 (+12%), core-bastion Lv.3 (+4 HP), salvage Lv.3 (75%) and hitting retry
  game.reset({ supply: 3, "core-bastion": 3, salvage: 3 });
  assert.equal(game.maxHealth, baseHealth + 4);
  assert.equal(game.health, baseHealth + 4);
  assert.equal(game.gold, Math.round(stage03.gold * 1.12));
  assert(game.gold > baseGold);
  assert.ok(game.build(0, "guard-post"));
  assert.equal(game.towerSaleValue(0), Math.floor(guardCost * 0.75));

  // 2. chime-belfry hit radius respects tower-sight (+9% range: 2.4 -> 2.616 tiles)
  const chimeBaseRadius = TOWERS["chime-belfry"].tiers[0].chime!.radius;
  const chimeLane: Level = {
    ...simpleLane("guard", 1),
    towers: ["chime-belfry"],
    plots: [[0, 3]],
    entries: [{
      id: "main",
      label: "入口",
      scenery: "trail",
      delay: 0,
      marker: [chimeBaseRadius + 0.08, 3],
      route: [[chimeBaseRadius + 0.08, 3], [11, 3]],
    }],
  };
  const chimeNoSight = new DefenseGame(chimeLane, ["chime-belfry"]);
  const chimeWithSight = new DefenseGame(chimeLane, ["chime-belfry"], { "tower-sight": 3 });
  assert.ok(chimeNoSight.build(0, "chime-belfry"));
  assert.ok(chimeWithSight.build(0, "chime-belfry"));
  assert.ok(chimeNoSight.startFirstWave());
  assert.ok(chimeWithSight.startFirstWave());
  for (let i = 0; i < 40; i++) {
    chimeNoSight.tick(0.05);
    chimeWithSight.tick(0.05);
  }
  assert.equal(chimeNoSight.towers.get(0)!.fired, -Infinity, "chime without tower-sight should not hit beyond base radius");
  assert(chimeWithSight.towers.get(0)!.fired > -Infinity, "chime with tower-sight should hit inside boosted radius");
  assert(chimeWithSight.enemies[0].hp < chimeWithSight.enemies[0].maxHp, "chime with tower-sight should damage enemy inside boosted radius");
});

test("v1.1.3-v1.1.7 saves with missing newer fields, mute flag, legacy tower ids, and review state migrate without data loss", async () => {
  const v114Payload = JSON.stringify({
    version: 1,
    ratings: { "01": 3, "02": 3, "03": 2, "06": 3 },
    landmarks: ["hut"],
    sound: false,
    music: true,
    ambience: false,
    soundVolume: 80,
    musicVolume: 35,
    artQuality: "low",
    loadouts: {
      global: ["rivet-foundry", "arrow", "ember", "guard-post", "ballista"],
      "06": ["arrow", "cannon"],
    },
    talents: {
      supply: 2,
      salvage: 3,
      "weather-ward": 1,
    },
    seenTowers: ["ember", "guard-post"],
    reviewPrompts: ["06"],
    reviewOpened: false,
  });

  const { storage } = memoryBackend({ [SAVE_KEY]: v114Payload });
  const store = new SaveStore(storage);
  await store.load();

  // Audio/settings & review state stay intact
  assert.equal(store.snapshot.sound, false);
  assert.equal(store.snapshot.music, true);
  assert.equal(store.snapshot.ambience, false);
  assert.equal(store.snapshot.soundVolume, 80);
  assert.equal(store.snapshot.musicVolume, 35);
  assert.equal(store.snapshot.artQuality, "low");
  assert.deepEqual(store.snapshot.reviewPrompts, ["06"]);
  assert.equal(store.snapshot.reviewOpened, false);

  // Old cleared player skips newbie onboarding & enters check-in at Day 0
  assert.equal(store.snapshot.onboardingDone, true);
  assert.equal(store.snapshot.firstStageGuideDone, true);
  assert.deepEqual(store.snapshot.checkIn, EMPTY_CHECK_IN);
  assert.deepEqual(store.snapshot.unlockedArtisanTowers, []);

  // Legacy tower id ("rivet-foundry") migrates cleanly to "griffin-roost"
  assert.deepEqual(store.globalLoadout, ["griffin-roost", "arrow", "ember", "guard-post", "ballista"]);

  // All 3 old talent investments are preserved intact (old cost 5+6+2=13★ -> new cost 3+4+1=8★ from 11★ earned)
  assert.deepEqual(store.snapshot.talents, { supply: 2, salvage: 3, "weather-ward": 1 });
  assert.equal(store.totalStars(), 11);
  assert.equal(spentStars(store.snapshot.talents), 8);
});
