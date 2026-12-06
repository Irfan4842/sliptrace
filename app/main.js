// SlipTrace browser UI. Live pool/token checks call the keyless
// GeckoTerminal API (api.geckoterminal.com) directly — no key involved.
// Wallet-level live lookup needs the SlipTrace server (scripts/server.mjs),
// which holds the CoinGecko key; the browser never sees it. The UI
// computes reports locally from a captured sample (bundled in the preview,
// or a JSON file produced by scripts/capture-sample.py). Wallet connect
// only reads the public address.
import {
  buildReport,
  buildReceiptText,
  candlesByPoolFromLists,
  cappedSavings,
  compareReports,
  extractOhlcvList,
  fmtShortDate,
  fmtShortDay,
  fmtShortTime,
  formatBps,
  formatUsd,
  gradeMeaning,
  mapGeckoTerminalTrades,
  poolWarningLine,
  topPoolsFromTokenResponse,
} from "../packages/core/src/index.js";

// Always open at the top: never restore a previous scroll position.
if ("scrollRestoration" in history) history.scrollRestoration = "manual";
if (typeof window !== "undefined" && window.scrollTo) window.scrollTo(0, 0);

const $ = (id) => document.querySelector(id);
const els = {
  walletInput: $("#wallet-input"),
  checkWallet: $("#check-wallet"),
  loadSample: $("#load-sample"),
  connectWallet: $("#connect-wallet"),
  sampleFile: $("#sample-file"),
  walletStatus: $("#wallet-status"),
  demoNote: $("#demo-note"),
  liveMode: $("#live-mode"),
  liveMax: $("#live-max"),
  liveAddress: $("#live-address"),
  liveCheck: $("#live-check"),
  liveStatus: $("#live-status"),
  liveEnvStatus: $("#live-env-status"),
  tryLivePool: $("#try-live-pool"),
  serverWalletBox: $("#server-wallet-box"),
  serverWalletInput: $("#server-wallet-input"),
  serverWalletCheck: $("#server-wallet-check"),
  serverWalletStatus: $("#server-wallet-status"),
  liveBadge: $("#live-badge"),
  reportCard: $("#report-card"),
  reportEmpty: $("#report-empty"),
  reportTabs: $("#report-tabs"),
  ctaSample: $("#cta-sample"),
  reportMeta: $("#report-meta"),
  verdictText: $("#verdict-text"),
  reportStats: $("#report-stats"),
  dialArc: $("#dial-arc"),
  dialNeedle: $("#dial-needle"),
  dialGrade: $("#dial-grade"),
  dialMeaning: $("#dial-meaning"),
  dialBps: $("#dial-bps"),
  capSlider: $("#cap-slider"),
  capInput: $("#cap-input"),
  capOutput: $("#cap-output"),
  capPresets: $("#cap-presets"),
  capResult: $("#cap-result"),
  dexList: $("#dex-list"),
  sideBody: document.querySelector("#side-table tbody"),
  distList: $("#dist-list"),
  sideFilter: $("#side-filter"),
  sortSelect: $("#sort-select"),
  sizeVerdict: $("#size-verdict"),
  sizeCards: $("#size-cards"),
  bestBody: document.querySelector("#best-table tbody"),
  worstBody: document.querySelector("#worst-table tbody"),
  poolWatchList: $("#pool-watch-list"),
  poolWatchNote: $("#pool-watch-note"),
  poolHealthList: $("#pool-health-list"),
  poolHealthNote: $("#pool-health-note"),
  bestHourList: $("#best-hour-list"),
  bestHourNote: $("#best-hour-note"),
  receiptRows: $("#receipt-rows"),
  copyReceipt: $("#copy-receipt"),
  receiptStatus: $("#receipt-status"),
  compareFile: $("#compare-file"),
  compareStatus: $("#compare-status"),
  compareResult: $("#compare-result"),
  compareVerdict: $("#compare-verdict"),
  compareHeadA: $("#compare-head-a"),
  compareHeadB: $("#compare-head-b"),
  compareBody: document.querySelector("#compare-table tbody"),
  clearCompare: $("#clear-compare"),
  tradesBody: document.querySelector("#trades-table tbody"),
  unpricedNote: $("#unpriced-note"),
  shareText: $("#share-text"),
  copyShare: $("#copy-share"),
  exportJson: $("#export-json"),
  exportCsv: $("#export-csv"),
  exportStatus: $("#export-status"),
  tickerStatus: $("#ticker-status"),
};

// ---- Report tabs: the tab labels show the features. Summary is active
// by default. "How it works" shows the methodology section below the
// report (it is the only panel that also exists with no report loaded).
const TAB_PANELS = ["summary", "fills", "pools", "compare"];
function activateTab(name) {
  document.querySelectorAll("#report-tabs [role='tab']").forEach((button) => {
    button.setAttribute("aria-selected", button.dataset.tab === name ? "true" : "false");
  });
  for (const panel of TAB_PANELS) {
    const el = document.getElementById(`tab-${panel}`);
    if (el) el.hidden = panel !== name;
  }
  if (name === "how") {
    document.querySelector("#how-panel details")?.setAttribute("open", "");
    document.querySelector("#how-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}
els.reportTabs.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-tab]");
  if (!button) return;
  activateTab(button.dataset.tab);
});

// ---- Live market ticker (keyless, live prices only — never invented) ----
// Primary: CoinGecko simple price for all four coins (price + 24h change).
// Fallback: GeckoTerminal simple token_price for SOL + BONK (price only,
// no 24h change there — the change cell then stays "—", never guessed).
// If both fail (e.g. a file preview blocking live calls), the strip says
// so plainly and every price cell stays "—".
const TICKER_COINS = [
  { id: "solana", priceEl: "#ticker-sol-price", changeEl: "#ticker-sol-change" },
  { id: "bitcoin", priceEl: "#ticker-btc-price", changeEl: "#ticker-btc-change" },
  { id: "ethereum", priceEl: "#ticker-eth-price", changeEl: "#ticker-eth-change" },
  { id: "bonk", priceEl: "#ticker-bonk-price", changeEl: "#ticker-bonk-change" },
];
const GT_TOKEN_PRICE_MINTS = {
  solana: "So11111111111111111111111111111111111111112",
  bonk: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
};

function fmtTickerPrice(value) {
  if (value >= 100) return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (value >= 1) return `$${value.toFixed(2)}`;
  return `$${value.toPrecision(3)}`;
}

