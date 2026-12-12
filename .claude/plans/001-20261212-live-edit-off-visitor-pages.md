# 001: Live editing off visitors' pages (Comtest's edit-state + lazy pattern)

Written: 2026-12-12. Status: Dropped (gain too small: home removable JS ~6.2 KB brotli, ~9.9 KB generous, vs 15 KB stop line; Tina/blocks chunks below Lighthouse bootup threshold)
Depends on: none (needs branch `chore/comtest-lessons` merged to `main` first: tinacms 3.15.2 + `@tinacms/cli` 4.0.5, see Pre-flight)
Related: perxel-nextjs skill `references/tinacms.md` §6 ("On a static export with server-component sections") and `references/tinacms-recipes.md` §5 item 17 (the Comtest version of this change)

## Goal

Visitors get server-rendered HTML with no live-edit code; the `useTina` path loads only inside Tina's admin preview. Today `components/pages/PageView.tsx`, `components/blog/BlogPostView.tsx` and `components/products/ProductView.tsx` are `"use client"` and call `useTina`, so every block they render (13 in `components/blocks/`, 10 of them with no client behaviour of their own) is shipped to and hydrated in every visitor's browser, plus the page data travels twice (HTML + RSC props).

Measured on 2026-12-12 (local `--local` build, `.next/static/chunks`): Tina's bridge code itself is small, chunk `284-*.js` = 11.7 KB raw / 3.3 KB brotli. The expected win is mostly the block code and the hydration work, not Tina's bundle. Step 1 measures it properly; the stop rule in Decision rules applies if the win is small.

## How to run (end to end, new session)

Say "run plan 001". The run reads this file and runs every step without asking. Every question was settled while drafting (Owner decisions below).

## Ground rules

- Branch `feat/live-edit-lazy` from `main`, in a git worktree (`git worktree add ../atlas-robotics-001 -b feat/live-edit-lazy main`) so other sessions' work in the main checkout is untouched.
- One commit per step, files staged by path, never `git add -A`. Commit messages end with the session's attribution lines.
- Never push, merge or deploy. The owner reviews the branch.
- Verify after every step: `pnpm typecheck && pnpm lint`, plus the step's own check.
- Keep the Mac awake (perxel-plans "Running a plan"), pid file `caffeinate-plan-001.pid`.
- Every wait has a limit: scripts use explicit timeouts (page loads 60 s, `waitFor` 30 s); outer caps `timeout 1200` for builds, `timeout 600` for checks. A command hitting its cap is killed, recorded in the Run log, and the run goes on with a smaller rerun or the next step.
- Read `node_modules/next/dist/docs/` for any Next API used (AGENTS.md).

## Pre-flight (the only place the run may stop)

Stop and report if:
1. `main` doesn't have tinacms 3.15.2 (`jq -r .dependencies.tinacms package.json` must be `^3.15.2`) and `patches/tinacms@3.15.2.patch`; i.e. `chore/comtest-lessons` isn't merged.
2. The worktree can't be created (branch exists with unrelated commits).
3. `pnpm install` fails.

Nothing else stops the run.

## Local serving for checks (used by steps 1, 6)

A `--local` production build points the generated client at `localhost:4001`, which only exists during the build. To serve it afterwards, run the Tina dev GraphQL server next to `next start`:

```bash
export NEXT_PUBLIC_SITE_URL=https://example.test
NODE_ENV=production NODE_OPTIONS=--max-old-space-size=4096 timeout 1200 pnpm exec tinacms build --local --skip-cloud-checks --noTelemetry -c "next build --webpack"
timeout 1800 pnpm exec tinacms dev --noTelemetry -c "next start -p 3100"   # background
```

If that combination doesn't serve pages (500s / empty), fall back to `pnpm dev` on port 3000 for every before/after comparison (both sides measured the same way) and record it.

Pages to check, every enabled locale (`en`, `vi`, `zh`; URL segments from `lib/registry.ts`): home, about, contact, blog listing, one blog post, one blog category archive, products listing, one product, one product category archive. Call this "the page set".

## Steps

