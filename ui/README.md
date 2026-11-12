# gplay-scraper — local UI

A local-only browser UI for exercising **every** public method of the library
against the real Play Store: `app()`, `search()`, `reviews()`, `suggest()`,
`suggestNested()`, `developer()`, `similar()`, and `list()`.

> **Not part of the npm package.** `package.json` publishes only `dist/`
> (`"files": ["dist"]`), and the root `tsconfig.json` excludes `ui/`. This
> folder is for local development and manual testing only.

## Run

```bash
bun run ui
# → http://localhost:4173
```

`bun --hot` reloads the server on changes. The front-end is plain
HTML/CSS/JS — refresh the page after editing `ui/public/*`.

Set a different port when 4173 is busy:

```bash
UI_PORT=5000 bun run ui
```

The server walks forward automatically (up to ten ports) if the requested
port is already in use. It binds to `127.0.0.1` by default; set
`UI_HOST=0.0.0.0` only if you deliberately want LAN access.

## What it does

- Serves a static front-end from `ui/public/` (no framework, no build step).
- Exposes a thin JSON API under `/api/*` that imports the library **sources**
  (`../src/*`), so the UI always reflects the code in this repo.
- Shares one `GPlayScraper` instance across requests: one HTTP chain, one
  rate-limit schedule (650 ms minimum between requests), retries and timeout
  applied uniformly.
- Renders typed results: app metadata, rating histogram, screenshots,
  permissions, review cards, app cards, suggestion chips and nested groups.
- Cross-method shortcuts: **Inspect** on any app card opens the app details
  tab, and clicking a suggestion runs it as a search.

## API

All method routes accept `POST` with a JSON object and answer
`{ ok: true, data, meta: { ms } }` or `{ ok: false, error, meta: { ms } }`.

| Route | Body fields |
|---|---|
| `POST /api/app` | `appId`, `assets?`, `lang?`, `country?` |
| `POST /api/search` | `query`, `count?`, `price?`, `lang?`, `country?` |
| `POST /api/reviews` | `appId`, `count?`, `sort?`, `lang?`, `country?` |
| `POST /api/suggest` | `term`, `count?`, `lang?`, `country?` |
| `POST /api/suggest-nested` | `term`, `count?`, `lang?`, `country?` |
| `POST /api/developer` | `devId`, `count?`, `lang?`, `country?` |
| `POST /api/similar` | `appId`, `count?`, `lang?`, `country?` |
| `POST /api/list` | `collection?`, `category?`, `count?`, `lang?`, `country?` |
| `GET /api/health` | — |

Errors are serialized with `name`, `message`, `retryable`, and — where
available — `status`, `resource` and `id`. Inputs are validated before they
reach the library, so bad form values return `InvalidInputError` (HTTP 400).

## Type checking

The root typecheck intentionally skips this folder. Check the UI server
separately:

```bash
bun run typecheck:ui     # tsc -p ui/tsconfig.json
bun run typecheck:all    # library + UI
```

## Layout

```
ui/
  server.ts        Bun server: JSON API + static files
  tsconfig.json    DOM + Bun types, server only
  public/
    index.html     App shell
    styles.css     Dark theme
    app.js         Tabs, dynamic forms, result renderers
```
