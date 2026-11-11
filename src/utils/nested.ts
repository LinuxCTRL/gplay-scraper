/**
 * Safe navigation of the deeply nested arrays/objects returned by Play Store
 * payloads. Ported from upstream `models/element_specs.py` (`nested_lookup`).
 *
 * Negative numeric indices address arrays from the end, like Python.
 */

/**
 * Walks `path` through a nested structure of arrays and objects.
 * Returns `undefined` as soon as any step fails; never throws.
 *
 * @example nestedLookup({ users: [{ name: "John" }] }, ["users", 0, "name"]) → "John"
 * @example nestedLookup([1, 2, 3], [-1]) → 3
 */
export function nestedLookup(source: unknown, path: readonly (string | number)[]): unknown {
  let current: unknown = source;

  for (const key of path) {
    if (current == null) return undefined;

    if (typeof key === "number") {
      if (!Array.isArray(current)) return undefined;
      const index = key < 0 ? current.length + key : key;
      const item = current[index];
      if (item === undefined) return undefined;
      current = item;
    } else {
      if (typeof current !== "object") return undefined;
      current = (current as Record<string, unknown>)[key];
    }
  }

  return current;
}