function renderTickerPrice(coin, price, change24h) {
  const priceEl = document.querySelector(coin.priceEl);
  const changeEl = document.querySelector(coin.changeEl);
  if (priceEl && typeof price === "number" && Number.isFinite(price)) {
    priceEl.textContent = fmtTickerPrice(price);
  }
  if (changeEl) {
    if (typeof change24h === "number" && Number.isFinite(change24h)) {
      changeEl.textContent = `${change24h >= 0 ? "+" : ""}${change24h.toFixed(2)}%`;
      changeEl.classList.toggle("up", change24h >= 0);
      changeEl.classList.toggle("down", change24h < 0);
    } else {
      changeEl.textContent = "—";
      changeEl.classList.remove("up", "down");
    }
  }
}

function stampTickerLive() {
  setText(els.tickerStatus, `Live · updated ${new Date().toISOString().slice(11, 19)} UTC`);
}

async function fetchTicker() {
  try {
    const response = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=solana,bitcoin,ethereum,bonk&vs_currencies=usd&include_24hr_change=true",
      { mode: "cors", credentials: "omit", headers: { Accept: "application/json" } },
    );
    if (!response.ok) throw new Error(`CoinGecko HTTP ${response.status}`);
    const data = await response.json();
    let priced = 0;
    for (const coin of TICKER_COINS) {
      const row = data?.[coin.id];
      if (row && typeof row.usd === "number") {
        renderTickerPrice(coin, row.usd, row.usd_24h_change);
        priced += 1;
      }
    }
    if (priced === 0) throw new Error("CoinGecko returned no prices");
    stampTickerLive();
    return;
  } catch {
    // Fall through to the GeckoTerminal fallback below.
  }
  try {
    const mints = Object.values(GT_TOKEN_PRICE_MINTS).join(",");
    const response = await fetch(
      `https://api.geckoterminal.com/api/v2/simple/networks/solana/token_price/${mints}`,
      { mode: "cors", credentials: "omit", headers: { Accept: "application/json" } },
    );
    if (!response.ok) throw new Error(`GeckoTerminal HTTP ${response.status}`);
    const data = await response.json();
    const prices = data?.data?.attributes?.token_prices || {};
    let priced = 0;
    for (const coin of TICKER_COINS) {
      const mint = GT_TOKEN_PRICE_MINTS[coin.id];
      if (!mint) continue;
      const raw = prices[mint];
      const price = raw === undefined ? NaN : Number(raw);
      if (Number.isFinite(price)) {
        renderTickerPrice(coin, price, null);
        priced += 1;
      }
    }
    if (priced === 0) throw new Error("GeckoTerminal returned no prices");
    stampTickerLive();
  } catch {
    setText(
      els.tickerStatus,
      "Market prices need the live demo link — open the public link",
    );
  }
}

let currentReport = null;
let currentSample = null;

function setText(el, text) {
  el.textContent = text;
}

function short(address) {
  return address ? `${address.slice(0, 4)}…${address.slice(-4)}` : "—";
}

function fmtTime(iso) {
  // Table cells: short, human time — "5 Dec 20:51", never raw ISO.
  return fmtShortTime(iso);
}

function fmtPrice(value) {
  if (value === null || value === undefined) return "—";
  return `$${Number(value).toPrecision(6)}`;
}

function txCell(hash) {
  if (!hash) return "—";
  const a = document.createElement("a");
  a.href = `https://solscan.io/tx/${hash}`;
  a.target = "_blank";
  a.rel = "noreferrer";
  a.textContent = short(hash);
  return a;
}

function tradeRow(t, columns) {
  const row = document.createElement("tr");
  for (const value of columns) {
    const td = document.createElement("td");
    if (typeof value === "object" && value !== null) {
      td.append(value);
    } else {
      td.textContent = value;
    }
    row.append(td);
  }
  return row;
}

// Semicircle gauge: arc length ~251.3 (r=80). Needle sweeps -90..+90deg
// for 0..100+ bps of weighted slippage.
const ARC_LENGTH = Math.PI * 80;
function renderDial(report) {
  const bps = report.weightedSlippageBps;
  const clamped = bps === null ? 0 : Math.max(0, Math.min(100, bps));
  els.dialArc.style.strokeDasharray = `${(clamped / 100) * ARC_LENGTH} ${ARC_LENGTH}`;
  els.dialNeedle.setAttribute("transform", `rotate(${-90 + (clamped / 100) * 180} 100 108)`);
  setText(els.dialGrade, report.grade ?? "—");
  const meaning = gradeMeaning(report.grade);
  setText(
    els.dialMeaning,
    report.grade ? `${report.grade} — ${meaning}` : "No grade — nothing priced",
  );
  setText(
    els.dialBps,
    bps === null ? "No priced swaps — no grade" : `${formatBps(bps)} weighted slippage`,
  );
}

function renderStats(report) {
  const stats = [
    ["Execution grade", report.grade ?? "No grade", false],
    ["Total volume", formatUsd(report.totalVolumeUsd), false],
    ["Total hidden cost", formatUsd(report.totalHiddenCostUsd), report.totalHiddenCostUsd > 0],
    ["Weighted slippage", formatBps(report.weightedSlippageBps), false],
    ["Swaps priced", `${report.pricedCount} of ${report.tradeCount}`, false],
  ];
  els.reportStats.innerHTML = "";
  for (const [label, value, isCost] of stats) {
    const div = document.createElement("div");
    div.className = `stat${isCost ? " cost" : ""}`;
    const strong = document.createElement("strong");
    strong.textContent = value;
    const span = document.createElement("span");
    span.textContent = label;
    div.append(strong, span);
    els.reportStats.append(div);
  }
}

function barRow(label, sub, valueText, fraction, saved, fillClass = "") {
  const row = document.createElement("div");
  row.className = "bar-row";
  const labelEl = document.createElement("div");
  labelEl.className = "bar-label";
  labelEl.textContent = label;
  const subEl = document.createElement("span");
  subEl.className = "bar-sub";
  subEl.textContent = sub;
  labelEl.append(subEl);
  const track = document.createElement("div");
  track.className = "bar-track";
  const fill = document.createElement("div");
  fill.className = `bar-fill${saved ? " saved" : ""}${fillClass ? ` ${fillClass}` : ""}`;
  fill.style.width = `${Math.max(0, Math.min(100, fraction * 100)).toFixed(1)}%`;
  track.append(fill);
  const valueEl = document.createElement("div");
  valueEl.className = "bar-value";
  valueEl.textContent = valueText;
  row.append(labelEl, track, valueEl);
  return row;
}

function renderDex(report) {
  els.dexList.innerHTML = "";
  const maxCost = Math.max(0, ...report.costByDex.map((d) => Math.abs(d.totalHiddenCostUsd)));
  for (const d of report.costByDex) {
    els.dexList.append(
      barRow(
        d.dex,
        `${d.tradeCount} swap${d.tradeCount === 1 ? "" : "s"} · ${d.poolCount} pool${d.poolCount === 1 ? "" : "s"} · ${formatBps(d.weightedSlippageBps)}`,
        formatUsd(d.totalHiddenCostUsd),
        maxCost > 0 ? Math.abs(d.totalHiddenCostUsd) / maxCost : 0,
        d.totalHiddenCostUsd < 0,
      ),
    );
  }
  if (report.costByDex.length === 0) setText(els.dexList, "No priced swaps.");
}

