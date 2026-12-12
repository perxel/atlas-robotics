@AGENTS.md

# Boilerplate guide

This repo is a reusable starting point for two-locale, TinaCMS-driven marketing
sites (Next.js App Router + TypeScript + Tailwind v4 + TinaCMS with repo-based
media). Read this before extending it for a new client project.

## Locales — single source of truth

`lib/registry.ts` is the only place that defines which locales exist and which
one is default (it also holds each collection's/taxonomy's URL shape — see
"Collection-backed listing pages" below). It is deliberately free of Tina/Node
imports so it is safe in edge middleware and in "use client" bundles:

```ts
export const locales = ["vi", "en", "zh"] as const;
export const defaultLocale: Locale = "en";
```

`CMSMultilingual` (same file, a `MultilingualService` from
`cms/multilingual/`) is built from those two and also carries
`enabledLocales`: trimming it hides a locale from the sitemap, hreflang, the
switcher and the dashboards without deleting its content, and `middleware.ts`
redirects a disabled locale's URLs to `/`.

The default locale is served **unprefixed** at `/` (e.g. `/products`); every
other locale is served under its own prefix (e.g. `/vi/san-pham`). This is
handled by `middleware.ts`.

**Note on the file name:** Next.js 16 renamed `middleware.ts` → `proxy.ts`
(export `middleware` → `proxy`), and normally that rename should stick — but
this repo deliberately uses the deprecated `middleware.ts` convention instead.
`proxy.ts` is hardcoded to the Node.js runtime with no override (Next.js
throws if a `runtime` is set in its `config` export); Cloudflare's
`opennextjs-cloudflare` adapter doesn't support Node.js middleware yet
(github.com/opennextjs/opennextjs-cloudflare#962, long-term tracked in #972),
so deploying there fails with "Node.js middleware is not currently
supported." `middleware.ts` isn't (yet) subject to that lock-in and can still
declare `runtime: "experimental-edge"` in its `config` export, which is what
makes the Cloudflare deploy work. This is a deliberate, verified workaround
for a currently-unresolved third-party adapter gap, not an oversight — but
re-check it on every Next.js/opennextjs-cloudflare upgrade, since it relies
on `middleware.ts` not being closed off the same way `proxy.ts` was.
Only revert to `proxy.ts` if this project stops targeting Cloudflare, or once
opennextjs-cloudflare ships Node.js middleware support.

- unprefixed request → rewritten internally to the default-locale route,
  URL bar stays clean
- `/<defaultLocale>/...` → 308-redirected to the unprefixed URL (so there is
  never a duplicate URL for the same page)
- `/<otherLocale>/...` → passed through as-is

To reuse this on a new project: edit `locales`/`defaultLocale` (and the
per-locale `locales`/`urlSegment` maps in `collectionPathConfig`/
`taxonomyPathConfig`, plus `localeLabels`) in `lib/registry.ts`. Build every
internal link with `CMSMultilingual.localePath(locale, "/some/path")` (or
`CMSCollection.getCollectionPath(...)` for a collection route), never a
hand-built `` `/${locale}/...` `` string. The old claim here that no other
file hardcodes a locale string is no longer true after the `cms/` refactor:
the nav, footer and dictionary content use per-locale `{ en, vi, zh }`
shapes, and `next.config.ts` has the translated-segment redirect/rewrite
pairs for `vi` — adding a locale means touching those too (confirmed by
reading the code).

## Translate everything, not just CMS content

Two separate things need translating, easy to forget the second one:

1. **CMS content** — anything authored in Tina (`content/<collection>/<locale>/...`).
   Structured per Tina's directory-based i18n convention: one file/folder per
   locale under each collection.
2. **UI chrome** — page headings, button labels, empty states, aria-labels,
   form status messages. None of this lives in Tina; it lives in
   `CMSDictionary` (`DictionaryService`,
   `cms/multilingual/DictionaryService.ts`) — a source-text → translation
   lookup, not a per-locale object: the English source string is the key, and
   the translations are editor-managed entries in the `multilingual` Tina
   document (`content/multilingual/index.json`, `entries[]` with one value per
   locale; schema `tina/collections/site-multilingual.schema.tsx`). A server
   component does `const t = await CMSDictionary.load(locale)` and writes
   `t("Home")`; a client subtree receives `await CMSDictionary.loadMap(locale)`
   as a plain `uiDictionary` prop and calls `translateText(uiDictionary,
   "Home")` (`cms/multilingual/translate-text.ts`). A string with no entry for
   a locale falls through to the source text. So never hardcode a
   user-facing string outside `t()`/`translateText()`, and when adding a page
   or component add its entry for **every** locale in the same change, not
   just the one you're looking at (the translation dashboard in the dev-only
   admin lists what's missing). The old `lib/dictionary.ts` /
   `getDictionary(locale)` / `Dictionary` object no longer exist.

## Theme

`app/globals.css` defines one fixed palette as CSS custom properties, exposed
to Tailwind v4 via `@theme inline` as semantic tokens: `background`,
`foreground`, `surface`, `surface-muted`, `border`, `accent`,
`accent-foreground`, `accent-soft`, `muted-foreground`. There is deliberately
no `prefers-color-scheme` auto dark-mode switch — mixing an OS-driven dark
body with hardcoded-light components is what caused the original bug here.

For a new project: change the values in `app/globals.css` only. Everywhere
else, use the semantic utility classes (`bg-surface`, `text-muted-foreground`,
`bg-accent`, `border-border`, ...) — never raw Tailwind grays/`bg-black`/
`bg-white`, so a palette swap stays a one-file change.

## TinaCMS

- Each collection lives in its own `tina/collections/<name>.schema.tsx`
  file; `tina/config.ts` only imports and composes them into the
  `collections` array passed to `defineConfig`. Shared field helpers
  (`seoField()`, `draftField()`, `slugField()`/`slugLifecycleGuard()`,
  `defineTaxonomy()`/`taxonomyField()` — see "Taxonomies" below) no longer
  live under `tina/collections/shared-fields/` (that folder is gone): they
  are part of the `cms/` framework — `cms/seo/field.ts`,
  `cms/collection/draft.field.ts`, `cms/slug/` (`field.ts`,
  `slug-lifecycle-guard.ts`), `cms/taxonomy/` (`define-taxonomy.ts`,
  `taxonomy.field.ts`) — and `blog`, `products` and `pages` are built with
  `defineContentCollection()` (`cms/define-content-collection.ts`), which
  wires the standard fields, `ui.router` and `beforeSubmit` hooks in one
  place.
  Block templates live next to their render component as
  `components/blocks/<Name>.template.tsx`. This follows Tina's own
  naming-conventions guide (https://tina.io/docs/guides/naming-conventions)
  rather than one large inline schema file.
- **Collection filenames are prefixed by group, hyphenated, no dots:**
  content collections that stand on their own (`pages`, `blog`, `products`)
  get no prefix; a collection that only makes sense attached to another one
  is prefixed with that collection's name (`product-categories.schema.tsx`,
  `blog-categories.schema.tsx` — both taxonomies, see "Taxonomies" below);
  the global/singleton config documents are prefixed `site-`
  (`site-settings.schema.tsx`, `site-nav.schema.tsx`,
  `site-footer.schema.tsx`, `site-multilingual.schema.tsx`). Keep new
  collections in one of these three groups rather than inventing a fourth
  naming shape.
- Media is repo-based (`media.tina` in the config, `publicFolder: "public"`,
  `mediaRoot: "uploads"`) — uploads land in `public/uploads`, not an external
  provider. Tina's `image` field type accepts any file (PDFs included).
- Global/singleton documents (site settings, nav, footer, multilingual) are
  list collections with `ui.global: true` — not a true Tina "singleton"
  primitive. `siteSettings` and `footer` have one file per locale
  (`content/site-settings/<locale>.json`, `content/footer/<locale>.json`);
  `nav` and `multilingual` are a single `index.json` holding every locale's
  values inside it (confirmed by reading the code and `content/`).
- Admin UI is served at `/admin/index.html`, generated automatically by the
  `tinacms` CLI wrapper — no app route needed for it.
- `pnpm dev` → `tinacms dev --noTelemetry -c "next dev"`. No Tina Cloud
  credentials needed — `clientId`/`token` fall back to `null` in
  `tina/config.ts`, which makes the CLI self-host content locally for dev.
- `pnpm build` → `NODE_ENV=production NODE_OPTIONS=--max-old-space-size=4096
  tinacms build --noTelemetry -c "next build --webpack"`. The
  `NODE_ENV=production` prefix and `--noTelemetry` are load-bearing, not
  decorative — see Known issues below. `--webpack` and the raised heap limit
  are Cloudflare-build-environment workarounds (see Known issues); harmless
  elsewhere.

**Tina Cloud is required before the first production deploy, on every
project built from this boilerplate — not optional, not
platform-specific.** See "Production builds require Tina Cloud" under Known
issues below before deploying anywhere for the first time.

## Visual editing

Wired up for `blog`, `products`, and `pages` — collections editors touch
constantly; add to others deliberately, not by default (see the pattern
below). The plain
admin at `/admin/index.html` (form-based CRUD) works for every collection
with zero extra code; visual editing (click-to-edit directly on the live
page, in a split preview pane) needs three pieces per collection:

1. **A single-document query, not a connection query, resolved by the
   `slug` field.** `useTina()` needs the raw `{ data, query, variables }`
   shape a `client.queries.<name>(relativePath)` single-doc call returns — a
   `*Connection` (list) query result won't work. Get there in two steps, as
   `getBlogPostQuery`/`getProductQuery`/`getPageQuery` (`lib/cms-server.ts`) do:
   find the matching document's `relativePath` by `slug` (for `blog`/
   `products` that is `CMSCollection.getCollectionItem` →
   `cms/collection/internal/resolve-by-slug.ts`, which filters the
   collection's connection edges in code by locale, slug and draft; for
   `pages` it is `CMSPages.getBySlug`, a `pagesConnection` query filtered
   by `slug` and `draft` in GraphQL), then the single-doc fetch by that
   path. Each is wrapped in React's `cache()` so `generateMetadata` and the
   page component share one request.
