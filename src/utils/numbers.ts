/**
 * Number parsing utilities (install counts, review counts).
 * Ported from upstream `utils/helpers.py` (`parse_installs_string`) with an
 * added fallback for abbreviated formats ("10M+").
 */

const COMPACT_UNITS: Record<string, number> = {
  K: 1_000,
  M: 1_000_000,
  B: 1_000_000_000,
};

/**
 * Parses a Play Store install count into a number.
 *
 * Handles:
 * - comma-grouped counts: `"1,000,000+"` → `1000000`
 * - abbreviated counts: `"10M+"` → `10000000`, `"3.5K"` → `3500`
 *
 * Returns `undefined` when the string cannot be interpreted.
 */
export function parseInstalls(value: string | number | null | undefined): number | undefined {
  if (value == null) return undefined;
  if (typeof value === "number") return value;

  const plain = value.replace(/,/g, "").replace(/\+/g, "").trim();
  if (/^\d+$/.test(plain)) {
    return Number.parseInt(plain, 10);
  }

  const compact = /^([\d.]+)\s*([KMB])$/i.exec(plain);
  if (compact) {
    const amount = Number.parseFloat(compact[1]!);
    const unit = COMPACT_UNITS[compact[2]!.toUpperCase()];
    if (!Number.isNaN(amount) && unit !== undefined) {
      return Math.round(amount * unit);
    }
  }

  return undefined;
}
