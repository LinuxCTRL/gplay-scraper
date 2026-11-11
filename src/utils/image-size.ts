/**
 * Image URL sizing for googleusercontent assets.
 *
 * Play Store image URLs can be resized by appending a `=wNNN` parameter.
 * Ported from upstream `models/element_specs.py` (`format_image_url`), with
 * an added safety pass that strips an existing size suffix first.
 */

import { getImageSize } from "../config";
import type { ImageSize } from "../types/common";

/** Trailing googleusercontent size suffix, e.g. `=w512-h288-rw` or `=s256`. */
const SIZE_SUFFIX = /=[swhp]\d+[^/]*$/;

/**
 * Appends the requested size parameter to an image URL.
 *
 * @example withImageSize("https://play-lh.googleusercontent.com/abc", "LARGE")
 *          → "https://play-lh.googleusercontent.com/abc=w2048"
 *
 * @param url Raw image URL (bare or already sized).
 * @param size Size name; defaults to `"MEDIUM"`.
 * @returns The sized URL, or `undefined` for empty input.
 */
export function withImageSize(url: string | null | undefined, size?: ImageSize): string | undefined {
  if (!url) return undefined;
  const stripped = url.replace(SIZE_SUFFIX, "");
  return `${stripped}=${getImageSize(size)}`;
}
