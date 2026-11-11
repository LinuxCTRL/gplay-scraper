# MVP — gplay-scraper v0.1.0

The smallest version of the library that is genuinely useful and proves every architectural layer (HTTP adapters → parsers → typed methods) works against the live Play Store.

---

## In scope

### 1. Foundation layer

- [x] Bun project scaffold, strict TypeScript, `bun test`, `bun check`
- `src/config.ts` — endpoints, defaults (`lang: "en"`, `country: "us"`), UA pool, image-size map
- `src/errors.ts` — error hierarchy: `GPlayScraperError`, `InvalidAppIdError`, `AppNotFoundError`, `NetworkError`, `RateLimitError`, `DataParsingError`
- `src/types/` — typed models for the three MVP method groups:
  - `AppInfo` (all 65+ fields: title, description, score, ratings, histogram, installs, price/currency, screenshots, video, version, size, android version, content rating, developer info, permissions, what's new, release/update dates, …)
  - `SearchApp`, `Review`
- `src/utils/` — pure helpers: image-size rewriting, install-count parsing (`"10M+"` → 10000000), price parsing, date parsing, lang/country validation

### 2. HTTP layer (pluggable)

- `HttpClient` adapter interface (`get`/`post`, status/body/headers)
- Default `FetchClient` (global `fetch`, works on Bun & Node ≥18)
- Fallback chain: rotates user agents, enforces rate-limit delay (default 1000 ms), retries with backoff (default 3), per-request timeout
- Adapters are user-swappable (`new GPlayScraper({ httpClient })`)

### 3. Method groups (3 of 7)

| Method | Source | Delivers |
|---|---|---|
| `scraper.app(appId, opts)` | app details HTML → cheerio | Full `AppInfo` (65+ fields), `assets` image sizing |
| `scraper.search(query, opts)` | `batchexecute` RPC (`ds5`) | `SearchApp[]` with pagination up to `count` |
| `scraper.reviews(appId, opts)` | `batchexecute` RPC (token-paginated) | `Review[]` with `sort: NEWEST \| RELEVANT \| RATING`, graceful stop when fewer reviews exist (port upstream v1.0.6 fix) |

Plus standalone exports (`app`, `search`, `reviews`) via a default instance.

### 4. Tests

- **Unit (offline)**: every util + every parser against HTML/JSON fixtures recorded from real pages (`tests/fixtures/`)
- **Live smoke (opt-in)**: env-gated (`GPLAY_LIVE=1`), skipped by default — verifies real network behavior without breaking CI

### 5. Docs

- README with quick start, install notes, and the three MVP methods
- `examples/app.ts`, `examples/search.ts`, `examples/reviews.ts` — runnable with `bun run examples/<name>.ts`

## Out of scope (deferred to Phase 3)

- `developer()`, `similar()`, `list()`, `suggest()`, `suggestNested()`
- npm publish, CI workflow, changelog
- Full field-parity audit tooling beyond the one-time manual audit

## Acceptance criteria

1. `bun run typecheck` passes with zero errors; no `any` in public API signatures.
2. `bun test` is green offline (fixtures only, no network access needed).
3. `GPLAY_LIVE=1 bun test` passes smoke tests:
   - `app("com.whatsapp")` returns a valid `AppInfo` with ≥ 60 populated fields incl. `histogram`, `permissions`, `screenshots`
   - `search("fitness tracker", { count: 20 })` returns 20 results with all `SearchApp` fields
   - `reviews("com.whatsapp", { count: 50, sort: "NEWEST" })` returns 50 reviews; requesting 500 reviews on an app with fewer does **not** throw (returns what exists)
   - `app("com.nonexistent.app.xyz")` throws `AppNotFoundError`, not a parse error
4. Rate limiting observably delays consecutive requests (smoke test asserts min elapsed time).
5. Examples run end-to-end: `bun run examples/app.ts` prints fetched data as JSON.
