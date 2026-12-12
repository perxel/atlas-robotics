// Post-build check (runs at the end of `pnpm build`): the generated client and the CMS admin
// must talk to Tina Cloud. A `--local` build points them at http://localhost:4001, a server
// that only exists during the build, so every page fetch and every admin save on the deployed
// site would fail (CLAUDE.md, "Production builds require Tina Cloud"). Ported from the Comtest
// landing's scripts/tina-check.mjs; Atlas's admin is in public/admin (not out/admin).
import fs from "node:fs";
import path from "node:path";

const CLIENT = "tina/__generated__/client.ts";
const ADMIN = "public/admin";
const fail = (msg) => {
  console.error(`tina-check: ${msg}`);
  process.exit(1);
};

if (!fs.existsSync(CLIENT)) fail(`${CLIENT} missing (did tinacms build run?)`);
const client = fs.readFileSync(CLIENT, "utf8");
if (client.includes("localhost:4001")) fail(`${CLIENT} points at localhost:4001 (built with --local or without NEXT_PUBLIC_TINA_CLIENT_ID?)`);
if (!client.includes("content.tinajs.io")) fail(`${CLIENT} doesn't point at content.tinajs.io`);

if (!fs.existsSync(ADMIN)) fail(`${ADMIN} missing`);
const files = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith(".js") || e.name.endsWith(".html")) files.push(p);
  }
};
walk(ADMIN);
// Tina's library always contains "localhost:4001" as a default string, so check the API URL
// the admin was built with instead: apiUrl:"https://content.tinajs.io/…" vs "http://localhost:4001/…".
const admin = files.map((f) => fs.readFileSync(f, "utf8")).join("\n");
if (/apiUrl:\s*"http:\/\/localhost:4001/.test(admin)) fail("the admin's API URL is localhost:4001 (built with --local?)");
if (!/apiUrl:\s*"https:\/\/content\.tinajs\.io\//.test(admin)) fail("the admin's API URL isn't content.tinajs.io");
console.log("tina-check: client and admin point at Tina Cloud");
