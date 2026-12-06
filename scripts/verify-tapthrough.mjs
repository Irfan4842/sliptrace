// Tap-through check for the tabbed report: load the demo sample, switch
// every tab, verify each panel's key controls still work, topbar stays
// sticky, topbar links land where they should. Exits non-zero on any failure.
import { chromium } from "playwright-core";
import { resolve } from "node:path";

const preview = resolve("/home/hatch/workspace/sliptrace/dist/sliptrace-preview.html");
const exe = `${process.env.HOME}/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome`;
const browser = await chromium.launch({
  executablePath: exe,
  args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const failures = [];
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}: ${name}${extra ? " — " + extra : ""}`);
  if (!ok) failures.push(name);
};
await page.goto(`file://${preview}`, { waitUntil: "load" });
await page.waitForTimeout(1500);

// Empty default on load: no report, no grade, empty state shown.
check("report hidden on load", await page.evaluate(() => document.querySelector("#report-card").hidden));
check("empty state visible on load", await page.evaluate(() => !document.querySelector("#report-empty").hidden));
check("no grade on load", (await page.locator("#dial-grade").innerText()).trim() === "—");

// Topbar present + sticky, brand link present.
check("topbar visible at top", await page.locator(".topbar").isVisible());
const topPos = await page.evaluate(() => {
  const r = document.querySelector(".topbar").getBoundingClientRect();
  return getComputedStyle(document.querySelector(".topbar")).position + "@" + Math.round(r.top);
});
check("topbar is sticky at y=0", topPos === "sticky@0", topPos);

// Load the demo sample via the hero button.
await page.locator("#cta-sample").click();
await page.waitForTimeout(800);
check("hero demo button loads the report", await page.evaluate(() => !document.querySelector("#report-card").hidden));
check("grade still C", (await page.locator("#dial-grade").innerText()).trim() === "C");

// Tab bar: 5 tabs, Summary active by default.
const tabs = await page.evaluate(() => [...document.querySelectorAll("#report-tabs [role='tab']")].map((el) => el.textContent.trim()));
check("5 tabs present", tabs.join("|") === "Summary|Fills|Pools|Compare & share|How it works", JSON.stringify(tabs));
check("Summary active by default", await page.evaluate(() => document.querySelector("#tab-btn-summary").getAttribute("aria-selected") === "true"));
check("Summary panel visible by default", await page.evaluate(() => !document.querySelector("#tab-summary").hidden));

// Cap simulator still works (Summary tab).
const capBefore = await page.locator("#cap-result").innerText();
await page.locator("#cap-slider").fill("50");
await page.waitForTimeout(200);
const capAfter = await page.locator("#cap-result").innerText();
check("cap simulator recomputes on slider move", capBefore !== capAfter, `${capBefore.slice(0, 40)} -> ${capAfter.slice(0, 40)}`);

// Switch to Fills; trade filter + sort still work.
await page.locator("#report-tabs [role='tab']", { hasText: "Fills" }).first().click();
await page.waitForTimeout(200);
check("Fills panel shows, Summary hides", await page.evaluate(() => !document.querySelector("#tab-fills").hidden && document.querySelector("#tab-summary").hidden));
await page.locator("#side-filter").selectOption("buy");
await page.waitForTimeout(150);
const buyRows = await page.locator("#trades-table tbody tr").count();
check("side filter narrows trades table", buyRows === 4, `rows=${buyRows}`);

// Switch to Pools; key lists present.
await page.locator("#report-tabs [role='tab']", { hasText: "Pools" }).first().click();
await page.waitForTimeout(200);
for (const id of ["#dex-list", "#pool-watch-list", "#pool-health-list", "#best-hour-list"]) {
  check(`  ${id} present in Pools panel`, (await page.locator(id).count()) === 1);
}

// Switch to Compare & share; copy receipt does not throw.
await page.locator("#report-tabs [role='tab']", { hasText: "Compare & share" }).first().click();
await page.waitForTimeout(200);
check("Compare panel shows", await page.evaluate(() => !document.querySelector("#tab-compare").hidden));
const copyOk = await page.evaluate(async () => {
  try {
    document.querySelector("#copy-receipt").click();
    await new Promise((r) => setTimeout(r, 200));
    return document.querySelector("#receipt-status").textContent.length > 0;
  } catch {
    return false;
  }
});
check("copy receipt updates status without throwing", copyOk);

// How tab opens the methodology section.
await page.locator("#report-tabs [role='tab']", { hasText: "How it works" }).first().click();
await page.waitForTimeout(400);
check("How-it-works tab opens methodology", await page.evaluate(() => document.querySelector("#how-panel details").open));

// Topbar "How it works" link also opens it.
await page.evaluate(() => document.querySelector("#how-panel details").removeAttribute("open"));
await page.locator('.topnav a[href="#how-panel"]').click();
await page.waitForTimeout(400);
check("How-it-works details opens from topbar link", await page.evaluate(() => document.querySelector("#how-panel details").open));

// Report totals unchanged.
const meta = await page.locator("#report-meta").innerText();
check("bundled sample totals unchanged", /10 swaps/.test(meta), meta.slice(0, 120));

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} FAILURES`);
  process.exit(1);
}
console.log("\nAll tap-through checks passed");