function renderSide(report) {
  els.sideBody.innerHTML = "";
  for (const row of report.sideBreakdown) {
    const tr = document.createElement("tr");
    const cells = [
      row.kind,
      String(row.tradeCount),
      formatUsd(row.totalVolumeUsd),
      formatUsd(row.totalHiddenCostUsd),
      formatBps(row.weightedSlippageBps),
    ];
    for (const text of cells) {
      const td = document.createElement("td");
      td.textContent = text;
      tr.append(td);
    }
    if (row.totalHiddenCostUsd > 0) tr.children[3].className = "pos";
    if (row.totalHiddenCostUsd < 0) tr.children[3].className = "neg";
    els.sideBody.append(tr);
  }
}

function confidenceLabel(t) {
  if (t.status !== "ok") return "No market price";
  return t.marketPriceEdge ? "Edge · nearest candle" : "Interpolated";
}

function visibleTrades() {
  if (!currentReport) return [];
  const side = els.sideFilter.value;
  const rows = currentReport.trades.filter(
    (t) => side === "all" || t.kind === side,
  );
  const sort = els.sortSelect.value;
  const by = {
    "time-desc": (a, b) => b.timestampMs - a.timestampMs,
    "cost-desc": (a, b) => (b.hiddenCostUsd ?? -Infinity) - (a.hiddenCostUsd ?? -Infinity),
    "slippage-desc": (a, b) => (b.slippageBps ?? -Infinity) - (a.slippageBps ?? -Infinity),
    "volume-desc": (a, b) => b.volumeUsd - a.volumeUsd,
  }[sort];
  return [...rows].sort(by);
}

function renderTrades() {
  els.tradesBody.innerHTML = "";
  for (const t of visibleTrades()) {
    const row = tradeRow(t, [
      fmtTime(t.blockTimestamp),
      t.kind,
      formatUsd(t.volumeUsd),
      fmtPrice(t.fillPriceUsd),
      t.marketPriceUsd === null ? "—" : fmtPrice(t.marketPriceUsd),
      formatBps(t.slippageBps),
      formatUsd(t.hiddenCostUsd),
      confidenceLabel(t),
      txCell(t.txHash),
    ]);
    if (typeof t.slippageBps === "number" && t.slippageBps > 0) row.children[5].className = "pos";
    if (typeof t.slippageBps === "number" && t.slippageBps < 0) row.children[5].className = "neg";
    if (typeof t.hiddenCostUsd === "number" && t.hiddenCostUsd > 0) row.children[6].className = "pos";
    if (typeof t.hiddenCostUsd === "number" && t.hiddenCostUsd < 0) row.children[6].className = "neg";
    els.tradesBody.append(row);
  }
}

// Pools to watch: worst first, flagged pools in red with a plain-language
// warning. When nothing crosses the line, say so — never invent a warning.
function renderPoolWatch(report) {
  const pools = report.poolBreakdown || [];
  els.poolWatchList.innerHTML = "";
  if (pools.length === 0) {
    setText(els.poolWatchNote, "No pools in this report.");
    return;
  }
  const maxCost = Math.max(0, ...pools.map((p) => Math.abs(p.totalHiddenCostUsd)));
  for (const pool of pools) {
    const wrap = document.createElement("div");
    wrap.className = pool.warning ? "warn-card" : "pool-row";
    if (pool.warning) {
      const title = document.createElement("p");
      title.className = "warn-title";
      title.textContent = `⚠ Pool ${short(pool.poolAddress)} (${pool.dex}) — flagged`;
      wrap.append(title);
    }
    wrap.append(
      barRow(
        `${short(pool.poolAddress)} · ${pool.dex}`,
        `${pool.tradeCount} swap${pool.tradeCount === 1 ? "" : "s"} · ${formatUsd(pool.totalVolumeUsd)} volume · ${formatBps(pool.weightedSlippageBps)}`,
        formatUsd(pool.totalHiddenCostUsd),
        maxCost > 0 ? Math.abs(pool.totalHiddenCostUsd) / maxCost : 0,
        pool.totalHiddenCostUsd < 0,
      ),
    );
    if (pool.warning) {
      const line = document.createElement("p");
      line.className = "warn-line";
      line.textContent = poolWarningLine(pool);
      wrap.append(line);
    }
    els.poolWatchList.append(wrap);
  }
  const flagged = pools.filter((p) => p.warning).length;
  setText(
    els.poolWatchNote,
    flagged > 0
      ? `${flagged} pool${flagged === 1 ? "" : "s"} crossed the warning line in this report.`
      : "No pool crossed the warning line in this report.",
  );
}

// Pool health: one 0-100 score per pool from its own fills. The bar is
// green/amber/red by band; a pool with nothing priced gets no score.
function renderPoolHealth(report) {
  const pools = report.poolHealth || [];
  els.poolHealthList.innerHTML = "";
  if (pools.length === 0) {
    setText(els.poolHealthNote, "No pools in this report.");
    return;
  }
  for (const pool of pools) {
    if (pool.score === null) {
      const p = document.createElement("p");
      p.className = "note";
      p.textContent = `Pool ${short(pool.poolAddress)} (${pool.dex}) — No score — nothing priced.`;
      els.poolHealthList.append(p);
      continue;
    }
    const bandClass = pool.band === "Healthy" ? "healthy" : pool.band === "Watch" ? "watch" : "risky";
    const row = barRow(
      `${short(pool.poolAddress)} · ${pool.dex}`,
      `${pool.tradeCount} swap${pool.tradeCount === 1 ? "" : "s"} · ${formatUsd(pool.totalVolumeUsd)} volume · ${formatBps(pool.weightedSlippageBps)}${pool.unpricedCount > 0 ? ` · ${pool.unpricedCount} unpriced` : ""}`,
      `${pool.score.toFixed(1)} · ${pool.band}`,
      pool.score / 100,
      false,
      bandClass,
    );
    row.querySelector(".bar-value").classList.add(`health-${bandClass}`);
    els.poolHealthList.append(row);
  }
  const risky = pools.filter((p) => p.band === "Risky").length;
  setText(
    els.poolHealthNote,
    risky > 0
      ? `${risky} pool${risky === 1 ? "" : "s"} in this report score${risky === 1 ? "s" : ""} below 50 (Risky). Scores come only from each pool's own fills in this report.`
      : "Every scored pool in this report is Healthy or Watch — none scored below 50.",
  );
}

