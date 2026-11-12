# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Local-only browser UI in `ui/` covering every public method (`app`, `search`,
  `reviews`, `suggest`, `suggestNested`, `developer`, `similar`, `list`) with
  typed renderers, raw JSON, latency display and cross-method shortcuts. It is
  development tooling only and is excluded from the published npm package.

## [0.2.0] — 2026-11-12

### Added

- `developer(devId, options?)` — developer portfolios via `/store/apps/dev`
  (numeric ids) and `/store/apps/developer` (named ids), with the wrapped-card
  layout fix.
- `similar(appId, options?)` — related apps via the app page's embedded
  similar-apps cluster link.
- `list(collection?, options?)` — top charts (`TOP_FREE`, `TOP_PAID`,
  `TOP_GROSSING`) per category via the `vyAe2` RPC.
- `ListApp` (card fields plus `screenshots`, `genre`, `installs`) and the
  `DeveloperApp` / `SimilarApp` aliases over the shared `ClusterApp` model.
- `ListNotFoundError` and `ClusterNotFoundError`.
- Live smoke coverage for all seven method groups; fixtures for developer,
  similar and top-chart payloads.
- Single-file ESM build (`dist/index.js` + `dist/index.d.ts`) for Node.js ≥ 18,
  plus a GitHub Actions CI workflow.
- MIT `LICENSE`, with attribution to the original Python project.

### Changed

- Shared two-tier payload repair (`parseInitDataPayload`) used by every
  dataset parser.
- Version bumped to `0.2.0`; the package now ships `dist/` instead of raw
  TypeScript sources.

### Removed

- Unused `cheerio` dependency.

## [0.1.0] — 2026-11-11

### Added

- Initial MVP: `app()`, `search()`, `reviews()`, `suggest()` and
  `suggestNested()`.
- Pluggable HTTP layer with fallback chain, rate limiting and retries.
- Typed error hierarchy, frozen fixtures and offline parser/method tests.
- `GPlayScraper` facade with shared HTTP configuration.
