# SlipTrace redesign plan — make it feel like a clean website/tool, not a document

**Status: PLAN ONLY — no app code was changed by this pass.**
**Date:** 2026-12-06. **Base:** master at `8c37f8e` (plus the mobile-fix agent's
uncommitted changes, which were in flight when this plan was written).

## Why this is a plan, not a code change

A second agent was concurrently editing the same checkout (mobile fixes:
empty wallet input, dial labels, `gradeMeaning`). Both agents share one
working tree, so editing `app/` at the same time would have overwritten each
other's uncommitted work. This agent:

1. Created branch `redesign-clean-ux`, prototyped the topbar + compact hero,
   then **reverted those two edits in full** and deleted the branch.
2. Switched the checkout back to `master`, leaving only the other agent's
   uncommitted changes (`app/index.html`, `app/main.js`, `app/styles.css`,
   `packages/core/src/index.js`, plus their untracked `scripts/verify-mobile.mjs`).
3. Wrote this plan instead. **Do not apply it until the mobile-fix agent has
   committed and `git status` is clean.** Apply it on a fresh branch from
   that commit, and re-check every "exact text" snippet below against the
   tree at apply time — line numbers and surrounding text may have moved.

## The problem (user's words)

The site "feels like many photos uploaded inside a doc file, one after
another" — not like a website / useful tool. Root causes in the current
`app/index.html`:

- No persistent navigation; the hero is a wall of text plus a dial.
- The tool (wallet input, live check) sits below the hero, fine — but after a
  report loads, **15 numbered sections render as one long visible stack**
  (02 verdict, 03 cap simulator, 04 DEX, 05 distribution, 06 size, 07 best,
  08 worst, 09 pools to watch, 10 pool health, 11 best time, 12 compare,
  13 receipt, 14 full receipt, 15 share/export), then a full methodology
  section. That is the "doc file" feeling.
- Explanatory paragraphs repeat the same thing in several places (wallet
  note, live note, per-section notes, methodology list).

## Design decision: `<details>` groups, not tabs

Tabs need JavaScript state; `<details>`/`<summary>` needs none, so
**`app/main.js` does not change at all** — every element id, render
function, and event listener keeps working. Group the report into 4
collapsible groups; only the summary is open by default. Nothing is
deleted, only collapsed.

## Change 1 — Sticky topbar (new, `app/index.html`)

Insert immediately after the `#loader` div, before `<header class="hero">`:

```html
<header class="topbar">
  <div class="wrap topbar-inner">
    <a class="brand" href="#top"><svg class="logo-mark" aria-hidden="true"><use href="#st-logo-symbol"/></svg> SlipTrace</a>
    <nav class="topnav" aria-label="Site">
      <a href="#live-panel">Live check</a>
      <a href="#how-panel">How it works</a>
    </nav>
  </div>
</header>
```

Also change `<body>` to `<body id="top">` so the brand link returns to the
top. The topbar reuses the existing `#st-logo-symbol` (already defined in
the file) and the existing `.logo-mark` class.

## Change 2 — Compact hero (`app/index.html`, hero only)

Replace the `.mark` line + three-line `h1` + long `.sub` with:

```html
<h1>Every swap has a <span class="lime">price</span>. Find yours.</h1>
<p class="sub">Fill price vs market price, from live CoinGecko data. The difference is your hidden cost.</p>
```

