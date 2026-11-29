import assert from "node:assert/strict";
import test from "node:test";
import { ALL_BUILDINGS, ARTISAN_TOWERS, isArtisanTower } from "../src/content/towers.ts";
import { buildingUnlockStage, nextStageUnlockPreview } from "../src/content/unlock-preview.ts";

test("every campaign building has a deterministic first unlock stage and artisan towers are grouped separately", () => {
  for (const id of ALL_BUILDINGS) {
    const stage = buildingUnlockStage(id);
    if (isArtisanTower(id)) {
      assert.equal(stage, null, `artisan tower ${id} should not belong to a campaign drop stage`);
    } else {
      assert.ok(stage, `expected unlock stage for ${id}`);
      assert.match(stage.id, /^\d\d$/);
    }
  }
  assert.equal(ARTISAN_TOWERS.length, 3);
  assert.equal(buildingUnlockStage("arrow")?.id, "01");
  assert.equal(buildingUnlockStage("guard-post")?.id, "03");
  assert.equal(buildingUnlockStage("ember")?.id, "06");
  assert.equal(buildingUnlockStage("reed-post")?.id, "14");
});

test("nextStageUnlockPreview highlights devices, buildings, and specialization milestones", () => {
  // Stage 01 -> Stage 02 introduces log-roll device and tier 2 upgrades
  const after01 = nextStageUnlockPreview("01");
  assert.ok(after01);
  assert.equal(after01.nextStageId, "02");
  assert.equal(after01.deviceKind, "log-roll");
  assert.equal(after01.tierCap, 2);

  // Stage 02 -> Stage 03 introduces guard-post
  const after02 = nextStageUnlockPreview("02");
  assert.ok(after02);
  assert.equal(after02.nextStageId, "03");
  assert.equal(after02.building, "guard-post");

  // Stage 03 -> Stage 04 introduces sluice & tier 3
  const after03 = nextStageUnlockPreview("03");
  assert.ok(after03);
  assert.equal(after03.nextStageId, "04");
  assert.equal(after03.deviceKind, "sluice");
  assert.equal(after03.tierCap, 3);

  // Stage 05 -> Stage 06 introduces ember tower + tier 4 dual-branch specializations
  const after05 = nextStageUnlockPreview("05");
  assert.ok(after05);
  assert.equal(after05.nextStageId, "06");
  assert.equal(after05.building, "ember");
  assert.equal(after05.tierCap, 4);

  // Stage 18 is the finale -> no next-stage preview
  assert.equal(nextStageUnlockPreview("18"), null);
});
