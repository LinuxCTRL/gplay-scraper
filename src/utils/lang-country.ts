/**
 * Language / country code normalization and validation.
 *
 * Play Store accepts `hl` language codes like `"en"` or `"pt-BR"` and `gl`
 * country codes like `"us"`. These helpers normalize user input (case,
 * `-`/`_` separators) and reject clearly invalid values early.
 */

import { DEFAULTS } from "../config";
import { InvalidInputError } from "../errors";

/** Language codes: 2–3 letter base, optional region/script subtag. */
const LANG_PATTERN = /^[A-Za-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})?$/;
/** Country codes: exactly two letters. */
const COUNTRY_PATTERN = /^[A-Za-z]{2}$/;

/**
 * Normalizes a language code for the `hl` parameter.
 *
 * @example "en" → "en", "pt-br" → "pt-BR", "zh_CN" → "zh-CN"
 *
 * @throws InvalidInputError for malformed codes.
 */
export function normalizeLang(lang?: string): string {
  const value = lang ?? DEFAULTS.lang;
  if (typeof value !== "string" || !LANG_PATTERN.test(value)) {
    throw new InvalidInputError(
      `Invalid lang code ${JSON.stringify(value)} — expected formats like "en" or "pt-BR"`,
    );
  }
  const parts = value.split(/[-_]/);
  const base = parts[0]!;
  const region = parts[1];
  return region ? `${base.toLowerCase()}-${region.toUpperCase()}` : base.toLowerCase();
}

/**
 * Normalizes a country code for the `gl` parameter.
 *
 * @example "us" → "US", "DE" → "DE"
 *
 * @throws InvalidInputError for malformed codes.
 */
export function normalizeCountry(country?: string): string {
  const value = country ?? DEFAULTS.country;
  if (typeof value !== "string" || !COUNTRY_PATTERN.test(value)) {
    throw new InvalidInputError(
      `Invalid country code ${JSON.stringify(value)} — expected a 2-letter code like "us"`,
    );
  }
  return value.toUpperCase();
}
