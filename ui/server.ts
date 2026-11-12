/**
 * Local-only development UI for gplay-scraper.
 *
 * Serves a static front-end and a thin JSON API that calls the library
 * sources directly (`../src/*`), so every method can be exercised against
 * the real Play Store without building or publishing the package.
 *
 * This folder is intentionally excluded from the npm package: `package.json`
 * ships only `dist/`, and the root tsconfig excludes `ui`.
 *
 * Run with: `bun run ui` (or `bun --hot ui/server.ts`).
 */

import { extname, join, resolve, sep } from "node:path";
import { GPlayScraper, VERSION } from "../src/index";
import {
  DataParsingError,
  GPlayScraperError,
  HttpStatusError,
  InvalidInputError,
  NetworkError,
  NotFoundError,
  RateLimitError,
  TimeoutError,
} from "../src/errors";
import type { Collection, ImageSize, ReviewSort } from "../src/types/common";

/** Default port; override with `UI_PORT=… bun run ui`. */
const PORT = Number(process.env.UI_PORT ?? 4173);
/** Bind to loopback by default so the dev server is not exposed on the LAN. */
const HOSTNAME = process.env.UI_HOST ?? "127.0.0.1";
/** Directory containing the static front-end. */
const PUBLIC_DIR = join(import.meta.dir, "public");

/** Shared scraper: one rate-limit schedule for every UI request. */
const scraper = new GPlayScraper({
  rateLimitDelayMs: 650,
  retries: 3,
  timeoutMs: 30_000,
});

const IMAGE_SIZES = ["SMALL", "MEDIUM", "LARGE", "ORIGINAL"] as const satisfies readonly ImageSize[];
const REVIEW_SORTS = ["NEWEST", "RELEVANT", "RATING"] as const satisfies readonly ReviewSort[];
const COLLECTIONS = ["TOP_FREE", "TOP_PAID", "TOP_GROSSING"] as const satisfies readonly Collection[];
const PRICES = ["all", "free", "paid"] as const;

/** Parsed JSON request body. */
type Body = Record<string, unknown>;

/** A route handler: validated body in, serializable data out. */
type Handler = (body: Body) => Promise<unknown>;

// ── Input helpers ───────────────────────────────────────────────────────────

function optionalString(body: Body, field: string): string | undefined {
  const value = body[field];
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") {
    throw new InvalidInputError(`${field} must be a string`);
  }
  return value;
}

function requiredString(body: Body, field: string): string {
  const value = optionalString(body, field);
  if (value === undefined) {
    throw new InvalidInputError(`${field} is required`);
  }
  return value;
}

function optionalPositiveInt(body: Body, field: string): number | undefined {
  const value = body[field];
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "number" && typeof value !== "string") {
    throw new InvalidInputError(`${field} must be a positive integer`);
  }
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new InvalidInputError(`${field} must be a positive integer`);
  }
  return parsed;
}

function optionalEnum<T extends string>(
  body: Body,
  field: string,
  allowed: readonly T[],
): T | undefined {
  const value = optionalString(body, field);
  if (value === undefined) return undefined;
  if (!(allowed as readonly string[]).includes(value)) {
    throw new InvalidInputError(
      `${field} must be one of ${allowed.join(", ")}, got ${JSON.stringify(value)}`,
    );
  }
  return value as T;
}

function locale(body: Body): { lang?: string; country?: string } {
  return { lang: optionalString(body, "lang"), country: optionalString(body, "country") };
}

// ── API routes ──────────────────────────────────────────────────────────────

const endpoints: Record<string, Handler> = {
  "/api/app": (body) =>
    scraper.app(requiredString(body, "appId"), {
      ...locale(body),
      assets: optionalEnum<ImageSize>(body, "assets", IMAGE_SIZES),
    }),

  "/api/search": (body) =>
    scraper.search(requiredString(body, "query"), {
      ...locale(body),
      count: optionalPositiveInt(body, "count"),
      price: optionalEnum(body, "price", PRICES),
    }),

  "/api/reviews": (body) =>
    scraper.reviews(requiredString(body, "appId"), {
      ...locale(body),
      count: optionalPositiveInt(body, "count"),
      sort: optionalEnum<ReviewSort>(body, "sort", REVIEW_SORTS),
    }),

  "/api/suggest": (body) =>
    scraper.suggest(requiredString(body, "term"), {
      ...locale(body),
      count: optionalPositiveInt(body, "count"),
    }),

  "/api/suggest-nested": (body) =>
    scraper.suggestNested(requiredString(body, "term"), {
      ...locale(body),
      count: optionalPositiveInt(body, "count"),
    }),

  "/api/developer": (body) =>
    scraper.developer(requiredString(body, "devId"), {
      ...locale(body),
      count: optionalPositiveInt(body, "count"),
    }),

  "/api/similar": (body) =>
    scraper.similar(requiredString(body, "appId"), {
      ...locale(body),
      count: optionalPositiveInt(body, "count"),
    }),

  "/api/list": (body) =>
    scraper.list(optionalEnum<Collection>(body, "collection", COLLECTIONS), {
      ...locale(body),
      category: optionalString(body, "category"),
      count: optionalPositiveInt(body, "count"),
    }),
};

