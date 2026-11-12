# PLAN — gplay-scraper (TypeScript)

> TypeScript/Bun port of [Mohammedcha/gplay-scraper](https://github.com/Mohammedcha/gplay-scraper) (Python, v1.0.6).
> A Google Play Store scraper library: app details (65+ fields), search, reviews, developer portfolios, top charts, similar apps, and search suggestions — no API keys required.

Progress tracking lives in [TODO.md](./TODO.md). MVP scope is defined in [MVP.md](./MVP.md).

---

## 1. Goal

Re-create the Python library as an idiomatic TypeScript library running on Bun:

- **Same capability**: the 7 method types (app, search, reviews, developer, similar, list, suggest) over the same data sources, with equivalent field coverage.
- **Idiomatic TypeScript**: `async/await`, `camelCase`, fully typed result models, no `print*` console helpers — methods return data, users log it themselves.
- **Pluggable HTTP layer**: an adapter interface with an automatic fallback chain (mirroring the Python lib's 7-client fallback, adapted to the JS ecosystem).

## 2. Approved design decisions

| Decision | Choice | Notes |
|---|---|---|
| Runtime | Bun (≥ 1.4) | `bun test`, `bun check`; ships native `fetch` |
| API style | Idiomatic TS | One async method per method type + typed options; no `analyze/get_field/print_*` duplication |
| HTML parsing | `cheerio` | Replaces BeautifulSoup from the Python lib |
| HTTP | Pluggable adapters | `HttpClient` interface; default adapter uses global `fetch`; chain handles UA rotation, rate limiting, retries |
| Package layout | `src/` with subpath-free single entry | ESM only, `"type": "module"` |
| Tests | `bun test` | Fixture-based unit tests (no network in CI) + opt-in live smoke tests |

## 3. What the Python original does (source map)

Internal architecture of the upstream repo (`gplay_scraper/`), which we mirror:

| Python module | Responsibility | TS counterpart |
|---|---|---|
| `config.py` | URLs, defaults, user agents, image sizes, error templates | `src/config.ts` |
| `exceptions.py` | Typed error hierarchy | `src/errors.ts` |
| `app.py` | `GPlayScraper` facade aggregating 7 method groups (42 functions) | `src/gplay-scraper.ts` |
| `core/gplay_scraper.py` | HTTP layer: client fallback chain, retries, rate limiting | `src/http/` |
| `core/gplay_parser.py` | HTML/JSON parsing into result models (`AF_initDataCallback` + batchexecute payloads) | `src/core/parser/` |
| `core/gplay_methods.py` | Public method groups | `src/methods/` |
| `models/element_specs.py` | Field extraction specs — nested JSON array paths per field (not CSS selectors) + value transforms | `src/core/selectors.ts` |
| `utils/` | Field parsing helpers | `src/utils/` |

### Data sources (endpoints)

| Method type | Source | Notes |
|---|---|---|
| App details | `GET /store/apps/details?id=<appId>&hl=<lang>&gl=<country>` (HTML) | 65+ fields from the `ds:5` `AF_initDataCallback` JSON dataset (validated against live fixture) |
| Search | `GET /store/search?q=<query>&c=apps` (HTML) → `ds:4` dataset; further pages via `POST /_/PlayStoreUi/data/batchexecute` (`qnKhOb`) | Upstream's `/work/search` endpoint is dead (302 → androidenterprise.community); modern layout recorded in fixtures: results at `ds:4` `data[0][1][0][22][0]`, ~24/page |
| Reviews | `POST /_/PlayStoreUi/data/batchexecute` RPC `oCPfdb` | Batch of 50; pagination token at `inner[1][1]` of the parsed payload; upstream v1.0.6 fixed pagination bugs — port the fixed logic |
| Developer | `GET /store/apps/dev?id=<numeric>` or `/store/apps/developer?id=<string>` (HTML) | Card list |
| Similar | Similar-apps cluster page (HTML) | Card list |
| List (top charts) | Collection pages, e.g. `/store/apps/collection/topselling_free` (HTML) | Card list; TOP_FREE / TOP_PAID / TOP_GROSSING × 54 categories |
| Suggest | `POST /_/PlayStoreUi/data/batchexecute` suggest RPC (`IJ4APc`) | Simple string list |

> Reference payloads for parser development: upstream `output/*.json` examples and the frozen fixtures in `tests/fixtures/` (recorded 2026-11-11 via `scripts/record-fixtures.ts`).

## 4. Target architecture

```
src/
├── index.ts                 # public exports (surface of the library)
├── gplay-scraper.ts          # GPlayScraper class — facade over all method groups
├── config.ts                 # base URLs, endpoints, defaults, UA list, image sizes
├── errors.ts                 # GPlayScraperError hierarchy
├── types/
│   ├── common.ts             # Lang, Country, ImageSize, Collection, Category, Sort
│   ├── app.ts                # AppInfo (65+ fields), RatingsHistogram, …
│   ├── search.ts             # SearchApp
│   ├── reviews.ts            # Review, ReviewSort
│   ├── developer.ts          # DeveloperApp
│   ├── list.ts               # ChartApp
│   ├── similar.ts            # SimilarApp
│   └── suggest.ts            # n/a (plain strings)
├── http/
│   ├── types.ts              # HttpClient interface, HttpRequest/HttpResponse
│   ├── fetch-client.ts       # default adapter (global fetch)
│   ├── chain.ts              # fallback chain: UA rotation, rate limit, retry/backoff, timeout
│   └── rate-limiter.ts       # min-delay enforcement between requests
├── core/
│   ├── net.ts                # high-level fetchers: appPage(), batchexecute(), clusterPage(), …
│   ├── batchexecute.ts       # f.req envelope builder + ds5/ds3 payload walker + token helpers
│   ├── selectors.ts          # all CSS selectors/DOM specs in one place
│   └── parser/
│       ├── app-parser.ts     # app HTML → AppInfo
│       ├── search-parser.ts  # batchexecute payload → SearchApp[]
│       ├── reviews-parser.ts # batchexecute payload → Review[] + pagination token
│       ├── developer-parser.ts
│       ├── list-parser.ts
│       ├── similar-parser.ts
│       └── suggest-parser.ts
├── methods/                  # public method groups (typed options, validation, orchestration)
│   ├── app.ts                # app()
│   ├── search.ts             # search()
│   ├── reviews.ts            # reviews()
│   ├── developer.ts          # developer()
│   ├── similar.ts            # similar()
│   ├── list.ts               # list()
│   └── suggest.ts            # suggest(), suggestNested()
└── utils/                    # pure field-parsing helpers (unit-testable)
    ├── image-size.ts         # SMALL/MEDIUM/LARGE/ORIGINAL → w512/w1024/w2048/w9999 rewrite
    ├── numbers.ts            # "10M+" → 10_000_000 installs, "1,234" → 1234
    ├── text.ts               # HTML entity decode + tag stripping (unescapeText)
    ├── json.ts               # JS object literal → JSON repair (cleanJsonString, alternativeJsonClean)
    ├── init-data.ts          # AF_initDataCallback({key: 'ds:5', …}) extraction from page HTML
    ├── nested.ts             # nestedLookup(data, [1, 2, 0, 0]) — safe element-spec path walker
    ├── dates.ts              # "Jan 15, 2020" / Unix timestamps → Date/ISO
    └── lang-country.ts       # lang/country normalization + validation
```

## 5. Public API surface

```ts
import { GPlayScraper } from "gplay-scraper";

const scraper = new GPlayScraper({
  httpClient: /* optional HttpClient | HttpClient[] — defaults to FetchClient */,
  timeout: 30_000,
  retries: 3,
  rateLimitDelay: 1_000,   // ms between requests
});

// App details — 65+ typed fields
await scraper.app("com.whatsapp", { lang: "en", country: "us", assets: "LARGE" });
// → AppInfo

// Search
await scraper.search("social media", { count: 20, lang: "en", country: "us" });
// → SearchApp[]

// Reviews (paginated under the hood)
await scraper.reviews("com.whatsapp", { count: 100, sort: "NEWEST", lang: "en", country: "us" });
// → Review[]

// Developer portfolio
await scraper.developer("5700313618786177705", { count: 50 });
// → DeveloperApp[]

// Top charts
await scraper.list("TOP_FREE", "GAME", { count: 50 });
// → ChartApp[]

// Similar / competitor apps
await scraper.similar("com.whatsapp", { count: 30 });
// → SimilarApp[]

// Search suggestions (ASO)
await scraper.suggest("fitness", { count: 5 });            // → string[]
await scraper.suggestNested("fitness", { count: 5 });       // → Record<string, string[]>
```

Tree-shakeable standalone exports, backed by a default instance:

```ts
import { app, search, reviews } from "gplay-scraper";
await app("com.whatsapp", { assets: "ORIGINAL" });
```

Conventions:

- Options objects are optional; sensible defaults from `config.ts` (`lang: "en"`, etc.).
- `assets` / image size: `SMALL` (512px) | `MEDIUM` (1024px, default) | `LARGE` (2048px) | `ORIGINAL` (max) — URLs are rewritten `=w{size}` accordingly.
- Errors: typed hierarchy extending `GPlayScraperError` (see `errors.ts`) — `InvalidAppIdError`, `AppNotFoundError`, `NetworkError`, `RateLimitError`, `DataParsingError`, and not-found variants per method.

## 6. Phases

| Phase | Focus | Exit criteria |
|---|---|---|
| 0. Scaffold | Bun project, tooling, docs | ✅ done |
| 1. Foundation | config, errors, types, http layer, utils | ✅ done — `bun check` + 79 tests green, live fixtures recorded |
| 2. MVP methods | `app()`, `search()`, `reviews()` + fixtures | ✅ done — 154 tests green, live-verified, tagged `v0.1.0` |
| 3. Remaining methods | developer, similar, list, suggest(+nested) | ✅ done — all 7 method types live-verified, 235 offline tests green |
| 4. Polish & ship | README, examples, packaging, CI, npm publish | ✅ done — ESM bundle, CI, LICENSE, changelog, tagged `v0.2.0` (npm publish pending auth) |

## 7. Risks & mitigations

- **Play Store DOM changes** → keep all selectors centralized in `core/selectors.ts`; fixture tests catch drift cheaply; parsers must tolerate missing nodes (return `undefined`, never throw mid-parse).
- **Undocumented `batchexecute` RPC** → envelope/`ds5`/token handling isolated in `core/batchexecute.ts`; document the reverse-engineered format in code comments; port upstream's v1.0.6 pagination fixes for reviews (graceful stop when fewer reviews are available instead of crashing).
- **Bot detection / rate limiting** → UA rotation, default 1s delay between requests, retry with backoff; pluggable clients let advanced users swap in TLS-impersonating clients later (JS has no `curl_cffi` equivalent — out of scope for now).
- **Localized formats** (prices, dates, install counts vary by `hl`/`gl`) → locale-aware parsing helpers with dedicated unit tests.
- **Field parity drift** → audit `AppInfo` against upstream `output/app_example.json` before Phase 2 exit.

## 8. Non-goals

- No CLI tool (library only; examples folder demonstrates usage).
- No `print*` helpers — console output is the consumer's job.
- No headless browser (fetch + HTML parsing only).
- No TLS-fingerprint impersonation client in v0.x.
- No Python-style 42-function surface (field selection is destructuring on typed results).

## 9. License & attribution

MIT, same as upstream. Credit the original project in the README.
