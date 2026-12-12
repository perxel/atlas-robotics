import { chromium } from "playwright";
const b = await chromium.launch(); const p = await b.newPage(); const s = new Set();
p.on("response", r => { if (r.request().resourceType()==="script") s.add(new URL(r.url()).pathname); });
await p.goto(process.argv[2], { waitUntil: "load", timeout: 60000 }); await p.waitForTimeout(2000);
console.log([...s].join("\n")); await b.close();