Keep the two CTAs (`#cta-live` "Check a pool live", `#cta-sample") exactly
as they are, but relabel the secondary to **"Load demo sample"**. Keep the
`.hero-facts` chips (READ-ONLY / NO SIGNING / NO MONEY MOVES) and the dial
**exactly as the mobile-fix agent left it** — including its new
`.dial-title` ("Execution grade"), `#dial-meaning`, and `#dial-legend`
A–F scale. Do not touch the dial markup.

## Change 3 — Trim the tool panels to one line each (`app/index.html`)

- Wallet panel: shorten `#wallet-status` to
  "Demo sample: real CoinGecko data, captured 2026-12-05 — 10 swaps from one
  wallet. Connecting only reads your public address; nothing is signed."
  Shorten the following paragraph to
  "Another wallet? Use Live check below for a pool/token, or load a captured
  sample JSON. The browser never sees an API key."
  (The `capture-sample.py` command moves into the How-it-works details —
  see Change 5 — so it is not lost, just not on screen during testing.)
- Live panel: shorten its first `.note` to
  "Live trades and minute OHLCV, straight from GeckoTerminal in your browser
  — no key, no server, nothing signed."
  Keep `#live-env-status`, `#live-status`, and the server-wallet box untouched.
- **Do not reintroduce a prefilled wallet address.** `#wallet-input` and
  `#live-address` must start empty (placeholder only). The bundled demo
  sample still auto-loads as the demo report; its address is shown only
  truncated in the `#demo-note` line the mobile-fix agent added.

## Change 4 — Collapse the report into 4 `<details>` groups (`app/index.html`)

Inside `<section id="report-card">`, keep the `02 — THE VERDICT` eyebrow,
`#live-badge`, `#report-meta`, `#verdict-text`, and `#report-stats` visible
at the top of the card (they are the summary a user needs while testing).
Wrap everything after `#report-stats` in four groups. Keep every existing
eyebrow, heading, id, and note inside the groups — only the wrapping and
the per-group one-line summary change:

```html
<details class="group" open>
  <summary>Summary — what a cap would have saved, and did size cause it?</summary>
  <!-- 03 cap simulator (keep its h3 + controls + #cap-result; shorten its
       note to: "Same swaps, re-priced with no fill allowed past your cap.
       A what-if — it never changes your real trades.")
       + 06 size vs slippage (#size-verdict, #size-cards) -->
</details>

<details class="group">
  <summary>Fills — distribution, best and worst fills, every priced swap</summary>
  <!-- 05 distribution (#dist-list; drop its note, the summary line says it)
       + 07 best fills (#best-table; keep its one-line note)
       + 08 worst fills (#worst-table)
       + 14 full receipt (filters + #trades-table + #unpriced-note) -->
</details>

<details class="group">
  <summary>Pools — where the cost lives, and how healthy each pool is</summary>
  <!-- 04 DEX (#dex-list; one-line note kept)
       + Buys vs sells (#side-table; drop its note)
       + 09 pools to watch (#pool-watch-list, #pool-watch-note)
       + 10 pool health (#pool-health-list, #pool-health-note; keep the
         formula line — it explains the score)
       + 11 best time (#best-hour-list, #best-hour-note) -->
</details>

<details class="group">
  <summary>Compare &amp; share — another wallet, receipt, export</summary>
  <!-- 12 compare (#compare-file, #clear-compare, #compare-status,
       #compare-result; shorten its note to one line)
       + 13 receipt (#receipt-card, #copy-receipt, #receipt-status;
         shorten its note to: "Every number is from this report — nothing
         added, nothing guessed.")
       + 15 share & export (#share-text, #copy-share, #export-json,
         #export-csv, #export-status) -->
</details>
```

Rules for the wrapping:

- The **Summary group is the only one with `open`**; the other three start
  closed. A user opening the page (or loading a report) sees: topbar, small
  hero, wallet input, live check, verdict + stats + cap simulator — and
  nothing else until they tap a group open.
- No element id is renamed, removed, or duplicated. `app/main.js` renders
  into the same ids whether a `<details>` is open or closed.
- Keep the numbered eyebrows (03, 04, … 15) inside the groups as they are —
  `packages/core/test/ui.test.js` asserts on several of them
  ("09 — POOLS TO WATCH", "10 — POOL HEALTH", "11 — BEST TIME TO TRADE",
  "12 — COMPARE WALLETS", "13 — EXECUTION RECEIPT").

## Change 5 — Methodology becomes a collapsed `<details>` (`app/index.html`)

Change the methodology `<section class="panel" aria-label="Methodology">`
to `<section class="panel" id="how-panel" aria-label="Methodology">` and
wrap its contents in:

```html
<details class="group">
  <summary>How it works — method, limits, and how to check another wallet</summary>
  <!-- existing <h2>The receipt, explained</h2>, the 5-step <ol>, the
       limitations <ul>, and the attribution note, unchanged -->
  <p class="note">Another wallet, server-side: <code>python3 scripts/capture-sample.py --wallet &lt;address&gt;</code> (uses the registered CoinGecko connection), then "Load a captured sample JSON".</p>
</details>
```

This is the `#how-panel` target of the topbar link. It starts **closed**.

## Change 6 — CSS (`app/styles.css`, append)

```css
/* Sticky topbar: logo + 2 links, always reachable. */
.topbar { position: sticky; top: 0; z-index: 40; background: var(--navy); border-bottom: 2px solid var(--lime); }
.topbar-inner { display: flex; align-items: center; justify-content: space-between; min-height: 52px; }
.brand { display: inline-flex; align-items: center; gap: 2px; color: #fff; font-weight: 800; font-size: 1.05rem; text-decoration: none; letter-spacing: -0.01em; }
.brand .logo-mark { margin-right: 6px; }
.topnav { display: flex; gap: 18px; }
.topnav a { color: #c7d2e0; text-decoration: none; font-weight: 600; font-size: 0.92rem; }
.topnav a:hover { color: var(--lime); }

/* Compact hero: one line of headline, one line of subtext. */
.hero { padding: 22px 0 20px; }
.hero h1 { font-size: 2.1rem; }

/* Anchored sections must not hide under the sticky topbar. */
#live-panel, #wallet-panel, #how-panel, #report-card { scroll-margin-top: 64px; }

/* Collapsible report groups: the tool, not a document. */
.group { border: 1px solid var(--line); border-radius: 12px; padding: 0 16px 4px; margin: 14px 0; background: #fff; }
.group > summary { cursor: pointer; font-weight: 700; font-size: 1.05rem; padding: 14px 0 10px; list-style-position: inside; }
.group > summary:hover { color: var(--lime-dark); }
.group[open ] > summary { border-bottom: 1px solid var(--line); margin-bottom: 10px; }
```

And in the existing `@media (max-width: 720px)` block, add:
`.hero h1 { font-size: 1.7rem; }` (replacing the current `2rem` there, since
the headline is now one line).

## Change 7 — New UI tests (`packages/core/test/ui.test.js`, append)

File-level tests in the existing style (read the source, assert the
properties the redesign depends on):

```js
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

test("clean-website UX: only the summary group is open by default", () => {
  const html = read("app/index.html");
  const groups = [...html.matchAll(/<details class="group"([^>]*)>/g)];
  assert.equal(groups.length, 5, `expected 5 collapsible groups (4 report + how-it-works), found ${groups.length}`);
  const open = groups.filter((g) => /\bopen\b/.test(g[1]));
  assert.equal(open.length, 1, `expected exactly 1 group open by default, found ${open.length}`);
  assert.match(open[0][0], /Summary/);
  // Every feature section still exists inside a group.
  for (const id of ["cap-slider", "dex-list", "dist-list", "trades-table",
    "pool-watch-list", "pool-health-list", "best-hour-list",
    "compare-file", "receipt-rows", "export-json"]) {
    assert.match(html, new RegExp(`id="${id}"`), `${id} must survive the restructure`);
  }
});

test("clean-website UX: wallet and live inputs start empty", () => {
  const html = read("app/index.html");
  assert.doesNotMatch(html, /id="wallet-input"[^>]*value="/);
  assert.doesNotMatch(html, /id="live-address"[^>]*value="/);
  assert.doesNotMatch(html, /id="server-wallet-input"[^>]*value="/);
});
```

Note: the "5 groups" count assumes the methodology `<details>` is the
fifth. If the applier changes the grouping, update the count in the test
to match — but keep the rule "exactly one open by default, and it is the
Summary".

## Verification (after applying, on the fresh branch)

```bash
npm test                    # must pass, including the 4 new tests above
node scripts/verify-scroll.mjs   # must PASS: 0 scrollIntoView on load, scrollTo(0,0), grade C
npm run build:preview       # rebuild dist/sliptrace-preview.html
```

Also verify by hand in the rebuilt preview: open at top; only the summary
group is open; tapping "Pools", "Fills", "Compare & share" opens each one
and every control inside still works (cap slider, filters, copy receipt,
compare file input); topbar stays visible while scrolling; the two topbar
links land on the live panel and the How-it-works details (and open it —
note: an anchor to a closed `<details>` does not auto-open it in all
browsers; if the applier finds the How-it-works link lands on a closed
panel, add a 3-line click handler in main.js that opens it — that is the
one acceptable main.js change, and it must be reported as such).

## What must NOT change

- Bundled sample totals: 10 swaps, $5,592.30, $20.50, 36.66 bps, grade C.
- Page opens at the top (existing scroll fix: `scrollRestoration = "manual"`,
  `scrollTo(0, 0)` on load, `renderReport` scrolls only on explicit clicks).
- No feature deleted: cap simulator, DEX, distribution, buys/sells, size,
  best/worst fills, pools to watch, pool health, best time, wallet compare,
  receipt, full trades table, share/export, methodology — all reachable.
- No data invented; no new numbers; no API key anywhere near the browser.
- Navy+lime design; the ribbon-S logo; the dial exactly as the mobile-fix
  agent left it (title, meaning line, A–F legend).
- Wallet/live inputs start empty — never prefill an address again.

## What this plan did NOT do

- No app code edited, no commit made, no deploy, no publish, no submit.
- No `npm test` / `verify-scroll` / preview build was run for this redesign
  (the tree was mid-edit by the other agent, so results would not have been
  this pass's). The applier must run the verification section above.
- The `redesign-clean-ux` branch was created and then deleted (it had no
  commits); the checkout was returned to `master` with only the other
  agent's uncommitted changes in place.
