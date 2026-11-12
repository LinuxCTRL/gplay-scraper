/**
 * `vyAe2` (top charts) request payload.
 *
 * Upstream's `ListScraper.fetch_list_page` ships a fixed filter payload whose
 * only variable slots are page size, cluster name and category. The template
 * below is kept verbatim (live-verified 2026-11): the leading arrays pin the
 * response shape, and the trailing `[2, cluster, category]` selects the chart.
 */

/** RPC id of the top-charts endpoint. */
export const LIST_RPC_ID = "vyAe2";

/**
 * Fixed payload template (upstream verbatim). `__COUNT__`, `__COLLECTION__`
 * and `__CATEGORY__` are substituted after validation.
 */
const LIST_PAYLOAD_TEMPLATE = `[[null,[[8,[20,__COUNT__]],true,null,[64,1,195,71,8,72,9,10,11,139,12,16,145,148,150,151,152,27,30,31,96,32,34,163,100,165,104,169,108,110,113,55,56,57,122],[null,null,[[[true],null,[[null,[]]],null,null,null,null,[null,2],null,null,null,null,null,null,[1],null,null,null,null,null,null,null,[1]],[null,[[null,[]]]],[null,[[null,[]]],null,[true]],[null,[[null,[]]]],null,null,null,null,[[[null,[]]]],[[[null,[]]]]],[[[[7,1],[[1,73,96,103,97,58,50,92,52,112,69,19,31,101,123,74,49,80,38,20,10,14,79,43,42,139]]]]]],null,null,[[[1,2],[10,8,9],[],[]]]],[2,"__COLLECTION__","__CATEGORY__"]]]`;

/**
 * Builds the `vyAe2` payload string for a chart request.
 *
 * @param cluster Cluster name, e.g. `"topselling_free"`.
 * @param category Uppercase category token, e.g. `"APPLICATION"`.
 * @param count Requested page size.
 */
export function buildListPayload(cluster: string, category: string, count: number): string {
  return LIST_PAYLOAD_TEMPLATE.replace("__COUNT__", String(count))
    .replace("__COLLECTION__", cluster)
    .replace("__CATEGORY__", category);
}
