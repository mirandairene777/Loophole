import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.SMOKE_URL || "http://127.0.0.1:3170";
const handle = "mirandairene777";
const path = "/profile/" + handle;
const browser = await chromium.launch();
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 } });
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message.slice(0,120)));
    await page.goto(base + "/leaderboard");
    const link = page.locator('a[href="' + path + '"]').first();
    await link.waitFor();
    await page.waitForLoadState("networkidle");
    await page.evaluate(()=>{
      document.addEventListener("click",()=>{
        const start=performance.now();
        function frame(){
          if (document.querySelector(".profile-workbench,.nav-pending,[aria-label='Loading profile']")) window.responseMs=Math.round(performance.now()-start);
          else requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      },{capture:true,once:true});
    });
    await link.click();
    await page.locator(".profile-workbench h1").waitFor();
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator(".builder-graph-scroll rect").count(),365);
    const day = page.locator(".builder-graph-scroll rect").last();
    await day.hover();
    await page.locator(".day-tooltip").waitFor();
    await day.focus();
    await page.keyboard.press("ArrowLeft");
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.index),"357");
    await page.keyboard.press("Escape");
    await page.mouse.move(0,0);
    await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
    const requests = [];
    page.on("request", r => requests.push(new URL(r.url()).pathname));
    await page.evaluate(() => {
      window.timings = [];
      document.addEventListener("click", e => {
        const id = e.target.closest(".profile-tabs button")?.getAttribute("aria-controls");
        if (!id) return;
        const start = performance.now();
        function measure() {
          if (document.getElementById(id)?.getClientRects().length) window.timings.push(Math.round(performance.now()-start));
          else requestAnimationFrame(measure);
        }
        requestAnimationFrame(measure);
      },true);
    });
    for (const tab of ["overview","systems","loopholes","starred","overview"]) {
      await page.locator('[aria-controls="pane-'+tab+'"]').click();
      await page.locator("#pane-"+tab).waitFor();
      assert.equal(new URL(page.url()).searchParams.get("tab"),tab);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({path:"output/playwright/profile-"+width+"-"+tab+".png",fullPage:true});
    }
    await page.waitForTimeout(350);
    const timing = await page.evaluate(()=>window.timings);
    console.log(width,"profile response",await page.evaluate(()=>window.responseMs),"tab ms",timing, "requests", requests, "errors", errors);
    assert.equal(timing.length,5);
    assert.deepEqual(requests,[]);
    assert.deepEqual(errors,[]);
    const index = await (await page.request.get(base+"/api/search")).json();
    const legacy = index.builders.find(b=>b.username.startsWith(handle+"_"));
    assert(legacy);
    await page.goto(base+"/profile/"+legacy.username+"?tab=systems");
    await page.locator("#pane-systems").waitFor();
    await page.waitForURL(base+path+"?tab=systems");
    await page.reload();
    await page.locator("#pane-systems").waitFor();
    await page.goto(base+"/profile/sampark?tab=loopholes");
    await page.locator(".profile-finding").first().waitFor();
    await page.screenshot({path:"output/playwright/finding-"+width+".png",fullPage:true});
    await page.close();
  }
} finally {
  await browser.close();
}
