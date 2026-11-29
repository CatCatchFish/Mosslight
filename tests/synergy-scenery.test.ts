import assert from "node:assert/strict";
import test from "node:test";
import { STAGES } from "../src/content/campaign.ts";
import { TOWERS } from "../src/content/towers.ts";
import { WEATHER } from "../src/content/weather.ts";
import { DefenseGame } from "../src/engine/defense.ts";
import { isStaggered } from "../src/engine/enemy-abilities.ts";
import { createRoute } from "../src/engine/route.ts";
import { sceneryCooldownDuration } from "../src/engine/scenery-effects.ts";
import {
  applyWeatherSynergy,
  EMBER_WARM_ZONE_RADIUS,
  isSevereWeather,
  isTowerWarmedByEmber,
  towerStageWeatherBadge,
  towerSynergyVisual,
  towerWeatherBadge,
  towerWeatherRange,
  towerWeatherRate,
} from "../src/engine/weather-synergy.ts";
import { createBattleSnowState } from "../src/render/snow-layer.ts";

test("weather synergy preserves base penalties while adding chemical reactions only in severe weather", () => {
  const level = STAGES[11].level!; // Stage 12 (frost watch)
  const game = new DefenseGame(level, ["ember", "storm", "frost", "arrow", "cannon"]);
  game.applyWeather(WEATHER.blizzard);
  assert.equal(game.weatherId, "blizzard");
  assert.equal(game.weatherTowerRate, 0.7);
  assert.equal(game.weatherEnemyArmor, 0.94);

  // Storm tower gains wet conduction in severe wet weather (downpour/thunderstorm), not mild rain
  const stormBase = TOWERS.storm.tiers[0];
  const stormMildRain = applyWeatherSynergy("storm", stormBase, "rain");
  const stormDownpour = applyWeatherSynergy("storm", stormBase, "downpour");
  const stormThunder = applyWeatherSynergy("storm", stormBase, "thunderstorm");
  assert.equal(stormMildRain.chain?.jumps, stormBase.chain!.jumps);
  assert.equal(stormDownpour.chain?.jumps, stormBase.chain!.jumps + 1);
  assert.equal(stormThunder.chain?.jumps, stormBase.chain!.jumps + 2);
  assert.ok((stormThunder.chain?.range ?? 0) > stormBase.chain!.range);

  // Frost/glaze towers gain shatter bonus in blizzard, not mild snow/snowSquall
  const frostSnow = applyWeatherSynergy("frost", TOWERS.frost.tiers[0], "snowSquall");
  assert.equal(frostSnow.chilledDamage, TOWERS.frost.tiers[0].chilledDamage);
  const frostBlizz = applyWeatherSynergy("frost", TOWERS.frost.tiers[0], "blizzard");
  assert.ok((frostBlizz.chilledDamage ?? 1) > 1.2);
  assert.ok((frostBlizz.duration ?? 0) > TOWERS.frost.tiers[0].duration!);

  // Arrow/ballista overcome sandstorm range penalty and gain damage
  const arrowSandRange = towerWeatherRange({ type: "arrow" }, TOWERS.arrow.tiers[0], "sandstorm", 0.91);
  assert.ok(arrowSandRange > TOWERS.arrow.tiers[0].range);
  const arrowSandStats = applyWeatherSynergy("arrow", TOWERS.arrow.tiers[0], "sandstorm");
  assert.ok(arrowSandStats.damage > TOWERS.arrow.tiers[0].damage);

  // EmberStorm adds burn to cannon and boosts ember burn
  const cannonEmber = applyWeatherSynergy("cannon", TOWERS.cannon.tiers[0], "emberStorm");
  assert.ok(cannonEmber.burn && cannonEmber.burn.damagePerSecond > 0);
  const emberBoost = applyWeatherSynergy("ember", TOWERS.ember.tiers[0], "emberStorm");
  assert.ok(emberBoost.burn!.damagePerSecond > TOWERS.ember.tiers[0].burn!.damagePerSecond);

  // ToxicStorm boosts spore spread/jumps and salt armor shred
  const sporeToxic = applyWeatherSynergy("spore-caster", TOWERS["spore-caster"].tiers[0], "toxicStorm");
  assert.equal(sporeToxic.spore!.jumps, TOWERS["spore-caster"].tiers[0].spore!.jumps + 1);
  const saltToxic = applyWeatherSynergy("salt-caster", TOWERS["salt-caster"].tiers[0], "toxicStorm");
  assert.ok(saltToxic.salt!.armor > TOWERS["salt-caster"].tiers[0].salt!.armor);

  // Non-severe weathers never show synergy badges or visual cues for any tower
  const nonSevere = (Object.keys(WEATHER) as (keyof typeof WEATHER)[]).filter((w) => !isSevereWeather(w));
  for (const w of nonSevere) {
    assert.equal("synergySummary" in WEATHER[w] ? WEATHER[w].synergySummary : undefined, undefined, `${w} should not advertise synergy`);
    for (const t of Object.keys(TOWERS) as (keyof typeof TOWERS)[]) {
      assert.equal(towerWeatherBadge(t, w, true), null, `${t} in ${w} should have no badge`);
      assert.equal(towerSynergyVisual(t, w), null, `${t} in ${w} should have no visual cue`);
    }
  }

  // Severe weathers only show badges & visuals for their matching towers
  assert.equal(towerSynergyVisual("ember", "blizzard"), "warm-zone");
  assert.equal(towerSynergyVisual("ember", "thunderstorm"), null);
  assert.equal(towerWeatherBadge("ember", "thunderstorm"), null);
  assert.equal(towerSynergyVisual("storm", "thunderstorm"), "storm");
  assert.equal(towerSynergyVisual("storm", "blizzard"), null);
  assert.equal(towerWeatherBadge("storm", "blizzard"), null);

  // Stage-level badge stays visible throughout a stage that has severe weather, hidden on calm stages
  const stage12Plan = STAGES[11].level!.weather!;
  const stage01Plan = STAGES[0].level!.weather!;
  const frostStageBadge = towerStageWeatherBadge("hail-mortar", "snow", stage12Plan);
  assert.ok(frostStageBadge && frostStageBadge.short.length <= 3);
  assert.ok(towerStageWeatherBadge("ember", "snow", stage12Plan));
  assert.equal(towerStageWeatherBadge("storm", "snow", stage12Plan), null);
  assert.equal(towerStageWeatherBadge("ember", "clear", stage01Plan), null);
});

