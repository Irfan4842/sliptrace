// UI regression tests for the "Check my wallet" flow (Dec 2026): a user
// pasting their own wallet must never be scolded. The wallet box's
// primary button runs the live wallet check when a server serves the
// page and says so in one line when it does not. "Load demo sample"
// always loads the bundled sample, whatever is in the input. The live
// check's 404 must point a wallet address at the wallet check above.
// File-level assertions on the shipped source (no browser needed).
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("../../..", import.meta.url)));
const read = (rel) => readFileSync(resolve(root, rel), "utf8");

test("wallet box: primary button is Check my wallet; demo sample is separate", () => {
  const html = read("app/index.html");
  assert.match(html, /id="check-wallet"[^>]*class="button primary"[^>]*>Check my wallet</);
  assert.match(html, /id="load-sample"[^>]*>Load demo sample</);
  // The demo button is NOT the primary action anymore.
  assert.doesNotMatch(html, /id="load-sample"[^>]*class="button primary"/);
});

test("Check my wallet: live report when served, one honest line when not", () => {
  const main = read("app/main.js");
  assert.match(main, /els\.checkWallet\.addEventListener\("click"/);
  assert.match(main, /let serverAvailable = false/);
  // detectServer flips the flag when /api/health answers.
  assert.match(main, /serverAvailable = true/);
  // The shared fetch hits /api/report and renders a live-server report.
  assert.match(main, /function fetchLiveWalletReport\(address, statusEl\)/);
  assert.match(main, /\/api\/report\?wallet=/);
  assert.match(main, /sample\.source = "live-server"/);
  // No server: exactly one short line, address stays in the box.
  assert.match(
    main,
    /Live wallet check needs the public demo link — open it to check this wallet live\./,
  );
  // Bad input: one short line, no scolding.
  assert.match(main, /Paste a Solana wallet address first\./);
  // The old scolding warning is gone entirely.
  assert.doesNotMatch(main, /is not the bundled sample/);
  assert.doesNotMatch(main, /That wallet \(/);
});

test("Load demo sample: always loads the bundled sample, never refuses", () => {
  const main = read("app/main.js");
  const handler = main.slice(main.indexOf('els.loadSample.addEventListener("click"'));
  assert.match(handler.slice(0, 1200), /renderReport\(sample\)/);
  assert.doesNotMatch(handler.slice(0, 1200), /typed/);
  assert.doesNotMatch(handler.slice(0, 1200), /is not the bundled sample/);
  assert.doesNotMatch(handler.slice(0, 1200), /That wallet/);
});

test("live check 404: a wallet address is pointed at the wallet check", () => {
  const main = read("app/main.js");
  assert.match(
    main,
    /No pool found at this address — if this is a wallet address, use the wallet check above, not Live check\./,
  );
  assert.doesNotMatch(main, /Not found \(404\): check the pool address or token mint/);
});

test("wallet panel: no duplicated Another-wallet paragraph", () => {
  const html = read("app/index.html");
  assert.doesNotMatch(html, /Another wallet\? Use Live check below/);
});

test("server: no env key falls back to the connector helper, key never in code", () => {
  const server = read("scripts/server.mjs");
  assert.match(server, /function runHelper\(wallet, maxTrades\)/);
  assert.match(server, /capture-sample\.py/);
  assert.match(server, /execFile\(/);
  // No shell: argv array, never a shell string.
  assert.doesNotMatch(server, /exec\(["'`]/);
  // The keyed path is still used when the env var is set.
  assert.match(server, /process\.env\.COINGECKO_API_KEY/);
  assert.match(server, /\? await buildWalletSample\(wallet, maxTrades\)/);
  assert.match(server, /: await runHelper\(wallet, maxTrades\)/);
  // No key value anywhere in the server file: the header uses the env
  // variable, never a literal.
  assert.doesNotMatch(server, /COINGECKO_API_KEY\s*=\s*["'][^"']+["']/);
  assert.match(server, /"x-cg-pro-api-key": key/);
  assert.doesNotMatch(server, /"x-cg-pro-api-key": "[^"]+"/);
});