// Best time to trade: hourly bars plus the plain-language line. The
// summary already handles too-small and single-hour reports.
function renderBestTime(report) {
  const summary = report.bestHour;
  els.bestHourList.innerHTML = "";
  if (!summary || summary.hours.length === 0) {
    setText(els.bestHourNote, "No priced swaps to group by hour.");
    return;
  }
  const maxVolume = Math.max(1, ...summary.hours.map((h) => h.totalVolumeUsd));
  for (const hour of summary.hours) {
    const isBest = summary.best && hour.hour === summary.best.hour;
    const isWorst = summary.worst && hour.hour === summary.worst.hour;
    els.bestHourList.append(
      barRow(
        `${String(hour.hour).padStart(2, "0")}:00 UTC${isBest && summary.status === "ok" ? " · cheapest" : ""}${isWorst && summary.status === "ok" ? " · priciest" : ""}`,
        `${hour.tradeCount} swap${hour.tradeCount === 1 ? "" : "s"} · ${formatUsd(hour.totalVolumeUsd)} volume`,
        formatBps(hour.weightedSlippageBps),
        hour.totalVolumeUsd / maxVolume,
        hour.weightedSlippageBps < 0,
      ),
    );
  }
  setText(els.bestHourNote, summary.line);
}

// Execution receipt: a card of the report's own numbers, plus a copy
// button. The text is built by core so the card and the copied text
// can never disagree.
let currentReceiptText = "";

function renderReceipt(report, label) {
  currentReceiptText = buildReceiptText(report, label);
  const times = (report.trades || [])
    .map((t) => t.timestampMs)
    .filter((t) => Number.isFinite(t));
  const windowText =
    times.length > 0
      ? `${fmtShortDate(Math.min(...times))} to ${fmtShortDate(Math.max(...times))}`
      : "—";
  const worst = report.worstFills?.[0] || null;
  const rows = [
    ["Checked", label || report.wallet],
    ["Swaps", `${report.pricedCount} priced of ${report.tradeCount}`],
    ["Total volume", formatUsd(report.totalVolumeUsd)],
    ["Total hidden cost", formatUsd(report.totalHiddenCostUsd)],
    ["Weighted slippage", formatBps(report.weightedSlippageBps)],
    ["Grade", report.grade ?? "—"],
    ["Worst fill", worst ? `${formatBps(worst.slippageBps)} (${formatUsd(worst.hiddenCostUsd)})` : "—"],
    ["Report window", windowText],
  ];
  els.receiptRows.innerHTML = "";
  for (const [name, value] of rows) {
    const div = document.createElement("div");
    div.className = "receipt-row";
    const nameEl = document.createElement("span");
    nameEl.textContent = name;
    const valueEl = document.createElement("strong");
    valueEl.textContent = value;
    div.append(nameEl, valueEl);
    els.receiptRows.append(div);
  }
  setText(els.receiptStatus, "");
}

els.copyReceipt.addEventListener("click", async () => {
  if (!currentReceiptText) {
    setText(els.receiptStatus, "Load a report first — there is no receipt to copy yet.");
    return;
  }
  try {
    await navigator.clipboard.writeText(currentReceiptText);
    setText(els.receiptStatus, "Receipt copied to clipboard.");
  } catch {
    // Clipboard API unavailable (some in-app browsers): fall back to a
    // selectable textarea so the user can still copy by hand.
    const ta = document.createElement("textarea");
    ta.value = currentReceiptText;
    ta.readOnly = true;
    document.body.append(ta);
    ta.select();
    try {
      document.execCommand("copy");
      setText(els.receiptStatus, "Receipt selected — copy it with your keyboard (clipboard access was blocked).");
    } catch {
      setText(els.receiptStatus, "Clipboard access was blocked — select the receipt above and copy it by hand.");
    }
    ta.remove();
  }
});

// Wallet compare: this report is Wallet A; a second captured sample is
// Wallet B. Lower weighted slippage wins; the better cell in each row is
// highlighted. Loading a new report clears the comparison.
let compareResult = null;

function resetCompare() {
  compareResult = null;
  if (els.compareFile) els.compareFile.value = "";
  if (els.clearCompare) els.clearCompare.hidden = true;
  if (els.compareResult) els.compareResult.hidden = true;
  if (els.compareBody) els.compareBody.innerHTML = "";
  if (els.compareStatus) {
    setText(
      els.compareStatus,
      "No second wallet loaded yet — the comparison appears here once you load one.",
    );
  }
}

function renderCompare() {
  if (!compareResult) return;
  const { a, b, better, verdict } = compareResult;
  setText(els.compareHeadA, `Wallet A · ${short(a.wallet)}`);
  setText(els.compareHeadB, `Wallet B · ${short(b.wallet)}`);
  setText(els.compareVerdict, verdict);
  const lowerBetter = (x, y) => (x === null || y === null ? null : x < y ? "A" : y < x ? "B" : null);
  const rows = [
    ["Wallet", short(a.wallet), short(b.wallet), null],
    ["Grade", a.grade ?? "—", b.grade ?? "—", null],
    ["Swaps priced", `${a.pricedCount} of ${a.tradeCount}`, `${b.pricedCount} of ${b.tradeCount}`, null],
    ["Total volume", formatUsd(a.totalVolumeUsd), formatUsd(b.totalVolumeUsd), null],
    ["Hidden cost", formatUsd(a.totalHiddenCostUsd), formatUsd(b.totalHiddenCostUsd), lowerBetter(a.totalHiddenCostUsd, b.totalHiddenCostUsd)],
    ["Weighted slippage", formatBps(a.weightedSlippageBps), formatBps(b.weightedSlippageBps), lowerBetter(a.weightedSlippageBps, b.weightedSlippageBps)],
    ["Worst fill", formatBps(a.worstSlippageBps), formatBps(b.worstSlippageBps), lowerBetter(a.worstSlippageBps, b.worstSlippageBps)],
  ];
  els.compareBody.innerHTML = "";
  for (const [label, valueA, valueB, best] of rows) {
    const tr = document.createElement("tr");
    const labelTd = document.createElement("td");
    labelTd.textContent = label;
    const tdA = document.createElement("td");
    tdA.textContent = valueA;
    if (best === "A") tdA.className = "better";
    const tdB = document.createElement("td");
    tdB.textContent = valueB;
    if (best === "B") tdB.className = "better";
    tr.append(labelTd, tdA, tdB);
    els.compareBody.append(tr);
  }
  els.compareResult.hidden = false;
  els.clearCompare.hidden = false;
  setText(els.compareStatus, `Compared ${short(a.wallet)} (A) with ${short(b.wallet)} (B).`);
}

