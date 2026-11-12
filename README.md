# gplay-scraper

TypeScript library for scraping the Google Play Store — no API keys required. A port of [Mohammedcha/gplay-scraper](https://github.com/Mohammedcha/gplay-scraper) (Python) to Bun/TypeScript.

> 🚧 **Status: MVP+ (v0.2.0).** All seven method groups — `app()`, `search()`, `reviews()`, `suggest()`/`suggestNested()`, `developer()`, `similar()` and `list()` — are live-verified.
>
> 📐 Architecture and the full 7-method plan live in [PLAN.md](./PLAN.md) / [MVP.md](./MVP.md).

## Install

```bash
bun add gplay-scraper
# or
npm install gplay-scraper
```

The package ships a single ESM bundle with type declarations and runs on Bun
and Node.js ≥ 18 (global `fetch`).

## Quick start

```ts
import { app, search, reviews, suggest, developer, similar, list } from "gplay-scraper";

// Full app details — 65+ typed fields
const info = await app("com.whatsapp", { lang: "en", country: "us" });
console.log(info.title, info.score, info.installs, info.histogram);

// Search — returns SearchApp[]
const results = await search("fitness tracker", { count: 20, price: "free" });
console.log(results[0].appId, results[0].title, results[0].score);

// Reviews — paginated, sorted
const userReviews = await reviews("com.whatsapp", { count: 100, sort: "NEWEST" });
console.log(userReviews[0].userName, userReviews[0].score, userReviews[0].content);

// Search suggestions — autocomplete for keyword research
const suggestions = await suggest("fitness");
console.log(suggestions);

// Developer portfolio — numeric id or developer name
const published = await developer("Google LLC", { count: 10 });
console.log(published.map((a) => a.title));

// Similar apps — related/competitor discovery
const related = await similar("com.whatsapp", { count: 10 });
console.log(related.map((a) => a.title));

// Top charts — collection × category
const topGames = await list("TOP_FREE", { category: "GAME", count: 20 });
console.log(topGames.map((a) => `${a.title} (${a.installs})`));
```

Standalone functions create a fresh HTTP chain per call. To share configuration (custom adapters, timeouts, rate limiting) across calls, use the facade:

```ts
import { GPlayScraper } from "gplay-scraper";

const scraper = new GPlayScraper({
  rateLimitDelayMs: 1_000, // min delay between requests
  retries: 3,
});

await scraper.app("com.whatsapp");
await scraper.search("podcast player", { count: 10 });
```

## API

### `app(appId, options?) → Promise<AppInfo>`

Fetches the app details page and returns every field exposed by the Play Store: title, summary/description, ratings and histogram, installs, price/currency, screenshots and video, version, size, android version, content rating, developer info, permissions, what's new, and computed extras (publisher country, install rates).

| Option | Type | Default | Description |
|---|---|---|---|
| `lang` | `string` | `"en"` | Language code (`hl`). |
| `country` | `string` | `"us"` | Country code (`gl`). |
| `assets` | `"SMALL" \| "MEDIUM" \| "LARGE" \| "ORIGINAL"` | `"MEDIUM"` | Image size applied to icon/screenshots. |
| `httpClient` | `HttpClient \| readonly HttpClient[]` | `FetchClient` | Custom HTTP adapter(s). |

Throws `AppNotFoundError` (HTTP 404) and `InvalidInputError` (empty app id).

### `search(query, options?) → Promise<SearchApp[]>`

Searches the store via the modern `/store/search` page. Each result carries `appId`, `title`, `summary`, `developer`, `icon`, `url`, `score`/`scoreText`, `price`/`currency`, `free`, plus `genre` and `installs`. App-name queries additionally prepend the featured "exact match" card.

| Option | Type | Default | Description |
|---|---|---|---|
| `count` | `number` | `100` | Maximum number of results. |
| `price` | `"all" \| "free" \| "paid"` | `"all"` | Price filter. |
| `lang` / `country` / `httpClient` | | | See `app()`. |

> **Pagination note (Nov 2026):** the modern search page serves ~24 results per page and Google's search continuation RPC currently answers with an empty payload, so `count` beyond one page returns what the page offers (the reference JS library is equally capped). The continuation loop is implemented and exits gracefully — it will pick up again automatically if Google re-enables the RPC.

### `reviews(appId, options?) → Promise<Review[]>`

Fetches user reviews via the internal `oCPfdb` batchexecute RPC, in batches of 50, following the pagination token until `count` is reached or reviews run out (graceful stop — no throw).

| Option | Type | Default | Description |
|---|---|---|---|
| `count` | `number` | `100` | Maximum number of reviews. |
| `sort` | `"NEWEST" \| "RELEVANT" \| "RATING"` | `"NEWEST"` | Sort order. |
| `lang` / `country` / `httpClient` | | | See `app()`. |

Each review carries `reviewId`, `userName`, `userImage`, `content` (HTML-stripped), `score`, `thumbsUpCount`, `at` (ISO 8601 UTC) and `appVersion`.

### `suggest(term, options?) → Promise<string[]>`

Fetches search suggestions (autocomplete) for a term via the internal `IJ4APc` batchexecute RPC — useful for keyword research and ASO.

| Option | Type | Default | Description |
|---|---|---|---|
| `count` | `number` | `5` | Maximum number of suggestions. |
| `lang` / `country` / `httpClient` | | | See `app()`. |

### `suggestNested(term, options?) → Promise<Record<string, string[]>>`

Fetches suggestions for a term, then suggestions for each of those suggestions (one level deep). Second-level requests are issued sequentially through the shared HTTP chain, so rate limiting applies.

Throws `SuggestNotFoundError` (HTTP 404) and `DataParsingError` (unparseable response); queries with no suggestions return `[]`.

### `developer(devId, options?) → Promise<DeveloperApp[]>`

Fetches a developer's Play Store page and returns their app cards. The id may be numeric (`"5700313618786177705"`, served by `/store/apps/dev`) or a name (`"Google LLC"`, served by `/store/apps/developer`).

| Option | Type | Default | Description |
|---|---|---|---|
| `count` | `number` | `100` | Maximum number of apps. |
| `lang` / `country` / `httpClient` | | | See `app()`. |

Each `DeveloperApp` carries `appId`, `title`, `description`, `icon`, `developer`, `score`/`scoreText`, `price`/`currency`, `free` and `url`.

> **First batch only (Nov 2026):** the page embeds just the first batch of a developer's catalog (10 cards for the numeric layout, 20 for the named layout) and the "More by …" continuation is not followed — upstream parity. `count` caps the result but cannot extend beyond what the page serves.
>
> **Encoding note:** a literal `+` in a name id is sent raw (`Google+LLC`) — the store answers `%2B` with HTTP 404. Upstream's `quote()` emits `%2B`, so `+` ids fail there; we re-encode pluses back to `+`.

Throws `DeveloperNotFoundError` (HTTP 404), `InvalidInputError` (empty id, invalid count/locale) and `DataParsingError`.

### `similar(appId, options?) → Promise<SimilarApp[]>`

Finds apps related to a Play Store app. The app details page embeds a similar-apps cluster link; `similar()` follows it and parses the cluster page's cards. Results are `SimilarApp`s — the same shape as `DeveloperApp` (`appId`, `title`, `description`, `icon`, `developer`, `score`/`scoreText`, `price`/`currency`, `free`, `url`).

| Option | Type | Default | Description |
|---|---|---|---|
| `count` | `number` | `100` | Maximum number of similar apps. |
| `lang` / `country` / `httpClient` | | | See `app()`. |

The cluster page serves one batch (up to 50 apps for WhatsApp at the time of writing), so `count` caps but cannot extend it. Apps with no similar-apps section return `[]` after the app-page request — no second request is made.

Throws `AppNotFoundError` (app page HTTP 404), `ClusterNotFoundError` (cluster page HTTP 404), `InvalidInputError` (empty app id, invalid count/locale) and `DataParsingError` (unparseable cluster page).

### `list(collection?, options?) → Promise<ListApp[]>`

Fetches a Play Store top chart via the internal `vyAe2` batchexecute RPC. `collection` is one of `"TOP_FREE"` (default), `"TOP_PAID"` or `"TOP_GROSSING"`; `category` is the store token, e.g. `"APPLICATION"` (all apps, default), `"GAME"` or `"SOCIAL"` (case-insensitive).

| Option | Type | Default | Description |
|---|---|---|---|
| `category` | `string` | `"APPLICATION"` | Store category token. |
| `count` | `number` | `100` | Maximum number of apps. |
| `lang` / `country` / `httpClient` | | | See `app()`. |

Each `ListApp` extends the card model with `screenshots` (URL array), `genre` and `installs`, alongside `appId`, `title`, `description`, `icon`, `developer`, `score`/`scoreText`, `price`/`currency`, `free` and `url`. Prices are in major currency units (`6.99`, not micros).

> **Server cap (Nov 2026):** the RPC serves a single batch capped at ~200 apps, so larger `count` values return at most that many.

Throws `ListNotFoundError` (HTTP 404 or an empty/null RPC payload — e.g. an unknown category), `InvalidInputError` (unknown collection, empty/malformed category, invalid count/locale) and `DataParsingError` (non-batchexecute response).

### Errors

All errors extend `GPlayScraperError`:

- `InvalidInputError` — empty app id/query, invalid count/sort/locale.
- `AppNotFoundError` / `ReviewsNotFoundError` / `SuggestNotFoundError` / `DeveloperNotFoundError` / `ClusterNotFoundError` / `ListNotFoundError` — resource does not exist (HTTP 404 or empty payload).
- `NetworkError` (+ `TimeoutError`, `HttpStatusError`, `RateLimitError`) — transport failures; `retryable` flag set where applicable.
- `DataParsingError` — page/payload could not be parsed.

### Custom HTTP clients

```ts
import { app, type HttpClient } from "gplay-scraper";

const myClient: HttpClient = {
  name: "my-client",
  async get(url, options) { /* …return { status, body, headers, url } */ },
  async post(url, body, options) { /* … */ },
};

await app("com.whatsapp", { httpClient: myClient });
// or an ordered fallback list:
await app("com.whatsapp", { httpClient: [myClient, otherClient] });
```

Adapters are dumb transports — user agent rotation, rate limiting, retries with backoff and fallback are handled by the chain.

## Examples

Runnable end-to-end:

```bash
bun run examples/app.ts      # full AppInfo as JSON
bun run examples/search.ts   # search results + featured card
bun run examples/reviews.ts  # paginated, sorted reviews
bun run examples/suggest.ts  # search suggestions + nested suggestions
bun run examples/developer.ts # developer portfolio (numeric + named ids)
bun run examples/similar.ts   # similar apps for an app id
bun run examples/list.ts      # top charts (free/paid × category)
```

## Local UI (development only)

A self-contained browser UI exercises every method against the live Play Store:

```bash
bun run ui
# → http://localhost:4173
```

It lives in `ui/`, calls the library sources directly through a Bun server, and
is **not part of the npm package** (`files: ["dist"]`). The root typecheck
excludes the UI; check its server separately with `bun run typecheck:ui`.
See [ui/README.md](./ui/README.md) for routes, options and layout.

## Development

```bash
bun install         # install deps
bun run typecheck   # type checking (library)
bun run typecheck:ui # type checking (local UI server)
bun test            # offline tests (frozen fixtures, no network)
GPLAY_LIVE=1 bun test  # + live smoke tests against the real Play Store
bun run build       # dist/index.js + dist/index.d.ts (tsup)
bun run ui          # local-only UI at http://localhost:4173
```

## License

MIT — same as the upstream project.
