/**
 * App age and install-rate metrics.
 * Ported from upstream `utils/helpers.py` (`calculate_app_age`,
 * `calculate_daily_installs`, `calculate_monthly_installs`).
 */

import { parseReleaseDate } from "./dates";
import { parseInstalls } from "./numbers";

/** Milliseconds in a day. */
const DAY_MS = 86_400_000;
/** Average month length used by upstream (365.25 / 12). */
const DAYS_PER_MONTH = 30.44;

/** Whole days between a release date and `now`, floored, never negative. */
function daysSinceRelease(releaseDateStr: string, now: Date): number | undefined {
  const release = parseReleaseDate(releaseDateStr);
  if (!release) return undefined;
  return Math.floor((now.getTime() - release.getTime()) / DAY_MS);
}

/**
 * Calculates the app's age in whole days since release.
 * Returns `undefined` when the release date cannot be parsed.
 */
export function calculateAppAge(releaseDateStr: string | null | undefined, now: Date): number | undefined {
  if (!releaseDateStr) return undefined;
  const days = daysSinceRelease(releaseDateStr, now);
  return days === undefined ? undefined : Math.max(0, days);
}

function installCount(value: number | string | null | undefined): number | undefined {
  return typeof value === "number" ? value : parseInstalls(value);
}

/**
 * Average installs per day since release.
 * Returns `undefined` when inputs cannot be interpreted, `0` for future dates.
 */
export function calculateDailyInstalls(
  installs: number | string | null | undefined,
  releaseDateStr: string | null | undefined,
  now: Date,
): number | undefined {
  const count = installCount(installs);
  if (count === undefined || !releaseDateStr) return undefined;
  const days = daysSinceRelease(releaseDateStr, now);
  if (days === undefined) return undefined;
  if (days <= 0) return 0;
  return Math.floor(count / days);
}

/**
 * Average installs per month since release (30.44-day months).
 * Returns `undefined` when inputs cannot be interpreted, `0` for future dates.
 */
export function calculateMonthlyInstalls(
  installs: number | string | null | undefined,
  releaseDateStr: string | null | undefined,
  now: Date,
): number | undefined {
  const count = installCount(installs);
  if (count === undefined || !releaseDateStr) return undefined;
  const days = daysSinceRelease(releaseDateStr, now);
  if (days === undefined) return undefined;
  if (days <= 0) return 0;
  const months = days / DAYS_PER_MONTH;
  return Math.floor(count / months);
}
