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

test("scroll fix: no auto-load; scrollIntoView is user-initiated only", () => {
  const main = read("app/main.js");
  assert.match(main, /history\.scrollRestoration = "manual"/);
  // The bundled sample must NEVER auto-load: no renderReport call on load.
  assert.doesNotMatch(main, /renderReport\(bundledSample\(\)/);
  assert.match(main, /function renderReport\(sample, options = \{\}\)/);
  assert.match(main, /if \(shouldScroll\) els\.reportCard\.scrollIntoView/);
  // Exactly 2 scrollIntoView calls: the gated one in renderReport, and
  // the one in activateTab("how") — both only run after a user action.
  const calls = main.match(/\.scrollIntoView\(/g) || [];
  assert.equal(calls.length, 2, `expected exactly 2 scrollIntoView calls, found ${calls.length}`);
  assert.match(main, /if \(name === "how"\)/);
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
  assert.match(html, /80\+ Healthy, 50–79 Watch, under 50 Risky/);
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

test("wallet input starts empty: no built-in address is ever prefilled", () => {
  const html = read("app/index.html");
  const main = read("app/main.js");
  // No input carries a value attribute with an address.
  assert.doesNotMatch(html, /id="wallet-input"[^>]*value="/);
  assert.doesNotMatch(html, /id="live-address"[^>]*value="/);
  assert.doesNotMatch(html, /id="server-wallet-input"[^>]*value="/);
  // renderReport must not copy the sample wallet into the input.
  assert.doesNotMatch(main, /els\.walletInput\.value = sample\.wallet/);
  // The only walletInput assignment left is the user's own connected wallet.
  const assigns = main.match(/els\.walletInput\.value = [^;]+;/g) || [];
  assert.equal(assigns.length, 1, `expected exactly 1 walletInput assignment (connect), found ${assigns.length}`);
  assert.match(assigns[0], /address/);
  // The demo note exists and names the sample only truncated.
  assert.match(html, /id="demo-note"/);
  assert.match(main, /Demo sample loaded \(wallet \$\{short\(sample\.wallet\)\}, captured /);
  assert.match(main, /paste your own wallet above to check yours/);
});

test("dial explains itself: title, meaning and A–F legend", () => {
  const html = read("app/index.html");
  const main = read("app/main.js");
  const css = read("app/styles.css");
  assert.match(html, /class="dial-title">Execution grade</);
  assert.match(html, /id="dial-meaning"/);
  assert.match(html, /id="dial-legend"/);
  assert.match(html, /<b>A<\/b> ≤10 bps/);
  assert.match(html, /<b>B<\/b> ≤25 bps/);
  assert.match(html, /<b>C<\/b> ≤50 bps/);
  assert.match(html, /<b>D<\/b> ≤100 bps/);
  assert.match(html, /<b>F<\/b> &gt;100 bps/);
  assert.match(main, /gradeMeaning/);
  assert.match(main, /els\.dialMeaning/);
  assert.match(css, /\.dial-title \{/);
  assert.match(css, /\.dial-meaning \{/);
  assert.match(css, /\.dial-legend \{/);
});

test("mobile fixes: bar rows stack, presets are tappable, long text wraps", () => {
  const css = read("app/styles.css");
  // Bar rows: label + value on line one, bar full-width below (was a
  // 120px/1fr/110px grid that squeezed the bar to ~40px on a phone).
  assert.match(css, /\.bar-row \{ grid-template-columns: 1fr auto;/);
  assert.match(css, /\.bar-row \.bar-track \{ grid-column: 1 \/ -1;/);
  // Cap preset buttons must be finger-sized.
  assert.match(css, /\.sim-presets button \{[^}]*min-height: 44px;/);
  // Long unbroken text (wallet address in the report meta) must wrap
  // instead of clipping off the side of the panel.
  assert.match(css, /\.meta \{[^}]*overflow-wrap: anywhere;/);
  assert.match(css, /code \{[^}]*overflow-wrap: anywhere;/);
});

test("clean-website UX: sticky topbar with logo and 2 links", () => {
  const html = read("app/index.html");
  const css = read("app/styles.css");
  assert.match(html, /<header class="topbar">/);
  assert.match(html, /class="brand" href="#top"/);
  assert.match(html, /<a href="#live-panel">Live check<\/a>/);
  assert.match(html, /<a href="#how-panel">How it works<\/a>/);
  assert.match(html, /<body id="top">/);
  assert.match(css, /\.topbar \{ position: sticky; top: 0;/);
});

test("clean-website UX: hero is compact — one-line headline and sub", () => {
  const html = read("app/index.html");
  assert.match(html, /<h1>Every swap has a <span class="lime">price<\/span>\. Find yours\.<\/h1>/);
  assert.match(html, /Fill price vs market price, from live CoinGecko data\./);
  assert.doesNotMatch(html, /in dollars, not vibes/);
});

test("visible tabs: 5 tabs replace the hidden details groups, Summary active by default", () => {
  const html = read("app/index.html");
  const main = read("app/main.js");
  // Only the standalone How-it-works section still uses <details>; the
  // report card has none — its features are visible as tabs.
  const groups = [...html.matchAll(/<details class="group"([^>]*)>/g)];
  assert.equal(groups.length, 1, `expected 1 collapsible group left (how-panel), found ${groups.length}`);
  const reportCard = html.slice(html.indexOf('id="report-card"'), html.indexOf('id="how-panel"'));
  assert.doesNotMatch(reportCard, /<details/);
  // The tab bar has exactly the 5 tabs, in order.
  const tabs = [...html.matchAll(/role="tab"[^>]*data-tab="(\w+)"[^>]*>([^<]*)</g)];
  assert.deepEqual(tabs.map((t) => t[1]), ["summary", "fills", "pools", "compare", "how"]);
  assert.deepEqual(tabs.map((t) => t[2]), ["Summary", "Fills", "Pools", "Compare &amp; share", "How it works"]);
  // Summary is the selected tab and its panel is the only one not hidden.
  assert.match(html, /id="tab-btn-summary"[^>]*aria-selected="true"/);
  assert.match(html, /id="tab-summary"[^>]*aria-labelledby="tab-btn-summary">/);
  for (const panel of ["fills", "pools", "compare"]) {
    assert.match(html, new RegExp(`id="tab-${panel}"[^>]*hidden`), `${panel} panel must start hidden`);
  }
  // Switching is wired: click a tab -> activateTab, which shows its panel.
  assert.match(main, /function activateTab\(name\)/);
  assert.match(main, /els\.reportTabs\.addEventListener\("click"/);
  assert.match(main, /activateTab\("summary"\)/);
  // Every feature section still exists inside a tab panel.
  for (const id of ["cap-slider", "dex-list", "dist-list", "trades-table",
    "pool-watch-list", "pool-health-list", "best-hour-list",
    "compare-file", "receipt-rows", "export-json"]) {
    assert.match(reportCard, new RegExp(`id="${id}"`), `${id} must survive the restructure`);
  }
});

test("Summary tab: verdict + stats + cap simulator + size, nothing else in it", () => {
  const html = read("app/index.html");
  const summary = html.slice(html.indexOf('id="tab-summary"'), html.indexOf('id="tab-fills"'));
  assert.match(summary, /id="verdict-text"/);
  assert.match(summary, /id="report-stats"/);
  assert.match(summary, /id="cap-slider"/);
  assert.match(summary, /id="cap-result"/);
  assert.match(summary, /id="size-cards"/);
  // Fills tab holds distribution, best/worst fills and the full table.
  const fills = html.slice(html.indexOf('id="tab-fills"'), html.indexOf('id="tab-pools"'));
  assert.match(fills, /id="dist-list"/);
  assert.match(fills, /id="best-table"/);
  assert.match(fills, /id="worst-table"/);
  assert.match(fills, /id="trades-table"/);
  // Pools tab holds DEX, buys/sells, pools to watch, health, best time.
  const pools = html.slice(html.indexOf('id="tab-pools"'), html.indexOf('id="tab-compare"'));
  assert.match(pools, /id="dex-list"/);
  assert.match(pools, /id="side-table"/);
  assert.match(pools, /id="pool-watch-list"/);
  assert.match(pools, /id="pool-health-list"/);
  assert.match(pools, /id="best-hour-list"/);
  // Compare tab holds wallet compare, receipt, share/export.
  const compare = html.slice(html.indexOf('id="tab-compare"'), html.indexOf('id="how-panel"'));
  assert.match(compare, /id="compare-file"/);
  assert.match(compare, /id="receipt-rows"/);
  assert.match(compare, /id="share-text"/);
  assert.match(compare, /id="export-json"/);
  assert.match(compare, /id="export-csv"/);
});

test("panel notes are one short line each (max 140 chars); detail lives in How-it-works", () => {
  const html = read("app/index.html");
  // Only the testing panels: everything before the how-panel section.
  const panels = html.slice(0, html.indexOf('id="how-panel"'));
  const notes = [...panels.matchAll(/<p class="note"[^>]*>([\s\S]*?)<\/p>/g)];
  assert.ok(notes.length > 5, "expected several panel notes to check");
  for (const [, raw] of notes) {
    const plain = raw.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim();
    assert.ok(
      plain.length <= 140,
      `panel note over 140 chars (${plain.length}): ${plain.slice(0, 80)}…`,
    );
  }
  // The moved detail is still on the page, inside the closed How-it-works group.
  const how = html.slice(html.indexOf('id="how-panel"'));
  assert.match(how, /top 5 pools/);
  assert.match(how, /Deep links open this page inside Phantom or Solflare/);
  assert.match(how, /holds the CoinGecko key/);
});

test("stats grid is 2 columns on mobile so Summary stays compact", () => {
  const css = read("app/styles.css");
  const mobile = css.slice(css.indexOf("@media (max-width: 720px)"));
  assert.match(mobile, /\.stats\s*\{\s*grid-template-columns:\s*1fr 1fr;/);
});

test("clean-website UX: wallet and live inputs start empty", () => {
  const html = read("app/index.html");
  assert.doesNotMatch(html, /id="wallet-input"[^>]*value="/);
  assert.doesNotMatch(html, /id="live-address"[^>]*value="/);
  assert.doesNotMatch(html, /id="server-wallet-input"[^>]*value="/);
});