test("ember warm zone protects nearby towers from frost-moose freeze, halves snow penalty, and thaws on build", () => {
  const level = STAGES[11].level!;
  const game = new DefenseGame(level, ["ember", "arrow", "frost", "storm", "cannon"]);
  game.gold = 999;
  game.applyWeather(WEATHER.blizzard);

  // Find two neighboring plots within EMBER_WARM_ZONE_RADIUS
  let pair: [number, number] | undefined;
  for (let i = 0; i < level.plots.length && !pair; i++) {
    for (let j = i + 1; j < level.plots.length; j++) {
      const d = Math.hypot(level.plots[i][0] - level.plots[j][0], level.plots[i][1] - level.plots[j][1]);
      if (d <= EMBER_WARM_ZONE_RADIUS) {
        pair = [i, j];
        break;
      }
    }
  }
  assert.ok(pair, "stage 12 should have a pair of plots within ember warm zone radius");
  const [pA, pB] = pair;

  assert.equal(game.build(pA, "arrow"), true);
  const arrowTower = game.towers.get(pA)!;
  assert.equal(isTowerWarmedByEmber(arrowTower, game.towers.values(), game.weatherId), false);
  assert.equal(towerWeatherRate(arrowTower, game.towers.values(), game.weatherId, 0.7), 0.7);

  // Simulate arrow tower frozen by frost-moose, then build ember next to it -> auto thaw
  arrowTower.frost = { source: {} as never, frozenAt: 0, taps: 0, lastTap: -Infinity };
  assert.equal(game.build(pB, "ember"), true);
  assert.equal(arrowTower.frost, undefined);

  // Now arrow tower is warmed: cold rate penalty halved (0.7 -> 0.85) and immune to freeze
  assert.equal(isTowerWarmedByEmber(arrowTower, game.towers.values(), game.weatherId), true);
  assert.equal(towerWeatherRate(arrowTower, game.towers.values(), game.weatherId, 0.7), 0.85);
});

test("living diorama scenery stays hidden until valid target, enforces long cooldown, and works silently", () => {
  const stage10 = STAGES[9].level!; // has ice-chime at index 2 ([10, 8])
  const chimeIndex = stage10.scenery!.findIndex((s) => s.kind === "ice-chime");
  assert.ok(chimeIndex >= 0);
  const game = new DefenseGame(stage10);

  // Before wave starts -> does not trigger
  assert.equal(game.interactScenery(chimeIndex).triggered, false);

  // Start wave with no enemy near chime -> does not trigger or consume cooldown
  assert.equal(game.startFirstWave(), true);
  game.tick(0.4);
  assert.equal(game.interactScenery(chimeIndex).triggered, false);

  // Place an enemy right beside ice-chime
  const [cx, cy] = stage10.scenery![chimeIndex].at;
  const enemy = game.enemies[0];
  assert.ok(enemy);
  enemy.x = cx + 1;
  enemy.y = cy;

  const first = game.interactScenery(chimeIndex);
  assert.equal(first.triggered, true);
  assert.ok(first.note && first.note.length > 0);
  assert.equal(isStaggered(enemy), true);

  // During long cooldown -> silently returns triggered: false
  const second = game.interactScenery(chimeIndex);
  assert.equal(second.triggered, false);

  // Advance past cooldown -> can trigger again
  game.time += sceneryCooldownDuration("ice-chime") + 1;
  const third = game.interactScenery(chimeIndex);
  assert.equal(third.triggered, true);
});