2. **`ui.router` on the collection** (set by `defineContentCollection()` in
   `cms/define-content-collection.ts`, fed by each collection's
   `tina/collections/<name>.schema.tsx`), so the admin's
   preview pane knows which URL a document maps to. Derive it from
   `document._sys.breadcrumbs` (filename), never a custom field like
   `slug` — `document` in this callback is typed with only `_sys`, and that
   type is accurate: an earlier version of this code read `document.slug`
   via a cast (reasoning it was safe because `slugLifecycleGuard`
   guarantees uniqueness — true, but beside the point), and it broke live:
   clicking "edit" in the admin produced a preview URL with a literal
   `undefined` slug and 404'd, because the field genuinely isn't populated
   on `document` at this call site. Matches Tina's own docs example, which
   uses `_sys.filename` for the same reason. Only resolves to the right URL
   when filename === slug (true for this repo's seed content); if an
   editor's `slug` field diverges from the filename, this link can point at
   the wrong preview URL — the live site's actual routing is unaffected,
   since page rendering resolves the `slug` field via a query
   (`lib/cms-server.ts`), not this router.
3. **A client component calling `useTina()` + `tinaField()`**
   (`components/blog/BlogPostView.tsx`, `components/pages/PageView.tsx`)
   that the server page passes `{query, variables, data}` into.
   `data-tina-field={tinaField(post, "x")}` on the DOM node showing field
   `x` is what makes it clickable in the preview pane. Outside Tina's admin
   iframe, both `useTina()` and `tinaField()` are no-ops — `useTina()`
   returns the passed-in `data` unchanged and `tinaField()` returns `""`
   (verified directly against `@tinacms/bridge/dist/tina-field.js`: it
   short-circuits to `""` whenever the object has no `_content_source`,
   which only live-edit data carries) — so normal visitors and the
   production build render identically to a plain server component.

**List/blocks fields work too, at two granularities:** `pages`' `blocks`
list is the example — `BlocksRenderer.tsx` wraps each rendered block in
`data-tina-field={tinaField(block)}` (no field name = "edit this whole
block," and Tina resolves the correct array index from the block object's
own metadata, no manual indexing needed), and each block component
additionally marks its own fields (`tinaField(data, "heading")` etc.) for
finer click targets. Same pattern for any other list field.

To extend this to another collection, copy the query pattern +
a `*View.tsx` client component + a `ui.router`, swapping in that
collection's query/fields. Skip it for collections edited rarely or by
developers only (this repo intentionally leaves `categories`,
`productCategories`, and the singleton `site-settings`/`nav`/`footer` docs
on the plain admin).

Tradeoff, if asked to add more: per collection it costs a client/server
component split (page fetch → client component, not a single server
component), per-field `tinaField` wiring, and two data paths to keep in
sync (initial server props vs. the live-edit override). In
exchange, editors get true WYSIWYG editing instead of a flat form — worth it
for high-traffic editorial content, not for rarely-touched config.

## Routable slugs — a field, not a filename, and it's enforced

Any collection where a document's URL is driven by an editable `slug`
field (not by whatever Tina named the underlying file) uses two paired
helpers from `cms/slug/` (`field.ts`, `slug-lifecycle-guard.ts`; both are
re-exported from `@/cms/slug`):

- **`slugField({ reserved? })`** — the field itself. `reserved` is an
  optional `Set<string>` of words that can't be used (see "Pages collection"
  below); omit it for collections that don't need one (`blog` posts live
  under `/blog/`, so they can't collide with a root-level page slug).
- **`slugLifecycleGuard(collectionName, { lockedFilenames? })`** — a
  `ui.beforeSubmit` hook (composed with the other hooks through
  `composeBeforeSubmit`, `cms/tina-hooks.ts`) doing two things: (1) blocks
  saving a document whose `slug` is already used by another document in the
  same collection *and locale* (the same slug validly exists in both `en/`
  and `vi/` — those are different URLs); (2) if `lockedFilenames` is passed
  — only the `pages` collection passes it — blocks changing `slug` at all on
  a filename in that set (`lockedSlugFilenames` in `lib/registry.ts` — see
  "Collection-backed listing pages" below). `defineContentCollection()`
  wires this in for every collection built with it, and `defineTaxonomy()`
  does the same for taxonomies, so the call is rarely written by hand. Verified against
  `tinacms/dist/index.js` directly (not just docs, which don't say either
  way): `beforeSubmit` runs inside `handleSubmit`'s `try/catch`, and
  throwing there stops the write from ever reaching disk — Tina shows the
  message as a form error.