els.compareFile.addEventListener("change", async () => {
  const file = els.compareFile.files?.[0];
  if (!file) return;
  if (!currentReport) {
    setText(els.compareStatus, "Load a report first — the comparison needs a Wallet A.");
    els.compareFile.value = "";
    return;
  }
  try {
    const sample = JSON.parse(await file.text());
    if (!sample.wallet || !Array.isArray(sample.trades) || !sample.ohlcv_minute_by_pool) {
      throw new Error("file is not a SlipTrace sample (needs wallet, trades, ohlcv_minute_by_pool)");
    }
    if (sample.wallet === currentReport.wallet) {
      setText(
        els.compareStatus,
        `That file is the same wallet (${short(sample.wallet)}) as the report above — load a different wallet to compare.`,
      );
      return;
    }
    const otherReport = buildReport({
      wallet: sample.wallet,
      trades: sample.trades,
      candlesByPool: sample.ohlcv_minute_by_pool,
    });
    compareResult = compareReports(currentReport, otherReport);
    renderCompare();
  } catch (error) {
    setText(els.compareStatus, `Could not compare that file: ${error.message}`);
  } finally {
    els.compareFile.value = "";
  }
});

els.clearCompare.addEventListener("click", resetCompare);

function renderDistribution(report) {
  els.distList.innerHTML = "";
  const maxCount = Math.max(1, ...report.slippageDistribution.map((b) => b.count));
  for (const b of report.slippageDistribution) {
    els.distList.append(
      barRow(
        b.label,
        `${b.count} swap${b.count === 1 ? "" : "s"} · ${formatUsd(b.hiddenCostUsd)}`,
        `${b.count} · ${(b.share * 100).toFixed(0)}%`,
        b.count / maxCount,
        b.hiddenCostUsd < 0,
      ),
    );
  }
}

function renderSize(report) {
  const insight = report.sizeInsight;
  els.sizeCards.innerHTML = "";
  if (!insight) {
    setText(els.sizeVerdict, "No priced swaps to compare.");
    return;
  }
  setText(els.sizeVerdict, insight.verdict);
  const cards = [
    ["Largest swap", insight.largestVolume, false],
    ["Worst fill", insight.highestSlippage, true],
  ];
  for (const [label, trade, isWorst] of cards) {
    const div = document.createElement("div");
    div.className = `size-card${isWorst ? " worst" : ""}`;
    const strong = document.createElement("strong");
    strong.textContent = formatUsd(trade.volumeUsd);
    const kind = document.createElement("span");
    kind.textContent = `${label} · ${trade.kind} · ${formatBps(trade.slippageBps)} · cost ${formatUsd(trade.hiddenCostUsd)} · ${fmtTime(trade.blockTimestamp)} UTC`;
    div.append(strong, kind);
    els.sizeCards.append(div);
  }
}

function renderCapSimulator(report) {
  const cap = Number(els.capSlider.value);
  const result = cappedSavings(
    report.trades.filter((t) => t.status === "ok"),
    cap,
  );
  setText(els.capOutput, `${cap} bps`);
  els.capResult.innerHTML = "";
  const big = document.createElement("p");
  big.className = "big";
  big.textContent = `You would have saved ${formatUsd(result.savingsUsd)}`;
  const lines = [
    `Capped hidden cost: ${formatUsd(result.cappedTotalHiddenCostUsd)} (was ${formatUsd(report.totalHiddenCostUsd)})`,
    `Capped weighted slippage: ${formatBps(result.cappedWeightedSlippageBps)} (was ${formatBps(report.weightedSlippageBps)})`,
    result.savingsShare !== null
      ? `That is ${(result.savingsShare * 100).toFixed(1)}% of the hidden cost.`
      : "No positive hidden cost to save on.",
  ];
  els.capResult.append(big);
  for (const line of lines) {
    const p = document.createElement("p");
    p.textContent = line;
    els.capResult.append(p);
  }
  const dim = document.createElement("p");
  dim.className = "dim";
  dim.textContent = "Preset caps from the report: 10 bps saves " +
    `${formatUsd(report.cappedSavings10.savingsUsd)}; 25 bps saves ${formatUsd(report.cappedSavings25.savingsUsd)}.`;
  els.capResult.append(dim);
}

function buildShareText(report, label) {
  const cap10 = report.cappedSavings10;
  return [
    `SlipTrace: ${label || `wallet ${short(report.wallet)}`} — grade ${report.grade ?? "—"}`,
    `${report.pricedCount} swaps, ${formatUsd(report.totalVolumeUsd)} volume, ${formatUsd(report.totalHiddenCostUsd)} hidden cost (${formatBps(report.weightedSlippageBps)} weighted slippage).`,
    `Worst fill: ${formatBps(report.worstFills[0]?.slippageBps)} (${formatUsd(report.worstFills[0]?.hiddenCostUsd)}).`,
    `Capping every fill at 10 bps would have saved ${formatUsd(cap10.savingsUsd)}.`,
    `Data: CoinGecko API. Not trading advice.`,
  ].join("\n");
}

