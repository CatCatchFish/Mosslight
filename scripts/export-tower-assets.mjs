#!/usr/bin/env node
/**
 * 离屏导出全部 19 座建筑（15 座远程塔 + 4 座拦截岗哨）及 38 条专精的真实程序化像素素材 PNG，
 * 同时生成两张高清汇总图谱（all-towers-atlas.png、artisan-towers-showcase.png），供工作台与宣传复用。
 *
 * 用法：npm run export:towers
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_BASE = path.join(ROOT, "docs/previews");
const OUT_TOWERS = path.join(OUT_BASE, "towers");

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
].filter(Boolean);

const chromeBin = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!chromeBin) {
  console.error("未找到本地 Chrome/Chromium 可执行文件，请通过环境变量 CHROME_PATH 指定。");
  process.exit(1);
}

fs.mkdirSync(OUT_TOWERS, { recursive: true });

const EXPORT_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>Tower Asset Exporter</title>
</head>
<body style="background:#0d191a;color:#eef1e5;font-family:sans-serif;">
  <pre id="log">Starting...</pre>
  <script type="module">
    import { CHAPTERS } from "/src/content/campaign.ts";
    import {
      ALL_BUILDINGS,
      ARTISAN_GROUP,
      ARTISAN_REGION,
      ARTISAN_TOWERS,
      BUILDING_REGION,
      TOWERS,
    } from "/src/content/towers.ts";
    import { GUARD_BRANCHES, GUARD_BUILDINGS, isGuardPostId } from "/src/engine/guards.ts";
    import { drawTower } from "/src/render/tower-art.ts";
    import { guardPostIcon } from "/src/render/guards.ts";
    import { WEATHER } from "/src/content/weather.ts";

    const logEl = document.getElementById("log");
    const log = (msg) => { logEl.textContent += "\\n" + msg; };

    async function savePng(relPath, canvas) {
      const dataUrl = canvas.toDataURL("image/png");
      const res = await fetch("/__save-asset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ relPath, dataUrl }),
      });
      if (!res.ok) throw new Error("Failed to save " + relPath + ": " + res.status);
    }

    function renderTowerSprite(type, pathKey = null, opts = {}) {
      const size = opts.size ?? 144;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      const scale = opts.scale ?? (type === "salt-caster" ? 3.5 : 4);
      const baseY = opts.baseY ?? (size - 20);
      ctx.save();
      ctx.translate(Math.round(size / 2), baseY);
      ctx.scale(scale, scale);
      ctx.imageSmoothingEnabled = false;
      drawTower(ctx, 0, 0, type, pathKey ? 4 : 1, pathKey, {
        time: opts.time ?? 1.25,
        reducedMotion: false,
        weather: opts.weather ?? "clear",
        chimeBeat: opts.chimeBeat ?? 2,
      });
      ctx.restore();
      return canvas;
    }

    function renderGuardSprite(id, tierOrBranch = 1, mastery = false, size = 144) {
      const tmp = document.createElement("canvas");
      // guardPostIcon draws cleanly at 64x64; upscale crisp nearest-neighbor to target size
      tmp.width = 64;
      tmp.height = 64;
      guardPostIcon(tmp, tierOrBranch, id, undefined, mastery);
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = false;
      const pad = Math.round((size - 128) / 2);
      ctx.drawImage(tmp, 0, 0, 64, 64, pad, pad, 128, 128);
      return canvas;
    }

    function drawRoundedRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }

    function regionMeta(reg) {
      if (reg === ARTISAN_REGION) return { name: ARTISAN_GROUP.name, color: ARTISAN_GROUP.color };
      const ch = CHAPTERS[reg] ?? CHAPTERS[0];
      return { name: ch.name, color: ch.color };
    }

    async function run() {
      const spriteCache = new Map();
      const ordered = [...ALL_BUILDINGS].sort((a, b) => {
        const ra = BUILDING_REGION[a] ?? 0;
        const rb = BUILDING_REGION[b] ?? 0;
        if (ra !== rb) return ra - rb;
        return ALL_BUILDINGS.indexOf(a) - ALL_BUILDINGS.indexOf(b);
      });

      // 1. Export all 19 buildings × (base + 2 specializations) = 57 individual crisp PNGs
      for (const id of ordered) {
        if (isGuardPostId(id)) {
          const g = GUARD_BUILDINGS[id];
          const baseCanvas = renderGuardSprite(id, 1, false, 144);
          spriteCache.set(id + ":base", baseCanvas);
          await savePng("towers/" + id + "-base.png", baseCanvas);
          for (const bk of g.branches) {
            const bCanvas = renderGuardSprite(id, bk, true, 144);
            spriteCache.set(id + ":" + bk, bCanvas);
            await savePng("towers/" + id + "-" + bk + ".png", bCanvas);
          }
        } else {
          const t = TOWERS[id];
          const baseCanvas = renderTowerSprite(id, null, { size: 144, time: 1.25 });
          spriteCache.set(id + ":base", baseCanvas);
          await savePng("towers/" + id + "-base.png", baseCanvas);
          for (const pk of Object.keys(t.paths)) {
            const pCanvas = renderTowerSprite(id, pk, { size: 144, time: 1.45 });
            spriteCache.set(id + ":" + pk, pCanvas);
            await savePng("towers/" + id + "-" + pk + ".png", pCanvas);
          }
        }
        log("Exported " + id);
      }

      // 2. Render composite poster: artisan-towers-showcase.png (1600x960)
      {
        const W = 1600, H = 960;
        const c = document.createElement("canvas");
        c.width = W;
        c.height = H;
        const ctx = c.getContext("2d");
        ctx.imageSmoothingEnabled = false;

        // Background
        const bg = ctx.createLinearGradient(0, 0, W, H);
        bg.addColorStop(0, "#0d1a1b");
        bg.addColorStop(0.5, "#122425");
        bg.addColorStop(1, "#0d191a");
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);

        // Subtle gold glow at top
        const glow = ctx.createRadialGradient(W * 0.5, 40, 20, W * 0.5, 40, 680);
        glow.addColorStop(0, "rgba(242, 204, 116, 0.14)");
        glow.addColorStop(1, "rgba(242, 204, 116, 0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, W, 320);

        // Header
        ctx.fillStyle = "#fff2cc";
        ctx.font = 'bold 30px "PingFang SC", "Hiragino Sans GB", sans-serif';
        ctx.fillText("微光防线 · 奇匠特制天气联动炮塔像素图鉴", 44, 58);
        ctx.fillStyle = "#9ab2a7";
        ctx.font = '15px "PingFang SC", "Hiragino Sans GB", sans-serif';
        ctx.fillText("3 座全图天气响应扩张炮塔 · 基础形态 + 6 条四阶专精 + 4 种恶劣天气实机变身", 44, 88);

        const weathers = [
          { id: "thunderstorm", label: "雷暴感电" },
          { id: "blizzard", label: "暴雪凝霜" },
          { id: "emberStorm", label: "熔烬炽焰" },
          { id: "toxicStorm", label: "毒瘴腐蚀" },
        ];

        const rowH = 264;
        const startY = 116;
        ARTISAN_TOWERS.forEach((id, rowIdx) => {
          const spec = TOWERS[id];
          const pathEntries = Object.entries(spec.paths);
          const ry = startY + rowIdx * (rowH + 14);

          drawRoundedRect(ctx, 40, ry, W - 80, rowH, 14);
          ctx.fillStyle = "#152829";
          ctx.fill();
          ctx.strokeStyle = "rgba(242, 204, 116, 0.35)";
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // Left accent bar
          ctx.fillStyle = spec.color;
          ctx.fillRect(40, ry + 16, 4, rowH - 32);

          // Row title
          ctx.fillStyle = "#fff3d2";
          ctx.font = 'bold 22px "PingFang SC", sans-serif';
          ctx.fillText(spec.name, 62, ry + 38);
          ctx.fillStyle = "#9ab2a7";
          ctx.font = '13.5px "PingFang SC", sans-serif';
          ctx.fillText(spec.role + "  ·  造价 " + spec.tiers[0].cost + " 金", 210, ry + 36);

          // 7 slots across: Base, Branch 1, Branch 2, + 4 Severe Weather Forms
          const slots = [
            { title: "基础 1–3 阶", sub: spec.name, canvas: renderTowerSprite(id, null, { size: 144, time: 1.25 }) },
            { title: "专精 A · " + pathEntries[0][1].name, sub: pathEntries[0][1].cost + "金", canvas: renderTowerSprite(id, pathEntries[0][0], { size: 144, time: 1.45 }) },
            { title: "专精 B · " + pathEntries[1][1].name, sub: pathEntries[1][1].cost + "金", canvas: renderTowerSprite(id, pathEntries[1][0], { size: 144, time: 1.45 }) },
            ...weathers.map((w) => ({
              title: w.label,
              sub: WEATHER[w.id].label,
              accent: WEATHER[w.id].accent,
              canvas: renderTowerSprite(id, null, { size: 144, time: 1.6, weather: w.id, chimeBeat: 3 }),
            })),
          ];

          const slotW = 196;
          const gap = 14;
          slots.forEach((slot, sIdx) => {
            const sx = 62 + sIdx * (slotW + gap);
            const sy = ry + 54;
            drawRoundedRect(ctx, sx, sy, slotW, 192, 10);
            ctx.fillStyle = sIdx < 3 ? "#101f20" : "#0e1b1d";
            ctx.fill();
            ctx.strokeStyle = slot.accent ? slot.accent + "55" : "#294341";
            ctx.lineWidth = 1;
            ctx.stroke();

            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(slot.canvas, sx + Math.round((slotW - 132) / 2), sy + 6, 132, 132);

            ctx.textAlign = "center";
            ctx.fillStyle = slot.accent ?? "#f5e3b0";
            ctx.font = 'bold 13.5px "PingFang SC", sans-serif';
            ctx.fillText(slot.title, sx + slotW / 2, sy + 160);
            ctx.fillStyle = "#8ea79d";
            ctx.font = '11.5px "PingFang SC", sans-serif';
            ctx.fillText(slot.sub, sx + slotW / 2, sy + 180);
            ctx.textAlign = "left";
          });
        });

        await savePng("artisan-towers-showcase.png", c);
        log("Exported artisan-towers-showcase.png");
      }

      // 3. Render composite poster: all-towers-atlas.png (1920x1680)
      {
        const cols = 4;
        const rows = Math.ceil(ordered.length / cols); // 5 rows for 19 buildings
        const cardW = 446, cardH = 286, gapX = 18, gapY = 18;
        const padX = 40, headerH = 112;
        const W = padX * 2 + cols * cardW + (cols - 1) * gapX;
        const H = headerH + rows * cardH + (rows - 1) * gapY + 42;

        const c = document.createElement("canvas");
        c.width = W;
        c.height = H;
        const ctx = c.getContext("2d");
        ctx.imageSmoothingEnabled = false;

        ctx.fillStyle = "#0d191a";
        ctx.fillRect(0, 0, W, H);

        // Header
        ctx.fillStyle = "#fff2cc";
        ctx.font = 'bold 34px "PingFang SC", "Hiragino Sans GB", sans-serif';
        ctx.fillText("微光防线 · 全 19 座建筑与 38 条专精像素素材总览", padX, 56);
        ctx.fillStyle = "#9ab2a7";
        ctx.font = '16px "PingFang SC", "Hiragino Sans GB", sans-serif';
        ctx.fillText("15 座远程炮塔（含 3 座奇匠特制天气塔）+ 4 座生态拦截岗哨 · 源码实时渲染导出", padX, 88);

        ordered.forEach((id, idx) => {
          const col = idx % cols;
          const row = Math.floor(idx / cols);
          const x = padX + col * (cardW + gapX);
          const y = headerH + row * (cardH + gapY);

          const isGuard = isGuardPostId(id);
          const reg = BUILDING_REGION[id] ?? 0;
          const rm = regionMeta(reg);
          const name = isGuard ? GUARD_BUILDINGS[id].name : TOWERS[id].name;
          const cost = isGuard ? GUARD_BUILDINGS[id].base.cost : TOWERS[id].tiers[0].cost;
          const color = isGuard ? GUARD_BUILDINGS[id].color : TOWERS[id].color;
          const branches = isGuard
            ? GUARD_BUILDINGS[id].branches.map((bk) => ({ key: bk, name: GUARD_BRANCHES[bk].name }))
            : Object.entries(TOWERS[id].paths).map(([pk, p]) => ({ key: pk, name: p.name }));

          drawRoundedRect(ctx, x, y, cardW, cardH, 12);
          ctx.fillStyle = reg === ARTISAN_REGION ? "#1a2926" : "#142526";
          ctx.fill();
          ctx.strokeStyle = reg === ARTISAN_REGION ? "rgba(242,204,116,0.55)" : "#28413f";
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // Top stripe
          ctx.fillStyle = color;
          ctx.fillRect(x + 12, y, cardW - 24, 3);

          // Title & region tag
          ctx.fillStyle = "#fff3d2";
          ctx.font = 'bold 19px "PingFang SC", sans-serif';
          ctx.fillText(name, x + 16, y + 32);

          ctx.textAlign = "right";
          ctx.fillStyle = rm.color;
          ctx.font = 'bold 12.5px "PingFang SC", sans-serif';
          ctx.fillText(rm.name + " · " + cost + "金", x + cardW - 16, y + 30);
          ctx.textAlign = "left";

          // 3 sprite boxes: Base + Branch 1 + Branch 2
          const items = [
            { label: "基础形态", canvas: spriteCache.get(id + ":base") },
            { label: branches[0].name, canvas: spriteCache.get(id + ":" + branches[0].key) },
            { label: branches[1].name, canvas: spriteCache.get(id + ":" + branches[1].key) },
          ];
          const boxW = 132, boxH = 210, boxGap = 10;
          items.forEach((it, bIdx) => {
            const bx = x + 15 + bIdx * (boxW + boxGap);
            const by = y + 52;
            drawRoundedRect(ctx, bx, by, boxW, boxH, 8);
            ctx.fillStyle = "#0e1c1d";
            ctx.fill();
            ctx.strokeStyle = bIdx === 0 ? "#253e3c" : color + "55";
            ctx.lineWidth = 1;
            ctx.stroke();

            if (it.canvas) {
              ctx.imageSmoothingEnabled = false;
              ctx.drawImage(it.canvas, bx + 4, by + 16, 124, 124);
            }
            ctx.textAlign = "center";
            ctx.fillStyle = bIdx === 0 ? "#9ab2a7" : "#f6e3b0";
            ctx.font = (bIdx === 0 ? "12.5px" : "bold 13px") + ' "PingFang SC", sans-serif';
            ctx.fillText(it.label, bx + boxW / 2, by + 178);
            ctx.fillStyle = "#6c867d";
            ctx.font = '11px "PingFang SC", sans-serif';
            ctx.fillText(bIdx === 0 ? (isGuard ? "1–2 阶" : "1–3 阶") : (isGuard ? "3–4 阶专精" : "4 阶专精"), bx + boxW / 2, by + 198);
            ctx.textAlign = "left";
          });
        });

        await savePng("all-towers-atlas.png", c);
        log("Exported all-towers-atlas.png");
      }

      await fetch("/__export-done", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ok: true }),
      });
    }

    run().catch(async (err) => {
      console.error(err);
      log("ERROR: " + err.stack);
      await fetch("/__export-done", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ok: false, error: String(err.stack || err) }),
      });
    });
  </script>
</body>
</html>`;

async function main() {
  let savedCount = 0;
  let resolveDone;
  let rejectDone;
  const donePromise = new Promise((resolve, reject) => {
    resolveDone = resolve;
    rejectDone = reject;
  });

  const server = await createServer({
    root: ROOT,
    logLevel: "error",
    server: {
      host: "127.0.0.1",
      port: 0,
      strictPort: false,
    },
    plugins: [
      {
        name: "tower-asset-exporter",
        configureServer(viteServer) {
          viteServer.middlewares.use(async (req, res, next) => {
            if (req.url === "/__export-towers.html") {
              const transformed = await viteServer.transformIndexHtml(req.url, EXPORT_HTML);
              res.statusCode = 200;
              res.setHeader("Content-Type", "text/html; charset=utf-8");
              res.end(transformed);
              return;
            }
            if (req.url === "/__save-asset" && req.method === "POST") {
              const chunks = [];
              for await (const ch of req) chunks.push(ch);
              const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
              const target = path.resolve(OUT_BASE, body.relPath);
              if (!target.startsWith(OUT_BASE + path.sep)) {
                res.statusCode = 403;
                res.end("forbidden");
                return;
              }
              fs.mkdirSync(path.dirname(target), { recursive: true });
              const base64 = body.dataUrl.replace(/^data:image\/png;base64,/, "");
              fs.writeFileSync(target, Buffer.from(base64, "base64"));
              savedCount++;
              res.statusCode = 200;
              res.end("ok");
              return;
            }
            if (req.url === "/__export-done" && req.method === "POST") {
              const chunks = [];
              for await (const ch of req) chunks.push(ch);
              const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
              res.statusCode = 200;
              res.end("ok");
              if (body.ok) resolveDone();
              else rejectDone(new Error(body.error || "Unknown export error"));
              return;
            }
            next();
          });
        },
      },
    ],
  });

  await server.listen();
  const address = server.httpServer.address();
  const url = `http://127.0.0.1:${address.port}/__export-towers.html`;

  const tmpProfile = fs.mkdtempSync(path.join(os.tmpdir(), "mosslight-export-"));
  const chrome = spawn(
    chromeBin,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-sandbox",
      "--disable-extensions",
      `--user-data-dir=${tmpProfile}`,
      "--window-size=1280,900",
      url,
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );

  let stderrBuf = "";
  chrome.stderr.on("data", (d) => {
    stderrBuf += d.toString();
  });

  const timeout = setTimeout(() => {
    rejectDone(new Error("导出超时（30s）。Chrome stderr:\n" + stderrBuf));
  }, 30000);

  try {
    await donePromise;
    clearTimeout(timeout);
    console.log(`✔ 已成功导出 ${savedCount} 个高清像素炮塔素材 PNG 至 docs/previews/`);
  } finally {
    chrome.kill("SIGTERM");
    await new Promise((resolve) => {
      chrome.once("exit", resolve);
      setTimeout(resolve, 1500);
    });
    await server.close();
    try {
      fs.rmSync(tmpProfile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    } catch {}
  }
}

main().catch((err) => {
  console.error("导出失败:", err);
  process.exit(1);
});