Deliberately does **not** track slug history or auto-redirect a renamed
document's old URL — an earlier version did, but it meant a
"Previous Slugs (auto-managed)" list field showing up in the admin with no
clean way to hide it, for a case (an editor renaming an existing page's
slug, not creating a new one) that doesn't come up often enough to justify
that. If a slug does change, add a redirect by hand at that point instead.

**Why this exists:** routing by filename (`relativePath: ${locale}/${slug}.md`)
silently breaks the moment a document's `slug` field doesn't match its
actual filename — whichever document isn't literally named `<slug>.md`
becomes an unreachable 404 with no error shown anywhere. So lookups
(`lib/cms-server.ts`) resolve a slug by **matching the `slug` field**
(`getBlogPostQuery`/`getProductQuery`/`getPageQuery`: find the matching
document's `relativePath` first — see "Visual editing" above for how
`blog`/`products` and `pages` each do that — then a single-doc fetch) and
only then read the resolved document — never by assuming filename === slug.
That's only safe because uniqueness is guaranteed at write time by the
guard above.

**The gate:** `assertSlugFieldsHaveGuard(collections)` runs in
`tina/config.ts` (just before `defineConfig`) on every `dev`/`build` — if any collection has a field
named `slug` but no `ui.beforeSubmit`, it throws immediately with the
offending collection's name. Adding a new routable collection *without*
wiring the guard fails the build loudly rather than shipping a latent
404 bug (`cms/slug/assert-slug-fields-have-guard.ts`). Use `slugField()` +
`beforeSubmit: composeBeforeSubmit([slugLifecycleGuard("name"), ...])`
together on every new collection that needs an editable slug, or just
`defineContentCollection()`/`defineTaxonomy()`, which do it for you.

**Real limitation, not fully closed:** `beforeSubmit` only runs when a
document is saved *through Tina's admin form*. A document created by a
direct GraphQL mutation (a seed script, a migration) bypasses it entirely —
same as an ORM-level unique constraint that doesn't help if something
writes to the database directly. The seed content in this repo was
created carefully by hand/script for exactly this reason; it isn't
proof the guard works, only that nothing violated it.

## Drafts

`draftField()` (`cms/collection/draft.field.ts`) is a plain, unenforced boolean —
Tina docs are explicit that draft fields aren't special, application code
is responsible for filtering: https://tina.io/docs/drafts/drafts-fields.
Applied to `products`, `blog`, and `pages` (collections whose documents are
individually publishable); not on the `site-settings`/`nav`/`footer`
singletons, which aren't individually publishable content at all.

- **Listing queries** no longer filter drafts in GraphQL for `blog`/
  `products`: `lib/cms-server.ts`'s `collectionRegistry` sets
  `draftFieldName: "draft"` and `CMSCollection.getCollectionItems()` drops
  drafts in code (opt in to them with `includeDrafts`, which the admin
  dashboards use). `pages` is the exception, still filtered in GraphQL:
  `fetchConnection` in `lib/cms-server.ts` passes
  `filter: { draft: { eq: false } }` (confirmed by reading the code).
- **Single-document lookups** (`getBlogPostQuery`/`getProductQuery`/
  `getPageQuery`, see above) apply the same draft filter during the
  slug-resolution step (`resolveBySlug` for collections, the filtered
  connection for `pages`) — a draft simply won't resolve to a
  `relativePath`, so it 404s the same way a nonexistent slug would.
- Every seed content file explicitly sets `draft: false` rather than
  omitting the field — this was a deliberate choice to avoid relying on
  how Tina's filter treats an *absent* field vs. an explicit `false`
  (verified empirically that `eq: false` does match existing content, but
  explicit is cheap and removes the ambiguity for future seed content too).
- **Known gap, matches Tina's own documented caveat:** because drafts are
  filtered out at query time, a draft is *also* invisible inside Tina's own
  admin preview pane — an editor can't live-preview a post before
  publishing it. Tina's docs call this out directly: full support needs
  Next.js Preview Mode (`draftMode()`), which isn't implemented here. Out
  of scope for this PoC; flagging so it isn't mistaken for an oversight.

## Taxonomies

WordPress-style taxonomies (categories, tags, countries, ...) as a reusable
Tina pattern, not a one-off field on `blog`. Two factories in `cms/taxonomy/`
(`define-taxonomy.ts` and `taxonomy.field.ts`, both re-exported from
`@/cms/taxonomy`):

- **`defineTaxonomy({ name, label })`** — registers a taxonomy as its own
  term-store collection (`title` + `slug`, uniqueness-guarded the same way
  as any other routable-slug collection — see "Routable slugs" above).
  Two are registered: `categories` (`tina/collections/blog-categories.schema.tsx`,
  attached to `blog`) and `productCategories`
  (`tina/collections/product-categories.schema.tsx`, attached to
  `products`) — kept as separate taxonomies rather than shared, one row per
  collection × taxonomy (see the registry below). A third taxonomy (e.g.
  `countries`) is another call to this factory plus an entry in the
  `collections` array in `tina/config.ts`.
- **`taxonomyField({ taxonomy, label, multiple? })`** — attaches a
  registered taxonomy to a content collection as a reference field.
  `multiple` defaults to `true` (a document can carry several terms at
  once, matching WordPress's default checkbox-style category/tag
  behavior — its core `category` taxonomy is multi-select by default, not
  single).

**Why `multiple: true` isn't a plain `reference` field with `list: true`:**
Tina's `reference` field type doesn't support `list: true` in the admin —
the GraphQL schema builder accepts it (`@tinacms/graphql`'s
`_buildDataField`), but logs `"the user interface for reference does not
support \`list: true\`"` because there's no admin widget for it (confirmed
by reading that source, not just the docs, which don't mention `list` on
`reference` at all). So `multiple: true` instead wraps each term in a
repeatable `object` item (`{ term: <reference> }`) — the exact pattern
already used for every other repeatable field in this schema
(`socialLinks`, footer `columns`; an earlier product `attributes` field no
longer exists) — verified live in the
admin (drag, edit, delete, add all work; the collapsed item label falls
back to the reference's filename since `itemProps` only sees raw form
values, not resolved query data). That's why a multi-term field resolves
as `{ term: Category }[]`, not `Category[]` directly — unwrap with
`.map(c => c.term)` on the frontend. Pass `multiple: false` for a taxonomy
that's genuinely single-select for a given collection; that case has no
such limitation and stays a plain `reference` field.

**Frontend wiring** is generic across taxonomies rather than per-taxonomy
bespoke code:

- `taxonomyPathConfig` in `lib/registry.ts` (replaces the old
  `lib/taxonomies.ts`) — one entry per taxonomy, with its `attachments`
  (one row per content collection it is attached to:
  `{ fieldName, urlSegment per locale }`) and `archiveTitleShape`. It has a
  browser-safe twin, `CMSTaxonomy` (`TaxonomyService`, `cms/taxonomy/`),
  built in the same file; the server-side one in `lib/cms-server.ts`
  (`taxonomyRegistry`) adds `fetchTerms`. Adding "countries" to `blog`
  later is one entry/attachment there plus the schema change, no new
  route file.
- `filterByTerm(entries, fieldName, termSlug)`
  (`cms/taxonomy/internal/filter-by-term.ts`, reached through
  `CMSTaxonomy.getItemsByTerm()`/`filterBySlug()`) replaces
  `filterByTaxonomyTerm` — still a generic post-query filter. It filters in
  application code rather than a GraphQL `filter` clause, same as every
  other listing query, since nested list-object filter semantics on a
  taxonomy field aren't worth relying on unverified.