function reportToCsv(report) {
  const header = ["time_utc", "kind", "volume_usd", "fill_price_usd", "market_price_usd", "slippage_bps", "hidden_cost_usd", "price_confidence", "pool_dex", "pool_address", "tx_hash"];
  const escape = (value) => {
    const text = value === null || value === undefined ? "" : String(value);
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const rows = report.trades.map((t) =>
    [
      t.blockTimestamp,
      t.kind,
      t.volumeUsd,
      t.fillPriceUsd,
      t.marketPriceUsd,
      t.slippageBps,
      t.hiddenCostUsd,
      t.status !== "ok" ? "no-market-price" : t.marketPriceEdge ? "edge-nearest-candle" : "interpolated",
      t.poolDex,
      t.poolAddress,
      t.txHash,
    ]
      .map(escape)
      .join(","),
  );
  return [header.join(","), ...rows].join("\n");
}

function download(filename, text, mime) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// Scroll fix: the page must open at the top. renderReport only scrolls
// when the user explicitly asked for a report (button click); the page
// never auto-loads a report, so nothing scrolls on load.
function renderReport(sample, options = {}) {
  const shouldScroll = options.scroll !== false;
  const report = buildReport({
    wallet: sample.wallet,
    trades: sample.trades,
    candlesByPool: sample.ohlcv_minute_by_pool,
  });
  currentReport = report;
  currentSample = sample;
  // The wallet input is NEVER prefilled: it starts empty and stays empty
  // unless the user types or connects their own wallet. The bundled demo
  // sample still renders, but its address is only ever shown truncated.
  els.reportCard.hidden = false;
  els.reportEmpty.hidden = true;
  activateTab("summary");
  const label = sample.reportLabel || `wallet ${short(sample.wallet)}`;
  if (sample.source === "live-geckoterminal" || sample.source === "live-server") {
    els.demoNote.hidden = true;
  } else {
    const captured = sample.captured_at_utc ? fmtShortDay(sample.captured_at_utc) : "5 Dec 2026";
    setText(
      els.demoNote,
      `Demo sample loaded (wallet ${short(sample.wallet)}, captured ${captured}) — paste your own wallet above to check yours.`,
    );
    els.demoNote.hidden = false;
  }
  const fetchedAt = sample.fetched_at_utc || sample.captured_at_utc;
  const first = sample.trades[sample.trades.length - 1]?.block_timestamp;
  const last = sample.trades[0]?.block_timestamp;
  const windowText = first && last ? `${fmtShortDate(first)} to ${fmtShortDate(last)}` : "—";
  if (sample.source === "live-geckoterminal") {
    els.liveBadge.hidden = false;
    setText(
      els.liveBadge,
      `LIVE — fetched just now from GeckoTerminal / CoinGecko (no key, no server)`,
    );
    setText(
      els.reportMeta,
      `${label} — ${report.tradeCount} swaps in the sampled window (${windowText}). Fetched live ${fmtShortDate(fetchedAt)}.`,
    );
  } else if (sample.source === "live-server") {
    els.liveBadge.hidden = false;
    setText(
      els.liveBadge,
      `LIVE — fetched just now via the SlipTrace server (CoinGecko Analyst API)`,
    );
    setText(
      els.reportMeta,
      `${label} — ${report.tradeCount} swaps in the sampled window (${windowText}). Fetched live ${fmtShortDate(fetchedAt)}.`,
    );
  } else {
    els.liveBadge.hidden = true;
    setText(
      els.reportMeta,
      `Wallet ${short(sample.wallet)} — ${report.tradeCount} swaps in the sampled window (${windowText}). Sample captured ${fmtShortDate(sample.captured_at_utc)} from CoinGecko.`,
    );
  }
  setText(els.verdictText, report.verdict ?? "No grade could be given for this sample.");
  renderDial(report);
  renderStats(report);
  renderCapSimulator(report);
  renderDex(report);
  renderSide(report);
  renderDistribution(report);
  renderSize(report);
  renderPoolWatch(report);
  renderPoolHealth(report);
  renderBestTime(report);
  renderReceipt(report, label);
  resetCompare();

  els.bestBody.innerHTML = "";
  for (const t of report.bestFills) {
    els.bestBody.append(
      tradeRow(t, [fmtTime(t.blockTimestamp), t.kind, formatBps(t.slippageBps), formatUsd(t.hiddenCostUsd), txCell(t.txHash)]),
    );
  }

  els.worstBody.innerHTML = "";
  for (const t of report.worstFills) {
    els.worstBody.append(
      tradeRow(t, [fmtTime(t.blockTimestamp), t.kind, formatBps(t.slippageBps), formatUsd(t.hiddenCostUsd), txCell(t.txHash)]),
    );
  }

  renderTrades();
  setText(
    els.unpricedNote,
    report.unpricedCount > 0
      ? `${report.unpricedCount} swap(s) had no market price (no OHLCV for their pool) and were excluded from totals.`
      : "Every swap in this sample had a market price.",
  );
  setText(els.shareText, buildShareText(report, label));
  if (shouldScroll) els.reportCard.scrollIntoView({ behavior: "smooth", block: "start" });
}

function bundledSample() {
  return window.SLIPTRACE_SAMPLE && typeof window.SLIPTRACE_SAMPLE === "object"
    ? window.SLIPTRACE_SAMPLE
    : null;
}

// "Check my wallet" — the wallet box's primary button. A user pasting
// their own wallet must NEVER be scolded for it. When this page is
// served by the SlipTrace server, run the live wallet check for the
// pasted address. When no server serves the page (static preview), say
// so in one short line and keep their address in the box.
let serverAvailable = false;

async function fetchLiveWalletReport(address, statusEl) {
  const response = await fetch(
    `/api/report?wallet=${encodeURIComponent(address)}&max_trades=10`,
  );
  if (response.status === 429) {
    throw new Error("The server is rate limited by CoinGecko right now (429). Wait a minute and try again.");
  }
  if (response.status === 503) {
    throw new Error("The server has no CoinGecko API key configured (503). Set COINGECKO_API_KEY on the server.");
  }
  if (!response.ok) {
    throw new Error(`The server returned HTTP ${response.status}.`);
  }
  const sample = await response.json();
  if (!sample || !Array.isArray(sample.trades) || sample.trades.length === 0) {
    throw new Error("The server returned no trades for this wallet.");
  }
  sample.source = "live-server";
  sample.reportLabel = `wallet ${short(sample.wallet)}`;
  renderReport(sample);
  setText(statusEl, `Live wallet report ready: ${sample.trades.length} trade(s).`);
}

els.checkWallet.addEventListener("click", async () => {
  const address = els.walletInput.value.trim();
  if (!ADDR_RE.test(address)) {
    setText(els.walletStatus, "Paste a Solana wallet address first.");
    return;
  }
  if (!serverAvailable) {
    setText(
      els.walletStatus,
      "Live wallet check needs the public demo link — open it to check this wallet live.",
    );
    return;
  }
  els.checkWallet.disabled = true;
  setText(els.walletStatus, "Fetching live wallet trades via the server…");
  try {
    await fetchLiveWalletReport(address, els.walletStatus);
  } catch (error) {
    setText(els.walletStatus, `Live wallet check failed: ${error.message}`);
  } finally {
    els.checkWallet.disabled = false;
  }
});

// "Load demo sample" — always loads the bundled sample, whatever is in
// the wallet input. Never warns, never refuses.
els.loadSample.addEventListener("click", () => {
  const sample = bundledSample();
  if (!sample) {
    setText(
      els.walletStatus,
      "No sample is bundled in this build. Load a captured sample JSON (scripts/capture-sample.py) to see a report.",
    );
    return;
  }
  try {
    renderReport(sample);
    setText(els.walletStatus, `Demo sample loaded — wallet ${short(sample.wallet)}.`);
  } catch (error) {
    setText(els.walletStatus, `Could not build the report: ${error.message}`);
  }
});

els.sampleFile.addEventListener("change", async () => {
  const file = els.sampleFile.files?.[0];
  if (!file) return;
  try {
    const sample = JSON.parse(await file.text());
    if (!sample.wallet || !Array.isArray(sample.trades) || !sample.ohlcv_minute_by_pool) {
      throw new Error("file is not a SlipTrace sample (needs wallet, trades, ohlcv_minute_by_pool)");
    }
    renderReport(sample);
    setText(els.walletStatus, `Loaded ${file.name}: ${sample.trades.length} swaps.`);
  } catch (error) {
    setText(els.walletStatus, `Could not load that file: ${error.message}`);
  }
  els.sampleFile.value = "";
});

function publicPageUrl() {
  // Wallet-app deep links only work from a real public HTTPS page: a
  // wallet app cannot open a file on the phone or a localhost preview.
  if (window.location.protocol !== "https:") return null;
  return window.location.href.split("#")[0];
}

// Wallet connect only ever reads the public address: SlipTrace
// never asks for a seed phrase or private key.
els.connectWallet.addEventListener("click", async () => {
  const provider =
    window?.phantom?.solana || window?.solflare || window?.solana || null;
  if (!provider || typeof provider.connect !== "function") {
    const appBox = $("#wallet-app-box");
    if (appBox) appBox.hidden = false;
    const url = publicPageUrl();
    const phantomLink = $("#open-phantom");
    const solflareLink = $("#open-solflare");
    const appStatus = $("#wallet-app-status");
    if (url) {
      const encoded = encodeURIComponent(url);
      if (phantomLink) phantomLink.href = `https://phantom.app/ul/browse/${encoded}?ref=sliptrace`;
      if (solflareLink) solflareLink.href = `https://solflare.com/ul/v1/browse/${encoded}?ref=sliptrace`;
      if (appStatus) setText(appStatus, "Deep links are ready — tap one above to reopen this page inside the wallet app, then tap Connect again there.");
    } else {
      if (phantomLink) phantomLink.removeAttribute("href");
      if (solflareLink) solflareLink.removeAttribute("href");
      if (appStatus) {
        setText(
          appStatus,
          "Deep links are off here: this is a file/local preview, and a wallet app cannot open it. Open the public demo link first, then the buttons above will work — or just paste your public wallet address above, which always works.",
        );
      }
    }
    setText(
      els.walletStatus,
      "No Phantom/Solflare wallet was detected in this browser — paste your public address above instead.",
    );
    return;
  }
  try {
    const response = await provider.connect();
    const address = response?.publicKey?.toString?.() || provider.publicKey?.toString?.();
    if (!address) throw new Error("wallet did not return an address");
    els.walletInput.value = address;
    setText(
      els.walletStatus,
      `Connected ${short(address)} (address only, nothing signed). Tap "Check my wallet" for a live report.`,
    );
  } catch (error) {
    setText(els.walletStatus, `Wallet connection failed: ${error.message}`);
  }
});

// ---- Live check (keyless GeckoTerminal, no key, no server) ----
const GT_BASES = [
  "https://api.geckoterminal.com/api/v2",
  "https://api.coingecko.com/api/v3/onchain",
];
const ADDR_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const MAX_LIVE_POOLS = 5;

async function gtFetch(path) {
  let response;
  let lastNetworkError = null;
  for (const base of GT_BASES) {
    try {
      response = await fetch(`${base}${path}`, {
        mode: "cors",
        credentials: "omit",
        headers: { Accept: "application/json" },
      });
      break;
    } catch (error) {
      lastNetworkError = error;
      response = null;
    }
  }
  if (!response) {
    throw new Error(
      "Could not reach GeckoTerminal from this preview. This file preview blocks live internet calls — open the public live demo link (or Chrome) and try again. Your connection is fine; the preview itself is blocking the fetch.",
    );
  }
  if (response.status === 429) {
    const retryAfter = response.headers.get("retry-after");
    throw new Error(
      `Rate limited by GeckoTerminal (429)${retryAfter ? ` — it asked to wait ${retryAfter} seconds` : ""}. Wait a minute and try again.`,
    );
  }
  if (response.status === 401) {
    throw new Error("GeckoTerminal refused this request (401): this endpoint needs an API key, so it cannot run keyless in the browser.");
  }
  if (response.status === 404) {
    throw new Error("No pool found at this address — if this is a wallet address, use the wallet check above, not Live check.");
  }
  if (!response.ok) {
    throw new Error(`GeckoTerminal returned HTTP ${response.status}. Try again in a moment.`);
  }
  return response.json();
}

function newestTrades(rawTrades, maxTrades) {
  const sorted = [...rawTrades].sort(
    (a, b) => Date.parse(b.block_timestamp) - Date.parse(a.block_timestamp),
  );
  return sorted.slice(0, maxTrades);
}

async function fetchPoolOhlcv(pool) {
  const payload = await gtFetch(
    `/networks/solana/pools/${pool}/ohlcv/minute?aggregate=1&limit=120`,
  );
  return extractOhlcvList(payload);
}

async function liveCheckPool(pool, maxTrades) {
  const tradesPayload = await gtFetch(`/networks/solana/pools/${pool}/trades`);
  const all = mapGeckoTerminalTrades(tradesPayload, pool);
  const anomalous = all.filter((t) => t.is_anomalous);
  const usable = all.filter((t) => !t.is_anomalous);
  if (usable.length === 0) {
    throw new Error("This pool returned trades, but none were usable (all flagged anomalous). Try another pool.");
  }
  const trades = newestTrades(usable, maxTrades);
  let candles = [];
  try {
    candles = await fetchPoolOhlcv(pool);
  } catch {
    candles = [];
  }
  return {
    sample: {
      wallet: pool,
      reportLabel: `pool ${short(pool)}`,
      source: "live-geckoterminal",
      fetched_at_utc: new Date().toISOString(),
      trades,
      ohlcv_minute_by_pool: candlesByPoolFromLists({ [pool]: candles }),
    },
    note:
      candles.length === 0
        ? "Live trades loaded, but no minute OHLCV came back for this pool — swaps are shown unpriced, not guessed."
        : anomalous.length > 0
          ? `${anomalous.length} anomalous trade(s) were left out of the report.`
          : null,
  };
}

async function liveCheckToken(mint, maxTrades) {
  const tokenPayload = await gtFetch(
    `/networks/solana/tokens/${mint}?include=top_pools`,
  );
  const pools = topPoolsFromTokenResponse(tokenPayload, MAX_LIVE_POOLS);
  if (pools.length === 0) {
    throw new Error("No pools were found for this token mint. Check the mint address.");
  }
  const settled = await Promise.allSettled(
    pools.map((pool) =>
      gtFetch(`/networks/solana/pools/${pool}/trades`).then((payload) =>
        mapGeckoTerminalTrades(payload, pool),
      ),
    ),
  );
  const all = settled
    .flatMap((r) => (r.status === "fulfilled" ? r.value : []))
    .filter((t) => !t.is_anomalous);
  if (all.length === 0) {
    throw new Error("This token's top pools returned no usable trades right now. Try again later or check a pool directly.");
  }
  const trades = newestTrades(all, maxTrades);
  const keptPools = [...new Set(trades.map((t) => t.pool_address))].slice(0, MAX_LIVE_POOLS);
  const candleSettled = await Promise.allSettled(
    keptPools.map(async (pool) => [pool, await fetchPoolOhlcv(pool)]),
  );
  const lists = {};
  for (const result of candleSettled) {
    if (result.status === "fulfilled") lists[result.value[0]] = result.value[1];
  }
  return {
    sample: {
      wallet: mint,
      reportLabel: `token ${short(mint)} · top ${pools.length} pool${pools.length === 1 ? "" : "s"}`,
      source: "live-geckoterminal",
      fetched_at_utc: new Date().toISOString(),
      trades,
      ohlcv_minute_by_pool: candlesByPoolFromLists(lists),
    },
    note:
      Object.keys(lists).length === 0
        ? "Live trades loaded, but no minute OHLCV came back for these pools — swaps are shown unpriced, not guessed."
        : `Checked the token's top ${pools.length} pool(s); token-level trades are not on the keyless API, so the top pools are the live route.`,
  };
}

// Live-demo status: tell the user plainly what works from this page.
(function liveEnvNote() {
  if (!els.liveEnvStatus) return;
  if (window.location.protocol === "file:") {
    setText(
      els.liveEnvStatus,
      "File preview: some app viewers block live calls here. It works on the public demo link.",
    );
  } else if (window.location.protocol === "https:") {
    setText(
      els.liveEnvStatus,
      "Public link: the live pool/token check below works for any user — no key, no server.",
    );
  } else {
    setText(
      els.liveEnvStatus,
      "Live check works from a public link — no key, no server. A local preview may block it.",
    );
  }
})();

els.tryLivePool.addEventListener("click", () => {
  els.liveMode.value = "pool";
  els.liveAddress.value = "31p1hptjhFo6ZD8oBqkfutNXQKGGPyi7YcEAfsyKW777";
  els.liveCheck.click();
});

els.liveCheck.addEventListener("click", async () => {
  const address = els.liveAddress.value.trim();
  const mode = els.liveMode.value;
  const maxTrades = Number(els.liveMax.value) || 10;
  if (!ADDR_RE.test(address)) {
    setText(
      els.liveStatus,
      "That does not look like a Solana address (32–44 base58 characters). Paste a pool address or token mint.",
    );
    return;
  }
  els.liveCheck.disabled = true;
  setText(els.liveStatus, "Fetching live trades from GeckoTerminal…");
  try {
    const { sample, note } = await (mode === "token"
      ? liveCheckToken(address, maxTrades)
      : liveCheckPool(address, maxTrades));
    renderReport(sample);
    setText(
      els.liveStatus,
      `Live report ready: ${sample.trades.length} trade(s) fetched just now.${note ? ` ${note}` : ""}`,
    );
  } catch (error) {
    setText(els.liveStatus, `Live check failed: ${error.message}`);
  } finally {
    els.liveCheck.disabled = false;
  }
});

// ---- Live wallet check (only when served by scripts/server.mjs) ----
async function detectServer() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const response = await fetch("/api/health", { signal: controller.signal });
    clearTimeout(timer);
    if (response.ok) {
      serverAvailable = true;
      els.serverWalletBox.hidden = false;
    }
  } catch {
    // Static preview / plain static host: no server, box stays hidden.
  }
}

