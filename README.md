# gplay-scraper

TypeScript library for scraping the Google Play Store — no API keys required. A port of [Mohammedcha/gplay-scraper](https://github.com/Mohammedcha/gplay-scraper) (Python) to Bun/TypeScript.

> 🚧 **Status: MVP (v0.1.0).** `app()`, `search()` and `reviews()` are live-verified; the remaining method groups (developer, similar, list, suggest) land in Phase 3 — see [TODO.md](./TODO.md).
>
> 📐 Architecture and the full 7-method plan live in [PLAN.md](./PLAN.md) / [MVP.md](./MVP.md).

## Install

```bash
bun add gplay-scraper
# also works on Node.js ≥ 18 (global fetch)
```

## Quick start

```ts
import { app, search, reviews } from "gplay-scraper";

// Full app details — 65+ typed fields
const info = await app("com.whatsapp", { lang: "en", country: "us" });
console.log(info.title, info.score, info.installs, info.histogram);

// Search — returns SearchApp[]
const results = await search("fitness tracker", { count: 20, price: "free" });
console.log(results[0].appId, results[0].title, results[0].score);

// Reviews — paginated, sorted
const userReviews = await reviews("com.whatsapp", { count: 100, sort: "NEWEST" });
console.log(userReviews[0].userName, userReviews[0].score, userReviews[0].content);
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

### Errors

All errors extend `GPlayScraperError`:

- `InvalidInputError` — empty app id/query, invalid count/sort/locale.
- `AppNotFoundError` / `ReviewsNotFoundError` — resource does not exist (HTTP 404).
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
```

## Development

```bash
bun install         # install deps
bun run typecheck   # type checking
bun test            # offline tests (frozen fixtures, no network)
GPLAY_LIVE=1 bun test  # + live smoke tests against the real Play Store
```

## License

MIT — same as the upstream project.
