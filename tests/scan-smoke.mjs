import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.SMOKE_URL || "http://localhost:3141";
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => console.error(e.message.slice(0, 120)));
  await page.goto(base, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  const sample = page.locator(".post-card").filter({has:page.locator('a[href="/system/demo-relay"]')}).first();
  const star = sample.locator(".star-button");
  await star.click();
  assert.equal(await star.getAttribute("aria-pressed"),"true");
  await star.click();
  assert.equal(await star.getAttribute("aria-pressed"),"false");
  await page.locator(".nav-post").click();
  const drawer = page.locator(".studio-drawer");
  await drawer.locator("textarea[name=schema_or_flow]").fill("CREATE TABLE public.orders (id uuid);");
  await drawer.getByText("Check RLS").click();
  await drawer.locator(".draft-output").filter({hasText:"1 RLS finding"}).waitFor();
  assert(await drawer.evaluate(el=>el.scrollWidth <= el.clientWidth));
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  const search = page.getByRole("searchbox");
  await search.fill("Framebook");
  await page.locator(".palette a").filter({hasText:"Framebook"}).first().waitFor();
  assert.equal(await page.locator(".palette a").filter({hasText:"Relay · Webhook"}).count(),0);
  await page.keyboard.press("Escape");
  await page.locator(".mobile-tools button").filter({hasText:"CLI & CI"}).click();
  await page.locator("#cli-setup[open]").waitFor();
  await page.keyboard.press("Escape");
  await page.goto(base + "/scanner", { waitUntil: "domcontentloaded" });
  const scan = page.locator("#scan");
  const input = scan.locator("textarea");
  for (const name of ["Invoices", "Event Log", "Team Notes"]) {
    await scan.getByText(name + " ·").click();
    await scan.locator("[aria-live]").waitFor();
    console.log((await scan.locator("[aria-live]").innerText()).slice(0, 90));
  }

  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const run = scan.getByText("Scan Schema Free");
  await input.fill("bad sql");
  await run.click();
  await scan.getByRole("alert").waitFor();
  const sql = "create table public.orders (id uuid, user_id uuid);";
  await page.route("https://api.github.com/**", (r) =>
    r.fulfill({
      json: [
        {
          name: "01.sql",
          size: sql.length,
          download_url:
            "https://raw.githubusercontent.com/fixture/orders/main/01.sql",
        },
      ],
    }),
  );
  await page.route("https://raw.githubusercontent.com/**", (r) =>
    r.fulfill({ body: sql }),
  );
  for (const text of [
    "https://github.com/fixture/orders",
    sql,
    sql + " -- 2",
  ]) {
    const repo = text.startsWith("https:");
    await scan.getByText(repo ? "GitHub Repo URL" : "Paste SQL / Migration").click();
    await (repo ? scan.locator('input[type=url]') : input).fill(text);
    await run.click();
    await scan.getByText(/orders · RLS off/).waitFor();
  }
  await run.click();
  await scan.getByText(/used all three/).waitFor();
  assert.equal(
    (await page.request.post(base + "/api/pro", { data: sql })).status(),
    403,
  );
  console.log("Mobile scan, GitHub fixture, quota and access passed");
  if (process.env.TEST_CHECKOUT) {
    await page.route("https://cdn.paddle.com/**", (r) =>
      r.fulfill({
        contentType: "application/javascript",
        body: "window.Paddle={Environment:{set:e=>window.env=e},Initialize:o=>window.init=o,Checkout:{open:o=>window.checkout=o}}",
      }),
    );
    await page.goto(base + "/checkout-fixture");
    await page.getByText("Test checkout").click();
    const [env, init, checkout] = await page.evaluate(() => [
      window.env,
      window.init,
      window.checkout,
    ]);
    assert.equal(env, "sandbox");
    assert.equal(init.token, "test_fixture");
    assert.equal(checkout.items[0].priceId, "pri_fixture");
    assert.equal(
      checkout.customData.loophole_user,
      "11111111-1111-1111-1111-111111111111",
    );
    console.log("Sandbox checkout handoff passed");
  }
} finally {
  await browser.close();
}