// ── Response helpers ────────────────────────────────────────────────────────

interface SerializedError {
  name: string;
  message: string;
  retryable: boolean;
  status?: number;
  resource?: string;
  id?: string;
}

function serializeError(error: unknown): SerializedError {
  if (error instanceof GPlayScraperError) {
    const serialized: SerializedError = {
      name: error.name,
      message: error.message,
      retryable: error.retryable,
    };
    if (error instanceof HttpStatusError) serialized.status = error.status;
    if (error instanceof NotFoundError) {
      serialized.resource = error.resource;
      serialized.id = error.id;
    }
    return serialized;
  }
  if (error instanceof Error) {
    return { name: error.name, message: error.message, retryable: false };
  }
  return { name: "Error", message: String(error), retryable: false };
}

function errorStatus(error: unknown): number {
  if (error instanceof InvalidInputError) return 400;
  if (error instanceof NotFoundError) return 404;
  if (error instanceof RateLimitError) return 429;
  if (error instanceof TimeoutError) return 504;
  if (error instanceof HttpStatusError) return 502;
  if (error instanceof DataParsingError) return 502;
  if (error instanceof NetworkError) return 502;
  return 500;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

async function readBody(request: Request): Promise<Body> {
  const text = await request.text();
  if (text.trim() === "") return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new InvalidInputError("Request body must be valid JSON");
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new InvalidInputError("Request body must be a JSON object");
  }
  return parsed as Body;
}

async function handleApi(pathname: string, request: Request): Promise<Response> {
  const started = performance.now();
  const elapsed = (): number => Math.round(performance.now() - started);

  if (pathname === "/api/health") {
    return json({
      ok: true,
      data: {
        name: "gplay-scraper-ui",
        version: VERSION,
        runtime: `bun ${Bun.version}`,
        rateLimitDelayMs: 650,
        methods: Object.keys(endpoints).map((route) => route.replace("/api/", "")),
      },
      meta: { ms: elapsed() },
    });
  }

  const handler = endpoints[pathname];
  if (handler === undefined) {
    return json(
      {
        ok: false,
        error: {
          name: "NotFound",
          message: `Unknown API route: ${pathname}`,
          retryable: false,
        },
        meta: { ms: elapsed() },
      },
      404,
    );
  }

  if (request.method !== "POST") {
    return json(
      {
        ok: false,
        error: {
          name: "MethodNotAllowed",
          message: `${pathname} only accepts POST`,
          retryable: false,
        },
        meta: { ms: elapsed() },
      },
      405,
    );
  }

  try {
    const data = await handler(await readBody(request));
    return json({ ok: true, data, meta: { ms: elapsed() } });
  } catch (error) {
    return json({ ok: false, error: serializeError(error), meta: { ms: elapsed() } }, errorStatus(error));
  }
}

// ── Static files ────────────────────────────────────────────────────────────

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".map": "application/json; charset=utf-8",
};

async function serveStatic(pathname: string): Promise<Response> {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  const relative = decoded === "/" ? "/index.html" : decoded;
  const filePath = resolve(PUBLIC_DIR, `.${relative}`);
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + sep)) {
    return new Response("Not found", { status: 404 });
  }

  const file = Bun.file(filePath);
  if (!(await file.exists())) {
    return new Response("Not found", { status: 404 });
  }

  return new Response(file, {
    headers: {
      "Content-Type": MIME_TYPES[extname(filePath).toLowerCase()] ?? "application/octet-stream",
      "Cache-Control": "no-cache",
    },
  });
}

// ── Server ──────────────────────────────────────────────────────────────────

async function fetch(request: Request): Promise<Response> {
  const { pathname } = new URL(request.url);

  if (pathname.startsWith("/api/")) {
    return handleApi(pathname, request);
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405 });
  }

  return serveStatic(pathname);
}

function isAddressInUse(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "EADDRINUSE"
  );
}

function startServer(port: number, attempt = 0): Bun.Server<undefined> {
  try {
    return Bun.serve({ port, hostname: HOSTNAME, fetch });
  } catch (error) {
    // The default port may be taken by another local project — walk forward.
    if (attempt < 10 && isAddressInUse(error)) {
      return startServer(port + 1, attempt + 1);
    }
    throw error;
  }
}

const server = startServer(PORT);

console.log("");
console.log(`  gplay-scraper UI  ${VERSION}`);
console.log(`  ${server.url}`);
console.log("  Local development only — this folder is not published to npm.");
console.log("");