- `app/[locale]/blog/[slug]/[term]/page.tsx` and
  `app/[locale]/products/[slug]/[term]/page.tsx` (each with an
  `archive.tsx` doing the shared data/metadata work, and a
  `page/[pageNum]/page.tsx` for page 2+) — the generic archive
  route for a taxonomy attached to `blog` and to `products`, respectively.
  Each folder is named `[slug]`, not `[taxonomy]`, only because Next.js
  requires every dynamic segment at the same route level to share one
  parameter name, and each level already has `[slug]` from its sibling
  detail route (`.../[slug]/page.tsx`) — confirmed live: naming it
  `[taxonomy]` instead broke the whole app with "You cannot use different
  slug names for the same dynamic path ('slug' !== 'taxonomy')". The old
  per-route `resolveTerm()` with a hardcoded case per taxonomy is gone: the
  archive now resolves the term through `CMSTaxonomy.resolveUrlSegment()` +
  `CMSTaxonomy.getTerm()`. The one piece that still isn't generic is the
  typed fetch, because Tina's generated client is per-collection
  (`client.queries.categoriesConnection` /
  `client.queries.productCategoriesConnection`): a new taxonomy needs its
  own `fetchTerms` entry in `taxonomyRegistry` in `lib/cms-server.ts`, not
  just a registry row in `lib/registry.ts`.

**`blog` and `products` each have one taxonomy attached.** Attaching a
taxonomy to a third content collection needs that collection's own archive
route file too, since Next.js routes are physical per top-level path — the
registry and `filterByTerm` are already collection-agnostic; only
the route file isn't.

## Pages collection & block-based editing

`pages` (`tina/collections/pages.schema.tsx`) is a generic,
editor-composable collection using Tina's block-based editing
(https://tina.io/docs/editing/blocks): a `blocks` list field with
`templates` (`pageBlocks`, assembled in that same file from each block's
`<Name>.template.tsx` next to its render component in `components/blocks/`;
`BlocksRenderer.tsx` switches on `block.__typename`). Add a new block type
by creating `<Name>.template.tsx` + adding it to `pageBlocks` + a case in
the switch — nothing else changes.

**Root-level routing:** `pages` documents resolve at `/<slug>` (e.g.
`/about`, or `/en/about`) via a catch-all route,
`app/[locale]/[slug]/page.tsx` — *not* a nested `/pages/<slug>`. This is
deliberate: it's what lets a client who's allowed to create pages publish
one live with no code deploy. It does not conflict with the dedicated
routes (`/blog`, `/products`, and `/blog/[slug]`/`/products/[slug]` for
detail pages; `/contact` used to be one too, but is now a `pages` document —
see "Migrating" below) — verified empirically, not just reasoned about: Next.js
always resolves a literal folder over a same-level dynamic sibling, so
`/blog` hits `app/[locale]/blog/page.tsx` and never falls through to the
catch-all as long as that literal route exists. The `reservedSlugs` set
(`lib/registry.ts`; the old `lib/pages-config.ts` no longer exists),
enforced via `slugField({ reserved: reservedSlugs })` on `pages`, is
deliberately small now (just `"admin"`, `"api"`) — `blog`
and `products` used to be reserved words here too, but they're not
generic collisions anymore, they're the exact slugs the locked listing-page
documents legitimately use (see "Collection-backed listing pages" below),
so reserving them would block saving the very documents meant to hold them.

**Creation lock:** `pages.ui.allowedActions.create` — `true` by default (a
generic pages collection is only useful if editors can add pages).
For a client who should only edit existing pages, flip it to `false`; this
is the one-line, per-client toggle mentioned in the field's own comment in
`tina/collections/pages.schema.tsx`.

**Block editing on/off per page, in code:** `blocksDisabledSlugs`
(`lib/registry.ts`, read by `components/pages/PageView.tsx`) — a
developer-only override, not exposed to editors. It is currently an empty
set (the `"home"` entry is commented out).
A listed slug always renders as a fixed layout (title + intro only),
ignoring whatever's in its `blocks` field, regardless of what the admin
shows. The schema itself doesn't change per document; only the frontend's
rendering decision does.

**Migrating an existing fixed route to a `pages` document:** two variants,
both used in this repo.
- **Full migration** (`/about`, `/contact`): delete the dedicated
  `page.tsx` entirely, extract its markup into a block, create the
  `content/pages/<locale>/<slug>.md` document, add the block to it. Works
  cleanly whenever the route has no nested children of its own.
- **Content-only migration** (`/blog`, `/products`): the dedicated
  `page.tsx` has to stay — it has sibling children (`blog/[slug]`,
  `blog/[slug]/[term]`) that need that literal folder to keep existing, and
  Next.js resolving a literal folder over a same-level dynamic sibling
  means deleting `blog/page.tsx` would make `/blog` 404 rather than fall
  through to the `[slug]` catch-all. So the route file stays, but its body
  changes from hardcoded markup to `getPageQuery(locale, "blog")` +
  `PageView` — same pattern the home page already used. See "Collection-backed
  listing pages" below for the rest of what this needed (a locked slug, a
  fixed lookup key, a listing block).

**Home page is a `pages` document too** (`content/pages/<locale>/home.md`,
`slug: "home"`), rendered by `app/[locale]/page.tsx` — same `PageView` +
`getPageQuery` as any other page, visual editing included. It's *not*
handled by the `[slug]` catch-all, for a structural reason rather than a
choice: `/` has zero URL segments, and `[locale]/[slug]/page.tsx` requires
exactly one segment to bind `slug` to — there's no fallthrough to reach for
a zero-segment path the way `/blog` falls through once its dedicated route
is removed. So `app/[locale]/page.tsx` fetches slug `"home"` explicitly
instead of relying on routing to find it.

Because the `home` document is still a normal `pages` document with a real
`slug` field, it's *also* reachable at `/home` via the catch-all — same
content at two URLs. `app/[locale]/[slug]/page.tsx` special-cases
`slug === "home"` with a `redirect()` to `/` rather than rendering it a
second time. `"home"` is deliberately **not** in `reservedSlugs` — that
list blocks a slug from being *used* elsewhere, but the home document needs
exactly that slug to be resolvable by `getPageQuery(locale, "home")`.
Uniqueness (so no second document can also claim `"home"`) is guaranteed by
`slugLifecycleGuard`, same as any other page — and unlike any other page,
`home`'s slug can't be *changed* at all; see the next section.

## Collection-backed listing pages, locked slugs & cross-locale linking

`collectionPathConfig` in `lib/registry.ts` (replaces the old
`lib/collection-slugs.ts`; `CMSCollection` is the `CollectionService` built
from it) is the single source of truth for `blog` and
`products` — the two collections with their own dedicated route folders
(listing, detail, taxonomy archive) rather than a `pages` document, because
they have children a `pages` document can't (see the content-only migration
note above). Two things per collection, both code-level because they
concern the physical route, not CMS content:

