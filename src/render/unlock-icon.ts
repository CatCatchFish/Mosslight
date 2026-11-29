import type { StageUnlockPreview } from "../content/unlock-preview.ts";
import { isGuardPostId } from "../engine/guards.ts";
import { guardPostIcon } from "./guards.ts";
import { towerIcon } from "./tower-art.ts";

/**
 * Draws a crisp 52×52 pixel-art emblem for the victory screen's next-stage unlock card.
 * Reuses real tower/guard-post pixel icons whenever a building unlocks, and draws
 * bespoke pixel icons for devices, tier upgrades, or new chapters.
 */
export function drawUnlockPreviewIcon(canvas: HTMLCanvasElement, preview: StageUnlockPreview) {
  if (preview.building) {
    if (isGuardPostId(preview.building)) guardPostIcon(canvas, 1, preview.building);
    else towerIcon(canvas, preview.building, null);
    return;
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = false;

  const px = (x: number, y: number, pw: number, ph: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x * 2), Math.round(y * 2), Math.round(pw * 2), Math.round(ph * 2));
  };

  if (preview.deviceKind === "log-roll") {
    // Timber rolling log with rope lashing & motion streaks
    px(4, 9, 18, 9, "#3d2817");
    px(5, 10, 16, 7, "#855734");
    px(5, 10, 16, 2, "#b58152");
    px(5, 15, 16, 2, "#5b3b21");
    // Log end ring
    px(19, 10, 3, 7, "#cfa572");
    px(20, 12, 1, 3, "#7a4e2c");
    // Rope bands
    px(8, 10, 2, 7, "#d9c28c");
    px(14, 10, 2, 7, "#d9c28c");
    // Motion dust / sparks
    px(2, 11, 2, 1, "#d9e8a8");
    px(1, 14, 3, 1, "#c7dd93");
    px(3, 17, 2, 1, "#b4cf81");
    return;
  }

  if (preview.deviceKind === "sluice" || preview.deviceKind === "mire-backwash") {
    // Sluice water gate with turquoise splash waves
    px(5, 5, 16, 14, "#1c3336");
    px(6, 6, 3, 12, "#7f8f88");
    px(17, 6, 3, 12, "#7f8f88");
    px(6, 5, 14, 3, "#b7c4b4");
    px(9, 8, 8, 5, "#5c6f69");
    px(10, 9, 6, 3, "#3c4e4a");
    // Water surge below gate
    px(4, 15, 18, 5, "#428b93");
    px(6, 14, 14, 3, "#7dd4cf");
    px(8, 16, 4, 2, "#d4fff6");
    px(14, 17, 4, 2, "#d4fff6");
    return;
  }

  if (preview.deviceKind === "rail-cart") {
    // Ore cart on iron rails
    px(3, 19, 20, 2, "#677278");
    px(6, 17, 3, 3, "#3b3a3e");
    px(17, 17, 3, 3, "#3b3a3e");
    px(5, 9, 16, 8, "#47332a");
    px(6, 10, 14, 6, "#a66c49");
    px(6, 10, 14, 2, "#d89c6a");
    px(8, 7, 10, 3, "#f3c777");
    px(10, 6, 5, 2, "#fff0b5");
    return;
  }

  if (preview.deviceKind === "sun-mirror" || preview.deviceKind === "mire-beacon") {
    // Radiant golden sun mirror / beacon lantern
    px(11, 15, 4, 6, "#5b5c54");
    px(8, 20, 10, 2, "#878778");
    px(7, 6, 12, 10, "#5c4a26");
    px(8, 7, 10, 8, "#f0c96e");
    px(10, 9, 6, 4, "#fff6cb");
    // Rays
    px(12, 2, 2, 3, "#ffe89e");
    px(4, 10, 3, 2, "#ffe89e");
    px(19, 10, 3, 2, "#ffe89e");
    return;
  }

  if (preview.deviceKind === "mire-boom") {
    // Floating timber boom fence across water
    px(2, 15, 22, 5, "#2d5959");
    px(4, 16, 18, 2, "#5ca19c");
    px(5, 7, 3, 10, "#755234");
    px(11, 6, 4, 11, "#8d633e");
    px(18, 7, 3, 10, "#755234");
    px(4, 10, 18, 2, "#c69963");
    px(4, 14, 18, 2, "#9a7144");
    return;
  }

  // Tier upgrade / new chapter star-chevron emblem
  px(5, 14, 16, 7, "#243b37");
  px(7, 12, 12, 8, "#3e5f52");
  px(12, 4, 2, 2, "#fff3b8");
  px(10, 6, 6, 2, "#f8d37b");
  px(8, 8, 10, 2, "#e8b457");
  px(11, 10, 4, 7, "#f8d37b");
  px(7, 17, 12, 2, "#b8e1a2");
}