1. **Baseline.** On `main` (in the worktree, before code changes): build and serve as above. For the page set record into `.claude/plans/001-baseline/` (committed): per page, total JS bytes the browser downloads (Playwright, headless, `page.on("response")` summing `content-length` or body length of `script` resources, cache off), the HTML with `<script>` elements removed (for the same-page check), and `grep -o 'data-tina-field' | wc -l` on the raw HTML. Also compute the home page's "removable JS" (see Decision rules) from the chunks' `.js.map` `sources`. Also one mobile Lighthouse run of home (`pnpm dlx lighthouse` headless, `--only-categories=performance`), recording TBT and JS execution time. Commit.
2. **Server-safe `tinaField`.** Add `lib/tina-field.ts`: a copy of `tinaField` from `@tinacms/bridge/dist/tina-field.js` that returns `undefined` instead of `""`, plus `marker(v)` returning `v ? { "data-tina-field": v } : {}`. No imports from `tinacms/dist/react` (it calls `React.createContext` at module top and can't load in a server component). Unit-check: called on an object without `_content_source` returns `undefined`.
3. **Blocks render on the server.** In every `components/blocks/*.tsx` and the components they use: replace `tinaField` from `tinacms/dist/react` with `lib/tina-field.ts` and spread `{...marker(tinaField(obj, "x"))}`. Components with real browser behaviour (Hero carousel, `CoverMedia` video gating, Newsletter/Contact form state, `LanguageSwitcher`, anything with hooks/handlers) stay `"use client"` islands that take plain data props; everything else has no `"use client"` and no hooks. `BlocksRenderer` must be importable from both server and client (no server-only imports, data as props).
4. **Edit-state wrapper.** `components/live/LiveEdit.tsx` (client): `const { edit } = useEditState()` from `tinacms/dist/react`; `if (!edit) return children;` otherwise `<Suspense fallback={children}><Live {...props} /></Suspense>` with `Live = lazy(() => import(...))`. One wrapper, parametrised by which view to render. Check (the reason for this step) that `useEditState`'s import doesn't pull `useTina`'s code into the visitor chunk; if it does, read the bridge source and import the smallest module that provides edit state, and record it.
5. **Split the three views.** For each of PageView, BlogPostView, ProductView: a server component that renders the content from `data` (page/post/product + blocks) and the lazy client module that calls `useTina({ query, variables, data })` and renders the same server-safe component tree with the live data. The route files pass `{query, variables, data}` to `LiveEdit` and the server render as `children`. Rules from the skill: render from the raw Tina objects (never a re-listed copy, or `_content_source` is lost); merges spread each editor object (`{ ...item, extra }`).
6. **Checks.** Rebuild and serve; for the page set:
   - same page: HTML without `<script>` elements identical to the baseline (normalise build hashes and RSC chunk splits; differences in attributes `data-tina-field=""` → absent are expected and fine);
   - `data-tina-field` count in visitor HTML = 0;
   - JS bytes per page, before → after table;
   - Lighthouse home: TBT and JS execution before → after;
   - admin (headless Playwright, `pnpm dev`, `/admin/index.html`, "Enter Edit Mode" if shown): open the home page document, type into a block heading → the preview iframe's text updates within 2 s; click a marked element in the iframe → the matching form field gets focus; open a blog post and a product the same way; 0 "Maximum update depth" console errors.
   Write the results into `.claude/docs/09-live-edit-lazy.md` (before/after table, what was checked, what wasn't).
7. **Docs.** Update CLAUDE.md's "Visual editing" section to the new pattern (server sections + lazy live module) and its tradeoff paragraph; keep the history of the old pattern in one short paragraph.

## Decision rules

| Situation | Do this |
| --- | --- |
| Step 1's "removable JS" (brotli bytes of the client chunks whose source maps list only `tinacms`/`@tinacms/*`, the three `*View.tsx` files, `BlocksRenderer.tsx` and the blocks without browser behaviour, summed for the home page) is under 15 KB | Stop after step 1, write the numbers into `.claude/docs/09-live-edit-lazy.md` with "not worth the split", set Status `Dropped (gain too small: <numbers>)` |
| Visible text or markup differs from baseline in a way other than `data-tina-field` | Fix it; if not fixable within about an hour, revert that view's step and record it |
| A block can't be made server-safe (needs browser APIs at render) | Keep it a client island with data props; record which and why |
| Admin live update or click-to-field fails for a view | Fix within about an hour, else revert that view's split (keep the others) and record it |
| A finding outside this plan (a bug, stale doc) | Record under "left for the owner", don't fix |
| Lighthouse or a check times out | Kill, rerun once with a smaller page set, record |
| Baseline check already failing | Record it in the baseline, don't count it against later steps |

## Owner decisions (2026-12-12)

- Git: worktree `../atlas-robotics-001`, branch `feat/live-edit-lazy`, one commit per step, never push, merge or deploy.
- Stop rule: drop the refactor if the home page's removable JS is under 15 KB brotli (Decision rules, first row).
- Approved by the owner on 2026-12-12.

## Run log

- [x] Pre-flight (tinacms ^3.15.2 + patch on main, worktree created, pnpm install ok)
- [x] 1 Baseline (`.claude/plans/001-baseline/`, write-up `.claude/docs/09-live-edit-lazy.md`)
- [ ] 2 Server-safe tinaField (not run: stop rule)
- [ ] 3 Blocks on the server (not run: stop rule)
- [ ] 4 Edit-state wrapper (not run: stop rule)
- [ ] 5 Split the three views (not run: stop rule)
- [ ] 6 Checks (not run: stop rule)
- [ ] 7 Docs (not run: stop rule)

Decisions taken by the rules:

- Stop rule (Decision rules, row 1): home removable JS ~6.2 KB brotli by the plan's definition (Tina chunk 3,295 B + view/BlocksRenderer/non-browser blocks ~2,860 B), ~9.9 KB counting `cms/*` services, Pagination and Breadcrumb too. Under 15 KB, so the run stopped after step 1. Bytes split per source file via `source-map-explorer`, scaled to each chunk's brotli size.
- macOS has no `timeout`/`gtimeout`: the outer caps used `perl -e 'alarm N; exec @ARGV'` plus the tool's own timeout instead. Nothing hit a cap.

Skipped:

- Steps 2-7, by the stop rule.

Left for the owner:

- ~~Home mobile Lighthouse (local): TBT 679 ms, almost all of it one 757 ms "Unattributable" long task.~~ Checked 2026-12-12: noise from the host, not reproduced in 7 more runs (TBT 0-8.5 ms, score 95). See `.claude/docs/09-live-edit-lazy.md`.
- Home HTML is ~217 KB raw, partly the page data sent twice (HTML + RSC props). Not covered by this plan's stop rule.

## End

Set Status (`Done YYYY-MM-DD` or `Dropped (reason)`), stop caffeinate, report: commits on `feat/live-edit-lazy`, the before/after table, what was left for the owner, and what to open to review (`.claude/docs/09-live-edit-lazy.md`, the diff of the three views).