- **`locales`** — the per-locale URL segment, e.g. `{ en: "blog", vi: "tin-tuc", zh: "blog" }`.
  A `pages` document gets a translated URL for free via its own per-locale
  `slug` field; these can't, since their segment is a literal folder name.
  Adding a locale here needs a matching redirect+rewrite pair in
  `next.config.ts` (only for non-default locales — the default locale's
  segment already matches the physical folder name verbatim) so the
  translated segment resolves and the untranslated one 308s to it.
  `CMSCollection.getCollectionPath({ collectionName, lang, rest? })`
  (`cms/collection/internal/collection-path.ts`; replaces
  `collectionPath(locale, key, rest?)`) is the one place that turns a
  collection into a path — every link builder goes through it, the
  archive/breadcrumb/CTA code included. The segment strings themselves are
  spelled out only in `collectionPathConfig` (and in `next.config.ts`'s
  redirect/rewrite pairs, which hardcode `/vi/blog` ↔ `/vi/tin-tuc` and
  `/vi/products` ↔ `/vi/san-pham`; `zh` reuses the English segments, so it
  needs none).
- **`listingPageFilename`** — the `pages` document (matched by filename,
  same in every locale) backing that collection's listing page, e.g.
  `content/pages/en/blog.md` + `content/pages/vi/blog.md` (+ `zh`), each
  with a `BlogListingBlock` doing the actual rendering (`products.md` /
  `ProductListingBlock` likewise).

**Locked slugs:** `lockedSlugFilenames` in `lib/registry.ts` (replaces
`lib/pages-config.ts`) — `home`, `404` (the not-found page's content,
`content/pages/<locale>/404.md`, read by `app/[locale]/not-found.tsx`; it
was added after this section was first written) plus every collection's
`listingPageFilename`, derived from the registry
above rather than hand-duplicated. `slugLifecycleGuard` (see "Routable
slugs") refuses to save a `slug` change on any `pages` document whose
*filename* is in this set. This isn't the same kind of protection
`reservedSlugs` gives everyone else: `blog`/`tin-tuc` aren't forbidden
words here, they're precisely the slug the locked document is supposed to
hold — the real public URL is owned by `collectionPathConfig` above and never
reads this document's `slug` field at all, so letting an editor "change"
it would silently do nothing except lie about what the URL actually is.
**Also don't delete these documents** (`home`, `404`, and one listing page
per collection, in every locale) — nothing enforces that: Tina
has no per-document delete-protection hook the way it has `beforeSubmit`
for saves (`allowedActions.delete` is collection-wide, all-or-nothing, and
would break `pages` being freely creatable/deletable for everything else),
so this is a documented convention, not a hard guarantee.

**Cross-locale linking is by filename, not by slug or by a translation-key
field.** Two locale documents are "the same page" purely because they share
a filename (`content/pages/en/about.md` / `content/pages/vi/about.md`, and
`zh`) —
nothing else pairs them, and their `slug` fields can (and for `about`, do)
genuinely diverge (`about` / `ve-chung-toi`). This is why filenames are
**set once at creation and never renamed** — renaming breaks the pairing
*and* discards git history for that file, which is the whole reason this
approach won over a dedicated `translationKey` field: it reuses data that
already has to exist (the filename) instead of asking editors to
hand-maintain a second identifier in parallel with it.
- `CMSPages.getAlternates(filename)` (`PagesService`, `cms/pages/PagesService.ts`;
  this is what the old `getPageAlternates` in `lib/tina-content.ts` became —
  `LocaleAlternatesService` still calls it under that dependency name) —
  the actual cross-locale lookup: given a filename, finds the matching
  document in every locale and reads each one's own `slug` to build its
  real URL. Its connection fetch (`fetchConnection` in `lib/cms-server.ts`)
  is wrapped in `cache()`.
