// usage: node measure.mjs <baseUrl> <outDir>
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const [base, outDir] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });

const pages = {
  "en-home": "/", "vi-home": "/vi", "zh-home": "/zh",
  "en-about": "/about", "vi-about": "/vi/ve-chung-toi", "zh-about": "/zh/about",
  "en-contact": "/contact", "vi-contact": "/vi/lien-he", "zh-contact": "/zh/contact",
  "en-blog": "/blog", "vi-blog": "/vi/tin-tuc", "zh-blog": "/zh/blog",
  "en-post": "/blog/above-the-clouds-snowy-summit-hike", "vi-post": "/vi/tin-tuc/above-the-clouds-snowy-summit-hike", "zh-post": "/zh/blog/above-the-clouds-snowy-summit-hike",
  "en-blogcat": "/blog/category/food-entertaining", "vi-blogcat": "/vi/tin-tuc/danh-muc/am-thuc-tiec-tung", "zh-blogcat": "/zh/blog/category/food-entertaining",
  "en-products": "/products", "vi-products": "/vi/san-pham", "zh-products": "/zh/products",
  "en-product": "/products/atlas-arm", "vi-product": "/vi/san-pham/atlas-arm", "zh-product": "/zh/products/atlas-arm",
  "en-prodcat": "/products/category/robotics", "vi-prodcat": "/vi/san-pham/danh-muc/robotics", "zh-prodcat": "/zh/products/category/robotics",
};

const browser = await chromium.launch();
const results = {};
for (const [name, p] of Object.entries(pages)) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  let js = 0; const scripts = [];
  page.on("response", async (r) => {
    if (r.request().resourceType() !== "script") return;
    try {
      const b = await Promise.race([r.body(), new Promise((_, rej) => setTimeout(() => rej(new Error("t")), 5000))]);
      js += b.length; scripts.push(r.url().replace(base, ""));
    } catch {}
  });
  let status = 0;
  try {
    const resp = await page.goto(base + p, { waitUntil: "load", timeout: 60000 });
    status = resp?.status() ?? 0;
    await page.waitForTimeout(1500);
  } catch (e) { status = -1; }
  // raw HTML
  let raw = "";
  try { raw = await (await fetch(base + p, { signal: AbortSignal.timeout(60000) })).text(); } catch {}
  const tinaFields = (raw.match(/data-tina-field/g) || []).length;
  const noScripts = raw.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "");
  fs.writeFileSync(path.join(outDir, `${name}.html`), noScripts);
  results[name] = { path: p, status, jsBytes: js, scripts: scripts.length, tinaFields, htmlBytes: raw.length };
  console.log(name, JSON.stringify(results[name]));
  await ctx.close();
}
await browser.close();
fs.writeFileSync(path.join(outDir, "results.json"), JSON.stringify(results, null, 2));
