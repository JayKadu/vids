const { chromium } = require("playwright");
const fs = require("fs");
const TOKEN = fs.readFileSync("/tmp/tmpl_token2.txt", "utf8").trim();
(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (msg) => { if (msg.type() === "error") console.log("[console error]", msg.text()); });

  await page.goto("http://localhost:3000/login");
  await page.evaluate((token) => localStorage.setItem("token", token), TOKEN);
  await page.goto("http://localhost:3000/editor/6");
  await page.waitForTimeout(2000);

  await page.click('button:has-text("Templates")');
  await page.waitForTimeout(500);
  await page.screenshot({ path: "shots/templates_empty.png" });

  await page.click('button:has-text("+ Add Intro")');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: "shots/templates_intro_created.png" });

  console.log("page errors:", errors);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
