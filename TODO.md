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

## Phase 1 — Foundation

- ☐ `src/errors.ts` — full error hierarchy with `cause` chaining
- ☐ `src/config.ts` — endpoints, defaults, UA pool, `IMAGE_SIZES` map
- ☐ `src/types/common.ts` — `Lang`, `Country`, `ImageSize`, options base types
- ☐ `src/http/types.ts` — `HttpClient`, `HttpRequest`, `HttpResponse` interfaces
- ☐ `src/http/fetch-client.ts` — default adapter over global `fetch`
- ☐ `src/http/rate-limiter.ts` — min-delay enforcement
- ☐ `src/http/chain.ts` — fallback chain: UA rotation, rate limit, retry/backoff, timeout
- ☐ `src/utils/image-size.ts` + unit tests
- ☐ `src/utils/numbers.ts` (installs, ratings counts) + unit tests
- ☐ `src/utils/price.ts` + unit tests
- ☐ `src/utils/dates.ts` + unit tests
- ☐ `src/utils/lang-country.ts` + unit tests
- ☐ Record fixtures: save real app page HTML, search payload, reviews payload → `tests/fixtures/`

## Phase 2 — MVP methods

### App

- ☐ `src/types/app.ts` — `AppInfo` model (audit field list vs upstream `output/app_example.json`)
- ☐ `src/core/selectors.ts` — app page DOM specs
- ☐ `src/core/parser/app-parser.ts` — HTML → `AppInfo` (65+ fields)
- ☐ Parser unit tests against fixture
- ☐ `src/methods/app.ts` — validation, options, `AppNotFoundError`
- ☐ `examples/app.ts`

### Search

- ☐ `src/types/search.ts` — `SearchApp` model
- ☐ `src/core/batchexecute.ts` — envelope builder, `ds5` walker, pagination token
- ☐ `src/core/parser/search-parser.ts`
- ☐ Parser unit tests against fixture
- ☐ `src/methods/search.ts` — paginate until `count` reached
- ☐ `examples/search.ts`

### Reviews

- ☐ `src/types/reviews.ts` — `Review` model, `ReviewSort`
- ☐ `src/core/parser/reviews-parser.ts` — parse + extract next-page token
- ☐ Parser unit tests against fixture
- ☐ `src/methods/reviews.ts` — batch pagination (50/batch), graceful stop when exhausted (upstream v1.0.6 fix)
- ☐ `examples/reviews.ts`

### Wrap-up

- ☐ `src/gplay-scraper.ts` — facade class
- ☐ `src/index.ts` — public exports incl. standalone `app`/`search`/`reviews`
- ☐ Live smoke tests (`GPLAY_LIVE=1` gated) for all three methods
- ☐ README quick start + install + API section for the three methods
- ☐ Verify MVP acceptance criteria (see MVP.md) → tag `v0.1.0`

## Phase 3 — Remaining method types

- ☐ `developer()` — `src/types/developer.ts`, developer page fetch (numeric + string dev id), parser, method, example, tests
- ☐ `similar()` — similar-apps cluster page, parser, method, example, tests
- ☐ `list()` — collection/category URL builder (TOP_FREE/TOP_PAID/TOP_GROSSING × categories), parser, method, example, tests
- ☐ `suggest()` — suggest RPC, parser, method, example, tests
- ☐ `suggestNested()` — recursive suggest
- ☐ Cross-method live smoke suite for all 7 method types

## Phase 4 — Polish & ship

- ☐ README: full API reference, options tables, error guide, badge/branding
- ☐ `examples/` — complete set, one per method type
- ☐ Packaging: decide source-publish vs `tsc` build; set `exports`/`types`; prep `files`
- ☐ GitHub Actions CI: typecheck + offline tests on push/PR
- ☐ LICENSE (MIT) + attribution to upstream project
- ☐ CHANGELOG.md; release `v0.1.0` (MVP) → `v0.2.0` (all methods) → publish to npm
- ☐ Post-publish: npm docs page / GitHub Pages (optional)

## Backlog / ideas (unscheduled)

- ☐ `full: true` option on list-like methods (fetch complete `AppInfo` per card)
- ☐ Streaming/async-iterator reviews (`for await (const review of scraper.reviewsStream(...))`)
- ☐ Additional HTTP adapters (undici with keep-alive agent, curl-impersonate wrapper)
- ☐ Zod schemas for runtime validation of options (optional peer dep)
- ☐ CLI playground (`bun run gplay app com.whatsapp`)