els.serverWalletCheck.addEventListener("click", async () => {
  const address = els.serverWalletInput.value.trim();
  if (!ADDR_RE.test(address)) {
    setText(
      els.serverWalletStatus,
      "That does not look like a Solana wallet address (32–44 base58 characters).",
    );
    return;
  }
  els.serverWalletCheck.disabled = true;
  setText(els.serverWalletStatus, "Fetching live wallet trades via the server…");
  try {
    await fetchLiveWalletReport(address, els.serverWalletStatus);
  } catch (error) {
    setText(els.serverWalletStatus, `Live wallet check failed: ${error.message}`);
  } finally {
    els.serverWalletCheck.disabled = false;
  }
});

detectServer();

// Cap simulator controls.
function syncCapFromSlider() {
  els.capInput.value = els.capSlider.value;
  if (currentReport) renderCapSimulator(currentReport);
}
function syncCapFromInput() {
  const value = Math.max(0, Math.min(500, Number(els.capInput.value) || 0));
  els.capSlider.value = Math.min(100, value);
  els.capInput.value = value;
  if (currentReport) renderCapSimulator(currentReport);
}
els.capSlider.addEventListener("input", () => {
  for (const button of els.capPresets.querySelectorAll("button")) button.classList.remove("active");
  syncCapFromSlider();
});
els.capInput.addEventListener("change", syncCapFromInput);
els.capPresets.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-cap]");
  if (!button) return;
  for (const other of els.capPresets.querySelectorAll("button")) other.classList.remove("active");
  button.classList.add("active");
  els.capSlider.value = button.dataset.cap;
  syncCapFromSlider();
});

