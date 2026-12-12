# 09: Live editing off visitors' pages: measured, not worth the split

Plan 001 (`.claude/plans/001-20261212-live-edit-off-visitor-pages.md`), run 2026-12-12.
Result: **dropped after step 1**. The home page's removable JS is about 6 KB brotli
(about 10 KB counted generously), under the plan's 15 KB stop line. The views
(`PageView`, `BlogPostView`, `ProductView`) stay `"use client"` with `useTina`, as they are.

## What was measured

Production build of `main` at `4830019` (`tinacms build --local --skip-cloud-checks -c "next build --webpack"`,
`NEXT_PUBLIC_SITE_URL=https://example.test`), served by `tinacms dev -c "next start -p 3100"`.
The data and the scripts that made it are in `.claude/plans/001-baseline/`.

### JS per page (browser download, cache off, raw bytes)

All 27 pages (9 pages × `en`/`vi`/`zh`) returned 200.

| Page | JS bytes | `data-tina-field` in HTML |
| --- | ---: | ---: |
| home | 520,844 | 74 |
| about | 520,844 | 37 |
| contact | 520,844 | 4 |
| blog listing | 520,844 | 2 |
| blog post | 525,297 | 21 |
| blog category | 521,843 | 0 |
| products listing | 520,844 | 5 |
| product | 525,712 | 22 |
| product category | 521,843 | 0 |

The same in every locale. Home loads 14 scripts, 164.5 KB brotli in total.

### Removable JS on home (brotli)

Bytes are split by source file through the source maps (`source-map-explorer`), then
scaled to each chunk's brotli size.

| Code | Brotli | Removable? |
| --- | ---: | --- |
| Tina chunk `284` (`tinacms/dist/react`, `rich-text`, `@tinacms/bridge`, `@tinacms/mdx` helpers) | 3,295 | yes |
| Blocks chunk `858`: `BlocksRenderer`, `PageView`, and the blocks with no browser behaviour | ~2,860 | yes |
| Blocks chunk `858`: `Hero`, `ContactForm`, `NewsletterForm` | ~1,470 | no (client islands) |
| `Pagination` (in `858`) | ~245 | yes, counted only in the generous figure |
| `cms/*` services + `lib/registry.ts` (chunk `384`), pulled in by the client views | 3,214 | partly (the header and switcher also use the registry), counted only in the generous figure |
| `Breadcrumb` (in chunk `564`) | ~300 | counted only in the generous figure |
| **Removable, by the plan's definition** | **~6.2 KB** | |
| **Removable, generous** | **~9.9 KB** | |
| Stop line | 15 KB | |

The rest of the 164.5 KB is Next.js and React (`846`, `2528dbef`, polyfills, about 145 KB).

### Lighthouse, home, mobile (Lighthouse 12, headless, local)

| Metric | Value |
| --- | ---: |
| Performance | 77 |
| Total Blocking Time | 679 ms |
| JS execution (bootup-time) | 138 ms |
| LCP | 3.14 s |
| FCP | 0.95 s |

In bootup-time, only Next's own chunk `846` (97 ms of scripting) and the document itself
show up. The Tina and blocks chunks are under the audit's reporting threshold. So taking
the live-edit code off visitors' pages would not move TBT in a way anyone could measure.

**That run's TBT was noise.** Almost all of it was one 757 ms long task that Lighthouse
couldn't tie to any script ("Unattributable"). Seven more runs the same day, on a fresh
build of the same commit, didn't reproduce it:

| Runs | Performance | TBT | Long tasks | LCP |
| --- | ---: | ---: | --- | ---: |
| 1 | — | 8.5 ms | 67 ms (`846`, Next.js) + 51 ms unattributable | — |
| 6 | 95 | 0 ms | none | 2.97 s |

Lighthouse's default mobile mode simulates a 4× slower CPU by scaling the timings it
observes on the host. One ~190 ms stall on this Mac (other processes, the GraphQL dev
server next to `next start`) becomes 757 ms in the report. Nothing on the home page
causes a long task, and a single local Lighthouse run isn't evidence of one. Run several
times, or check the live site with PageSpeed Insights, before acting on a long task.

## Why it's small

- Tina's bridge code is small: 3.3 KB brotli, and part of it is `rich-text` (the `TinaMarkdown`
  renderer). The real gain would be moving that rendering to the server, not dropping `useTina`.
- The blocks are thin JSX over data. The ones with real weight (`Hero`, the forms, `CoverMedia`)
  would stay client islands either way.
- The data sent twice (HTML + RSC props) is a real cost, but it's in the HTML bytes, not the JS.
  The home HTML is about 217 KB raw. That wasn't part of the plan's stop rule.

## What wasn't done

Steps 2-7 (server-safe `tinaField`, server blocks, the edit-state wrapper, splitting the
views, the checks and the CLAUDE.md update) weren't started. No app code changed.

## If it's reopened

Revisit if the blocks gain weight (a heavy client library in a block that has no browser
behaviour) or if the page payload size becomes the target. The plan file still holds the
full design for the split.
