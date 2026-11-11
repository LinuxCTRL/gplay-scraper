/**
 * Date utilities for Play Store formats.
 * Ported from upstream `utils/helpers.py` (`parse_release_date`,
 * `tamp_to_date`) and `models/element_specs.py` (review timestamps).
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Parses a Play Store release date in English `"%b %d, %Y"` format.
 *
 * @example parseReleaseDate("Jan 15, 2020") → Date(2020-01-15)
 *
 * Localized dates (non-English `lang`) are not supported and return `undefined`.
 */
export function parseReleaseDate(releaseDateStr: string | null | undefined): Date | undefined {
  if (releaseDateStr == null) return undefined;

  const match = /^([A-Za-z]{3})\s+(\d{1,2}),\s*(\d{4})$/.exec(releaseDateStr.trim());
  if (!match) return undefined;

  const month = MONTHS.findIndex((m) => m === match![1]);
  if (month === -1) return undefined;

  const day = Number.parseInt(match[2]!, 10);
  const year = Number.parseInt(match[3]!, 10);

  const date = new Date(Date.UTC(year, month, day));
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** Converts a Unix timestamp (seconds) to an ISO-8601 string. */
export function unixSecondsToIso(timestamp: number | null | undefined): string | undefined {
  if (!timestamp) return undefined;
  const date = new Date(timestamp * 1_000);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/** Formats a Unix timestamp (seconds) as `"Jul 21, 2023"`. */
export function unixSecondsToPlayDate(timestamp: number | null | undefined): string | undefined {
  if (typeof timestamp !== "number") return undefined;
  const date = new Date(timestamp * 1_000);
  if (Number.isNaN(date.getTime())) return undefined;
  const month = MONTHS[date.getUTCMonth()];
  const day = date.getUTCDate();
  const year = date.getUTCFullYear();
  return `${month} ${day}, ${year}`;
}

/**
 * Converts a raw field value that may be a Unix timestamp (> 1e9, i.e. after
 * 2001) into a `"Jul 21, 2023"` style date, passing anything else through.
 *
 * @example timestampToPlayDate(1642780800) → "Jan 21, 2022"
 */
export function timestampToPlayDate<T>(value: T): T | string {
  if (typeof value === "number" && value > 1_000_000_000) {
    return unixSecondsToPlayDate(value) ?? value;
  }
  return value;
}
