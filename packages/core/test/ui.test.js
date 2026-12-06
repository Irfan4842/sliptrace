// UI regression tests (file-level): scroll fix, logo, live/wallet UI,
// Vercel files. These do not run the browser; they assert the shipped
// source has the properties the fixes depend on, so a future edit that
// reintroduces the scroll bug or drops the logo fails loudly.
import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("../../..", import.meta.url)));
const read = (rel) => readFileSync(resolve(root, rel), "utf8");

test("logo exists in SlipTrace colours (navy/lime/teal), not the reference orange", () => {
  const logoPath = resolve(root, "app/logo.svg");
  assert.ok(existsSync(logoPath), "app/logo.svg must exist");
  const logo = read("app/logo.svg");
  assert.match(logo, /<svg[^>]*viewBox="0 0 120 120"/);
  assert.match(logo, /#c8f542/, "logo must use SlipTrace lime");
  assert.match(logo, /#2dd4bf/, "logo must use the teal accent");
  assert.match(logo, /#0b1220/, "logo must use ink-navy");
  assert.doesNotMatch(logo, /#f97316|#ff7a00|#ff8c00/, "logo must not reuse the reference's orange");
  assert.equal(logo, read("docs/sliptrace-logo.svg"), "docs copy must match app/logo.svg");
});

test("header and loader use the logo; favicon is an inline SVG data URI", () => {
  const html = read("app/index.html");
  assert.match(html, /id="st-logo-symbol"/);
  assert.match(html, /class="logo-mark"[^>]*><use href="#st-logo-symbol"/);
  assert.match(html, /class="loader-logo"[^>]*><use href="#st-logo-symbol"/);
  assert.match(html, /rel="icon" href="data:image\/svg\+xml,/);
});

test("scroll fix: auto-load never scrolls; scrollIntoView is gated", () => {
  const main = read("app/main.js");
  assert.match(main, /history\.scrollRestoration = "manual"/);
  assert.match(main, /renderReport\(bundledSample\(\), \{ scroll: false \}\)/);
  assert.match(main, /function renderReport\(sample, options = \{\}\)/);
  assert.match(main, /if \(shouldScroll\) els\.reportCard\.scrollIntoView/);
  // No other unconditional scrollIntoView call may exist.
  const calls = main.match(/\.scrollIntoView\(/g) || [];
  assert.equal(calls.length, 1, `expected exactly 1 scrollIntoView call, found ${calls.length}`);
});

test("live demo UI: env status line and one-tap BONK pool button exist", () => {
  const html = read("app/index.html");
  const main = read("app/main.js");
  assert.match(html, /id="live-env-status"/);
  assert.match(html, /id="try-live-pool"/);
  assert.match(main, /31p1hptjhFo6ZD8oBqkfutNXQKGGPyi7YcEAfsyKW777/);
  assert.match(main, /els\.tryLivePool\.addEventListener\("click"/);
});

test("wallet connect: deep-link box exists, seed/private key never requested", () => {
  const html = read("app/index.html");
  const main = read("app/main.js");
  assert.match(html, /id="wallet-app-box"/);
  assert.match(html, /id="open-phantom"/);
  assert.match(html, /id="open-solflare"/);
  assert.match(main, /phantom\.app\/ul\/browse\//);
  assert.match(main, /solflare\.com\/ul\/v1\/browse\//);
  assert.match(main, /never asks for a seed phrase or private key/);
  assert.doesNotMatch(main, /seed phrase.{0,40}(paste|enter|input|type)/i);
});

test("Vercel files: rewrite to app, serverless wallet lookup uses env key only", () => {
  const vercel = JSON.parse(read("vercel.json"));
  const rewrite = vercel.rewrites.find((r) => r.source === "/");
  assert.equal(rewrite.destination, "/app/index.html");
  assert.ok(existsSync(resolve(root, "api/report.js")), "api/report.js must exist");
  assert.ok(existsSync(resolve(root, "api/health.js")), "api/health.js must exist");
  const report = read("api/report.js");
  assert.match(report, /process\.env\.COINGECKO_API_KEY/);
  assert.doesNotMatch(report, /COINGECKO_API_KEY\s*=\s*["'][^"']+["']/);
  assert.match(read("docs/VERCEL_DEPLOY.md"), /COINGECKO_API_KEY/);
});

test("mobile: no fixed width >= 1000px; tables scroll horizontally", () => {
  const css = read("app/styles.css");
  // Plain `width:` only — max-width is a cap, not a fixed width.
  const wide = [...css.matchAll(/(?<!-)width:\s*(\d+)px/g)];
  for (const w of wide) {
    assert.ok(Number(w[1]) < 1000, `fixed width too wide for mobile: ${w[0]}`);
  }
  assert.match(css, /\.table-wrap \{ overflow-x: auto;/);
});
