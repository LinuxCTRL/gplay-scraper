# TODO — gplay-scraper (TypeScript)

Living checklist. See [PLAN.md](./PLAN.md) for architecture and [MVP.md](./MVP.md) for the v0.1.0 scope.

**Legend:** ☐ todo · 🔄 in progress · ✅ done

---

## Phase 0 — Scaffold ✅

- ✅ `bun init` project, strict `tsconfig.json`, `.gitignore`, git repo
- ✅ Install `cheerio` (runtime) + `@types/bun`, `typescript` (dev)
- ✅ `src/` layout, `package.json` with scripts (`typecheck`, `test`)
- ✅ Write `PLAN.md`, `MVP.md`, `TODO.md`
- ✅ Confirm npm package name `gplay-scraper` is available (it is, as of 2026-11)

## Phase 1 — Foundation ✅

- ✅ `src/errors.ts` — full error hierarchy with `cause` chaining + `retryable` flag
- ✅ `src/config.ts` — endpoints, defaults, UA pool, `IMAGE_SIZES` map
- ✅ `src/types/common.ts` — `LocaleOptions`, `ImageSize`, `ReviewSort`, `Collection`
- ✅ `src/http/types.ts` — `HttpClient`, `HttpRequestOptions`, `HttpResponse` interfaces
- ✅ `src/http/fetch-client.ts` — default adapter over global `fetch`
- ✅ `src/http/rate-limiter.ts` — min-delay enforcement (race-free slot reservation)
- ✅ `src/http/chain.ts` — fallback chain: UA rotation, rate limit, retry/backoff, timeout
- ✅ `src/utils/image-size.ts` + unit tests (strips existing `=wNNN` suffixes)
- ✅ `src/utils/numbers.ts` (installs, ratings counts) + unit tests (handles "10M+" too)
- ✅ `src/utils/text.ts` — HTML unescape/tag strip (`unescapeText`) + unit tests
- ✅ `src/utils/json.ts` — JS-literal → JSON repair (`cleanJsonString`, `alternativeJsonClean`) + unit tests
- ✅ `src/utils/init-data.ts` — `AF_initDataCallback` extraction + unit tests
- ✅ `src/utils/nested.ts` — `nestedLookup` path walker + unit tests
- ✅ `src/utils/dates.ts` + unit tests
- ✅ `src/utils/lang-country.ts` + unit tests (strict validation, throws `InvalidInputError`)
- ✅ Record fixtures via `scripts/record-fixtures.ts` → `tests/fixtures/*.gz` (app, search, reviews, suggest)
- ✅ `tests/fixtures.test.ts` — offline validation of all four payloads (layout pinned for Phase 2 parsers)

