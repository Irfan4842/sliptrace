// UI regression tests for the empty-default pivot (Dec 2026): the page
// opens with NO report loaded, the demo sample loads only on tap, the
// report is shown through visible tabs, and the market ticker shows
// live prices or says plainly that it cannot — never invented numbers.
// File-level assertions on the shipped source (no browser needed); the
// real renders are covered by scripts/verify-mobile.mjs,
// scripts/verify-desktop.mjs and scripts/verify-tapthrough.mjs.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("../../..", import.meta.url)));
const read = (rel) => readFileSync(resolve(root, rel), "utf8");

test("empty default: no report loads on open — report hidden, empty state shown", () => {
  const html = read("app/index.html");
  const main = read("app/main.js");
  // The report card starts hidden and the empty state is visible.
  assert.match(html, /id="report-card"[^>]*hidden/);
  assert.match(html, /id="report-empty"/);
  assert.match(html, /No report yet — paste an address above, or load the demo sample\./);
  assert.doesNotMatch(html, /id="report-empty"[^>]*hidden/);
  // Nothing auto-loads: no renderReport call outside a user event handler.
  assert.doesNotMatch(main, /renderReport\(bundledSample\(\)/);
  // renderReport is what hides the empty state and shows the report.
  assert.match(main, /els\.reportEmpty\.hidden = true/);
  assert.match(main, /els\.reportCard\.hidden = false/);
  // The dial starts with no grade letter — "—" and a plain instruction.
  assert.match(html, /id="dial-grade">—</);
  assert.match(html, /Load the sample to see your grade/);
});

test("empty default: no report numbers ship in the visible HTML", () => {
  const html = read("app/index.html");
  // No bundled totals may appear in the page markup itself (the sample
  // lives only in the JS bundle, loaded on tap).
  assert.doesNotMatch(html, /5,592\.30/);
  assert.doesNotMatch(html, /20\.50/);
  assert.doesNotMatch(html, /36\.66 bps/);
  // The wallet note no longer advertises the sample's swap count on load.
  assert.doesNotMatch(html, /10 swaps \(5 Dec 2026\)/);
});

test("demo sample: a button loads the bundled sample only when tapped", () => {
  const html = read("app/index.html");
  const main = read("app/main.js");
  assert.match(html, /id="load-sample"[^>]*>Load demo sample</);
  assert.match(html, /id="cta-sample"[^>]*>Load demo sample</);
  assert.match(main, /els\.loadSample\.addEventListener\("click"/);
  assert.match(main, /els\.ctaSample\.addEventListener\("click"/);
  assert.match(main, /els\.loadSample\.click\(\)/);
  // The handler renders the bundled sample through renderReport.
  const handler = main.slice(main.indexOf('els.loadSample.addEventListener("click"'));
  assert.match(handler.slice(0, 1500), /renderReport\(sample\)/);
});

test("3-step explainer: one short plain line per step, in the hero", () => {
  const html = read("app/index.html");
  const steps = html.match(/<ol class="steps"[^>]*>([\s\S]*?)<\/ol>/);
  assert.ok(steps, "3-step explainer must exist");
  const items = [...steps[1].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) =>
    m[1].replace(/<[^>]+>/g, "").trim(),
  );
  assert.equal(items.length, 3, `expected 3 steps, found ${items.length}`);
  assert.match(items[0], /Step 1.*paste a wallet address or pool/i);
  assert.match(items[1], /Step 2.*tap Check/i);
  assert.match(items[2], /Step 3.*grade.*hidden cost in dollars/i);
  for (const line of items) {
    assert.ok(line.length <= 80, `step line too long (${line.length}): ${line}`);
  }
});

test("ticker: strip exists with empty price cells — no hardcoded prices", () => {
  const html = read("app/index.html");
  assert.match(html, /id="ticker"/);
  for (const coin of ["sol", "btc", "eth", "bonk"]) {
    assert.match(html, new RegExp(`id="ticker-${coin}-price">—<`));
  }
  assert.match(html, /id="ticker-status">Loading market prices…</);
  // No price may be baked into the markup.
  assert.doesNotMatch(html, /ticker-price">\$[\d,]/);
});

test("ticker: keyless live endpoints, 60s refresh, honest blocked message", () => {
  const main = read("app/main.js");
  // Primary: CoinGecko simple price for all four coins, price + 24h change.
  assert.match(main, /api\.coingecko\.com\/api\/v3\/simple\/price\?ids=solana,bitcoin,ethereum,bonk&vs_currencies=usd&include_24hr_change=true/);
  // Fallback: GeckoTerminal simple token_price for SOL + BONK.
  assert.match(main, /api\.geckoterminal\.com\/api\/v2\/simple\/networks\/solana\/token_price\//);
  assert.match(main, /So11111111111111111111111111111111111111112/);
  assert.match(main, /DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263/);
  // Refresh every 60 seconds; timestamp shown as UTC.
  assert.match(main, /setInterval\(fetchTicker, 60000\)/);
  assert.match(main, /Live · updated \$\{new Date\(\)\.toISOString\(\)\.slice\(11, 19\)\} UTC/);
  // Blocked (file preview): say so, never invent a price.
  assert.match(main, /Market prices need the live demo link — open the public link/);
  assert.match(main, /function fetchTicker\(\)/);
  // The fallback renders price only — change stays "—", never guessed.
  assert.match(main, /renderTickerPrice\(coin, price, null\)/);
});

test("ticker styling: strip, up/down change colours, mobile-safe", () => {
  const css = read("app/styles.css");
  assert.match(css, /\.ticker \{/);
  assert.match(css, /\.ticker-inner \{/);
  assert.match(css, /\.ticker-change\.up \{/);
  assert.match(css, /\.ticker-change\.down \{/);
  assert.match(css, /\.tabbar \{/);
  assert.match(css, /\.tabbar button\[aria-selected="true"\] \{/);
  assert.match(css, /\.empty-state \{/);
  assert.match(css, /\.steps \{/);
});
