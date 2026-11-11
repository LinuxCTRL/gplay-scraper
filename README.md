# gplay-scraper

TypeScript library for scraping the Google Play Store — no API keys required. A port of [Mohammedcha/gplay-scraper](https://github.com/Mohammedcha/gplay-scraper) (Python) to Bun/TypeScript.

> 🚧 **Status: scaffolding.** The library is being built right now — no methods are implemented yet.
> Track progress in [TODO.md](./TODO.md); scope and architecture in [PLAN.md](./PLAN.md) / [MVP.md](./MVP.md).

## Planned API

```ts
import { GPlayScraper } from "gplay-scraper";

const scraper = new GPlayScraper();

const info = await scraper.app("com.whatsapp", { assets: "LARGE" }); // 65+ typed fields
const results = await scraper.search("fitness tracker", { count: 20 });
const userReviews = await scraper.reviews("com.whatsapp", { count: 100, sort: "NEWEST" });
```

## Development

```bash
bun install        # install deps
bun run typecheck  # tsc type checking
bun test           # run tests (offline fixtures)
GPLAY_LIVE=1 bun test  # run live smoke tests against the real Play Store
```

## License

MIT