> Deviations from upstream (improvements, all test-verified):
> - `price.ts` dropped — prices arrive as micros in the JSON, no parsing helper needed.
> - `cleanJsonString` handles `NaN`/`Infinity` (Python `json.loads` tolerates them, `JSON.parse` doesn't) and inserts commas for all four adjacent-bracket combos (`][`, `]{`, `}[`, `}{`).
> - Search fixtures recorded against `/store/search?c=apps` — upstream `/work/search` is dead (302s to an unrelated page). Results live in the `ds:4` dataset at `data[0][1][0][22][0]`, a much cleaner layout than the old `ds:1`.

## Phase 2 — MVP methods

### App ✅

- ✅ `src/types/app.ts` — `AppInfo` model (65+ fields; shape follows upstream `format_app_data`)
- ✅ `src/utils/phone-prefixes.ts` — 611-entry prefix table (generated from upstream `constants.py`)
- ✅ `src/utils/publisher-country.ts` — `phoCount`/`addCount`/`getPublisherCountry`
- ✅ `src/utils/metrics.ts` — app age, daily/monthly install rates
- ✅ `src/core/element-specs.ts` — spec/extractSpec mechanism + `APP_SPECS` (all upstream ds:5 paths, multi-level fallbacks)
- ✅ `src/core/parser/app-parser.ts` — ds:5 → `AppInfo` pipeline (zero-fills, metrics, rating fallback)
- ✅ Parser unit tests against fixture (WhatsApp: score 4.62, 10B+ installs, histogram, 13 permission categories)
- ✅ `src/methods/app.ts` — validation, 404 → `AppNotFoundError`, locale-less fallback refill
- ✅ `src/methods/shared.ts` — `resolveChain`/`buildUrl` helpers
- ✅ `examples/app.ts`
- ✅ Live smoke test passed (Spotify, paid LIMBO pricing, 404 error mapping)

### Search ✅

- ✅ `src/types/search.ts` — `SearchApp` model (upstream field set + `genre`/`installs` bonuses)
- ✅ `src/core/batchexecute.ts` — envelope builder/URL/parser for all RPC methods (XSSI prefix, nested payload strings)
- ✅ `src/core/parser/search-parser.ts` — ds:4 sections, regular cards, featured "exact match" card (appId from URL), continuation payloads, pagination token
- ✅ Parser unit tests against fixture (24 cards, token, paid-card/edge cases)
- ✅ `src/methods/search.ts` — `/store/search` fetch, price filter, graceful `qnKhOb` continuation loop
- ✅ `examples/search.ts`
- ✅ Live smoke test passed (featured card for "whatsapp", paid filter, fr locale, 0-result query)

> Pagination reality (2026-11): the modern search page serves ~24 results per page; the
> legacy `qnKhOb` continuation RPC answers with an empty payload (verified against every
> payload/param/cookie variant, and the reference JS library returns 24 too). The
> continuation loop is kept (upstream parity) and exits gracefully — it will resume
> working if Google re-enables the RPC.

### Reviews ✅

- ✅ `src/types/reviews.ts` — `Review` model (reviewId, userName, userImage, content, score, thumbsUpCount, at, appVersion)
- ✅ `src/core/parser/reviews-parser.ts` — oCPfdb response parser (reviews at `inner[0]`, token at `inner.at(-2).at(-1)`, empty dataset on unparseable bodies — upstream `return_empty` parity)
- ✅ Parser unit tests against fixture (50 WhatsApp reviews, UUID ids, ISO timestamps, HTML-stripped content)
- ✅ `src/methods/reviews.ts` — `oCPfdb` batchexecute loop (50/batch, `min(50, remaining)` last batch), sort NEWEST/RELEVANT/RATING, 404 → `ReviewsNotFoundError`, graceful stop on empty batch / missing token
- ✅ `examples/reviews.ts`
- ✅ Live smoke test passed (120 reviews across 3 batches, all 3 sorts, fr locale, missing app → `[]`)

> Deviations from upstream: `at` is an ISO 8601 **UTC** string (`Date.toISOString()`) instead of
> Python's naive local-time `isoformat()`; HTTP 404 maps to `ReviewsNotFoundError` (upstream raises
> `AppNotFoundError` with a "reviews not found" message — same message, cleaner class). Live
> behavior note (2026-11): a nonexistent app id gets HTTP 200 with `[null, null, …]` from the RPC,
> so `reviews()` returns `[]` rather than throwing — matching upstream's break-on-empty loop.

### Wrap-up ✅

- ✅ `src/gplay-scraper.ts` — `GPlayScraper` facade (shared HTTP chain + rate-limit schedule across calls; `resolveChain` passes pre-built chains through)
- ✅ `src/index.ts` — public exports incl. standalone `app`/`search`/`reviews` + `GPlayScraper`
- ✅ `tests/live.test.ts` — `GPLAY_LIVE=1`-gated smoke tests for all three methods (148 offline + 6 live green)
- ✅ README quick start + install + API section for the three methods + errors + custom clients
- ✅ MVP acceptance criteria verified (MVP.md) → tagged `v0.1.0`

