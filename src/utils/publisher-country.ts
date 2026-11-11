/**
 * Publisher country detection from developer contact info.
 * Ported from upstream `utils/helpers.py` (`pho_count`, `add_count`,
 * `get_publisher_country`) using the `PHONE_PREFIXES` table.
 */

import { PHONE_PREFIXES } from "./phone-prefixes";

/** phone prefix → country code. */
const PREFIX_TO_CODE = new Map<number, string>(PHONE_PREFIXES.map(([prefix, code]) => [prefix, code]));
/** country code → country name. */
const CODE_TO_NAME = new Map<string, string>(
  PHONE_PREFIXES.map(([, code, name]) => [code, titleCase(name)]),
);
/** country code (lower-cased) → country code. */
const CODE_TO_CODE = new Map<string, string>(PHONE_PREFIXES.map(([, code]) => [code.toLowerCase(), code]));
/** country name (lower-cased) → country code. */
const NAME_TO_CODE = new Map<string, string>(PHONE_PREFIXES.map(([, code, name]) => [name.toLowerCase(), code]));

/** Title-cases each word, like Python's `str.title()` for ASCII names. */
function titleCase(name: string): string {
  return name.replace(/\S+/g, (word) => word[0]!.toUpperCase() + word.slice(1));
}

/**
 * Extracts a country code from a phone number.
 *
 * NANP numbers (leading `1`) are matched by their 4-digit area code; other
 * numbers by the longest matching international prefix (7 digits down to 1).
 *
 * @example phoCount("+45 53 76 41 00") → "dk"
 */
export function phoCount(phone: string | null | undefined): string | undefined {
  if (typeof phone !== "string" || phone.length < 10) return undefined;

  const digits = phone.replace(/^\+/, "");
  if (digits.startsWith("1")) {
    const slice = digits.slice(0, 4);
    if (!/^\d+$/.test(slice)) return undefined;
    return PREFIX_TO_CODE.get(Number.parseInt(slice, 10));
  }

  for (let length = 7; length > 0; length--) {
    const slice = digits.slice(0, length);
    if (!/^\d+$/.test(slice)) continue;
    const code = PREFIX_TO_CODE.get(Number.parseInt(slice, 10));
    if (code !== undefined) return code;
  }
  return undefined;
}

/**
 * Extracts a country code from a postal address by matching whole lines
 * against country codes and names.
 *
 * @example addCount("Flæsketorvet 41\n1711 København V\nDenmark") → "dk"
 */
export function addCount(address: string | null | undefined): string | undefined {
  if (typeof address !== "string") return undefined;

  for (const rawLine of address.split("\n")) {
    const line = rawLine.trim().toLowerCase();
    const byCode = CODE_TO_CODE.get(line);
    if (byCode) return byCode;
    const byName = NAME_TO_CODE.get(line);
    if (byName) return byName;
  }
  return undefined;
}

/**
 * Determines the publisher country from the developer's phone number and
 * address. When both resolve to different countries, both names are joined
 * with `/`. Returns `"Unknown"` when neither can be determined.
 */
export function getPublisherCountry(
  phone: string | null | undefined,
  address: string | null | undefined,
): string {
  const phoneCode = phone ? phoCount(phone) : undefined;
  const addressCode = address ? addCount(address) : undefined;

  const phoneCountry = phoneCode ? CODE_TO_NAME.get(phoneCode) : undefined;
  const addressCountry = addressCode ? CODE_TO_NAME.get(addressCode) : undefined;

  if (!phoneCountry && !addressCountry) return "Unknown";
  if (phoneCountry && addressCountry) {
    return phoneCountry === addressCountry ? phoneCountry : `${phoneCountry}/${addressCountry}`;
  }
  return (phoneCountry ?? addressCountry)!;
}