- `resolveLocaleAlternates(locale, pathname)` (`lib/cms-server.ts`, a
  `cache()`-wrapped `CMSLocaleAlternates.resolve()` from
  `cms/locale-alternates.ts`; `lib/locale-alternates.ts` no longer exists)
  — the single function both hreflang and the language switcher call.
  It branches, in order: the home path; a taxonomy archive (a real
  `getTermAlternates` lookup, since a term's slug can differ per locale);
  a collection's listing page (an existence check against the locked
  listing `pages` document, URL built from `collectionPathConfig`); a
  collection detail page (a real cross-locale lookup,
  `CMSCollection.getCollectionAlternates` — the old assumption that a
  post's/product's slug is identical across locales, handled by a pure
  string transform, no longer holds for detail pages; an untranslated item
  is simply omitted); the string transform
  (`translateCollectionPath`) only for what's left under a collection
  route; and otherwise a `pages` slug (`CMSPages.getAlternates`, since those
  can diverge). Used by `CMSSeo.buildAlternates`/`buildMetadata`
  (`cms/seo/SeoService.ts`, replaces `lib/seo.ts`, for
  `<link rel="alternate" hreflang>`)
  and by `Header.tsx` (server-resolved, passed into `LanguageSwitcher` as a
  plain `{ locale: url }` map — the switcher itself has no logic left,
  it just renders whatever URL it's given). Before this, both hreflang and
  the switcher independently guessed "same path, swap the locale prefix" —
  correct for collection routes (protected by the redirect above even when
  wrong) but silently broken for `about`/`contact` once their slugs
  diverged: hreflang pointed `vi` at `/vi/about`, which 404s: the real
  slug is `/vi/ve-chung-toi`. Confirmed live before the fix, not assumed.

**Renaming a slug does not auto-redirect the old URL** — deliberately, see
"Routable slugs" above. A `pages`/`blog`/`products` document renamed
through the admin just 404s at its old URL until a developer adds a
redirect by hand (`next.config.ts`'s `redirects()`, same mechanism already
used for the untranslated-collection-URL redirects above).

**Sitemap** (`app/sitemap.ts`) walks every non-draft `pages`/`blog`/`products`
document in every locale and builds each URL with the exact same helpers
everything else uses (`CMSCollection.resolvePagesDocumentUrl`,
`CMSCollection.getCollectionPath`) — no separate URL-building logic to keep
in sync. It reads pages through `CMSPages.getSeoIndex()` (skipping the
`404` document) and loops `CMSCollection.getRegisteredCollectionNames()`
rather than hardcoding `blog`/`products`; `app/llms.txt/route.ts` does the
same. `export const dynamic =
"force-dynamic"` for the same reason the rest of this app already renders
every route dynamically (see "Production builds require Tina Cloud" under
Known issues): a statically-generated sitemap would go stale the moment a
slug changes without a rebuild, defeating the point.

## Known issues

- **Production builds require Tina Cloud — set this up before the first
  deploy, on every project, regardless of hosting platform.** Every page in
  this app fetches CMS content at request time (all routes render
  dynamically — confirmed by `next build`'s own route summary marking them
  `ƒ`, not `○`), via the generated `tina/__generated__/client.ts`. Building
  with TinaCMS's `--local` (self-hosted) mode points that generated client
  at a temporary `http://localhost:4001/graphql` server that exists only for
  the duration of the build itself — it's gone by the time a real visitor
  hits the deployed site, on **any** host (this was first misdiagnosed as a
  Cloudflare-specific adapter bug; it isn't — a plain Node server or Vercel
  deploy would fail the exact same way). Symptoms are inconsistent and
  actively misleading depending on which `lib/cms-server.ts` function (or
  the `cms/` service behind it) is involved: functions that catch and
  return null (`getSiteSettings` via `SingletonService.get()`,
  `getPageQuery`, `getBlogPostQuery`/`getProductQuery`) degrade to a clean
  Next.js not-found page; listing reads without a catch
  (`CMSCollection.getCollectionItems()` for the blog/products listings,
  which the old `getBlogPosts`/`getProducts` became, and the taxonomy term
  reads) throw uncaught and render `app/global-error.tsx`
  ("Something went wrong"). (Re-derived by reading the code after the
  `cms/` refactor; the symptom itself was observed live before it.) It can even look like it works in local testing right after
  a build, because of a leftover on-disk query-result cache
  (`tina/__generated__/.cache/<timestamp>/`, gitignored, tied to that one
  build's absolute machine path) — that's a false positive from reusing the
  same build machine, not evidence of a working setup; a genuinely fresh
  build has no such cache.
  **The fix, required once per project:** create the project at
  app.tina.io, then set `NEXT_PUBLIC_TINA_CLIENT_ID` and `TINA_TOKEN` as env
  vars wherever the app builds/runs — on platforms that separate build-time
  and runtime environments (Cloudflare Workers does: Settings → Build →
  Environment Variables for the build step, `wrangler secret put` for the
  deployed Worker's runtime), set them in **both** places, since a
  deploy-runtime secret alone won't reach the build step that generates
  `client.ts`. Confirm it worked by checking the generated
  `tina/__generated__/client.ts` after a build: it must show a
  `content.tinajs.io` URL, never `localhost:4001`. Do this before
  troubleshooting *any* "works locally, broken in production" symptom on a
  project from this boilerplate — chasing the symptom instead (adapter
  rewrite bugs, middleware runtime lock-in, etc., all real rabbit holes hit
  before this was found) wastes real time on the wrong layer.
- **Next.js 16 `/_global-error` prerender bug**: production builds crash
  during prerendering of the internal `/_global-error` route
  (`TypeError: Cannot read properties of null (reading 'useContext')`) unless
  `NODE_ENV=production` is explicitly set before `next build` runs. The Tina
  CLI only force-sets it under a code path this setup doesn't hit, hence the
  explicit prefix in the `build` script above. Open upstream issues:
  vercel/next.js#84994, #85668, #86178. Re-check on each Next.js patch bump —
  drop the workaround once it's fixed upstream.
- `app/global-error.tsx` sits outside the `[locale]` segment and has no
  locale context available (it replaces the root layout entirely), so its
  copy is intentionally bilingual rather than guessing a language.
- **Turbopack can hang indefinitely on resource-constrained build
  containers**: `next build` defaults to Turbopack in Next.js 16, which
  offloads compilation to a worker process communicating with its native
  binary over IPC (`NEXT_TURBOPACK_USE_WORKER`) — observed hanging silently
  for 25+ minutes on one build platform (no error, no crash, just no output
  until an external timeout killed it), while the identical build with
  `next build --webpack` completed in seconds. Also observed separately: the
  Tina indexing step hitting V8's default ~2GB heap ceiling and OOM-crashing
  on the same platform, fixed by `NODE_OPTIONS=--max-old-space-size=4096` —
  a different failure mode (fast crash vs. silent hang) from a different
  cause, both specific to that one build environment. Neither reproduced
  locally. If a fresh project's build hangs or OOMs somewhere a local build
  doesn't, try these two independently before assuming an app-code bug.
- **Cloudflare deploy ran the entire Tina+Next build twice** if
  `wrangler.jsonc`/`open-next.config.ts` aren't committed — this repo now
  commits them (plus `public/_headers` and the `deploy`/`preview`/`upload`
  scripts in `package.json`), but re-check this on a fresh clone of the
  boilerplate before assuming a slow build is one of the causes above.
  Root cause, confirmed against an actual Cloudflare Workers Builds log: the
  dashboard had **Build command** = `npm run build` and **Deploy command** =
  `npx wrangler deploy`, configured as two independent steps. The build
  command's `.next` output is never consumed by the deploy step — Cloudflare
  Workers needs a `.open-next/worker.js` bundle, not a plain `.next` folder.
  With no `wrangler.jsonc` on disk, `wrangler deploy` detected an
  unconfigured Next.js project and auto-ran `@opennextjs/cloudflare migrate`,
  which reinstalled ~223 packages (wrangler, `@opennextjs/cloudflare`, and
  their deps — uncached, since nothing pinning them was ever committed) and
  then reran `npm run build` **from scratch** to produce the bundle it
  actually needed. Net effect on the observed run: Tina Cloud indexing
  (~70-90s) and `next build --webpack` (~45-55s) each ran twice, plus a
  ~20-35s uncached dependency install in between — roughly 4 of the total
  9.5 minutes spent, doing nothing the first pass hadn't already done.
  **The fix:** commit the adapter config once (`pnpm dlx @opennextjs/cloudflare
  migrate --forceInstall` from the repo root — `--forceInstall` is needed
  because of the same React 19 peer-dependency warnings TinaCMS always
  prints, see `pnpm install` output), verify `.dev.vars` has no secrets
  before checking whether to commit it (this repo's only has
  `NEXTJS_ENV=development`; real secrets belong in Cloudflare env vars per
  "Production builds require Tina Cloud" above, not in this file even if
  gitignored), then in the Cloudflare dashboard set **Build command** to
  empty and **Deploy command** to `pnpm run deploy` (the explicit `run`
  matters — pnpm's own built-in `deploy` command otherwise shadows this
  script; see README.md's Scripts table) (`opennextjs-cloudflare
  build && opennextjs-cloudflare deploy` — one pass, build then bundle then
  deploy). Re-run the migrate command after any Next.js/`wrangler`/
  `@opennextjs/cloudflare` major-version bump, since it regenerates
  `compatibility_date` and the adapter's generated defaults.
- **Tina CLI telemetry can hang the build**: `tinacms build`/`dev` phones
  home to PostHog on exit by default; in an environment with restricted
  outbound network access, that flush retries for ~30s and can prevent the
  wrapped `next build` from ever running at all (observed directly: the log
  showed `Tina build complete` followed only by PostHog timeout errors, no
  `.next` output — the Next.js build step never started). Both scripts pass
  `--noTelemetry` for exactly this reason; don't remove it without
  confirming the target environment has open egress to PostHog.
- **`ui.router` must read `document._sys`, never a custom field** — see the
  "Visual editing" section above. Confirmed live, not just reasoned about:
  reading `document.slug` there produced a broken preview URL with a
  literal `undefined` and 404'd. The router callback's `document` really
  only carries `_sys` at runtime, matching its TypeScript type exactly —
  the type wasn't the incomplete part here, an earlier version of this code
  was wrong to override it with a cast.
- **Lighthouse's "efficient cache lifetimes" finding is unresolved — do not
  re-attempt the same fix without real Workers Logs access first.**
  `assets.tina.io` (Tina Cloud's media CDN) serves every video/image with no
  `Cache-Control` header at all, flagged by Lighthouse as ~32MB of uncached
  transfer. That host isn't ours to configure. On 2026-08-09, a same-origin
  proxy fix was attempted (`app/media/[...path]/route.ts`, rewriting every
  render site's media URL from `assets.tina.io` to `/media/...` via a
  `mediaUrl()` helper) and was **fully reverted after causing three separate
  production outages** (Cloudflare Error 1102, "Worker exceeded resource
  limits") in one session:
  1. Adding Cloudflare's `caches.default` Cache API + `getCloudflareContext()`
     to the route spiked the Worker's error rate from <150 to 1.25k — every
     fresh request 500'd. `caches.default` didn't type-check against this
     project's ambient Cloudflare types without a forced cast, a real signal
     its runtime shape inside a Next.js Route Handler (Node.js runtime, this
     adapter's default for Route Handlers) didn't match what was assumed.
  2. After removing that: `next/image`'s optimizer (backed by Cloudflare's
     Images binding, `wrangler.jsonc`'s `images.binding`) fetches its `src`
     itself; a same-origin `/media/...` path made that binding call back
     into this same Worker to resolve the source image — a self-referencing
     fetch, once per responsive width (8 per image) — causing "upstream
     response is invalid" and another Error 1102.
  3. After scoping the proxy down to *only* plain `<video>`/`<img>` tags
     (`next/image` fully excluded, pointed back at the raw CDN URL): **Error
     1102 happened a third time anyway**, proving the self-referencing
     `next/image` fetch wasn't the sole cause. The real root cause was never
     confirmed — every diagnosis in this sequence was inferred from response
     headers and local `curl` against the live deployment, never an actual
     stack trace, because there was no Workers Logs (`wrangler tail`/
     dashboard) access during the investigation.

  Current state: fully reverted to before any of this (commit `af182d7`,
  reverting `922cdd2`/`2fef13f`/`c7df6a0`) — every Tina media URL renders as
  the raw `assets.tina.io` link again, uncached. Before trying again: get
  real Workers Logs access so a failure produces a stack trace instead of
  another inference chain, and load-test any candidate fix (this homepage
  renders ~15 autoplay videos, so match that concurrency) somewhere other
  than production first.
  **2026-08-21: re-litigated and closed as an accepted limitation, not
  reopened.** Two more angles were considered and rejected before deciding
  to stop spending time on this:
  1. *Same proxy, via `next.config.ts` `rewrites()` instead of a hand-written
     route.* No different in practice — `opennextjs-cloudflare`'s
     `proxyExternalRequest` option (which governs how an external-`destination`
     rewrite is executed) defaults to `"node"`, meaning the Worker itself
     still makes the fetch and streams the response back, same as the
     hand-written route above. A rewrite-based version would hit the same
     unconfirmed resource-limit failure as attempt 3 above, just declared
     differently. And the dashboard Cache Rule step this approach depends on
     is the exact thing already confirmed dead below (next bullet) — a
     Worker-constructed response bypasses zone-level Cache Rules regardless
     of whether the Worker code was handwritten or generated by a rewrite.
     Making it actually cache would still mean the Worker itself calling
     `caches.default`, i.e. reintroducing outage #1's code path.
  2. *Defeat the Lighthouse audit itself* — defer the hero videos' load
     (e.g. behind a `fetch()` + artificial delay) so they load outside
     Lighthouse's capture window, rather than fixing the caching. Rejected on
     two grounds: Lighthouse records network activity through its
     network-idle wait, not just up to the `load` event, so a short delay
     likely wouldn't even outrun capture; and even if it did, it doesn't
     change what real visitors transfer on every repeat visit — it only stops
     measuring the problem, not fixing it.

  Decision: given the constraint of not adding external media storage
  (Cloudinary/S3/R2 — would change the CMS upload flow itself, see below)
  and not reopening Worker-response code without Workers Logs access, this
  finding is accepted as a permanent, documented limitation of Tina Cloud's
  asset CDN rather than something to keep re-attempting.
  **If circumstances change later** (Workers Logs access is obtained, or
  external media storage becomes acceptable), the two live options are: (a)
  redo the same-origin proxy with real stack traces and off-production
  load-testing this time, or (b) migrate off repo-based media to an S3-API
  provider (e.g. Cloudflare R2 with a custom domain, so it's a genuine
  cached-origin behind Cloudflare rather than a Worker-constructed response)
  — TinaCMS's `next-tinacms-s3` package officially supports AWS S3 only (not
  R2 by name, though R2's S3-compatible API should work with it
  unofficially), and its `createMediaHandler` is written for Pages Router
  `NextApiRequest`/`NextApiResponse`-style API routes, not App Router's Fetch
  API `route.ts` handlers — this repo is App Router only, so it'd need a
  coexisting `pages/api/...` route rather than dropping in as-is. That
  migration is separately a real workflow change, not just an infra swap:
  repo-based media uploads currently land as git commits (revertable,
  blamable); an external store's uploads write directly to the bucket with
  no git trail, and switching is all-or-nothing across every collection
  (Tina doesn't allow repo-based and external media configured at once).
- **This same Lighthouse finding has a second, separate cause for its
  first-party slice — `next.config.ts`'s `images.minimumCacheTTL` is
  silently a no-op on this adapter, confirmed by reading source, not
  guessed.** Requests through *our own* `/_next/image` route (as opposed to
  the direct `assets.tina.io` hits above) ship with **no `Cache-Control`
  header at all** — confirmed live via `curl -D -` against a production
  `/_next/image?...` URL. Root cause, traced into
  `@opennextjs/cloudflare@1.20.2` (latest published version as of
  2026-08-17, so this isn't fixed by upgrading): its Worker-side image
  handler (`dist/cli/templates/images.js`, `createImageResponse()`) only
  ever sets `Cache-Control` when the *upstream* response's own
  `Cache-Control` contains the literal string `immutable` — `assets.tina.io`
  sends no `Cache-Control` at all, so that branch never fires and nothing is
  set. Next's own `images.minimumCacheTTL` config value **is** read at build
  time (`dist/cli/build/open-next/compile-images.js` compiles it into the
  bundle as `__IMAGES_MINIMUM_CACHE_TTL_SEC__`) but that constant is never
  referenced anywhere in the shipped `images.js` handler — dead code in the
  adapter itself, not a config mistake on this repo's side. Setting
  `minimumCacheTTL` in `next.config.ts` therefore changes nothing today; it's
  set anyway (see that file) so this starts working for free if a future
  adapter version wires the constant up.
  **A dashboard Cache Rule was tried for this slice on 2026-08-21 and
  confirmed NOT to work — do not re-attempt it.** The rule (Rules → Overview
  → Create rule → Cache Rule, matching `URI Path starts with /_next/image`,
  Cache Eligibility "Eligible for cache", Edge TTL "Ignore cache-control
  header and use this TTL" 7 days, Browser TTL "Override origin and use this
  TTL" 7 days) saved and showed as active, but repeated `curl -D-` against a
  live `/_next/image?...` URL after activation still showed **no
  `Cache-Control` header and no `cf-cache-status` header at all** — not even
  `BYPASS`, which a Cache Rule would normally stamp even when it declines to
  cache. That total absence is the tell: `/_next/image` is answered by
  Worker code (`.open-next/worker.js`) rather than a traditional
  origin-behind-cache response, and Cloudflare's zone-level Cache
  Rules/Page Rules apply to the cache sitting in front of an origin — a
  response a Worker constructs and returns directly bypasses that layer
  entirely unless the Worker itself calls the Cache API (`caches.default`).
  So the dashboard-only fix this section used to recommend doesn't apply to
  this architecture; setting the header has to happen in the adapter's
  response code, which is the same category of change (Worker code touching
  the request/response path) that caused the three outages above — so
  don't attempt it without Workers Logs access and off-production
  load-testing first, same standing rule. This still only concerns the
  "perxel.com 1st party" portion of the Lighthouse finding (routes through
  our own Worker); the direct `assets.tina.io` hits (video/flags, the larger
  portion) are the separate, still-unresolved case documented above.
  **What actually did move the Lighthouse score**, same session: the
  uncached bytes themselves were oversized regardless of any `Cache-Control`
  header — every JPEG in `public/uploads` was an unresized stock-photo
  original (4000-9500px wide, several MB each) despite `next.config.ts`'s
  device sizes topping out at 3840px. `pnpm optimize-images`
  (`scripts/optimize-images.mjs`, added 2026-08-21, mirrors
  `compress-video.mjs`'s pattern — resize-cap + mozjpeg re-encode, only
  replaces a file if it saves ≥10%) cut `public/uploads`' JPEGs from ~70MB to
  ~19MB. Unlike the Cache Rule attempt, this is a plain git-tracked binary
  file change with no Worker/caching risk, and it helps even without a
  browser cache lifetime fix, since there's simply less to transfer on every
  load (cached or not).
- **Video is never optimized by anything in this stack, and a muted
  `autoPlay` `<video>` ignores its own `preload` hint — any new
  video-carrying component must gate on mount, not on `preload`.**
  `next/image` (and the Cloudflare Images binding backing it in
  production) only ever touches `<img>`/`<Image>`; whatever gets uploaded
  to Tina Cloud ships byte-for-byte, no resize/re-encode pipeline exists
  for `<video>` at all. Separately, `preload="none"`/`"metadata"` is only
  an advisory hint — a Chromium browser buffers a muted `autoPlay` video
  regardless of it, to honor the autoplay. Confirmed live via mobile
  Lighthouse on 2026-08-09: `Hero.tsx`'s carousel (4 of 5 homepage slides
  are video) and `MediaGalleryBlock` (renders every item's video via
  `CoverMedia`, unconditionally `autoPlay`, no viewport gating at all)
  together transferred **~28MB of video on a single homepage load** —
  Speed Index 4.3s, LCP 5.6s under mobile throttling, despite desktop
  looking fine and despite the images-focused fixes above already having
  landed. **The fix in both places was to stop mounting/autoplaying the
  `<video>` element until it's actually needed, not to tune `preload`:**
  `Hero.tsx` only sets `autoPlay` on the slide that's genuinely active
  (`i === index`), never on the one-slide-ahead preload; `CoverMedia.tsx`'s
  video branch mounts the `<video>` tag behind a real `IntersectionObserver`
  (200px `rootMargin`), skipped only when the caller passes `priority`
  (a genuinely above-the-fold usage, same flag the image branch already
  used). This generalizes beyond video too: `opacity`/`aria-hidden` alone
  never defers *any* media fetch, image or video — an element with
  `opacity: 0` still sits inside the viewport's bounding box, so native
  lazy-loading can't distinguish it from something actually visible. Any
  new block/component that renders more than one image or video where only
  one is meant to be "active" (another carousel, another gallery) needs
  the same conditional-mount treatment, not a CSS-visibility trick.
- **CMS reads are cached (R2 + D1) and invalidated on-demand on content
  push, not on a timer — added 2026-08-21 after mobile PageSpeed showed
  server response time, not assets, as the dominant Speed Index/LCP cost.**
  Every `client.queries.*` call in `lib/cms-server.ts` previously hit Tina
  Cloud's GraphQL API live on every single request, with no caching at
  all (`Cache-Control: no-store` on the document, confirmed via the bf-cache
  Lighthouse audit) — a live Lighthouse run against production measured
  **~3.7-5.4s time-to-first-byte**, over 85% of total LCP time, before any
  asset even started loading. `open-next.config.ts` now wires up
  `r2IncrementalCache` (bucket `atlas-robotics-cache`) as Next's Data Cache
  backing store and `d1NextTagCache` (database `atlas-robotics-tag-cache`,
  binding `NEXT_TAG_CACHE_D1`) as the tag cache — **both are required
  together**, not just one: the adapter's own docs are explicit that the
  incremental cache alone can't support `revalidateTag`, since it has no
  record of which tag was invalidated when. Every CMS read is tagged
  `{ cache: "force-cache", next: { tags: ["cms"] } }` (passed as
  Tina-generated client's second `options.fetchOptions` arg — confirmed by
  reading `node_modules/tinacms/dist/client.js`'s `request()` directly, it
  spreads `fetchOptions` straight onto the underlying `fetch()` call, which
  is Next's own patched fetch during SSR) — cached indefinitely, no
  `next.revalidate`, since this is on-demand-only.
  `app/api/revalidate/route.ts` (secret-gated via `REVALIDATE_SECRET`, a
  Cloudflare Worker secret) calls `revalidateTag("cms", { expire: 0 })` —
  immediate expiration, not the `"max"` stale-while-revalidate profile,
  per Next's own docs recommending `{ expire: 0 }` specifically for
  "webhooks or third-party services that need immediate expiration."
  `.github/workflows/revalidate.yml` hits that route on every push to
  `content/**`.
  **Why a separate GitHub Action rather than relying on Cloudflare's own
  Git-triggered build:** two different systems solving two different
  problems, not a duplicate. Cloudflare's dashboard build (Settings →
  Builds → Build watch paths, `Exclude paths: content/*`) controls whether
  a *new deploy* happens; the R2/D1 cache controls how fast *each request*
  responds regardless of deploys. A fresh deploy doesn't know to purge the
  R2-backed Data Cache — that's a Next.js-level concern the build pipeline
  has no visibility into — so the two are complementary, not redundant.
  **Real bug found in that exclude-path config while investigating this
  (separate from the caching work, not yet fixed as of this writing):**
  Cloudflare's build-watch-paths glob (confirmed against
  `developers.cloudflare.com/workers/ci-cd/builds/build-watch-paths/`) only
  matches within one path segment — `content/*` excludes flat files like
  `content/footer/en.json` but does **not** exclude the actually-edited
  content, which is nested one level deeper
  (`content/pages/vi/home.md`, `content/blog/en/*.md`,
  `content/products/vi/*.md`). If full rebuilds on every content edit
  aren't intended, this needs to become `content/**`.
  **The D1 schema isn't published anywhere in the adapter's docs** — the
  `revalidations` table (`migrations/0001_tag_cache_revalidations.sql`) was
  reverse-engineered by reading
  `node_modules/@opennextjs/cloudflare/dist/api/overrides/tag-cache/d1-next-tag-cache.js`'s
  actual queries directly, then cross-checked against two independent
  real-world projects' committed migrations on GitHub (found via
  `gh api search/code`) that hit the same "docs don't say" problem — both
  confirm the same `(tag, revalidatedAt, stale, expire)` shape with
  `UNIQUE(tag) ON CONFLICT REPLACE`. Re-verify this against the installed
  adapter version's source before trusting it blindly on an
  `@opennextjs/cloudflare` upgrade — the schema has changed at least once
  before (an older 2-column `(tag, revalidatedAt)` shape one of those
  reference projects explicitly warned against reusing).
  **`revalidateTag` needs a second argument in this Next.js version** —
  breaking change from the Next 15 API most training data and tutorials
  assume; the single-argument form type-errors (and is documented as
  deprecated even where suppressed). See `AGENTS.md`'s standing warning
  about this repo's Next.js version before assuming any cache/revalidation
  API signature from memory.
  **Not yet verified end-to-end against production**: implemented and
  committed (`060180f`), R2 bucket + D1 database + migration applied live,
  but not pushed to `main` as of this writing, so no real request has
  exercised this path yet. Before trusting it: confirm cache objects
  actually appear in `atlas-robotics-cache` after a page load
  (`wrangler r2 object list`), confirm a `cms` row appears in
  `atlas-robotics-tag-cache`'s `revalidations` table after hitting
  `/api/revalidate`, and confirm a real content push (through the GitHub
  Action) is reflected on the live site without a full redeploy.
