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

test("pool watch + wallet compare UI: sections, inputs and wiring exist", () => {
  const html = read("app/index.html");
  const main = read("app/main.js");
  const css = read("app/styles.css");
  // Pools to watch section.
  assert.match(html, /id="pool-watch-list"/);
  assert.match(html, /id="pool-watch-note"/);
  assert.match(html, /09 — POOLS TO WATCH/);
  assert.match(main, /function renderPoolWatch\(report\)/);
  assert.match(main, /renderPoolWatch\(report\)/);
  assert.match(main, /No pool crossed the warning line in this report/);
  assert.match(main, /poolWarningLine\(pool\)/);
  // Wallet compare section.
  assert.match(html, /12 — COMPARE WALLETS/);
  assert.match(html, /id="compare-file"/);
  assert.match(html, /id="compare-result"/);
  assert.match(html, /id="compare-verdict"/);
  assert.match(html, /id="clear-compare"/);
  assert.match(main, /els\.compareFile\.addEventListener\("change"/);
  assert.match(main, /compareReports\(currentReport, otherReport\)/);
  assert.match(main, /same wallet.*load a different wallet to compare/);
  assert.match(main, /resetCompare\(\)/);
  // Highlight styling for the better cell.
  assert.match(css, /\.warn-card \{/);
  assert.match(css, /td\.better \{/);
});

test("receipt + best time + pool health UI: sections, formula, copy and renders exist", () => {
  const html = read("app/index.html");
  const main = read("app/main.js");
  const css = read("app/styles.css");
  // Pool health section (10) with the formula in plain sight.
  assert.match(html, /10 — POOL HEALTH/);
  assert.match(html, /id="pool-health-list"/);
  assert.match(html, /id="pool-health-note"/);
  assert.match(html, /Score = 100/);
  assert.match(html, /80\+ Healthy, 50–79 Watch, below 50 Risky/);
  assert.match(main, /function renderPoolHealth\(report\)/);
  assert.match(main, /renderPoolHealth\(report\)/);
  // Best time section (11).
  assert.match(html, /11 — BEST TIME TO TRADE/);
  assert.match(html, /id="best-hour-list"/);
  assert.match(html, /id="best-hour-note"/);
  assert.match(main, /function renderBestTime\(report\)/);
  assert.match(main, /renderBestTime\(report\)/);
  // Execution receipt section (13) after compare (12).
  assert.match(html, /13 — EXECUTION RECEIPT/);
  assert.match(html, /id="receipt-rows"/);
  assert.match(html, /id="copy-receipt"/);
  assert.match(html, /id="receipt-status"/);
  assert.match(main, /function renderReceipt\(report, label\)/);
  assert.match(main, /renderReceipt\(report, label\)/);
  assert.match(main, /buildReceiptText\(report, label\)/);
  assert.match(main, /els\.copyReceipt\.addEventListener\("click"/);
  assert.match(main, /navigator\.clipboard\.writeText\(currentReceiptText\)/);
  // Styling for the receipt card and health bands.
  assert.match(css, /\.receipt-card \{/);
  assert.match(css, /\.bar-fill\.healthy \{/);
  assert.match(css, /\.bar-fill\.risky \{/);
  assert.match(css, /\.health-risky \{/);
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
