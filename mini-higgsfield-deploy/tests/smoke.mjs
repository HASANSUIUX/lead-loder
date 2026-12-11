// Lead Loder — headless smoke test (local mode, no accounts).
// Loads the landing page (public/index.html) and the studio app
// (public/app/index.html) via file:// (the sandboxed Chromium has no
// loopback network, so no local HTTP server is used) and drives the real
// app in Chromium. Run: npm run build && npm run smoke
import fs from "node:fs";
import puppeteer from "puppeteer-core";

const LANDING = "file:///home/hatch/workspace/mini-higgsfield-deploy/public/index.html";
const BASE = "file:///home/hatch/workspace/mini-higgsfield-deploy/public/app/index.html";
const CHROME = process.env.CHROME_PATH || process.env.PUPPETEER_EXECUTABLE_PATH || "/opt/hatch/bin/hatch-chromium-sandbox";
const DOWNLOAD_DIR = "/home/hatch/workspace/mini-higgsfield-deploy/.smoke-downloads";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = [];
function check(name, ok, extra = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? " — " + extra : ""}`);
  if (!ok) failures.push(name);
}

fs.rmSync(DOWNLOAD_DIR, { recursive: true, force: true });
fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });

let browser;
try {
  browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    pipe: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--lang=en-US", "--no-proxy-server"],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push("console: " + m.text());
  });
  const client = await browser.target().createCDPSession();
  await client.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: DOWNLOAD_DIR, eventsEnabled: true });

  // 0. Landing page (/) — hero + CTA to /app
  await page.goto(LANDING, { waitUntil: "load", timeout: 30000 });
  await sleep(800);
  check("landing page loads (hero shows Lead Loder)", await page.$eval(".hero h1", (el) => el.textContent.includes("Lead Loder")));
  check("landing CTA links to /app", await page.$eval(".hero-cta", (el) => el.getAttribute("href") === "/app"));
  check("landing lists the key features", await page.$$eval(".grid .card h3", (els) => els.length === 6));

  await page.goto(BASE, { waitUntil: "load", timeout: 30000 });
  await sleep(800);

  check("app loads at /app (header visible)", await page.$eval("h1", (el) => el.textContent.includes("Lead Loder")));
  check("local mode badge shown", await page.$eval("#mode-badge", (el) => el.textContent.includes("Local")));

  // 1. AI accounts (switch to the Accounts tab first — the form is hidden otherwise)
  await page.click('.tab[data-view="accounts"]');
  await sleep(300);
  await page.select("#na-service", "Muse");
  await page.type("#na-name", "My Muse");
  await page.click("#new-account-form button[type=submit]");
  await sleep(400);
  check("account created + active in header", await page.$eval("#active-account-select", (el) => el.options[el.selectedIndex].text.includes("My Muse")));
  await page.select("#na-service", "Higgsfield");
  await page.type("#na-name", "Brother USA");
  await page.click("#new-account-form button[type=submit]");
  await sleep(400);
  // Switch to the second account via its card button
  await page.$$eval("#account-list [data-activate]", (btns) => btns[0].click());
  await sleep(400);
  check("account switch works", await page.$eval("#active-account-select", (el) => el.options[el.selectedIndex].text.includes("Brother USA")));

  // 2. Project
  await page.click('.tab[data-view="projects"]');
  await sleep(300);
  await page.type("#np-title", "GREY Smoke Test");
  await page.click("#new-project-form button[type=submit]");
  await sleep(500);
  check("project created + detail opens", await page.$eval("#pd-title", (el) => el.textContent === "GREY Smoke Test"));

  // 3. Scene + shots with serials
  await page.click("#add-scene-btn");
  await sleep(400);
  await page.$$eval("#scene-list [data-add-shot]", (btns) => btns[0].click());
  await sleep(500);
  check("shot SH01 created", await page.$eval("#scene-list", (el) => el.textContent.includes("SH01")));
  await page.$$eval("#scene-list [data-add-shot]", (btns) => btns[0].click());
  await sleep(500);
  check("shot SH02 created", await page.$eval("#scene-list", (el) => el.textContent.includes("SH02")));

  // 4. Shot editor + video prompt
  await page.$$eval("#scene-list [data-shot]", (rows) => rows[0].click());
  await sleep(500);
  await page.type("#se-action", "Rayhan steps out of the elevator into the party.");
  await page.click("#se-save-btn");
  await sleep(400);
  check("shot saves", await page.$eval("#se-save-btn", (el) => el.textContent.includes("সেভ করা আছে")));
  await page.click("#se-build-prompt-btn");
  await sleep(400);
  const promptText = await page.$eval("#video-prompt-text", (el) => el.textContent);
  check("video prompt built (duration first)", promptText.startsWith("Duration:"));
  check("video prompt has 4 timestamped keyframes", /Frame 1 — START \(0\.0s\)/.test(promptText) && /Frame 4 — END/.test(promptText));
  check("video prompt has no-morphing lock", /NO-MORPHING LOCK/.test(promptText));

  // 5. Keyframe sketch
  await page.$$eval("#keyframe-grid [data-kf-sketch]", (btns) => btns[0].click());
  await sleep(500);
  check("storyboard sketch generated", await page.$eval("#keyframe-grid", (el) => !!el.querySelector("img[src^='data:image']")));

  // 6. Story import (open the <details> first — it starts closed)
  await page.click("#project-detail details summary");
  await sleep(300);
  await page.type("#story-input", "Scene 2: Corridor\n\nTwo guards escort him down. He smiles and fixes his jacket.\n\nThe elevator doors close behind them.");
  await page.click("#story-parse-btn");
  await sleep(400);
  check("story parsed into scenes/shots", await page.$eval("#story-preview", (el) => el.textContent.includes("2টি শট")));
  await page.click("#story-import-btn");
  await sleep(800);
  const shotCount = await page.$$eval("#scene-list [data-shot]", (rows) => rows.length);
  check("story import added shots (total 4)", shotCount === 4, `got ${shotCount}`);

  // 7. Account switch must not touch the project
  await page.click('.tab[data-view="accounts"]');
  await sleep(300);
  await page.$$eval("#account-list [data-activate]", (btns) => btns[0].click());
  await sleep(400);
  await page.click('.tab[data-view="projects"]');
  await sleep(400);
  await page.$$eval("#project-list [data-open]", (cards) => cards[0].click());
  await sleep(500);
  const afterSwitch = await page.$$eval("#scene-list [data-shot]", (rows) => rows.length);
  check("project intact after account switch (4 shots)", afterSwitch === 4, `got ${afterSwitch}`);

  // 8. Export production pack (download). The sandboxed test browser may
  // block the actual file write, so also capture the Blob the app hands to
  // the browser — that proves the export path end to end. (Capture the
  // Blob itself: the app revokes the object URL 1s after the click, so
  // fetching the URL later would fail.)
  await page.evaluate(() => {
    window.__capturedPack = null;
    const origCreate = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (blob) => {
      const url = origCreate(blob);
      blob.text().then((text) => { window.__capturedPack = text; }).catch(() => {});
      return url;
    };
  });
  await page.click("#export-pack-btn");
  await sleep(2000);
  const capturedText = await page.evaluate(() => window.__capturedPack);
  const files = fs.readdirSync(DOWNLOAD_DIR);
  const pack = files.find((f) => f.endsWith(".md"));
  let packText = null;
  if (pack) packText = fs.readFileSync(`${DOWNLOAD_DIR}/${pack}`, "utf8");
  else if (capturedText) packText = capturedText;
  check("production pack downloaded", !!pack || !!capturedText, pack ? `file: ${pack}` : capturedText ? "captured blob content" : "no file, no blob");
  if (packText) {
    check("pack contains project + SH01 + video prompt", packText.includes("GREY Smoke Test") && packText.includes("SH01") && packText.includes("Frame 1 — START"));
  } else {
    check("pack contains project + SH01 + video prompt", false, "no pack content to inspect");
  }

  // 9. History
  await page.click('.tab[data-view="history"]');
  await sleep(400);
  const hist = await page.$eval("#history-list", (el) => el.textContent);
  check("history records events", hist.includes("Shot added") && hist.includes("AI account switched"));

  // 10. Persistence across reload
  await page.reload({ waitUntil: "load" });
  await sleep(800);
  await page.click('.tab[data-view="projects"]');
  await sleep(300);
  check("project persists after reload", await page.$eval("#project-list", (el) => el.textContent.includes("GREY Smoke Test")));

  check("no page/console errors", errors.length === 0, errors.slice(0, 3).join(" | "));
} catch (e) {
  console.error("SMOKE ERROR:", e.message);
  failures.push("smoke crashed: " + e.message);
} finally {
  if (browser) await browser.close();
}

console.log(failures.length ? `\n${failures.length} FAILURES` : "\nALL SMOKE TESTS PASSED");
process.exit(failures.length ? 1 : 0);
