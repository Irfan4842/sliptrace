// Tap-through check for the clean-website redesign: every <details> group
// opens, every control inside still works, topbar stays sticky, topbar
// links land where they should. Exits non-zero on any failure.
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
await page.waitForTimeout(1000);

// Topbar present + sticky, brand link present.
check("topbar visible at top", await page.locator(".topbar").isVisible());
const topPos = await page.evaluate(() => {
  const r = document.querySelector(".topbar").getBoundingClientRect();
  return getComputedStyle(document.querySelector(".topbar")).position + "@" + Math.round(r.top);
});
check("topbar is sticky at y=0", topPos === "sticky@0", topPos);

// Only Summary group open on load.
const openOnLoad = await page.evaluate(() =>
  [...document.querySelectorAll("details.group")].filter((d) => d.open).map((d) => d.querySelector("summary").textContent.trim().slice(0, 20)),
);
check("only Summary open on load", openOnLoad.length === 1 && openOnLoad[0].startsWith("Summary"), JSON.stringify(openOnLoad));

// Tap each closed group open and verify its key control is visible/working.
const groups = [
  { summary: /What if you capped slippage/, ids: ["#cap-slider", "#cap-result", "#size-cards"] },
  { summary: /Fills/, ids: ["#dist-list", "#best-table", "#trades-table"] },
  { summary: /Pools/, ids: ["#dex-list", "#pool-watch-list", "#pool-health-list", "#best-hour-list"] },
  { summary: /Compare/, ids: ["#compare-file", "#receipt-rows", "#export-json"] },
];
for (const g of groups) {
  const sum = page.locator("details.group > summary", { hasText: g.summary }).first();
  await sum.click();
  await page.waitForTimeout(150);
  const open = await page.evaluate((src) => {
    const re = new RegExp(src);
    const d = [...document.querySelectorAll("details.group")].find((x) => re.test(x.querySelector("summary").textContent));
    return d ? d.open : false;
  }, g.summary.source);
  check(`group "${g.summary.source}" opens on tap`, open);
  for (const id of g.ids) {
    check(`  ${id} present`, (await page.locator(id).count()) === 1);
  }
}
// How-it-works group opens via topbar link.
await page.locator('.topnav a[href="#how-panel"]').click();
await page.waitForTimeout(400);
const howOpen = await page.evaluate(() => document.querySelector("#how-panel details").open);
check("How-it-works details opens from topbar link", howOpen);

// Cap simulator still works (in the closed "What if" group — open it
// first; the tap loop above already did, but reopen if it was closed).
const capGroupOpen = await page.evaluate(() => {
  const d = [...document.querySelectorAll("details.group")].find((x) =>
    /What if you capped slippage/.test(x.querySelector("summary").textContent),
  );
  return d ? d.open : false;
});
if (!capGroupOpen) {
  await page.locator("details.group > summary", { hasText: /What if you capped slippage/ }).first().click();
  await page.waitForTimeout(150);
}
const capBefore = await page.locator("#cap-result").innerText();
await page.locator("#cap-slider").fill("50");
await page.waitForTimeout(200);
const capAfter = await page.locator("#cap-result").innerText();
check("cap simulator recomputes on slider move", capBefore !== capAfter, `${capBefore.slice(0, 40)} -> ${capAfter.slice(0, 40)}`);

// Trade filter + sort still work (Fills group).
await page.locator("#side-filter").selectOption("buy");
await page.waitForTimeout(150);
const buyRows = await page.locator("#trades-table tbody tr").count();
check("side filter narrows trades table", buyRows === 4, `rows=${buyRows}`);

// Copy receipt button does not throw (clipboard may be unavailable headless).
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

// Report totals unchanged.
const meta = await page.locator("#report-meta").innerText();
check("bundled sample totals unchanged", /10 swaps/.test(meta), meta.slice(0, 120));
const grade = await page.locator("#dial-grade").innerText();
check("grade still C", grade.trim() === "C", grade);

await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} FAILURES`);
  process.exit(1);
}
console.log("\nAll tap-through checks passed");