// Trade table filters.
els.sideFilter.addEventListener("change", renderTrades);
els.sortSelect.addEventListener("change", renderTrades);

// Share & export.
els.copyShare.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(els.shareText.value);
    setText(els.exportStatus, "Summary copied to clipboard.");
  } catch {
    els.shareText.select();
    document.execCommand("copy");
    setText(els.exportStatus, "Summary selected — copy it with Ctrl/Cmd+C.");
  }
});
els.exportJson.addEventListener("click", () => {
  if (!currentReport) return;
  download(`sliptrace-report-${currentReport.wallet.slice(0, 8)}.json`, JSON.stringify(currentReport, null, 2), "application/json");
  setText(els.exportStatus, "Report JSON downloaded.");
});
els.exportCsv.addEventListener("click", () => {
  if (!currentReport) return;
  download(`sliptrace-swaps-${currentReport.wallet.slice(0, 8)}.csv`, reportToCsv(currentReport), "text/csv");
  setText(els.exportStatus, "Swaps CSV downloaded.");
});

// Topbar "How it works" link: an anchor to a closed <details> lands on
// its summary but leaves it closed, so open it on tap.
document.querySelector('.topnav a[href="#how-panel"]')?.addEventListener("click", () => {
  document.querySelector("#how-panel details")?.setAttribute("open", "");
});

// Empty default: the bundled sample NEVER auto-loads. The page opens
// with no report — the user taps "Load demo sample" (hero or wallet
// panel) or runs a live check to see one.
function hideLoader() {
  const loader = document.getElementById("loader");
  if (loader) loader.remove();
}
hideLoader();
// Safety net: never leave a blank/black loader on screen.
setTimeout(hideLoader, 8000);

// Hero "Load demo sample" button loads the bundled sample on tap only.
els.ctaSample.addEventListener("click", () => {
  els.loadSample.click();
});

// Live market ticker: fetch now, then refresh every 60 seconds.
fetchTicker();
setInterval(fetchTicker, 60000);