> Wrap-up notes: AppInfo exposes 57 named fields (1:1 with upstream `format_app_data`; the
> "65+" figure counts histogram slots + permission groups — same math upstream's README uses).
> The live "populated fields" assertion counts those data points. `cheerio` is an unused
> dependency (all parsing is `AF_initDataCallback` JSON) — drop it during Phase 4 packaging.

## Phase 3 — Remaining method types

- ✅ `developer()` — `src/types/cluster.ts`, developer page fetch (numeric + string dev id), parser, method, example, tests
- ✅ `similar()` — similar-apps cluster page, parser, method, example, tests
- ✅ `list()` — `vyAe2` chart RPC (TOP_FREE/TOP_PAID/TOP_GROSSING × categories), parser, method, example, tests

### Developer ✅

- ✅ `src/types/cluster.ts` — one `ClusterApp` model (11 fields) aliased as `DeveloperApp` / `SimilarApp`
- ✅ `src/core/element-specs.ts` — `CLUSTER_SPECS` (upstream `Developer` spec, paths relative to the 30-slot card tuple)
- ✅ `src/core/parser/cluster-parser.ts` — `isNumericDevId`, `parseClusterCard`, `parseDeveloperApps`; id shape selects the app-list path (numeric `[0][1][0][21][0]`, string `[0][1][0][22][0]`)
- ✅ `src/methods/developer.ts` — endpoint selection (`/store/apps/dev` vs `/store/apps/developer`), `+` encoding fix, 404 → `DeveloperNotFoundError`, `count` sliced client-side (default 100)
- ✅ `src/utils/json.ts` — shared two-tier payload repair `parseInitDataPayload` (now used by ds:3/ds:4/ds:5 parsers)
- ✅ Fixtures: `developer-numeric.html.gz` (10 apps) + `developer-string.html.gz` (20 apps), Google LLC
- ✅ Parser + method tests (16 + 9, offline) and live smoke (numeric portfolio, named id, fr locale, missing dev → `DeveloperNotFoundError`)
- ✅ `examples/developer.ts`

> Layout reality (2026-11): numeric dev pages put the card tuple directly in the list
> (10 apps on Google LLC's page); named dev pages wrap each card in a one-element list
> (20 apps). Upstream's spec-only extraction silently drops wrapped cards, so its
> string-id branch returns `[]` against today's layout — `parseEntry` tries the entry
> and then its first child, which handles both.
>
> Deviations from upstream: (1) wrapped-card fix above; (2) a literal `+` in a name id is
> sent raw — `%2B` is answered with HTTP 404 by the store, so upstream's `quote()` breaks
> `+` ids; (3) the page carries only the first batch ("More by …" continuation token at
> `[21][1][3][1]` is not followed, upstream parity), so `count` only caps the result.

### Similar ✅

- ✅ `src/core/parser/cluster-parser.ts` — generalized from the developer parser; `extractClusterPath` (plain-quoted and `&quot;`-escaped link forms, `&amp;` decoded), `parseSimilarApps` (list at `[0][1][0][21][0]`, direct card tuples)
- ✅ `src/methods/similar.ts` — two-step fetch (app details page → cluster href → cluster page `ds:3`), verbatim `gsr` token, `count` sliced client-side (default 100), app-page 404 → `AppNotFoundError`, cluster-page 404 → `ClusterNotFoundError`, no link → `[]` without a second request
- ✅ `src/gplay-scraper.ts` / `src/index.ts` — public `similar()` + facade method + `SimilarApp` alias
- ✅ Fixture: `similar.html.gz` (WhatsApp cluster, 50 apps)
- ✅ Parser + method tests (offline) and live smoke (50 cards, count 5, missing app → `AppNotFoundError`)
- ✅ `examples/similar.ts`

> Layout reality (2026-11): the cluster page serves 50 cards at `ds:3 [0][1][0][21][0]` —
> the same direct-tuple layout as numeric developer pages, so the shared `ClusterApp`
> card parser is reused unchanged.
>
> Deviations from upstream: upstream collects both link-regex matches into a `set` and
> takes `all_matches[0]` (unordered), and truncates the `&quot;` variant at the first
> `&`; we scan for the first link in document order and capture the full href, decoding
> `&amp;`. A page with no cluster link still returns `[]` (upstream parity).

### List ✅

- ✅ `src/types/list.ts` — `ListApp extends ClusterApp` plus `screenshots`, `genre`, `installs`
- ✅ `src/core/element-specs.ts` — `LIST_SPECS` (upstream `List` spec, paths relative to the entry wrapper, card at `[0]`)
- ✅ `src/core/list-payload.ts` — verbatim upstream `vyAe2` payload template + `buildListPayload` (count/cluster/category slots)
- ✅ `src/core/parser/list-parser.ts` — payload list at `[0][1][0][28][0]`, keeps titled+identified entries, micros → major price units
- ✅ `src/methods/list.ts` — `TOP_FREE`/`TOP_PAID`/`TOP_GROSSING` → `topselling_free`/`topselling_paid`/`topgrossing`, category trim+uppercase, `count` sliced client-side (default 100), 404 or null payload → `ListNotFoundError`
- ✅ `src/gplay-scraper.ts` / `src/index.ts` — public `list()` + facade method + `ListApp`/`ListOptions` exports
- ✅ Fixtures: `list-free.txt.gz` (TOP_FREE/APPLICATION, 5 apps) + `list-paid.txt.gz` (TOP_PAID/GAME, 3 paid apps with micros prices)
- ✅ Parser + method tests (12 + 10, offline) and live smoke (default chart, paid chart with lowercase category, TOP_GROSSING)
- ✅ `examples/list.ts`

> Live probes (2026-11): upstream's fixed `vyAe2` payload still works unchanged; the chart
> list sits at `payload[0][1][0][28][0]` and each entry wraps the card tuple at index 0
> (`[card, metadata, 0]`). The `at=` token is not required. Category tokens are uppercase
> (`APPLICATION`, `GAME`, `SOCIAL`); a lowercase or unknown category yields HTTP 200 with a
> null payload, mapped to `ListNotFoundError`. The server caps a single batch at ~200 apps
> (a `count` of 500 returned 200), so `count` can only cap the batch.
>
> Deviations from upstream: upstream normalizes the collection through `CLUSTER_NAMES` but
> silently tolerates unknown values; we validate against `COLLECTION_CLUSTERS` and throw
> `InvalidInputError`. The category is trimmed/uppercased before the request. A null RPC
> payload maps to `ListNotFoundError` instead of a decorated empty list.

### Suggest ✅

- ✅ `src/core/parser/suggest-parser.ts` — IJ4APc response parser (terms at `inner[0][0]`, each tuple's `[0]`; null payload or null terms slot → `[]`; non-batchexecute bodies throw `DataParsingError`)
- ✅ `src/methods/suggest.ts` — `suggest()` (payload `[[null,[term],[10],[2],4]]` upstream verbatim, `count` sliced client-side, 404 → `SuggestNotFoundError`) + `suggestNested()` (sequential second level, `Record<string, string[]>`)
- ✅ `SuggestNotFoundError` in `src/errors.ts`
- ✅ Parser unit tests against fixture + method tests (URL/payload shape, count slicing, term routing, nested ordering, error mapping)
- ✅ `examples/suggest.ts`
- ✅ Live smoke passed (5 terms for "fitness", fr locale, gibberish → `[]`, nested two levels, `count` respected at both levels)

> Live probes (2026-11): the modern RPC accepts the plain `?rpcids=IJ4APc&hl&gl` URL and our
> 4-element `["IJ4APc", payload, null, "generic"]` envelope — upstream's extra JS-lib URL params
> (`f.sid`, `bl`, `soc-*`, `_reqid`) and 2-element envelope are not needed. Queries with no
> suggestions get HTTP 200 with a `null` terms slot → `[]`. Upstream's decorator stack swallows
> parse errors into `[]` at the method level; we throw `DataParsingError` instead (explicit-error
> convention), keeping `[]` for the legitimate "no suggestions" answers.
- ✅ `suggestNested()` — recursive suggest
- ✅ Cross-method live smoke suite for all 7 method types

## Phase 4 — Polish & ship

- ✅ README: full API reference, options tables, error guide, badge/branding
- ✅ `examples/` — complete set, one per method type
- ✅ Packaging: single-file ESM build via `tsup` (`dist/index.js` + `dist/index.d.ts`); `exports`/`types`/`files` set; `cheerio` removed
- ✅ GitHub Actions CI: typecheck + offline tests + build on push/PR
- ✅ LICENSE (MIT) + attribution to upstream project
- ✅ CHANGELOG.md; version bumped to `v0.2.0` (all methods)
- ✅ Local-only UI (`ui/`) — Bun server + static front-end exercising all 8 method routes, with UI typecheck and no presence in the published package
- ☐ Tag `v0.2.0` and publish to npm (`bun run build` + `npm publish`)
- ☐ Post-publish: npm docs page / GitHub Pages (optional)

## Backlog / ideas (unscheduled)

- ☐ `full: true` option on list-like methods (fetch complete `AppInfo` per card)
- ☐ Streaming/async-iterator reviews (`for await (const review of scraper.reviewsStream(...))`)
- ☐ Additional HTTP adapters (undici with keep-alive agent, curl-impersonate wrapper)
- ☐ Zod schemas for runtime validation of options (optional peer dep)
- ☐ CLI playground (`bun run gplay app com.whatsapp`)
