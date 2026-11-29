import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { hasOwn } from "../src/engine/has-own.ts";

const ROOT = path.resolve(import.meta.dirname, "..");

function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkTsFiles(full));
    else if (entry.name.endsWith(".ts")) out.push(full);
  }
  return out;
}

test("CSS avoids unguarded dynamic viewport units and unsupported selectors on legacy WebViews", () => {
  const cssFiles = [
    path.join(ROOT, "src/ui/styles.css"),
    path.join(ROOT, "src/ui/scene.css"),
  ];
  for (const file of cssFiles) {
    const content = fs.readFileSync(file, "utf8");
    const rel = path.relative(ROOT, file);

    // Strip the single `@supports (height: 100dvh) { ... }` upgrade block before checking for dvh/svh/lvh.
    const withoutDvhSupports = content.replace(
      /@supports\s*\(height:\s*100dvh\)\s*\{[\s\S]*?\n\}/g,
      "",
    );
    assert.equal(
      /\d+(?:d|s|l)v[hw]\b/.test(withoutDvhSupports),
      false,
      `${rel} must not use raw dvh/svh/lvh outside @supports (height: 100dvh)`,
    );

    // `:is()` breaks whole rules on Chrome < 88.
    assert.equal(
      /:is\(/.test(content),
      false,
      `${rel} must not use :is() selector (Chrome 88+)`,
    );

    // Individual transform properties `translate:` / `scale:` / `rotate:` fail on Chrome < 104.
    assert.equal(
      /(?:^|[{;\s])(?:translate|scale|rotate)\s*:/.test(content),
      false,
      `${rel} must use transform: instead of standalone translate/scale/rotate properties (Chrome 104+)`,
    );

    // Every `color-mix(` line must be preceded by a non-color-mix fallback line for Chrome < 111.
    const lines = content.split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].includes("color-mix(")) continue;
      const prev = lines[i - 1] ?? "";
      assert.equal(
        prev.includes("color-mix("),
        false,
        `${rel}:${i + 1} color-mix() must have a solid fallback declaration directly above it`,
      );
      assert.match(
        prev,
        /:\s*[^;]+;/,
        `${rel}:${i + 1} color-mix() must be preceded by a fallback CSS property`,
      );
    }
  }
});

test("source TypeScript avoids ES2022/ES2023 runtime methods missing on older Android WebViews", () => {
  const files = walkTsFiles(path.join(ROOT, "src"));
  for (const file of files) {
    const rel = path.relative(ROOT, file);
    if (rel === "src/platform/compat.ts") continue;
    const content = fs.readFileSync(file, "utf8");
    assert.equal(
      /\bObject\.hasOwn\s*\(/.test(content),
      false,
      `${rel} should use hasOwn() instead of Object.hasOwn() (Chrome 93+)`,
    );
    assert.equal(
      /\.(?:toReversed|toSorted|toSpliced|findLast|findLastIndex)\s*\(/.test(content),
      false,
      `${rel} must not call ES2023 Array methods missing on Chrome < 110`,
    );
    assert.equal(
      /\.at\(\s*-/.test(content),
      false,
      `${rel} must not call Array.prototype.at(-n) missing on Chrome < 92`,
    );
  }
});

test("hasOwn helper behaves like Object.hasOwn without prototype collisions", () => {
  const plain = { a: 1 };
  assert.equal(hasOwn(plain, "a"), true);
  assert.equal(hasOwn(plain, "toString"), false);
  const nullProto = Object.create(null) as Record<string, number>;
  nullProto.x = 42;
  assert.equal(hasOwn(nullProto, "x"), true);
  assert.equal(hasOwn(nullProto, "y"), false);
});

test("Vite build targets legacy Android System WebView (Chrome 74)", () => {
  const config = fs.readFileSync(path.join(ROOT, "vite.config.ts"), "utf8");
  assert.match(config, /target:\s*"chrome74"/);
  assert.match(config, /cssTarget:\s*"chrome74"/);
});

test("consent and privacy dialogs keep a single vertical scroll container without nested overflow traps", () => {
  const sceneCss = fs.readFileSync(path.join(ROOT, "src/ui/scene.css"), "utf8");

  assert.match(
    sceneCss,
    /\.analytics-consent-body\s*\{[\s\S]*?flex:\s*1 1 0%;[\s\S]*?overflow-y:\s*auto;[\s\S]*?touch-action:\s*pan-y;/,
    "analytics-consent-body must claim remaining flex height and allow touch vertical scroll",
  );
  assert.match(
    sceneCss,
    /\.privacy-policy-content\.analytics-consent-policy-inline\s*\{[\s\S]*?overflow:\s*visible;[\s\S]*?overscroll-behavior:\s*auto;/,
    "inline policy content must override .privacy-policy-content overflow/overscroll-behavior so it never blocks outer scrolling",
  );
  assert.match(
    sceneCss,
    /\.privacy-policy-content\s*\{[\s\S]*?flex:\s*1 1 0%;[\s\S]*?overflow-y:\s*auto;[\s\S]*?touch-action:\s*pan-y;/,
    "privacy-policy-content must claim remaining flex height and allow touch vertical scroll",
  );
});
