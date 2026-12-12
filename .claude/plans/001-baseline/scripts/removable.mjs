// usage: node removable.mjs <repoDir> <url>
// Lists every script the page loads, brotli size, and the source-map sources grouped by package/file.
import fs from "node:fs";
import zlib from "node:zlib";
import path from "node:path";

const [repo, url] = process.argv.slice(2);
const html = await (await fetch(url, { signal: AbortSignal.timeout(60000) })).text();
const srcs = [...new Set([...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]))];

const removableFile = (s) =>
  /node_modules\/(\.pnpm\/[^/]+\/node_modules\/)?(tinacms|@tinacms)\//.test(s) ||
  /components\/(pages\/PageView|blog\/BlogPostView|products\/ProductView)\.tsx/.test(s) ||
  /components\/blocks\/(BlocksRenderer|Cta|FeatureGrid|FeaturedBlogPosts|MediaGalleryBlock|RichTextBlock|BlogListingBlock|ProductListingBlock|ContactFormBlock|Newsletter)\.tsx/.test(s);

let total = 0, removable = 0;
const rows = [];
for (const s of srcs) {
  const f = path.join(repo, ".next", s.replace(/^\/_next\//, "").split("?")[0]);
  if (!fs.existsSync(f)) continue;
  const buf = fs.readFileSync(f);
  const br = zlib.brotliCompressSync(buf).length;
  total += br;
  let sources = [];
  if (fs.existsSync(f + ".map")) sources = JSON.parse(fs.readFileSync(f + ".map", "utf8")).sources;
  const pkgs = {};
  for (const x of sources) {
    const m = x.match(/node_modules\/(?:\.pnpm\/[^/]+\/node_modules\/)?((?:@[^/]+\/)?[^/]+)/);
    const k = m ? m[1] : x.replace(/^webpack:\/\/_N_E\//, "").replace(/^\.\//, "");
    pkgs[k] = (pkgs[k] || 0) + 1;
  }
  const allRemovable = sources.length > 0 && sources.every(removableFile);
  if (allRemovable) removable += br;
  rows.push({ chunk: s, raw: buf.length, br, allRemovable, sources: Object.keys(pkgs).slice(0, 40) });
}
console.log(JSON.stringify({ url, totalBrotli: total, removableBrotli: removable, rows }, null, 2));