test("ore-vein scenery grants bounded bonus gold and all 18 levels keep scenery within reasonable road reach", () => {
  const stage07 = STAGES[6].level!;
  const oreIndex = stage07.scenery!.findIndex((s) => s.kind === "ore-vein");
  assert.ok(oreIndex >= 0);
  const game = new DefenseGame(stage07);
  game.startFirstWave();
  const initialGold = game.gold;
  assert.equal(game.interactScenery(oreIndex).triggered, true);
  assert.equal(game.gold, initialGold + 12);
  game.time += sceneryCooldownDuration("ore-vein") + 1;
  assert.equal(game.interactScenery(oreIndex).triggered, true);
  assert.equal(game.gold, initialGold + 24);
  // Capped at 2 uses per battle
  game.time += sceneryCooldownDuration("ore-vein") + 1;
  assert.equal(game.interactScenery(oreIndex).triggered, false);
  assert.equal(game.gold, initialGold + 24);

  // Verify every scenery landmark across all 18 levels is in bounds, non-overlapping, and reasonably near a route
  for (const { level } of STAGES) {
    if (!level) continue;
    const routes = level.entries.map((e) => createRoute(e.route, level.tunnels));
    const roadPts = routes.flatMap((r) => {
      const pts = [];
      for (let d = 0; d <= r.distance; d += 0.5) pts.push(r.at(d));
      return pts;
    });
    const plotSet = new Set(level.plots.map(([x, y]) => `${x},${y}`));
    const seen = new Set<string>();
    for (const s of level.scenery ?? []) {
      const [sx, sy] = s.at;
      const k = `${sx},${sy}`;
      assert.equal(seen.has(k), false, `duplicate scenery at ${level.id} ${k}`);
      seen.add(k);
      assert.equal(plotSet.has(k), false, `scenery overlaps plot at ${level.id} ${k}`);
      let minRoad = Infinity;
      for (const p of roadPts) minRoad = Math.min(minRoad, Math.hypot(p.x - sx, p.y - sy));
      assert.ok(minRoad <= 4.2, `scenery ${s.kind} in level ${level.id} too far from road (${minRoad.toFixed(1)})`);
    }
  }
});

test("snow accumulation skips light snow, thickens in blizzard, and reacts to building, selling, and ember warm zones", () => {
  // Light snow does not alter map snow layer; blizzard is much thicker than snowSquall
  assert.equal("accumulation" in WEATHER.snow ? WEATHER.snow.accumulation : undefined, undefined);
  assert.ok(WEATHER.blizzard.accumulation.max > WEATHER.snowSquall.accumulation.max * 2);

  const level = STAGES[11].level!;
  const game = new DefenseGame(level, ["arrow", "ember", "frost", "storm", "cannon"]);
  game.gold = 999;
  game.applyWeather(WEATHER.blizzard);

  const snowState = createBattleSnowState(level.plots.length);
  snowState.step(game, 0.9, false);
  assert.ok(snowState.plotSnow[0] > 0.8, "empty plot starts covered in blizzard");

  // Build tower on snow-covered plot -> sweeps plot snow away, tower roof starts clean
  assert.equal(game.build(0, "arrow"), true);
  game.time += 0.1;
  snowState.step(game, 0.9, false);
  assert.equal(snowState.plotSnow[0], 0);
  assert.ok(snowState.towerSnow[0] < 0.05);
  assert.ok(snowState.bursts.length > 0, "building on snowy plot should emit snow-sweep burst");

  // Over time in blizzard, tower roof accumulates snow
  for (let i = 0; i < 60; i++) {
    game.time += 0.15;
    snowState.step(game, 0.9, false);
  }
  assert.ok(snowState.towerSnow[0] > 0.4, "tower roof should accumulate snow in blizzard");

  // Sell tower -> clean footprint exposed (plotSnow = 0), residual snow rim appears, snow burst emitted
  snowState.bursts.length = 0;
  assert.ok((game.sell(0) ?? 0) > 0);
  game.time += 0.1;
  snowState.step(game, 0.9, false);
  assert.ok(snowState.plotSnow[0] < 0.05, "selling tower exposes clean snow-free footprint");
  assert.ok(snowState.soldRing[0] > 0.4, "selling tower leaves disturbed snow rim around footprint");
  assert.ok(snowState.bursts.length > 0, "selling snow-covered tower sheds snow particles");

  // Empty footprint gradually re-accumulates snow over time
  for (let i = 0; i < 50; i++) {
    game.time += 0.15;
    snowState.step(game, 0.9, false);
  }
  assert.ok(snowState.plotSnow[0] > 0.4, "sold plot gradually re-accumulates snow");

  // Ember tower melts snow on itself and nearby plots in blizzard
  assert.equal(game.build(0, "ember"), true);
  for (let i = 0; i < 30; i++) {
    game.time += 0.15;
    snowState.step(game, 0.9, false);
  }
  assert.equal(snowState.towerSnow[0], 0, "ember tower stays snow-free");
});
