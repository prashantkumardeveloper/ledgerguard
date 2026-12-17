import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(__dirname, "..", "frontend", "package.json"));
const { chromium } = require("playwright");

const BASE_URL = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3000";
const OUT_DIR = path.join(__dirname, "..", "docs", "assets");

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  // 1. Landing page
  await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT_DIR, "landing-page.png"), fullPage: false });

  // 2. Login as Admin via one-click demo button
  await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Admin/i }).click();
  await page.waitForURL("**/dashboard", { timeout: 20000 });
  await page.waitForSelector("text=Transactions Processed", { timeout: 20000 });
  await page.waitForTimeout(4500);
  await page.screenshot({ path: path.join(OUT_DIR, "executive-dashboard.png"), fullPage: false });

  // 3. Entity Graph
  await page.goto(`${BASE_URL}/entity-graph`, { waitUntil: "networkidle" });
  await page.waitForSelector(".react-flow__node", { timeout: 20000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT_DIR, "entity-graph.png"), fullPage: false });

  // 4. Case Workbench
  await page.goto(`${BASE_URL}/cases`, { waitUntil: "networkidle" });
  await page.locator("a[href^='/cases/']").first().click();
  await page.waitForSelector("text=Case Entity Relationship Graph", { timeout: 20000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT_DIR, "case-workbench.png"), fullPage: false });

  // 5. Model Performance
  await page.goto(`${BASE_URL}/models`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Holdout Confusion Matrix", { timeout: 20000 });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: path.join(OUT_DIR, "model-performance.png"), fullPage: false });

  // 6. Transaction Simulator
  await page.goto(`${BASE_URL}/simulator`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Batch Simulation Controls", { timeout: 20000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT_DIR, "simulator.png"), fullPage: false });

  await browser.close();
  console.log("Captured all real application screenshots into docs/assets/");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
