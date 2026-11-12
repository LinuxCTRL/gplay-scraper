/**
 * Local-only gplay-scraper UI. Plain browser JavaScript: no framework, no
 * build step. Talks to the Bun server in `ui/server.ts`, which calls the
 * library sources directly.
 */

const API = "/api";

// ── Tiny DOM helpers ───────────────────────────────────────────────────────

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue;
    if (value === false) {
      if (key in node) node[key] = false;
      continue;
    }
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "dataset") Object.assign(node.dataset, value);
    else if (key === "style") node.setAttribute("style", value);
    else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key in node) node[key] = value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  appendChildren(node, children);
  return node;
}

function appendChildren(node, children) {
  for (const child of children) {
    if (child === undefined || child === null || child === false) continue;
    if (Array.isArray(child)) appendChildren(node, child);
    else if (child instanceof Node) node.append(child);
    else node.append(document.createTextNode(String(child)));
  }
}

function clear(node) {
  node.replaceChildren();
}

function has(value) {
  return value !== undefined && value !== null && value !== "";
}

// ── Formatting helpers ─────────────────────────────────────────────────────

const NUMBER_FORMAT = new Intl.NumberFormat("en-US");

function fmtNum(value) {
  return typeof value === "number" && Number.isFinite(value) ? NUMBER_FORMAT.format(value) : "—";
}

function formatValue(value) {
  if (typeof value === "number") return fmtNum(value);
  return has(value) ? String(value) : "—";
}

function formatMaybeDate(value) {
  if (typeof value === "number") {
    const ms = value > 10_000_000_000 ? value : value * 1000;
    const date = new Date(ms);
    if (!Number.isNaN(date.getTime()) && date.getFullYear() > 1990) {
      return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
    }
    return String(value);
  }
  if (typeof value === "string") {
    if (/^\d{4}-\d{2}-\d{2}/.test(value)) {
      const date = new Date(value);
      if (!Number.isNaN(date.getTime())) {
        return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
      }
    }
    return value;
  }
  return undefined;
}

function formatReviewDate(value) {
  if (!has(value)) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function numericScore(score, scoreText) {
  if (typeof score === "number" && Number.isFinite(score)) return score;
  if (typeof scoreText === "string") {
    const parsed = Number.parseFloat(scoreText);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function starIcons(score) {
  const rounded = Math.max(0, Math.min(5, Math.round(score)));
  return "★".repeat(rounded) + "☆".repeat(5 - rounded);
}

function priceLabel(price, currency, free) {
  if (free === true) return "Free";
  if (typeof price !== "number" || !Number.isFinite(price)) return undefined;
  if (price === 0) return "Free";
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency || "USD",
    }).format(price);
  } catch {
    return `${price} ${currency ?? ""}`.trim();
  }
}

// ── Shared render helpers ──────────────────────────────────────────────────

function safeImage(src, className, alt) {
  if (!has(src)) {
    return el("div", { class: `${className} placeholder`, text: (alt ?? "?").slice(0, 1).toUpperCase() });
  }
  const img = el("img", {
    class: className,
    src,
    alt: alt ?? "",
    loading: "lazy",
    decoding: "async",
    referrerpolicy: "no-referrer",
  });
  img.addEventListener(
    "error",
    () => {
      img.replaceWith(el("div", { class: `${className} placeholder`, text: (alt ?? "?").slice(0, 1).toUpperCase() }));
    },
    { once: true },
  );
  return img;
}

function externalLink(url, label) {
  if (!has(url)) return undefined;
  return el("a", { href: url, target: "_blank", rel: "noreferrer noopener" }, label ?? url);
}

function scoreNode(score) {
  return el("span", { class: "score" }, el("span", { class: "star" }, "★"), score.toFixed(1));
}

function dotJoin(nodes) {
  const out = [];
  nodes.filter(Boolean).forEach((node, index) => {
    if (index > 0) out.push(el("span", { class: "dot" }));
    out.push(node);
  });
  return out;
}

function section(title, content, count) {
  return el(
    "section",
    { class: "section" },
    el(
      "h3",
      { class: "section-title" },
      title,
      count !== undefined ? el("span", { class: "count" }, `(${count})`) : null,
    ),
    content,
  );
}

function kvGrid(entries) {
  const items = entries.filter((entry) => has(entry[1]));
  if (items.length === 0) return null;
  const grid = el("div", { class: "kv-grid" });
  for (const [label, value, mono] of items) {
    grid.append(
      el(
        "div",
        { class: "kv" },
        el("div", { class: "kv-key" }, label),
        el("div", { class: `kv-val${mono ? " mono" : ""}` }, value instanceof Node ? value : String(value)),
      ),
    );
  }
  return grid;
}

function emptyBlock(title, message) {
  return el(
    "div",
    { class: "empty-state" },
    el("div", { class: "empty-icon" }, "∅"),
    el("h2", {}, title),
    el("p", {}, message),
  );
}

function rawBox(data, label = "Raw JSON response") {
  return el(
    "details",
    { class: "raw-box" },
    el("summary", {}, label),
    el("pre", {}, JSON.stringify(data, null, 2)),
  );
}

// ── App details renderer ───────────────────────────────────────────────────

function renderApp(info) {
  const root = document.createDocumentFragment();

  const badges = [];
  const score = numericScore(info.score, undefined);
  if (score !== undefined && score > 0) {
    badges.push(el("span", { class: "chip-badge" }, el("span", { class: "star" }, "★"), ` ${score.toFixed(1)}`));
  }
  if (has(info.installs)) {
    badges.push(el("span", { class: "chip-badge" }, `${formatValue(info.installs)} installs`));
  }
  if (has(info.genre)) badges.push(el("span", { class: "chip-badge" }, info.genre));
  const price = priceLabel(info.price, info.currency, info.free);
  if (price) {
    badges.push(el("span", { class: `chip-badge${price === "Free" ? " good" : ""}` }, price));
  }
  if (has(info.contentRating)) badges.push(el("span", { class: "chip-badge" }, info.contentRating));
  if (info.containsAds) badges.push(el("span", { class: "chip-badge warn" }, "Contains ads"));
  if (info.available === false) badges.push(el("span", { class: "chip-badge warn" }, "Not available here"));

  root.append(
    el(
      "div",
      { class: "app-hero" },
      safeImage(info.icon, "app-icon", info.title),
      el(
        "div",
        { class: "app-heading" },
        el("h2", { class: "app-title" }, info.title ?? info.appId),
        has(info.developer) ? el("p", { class: "app-dev" }, info.developer) : null,
        has(info.summary) ? el("p", { class: "app-summary" }, info.summary) : null,
        badges.length > 0 ? el("div", { class: "app-badges" }, badges) : null,
        el(
          "div",
          { class: "hero-actions" },
          externalLink(info.appUrl, "Open on Play Store ↗"),
          externalLink(info.developerWebsite, "Developer site ↗"),
          externalLink(info.privacyPolicy, "Privacy policy ↗"),
        ),
      ),
    ),
  );

  // At a glance
  const metrics = [];
  const addMetric = (label, value) => {
    if (!has(value)) return;
    metrics.push(el("div", { class: "metric" }, el("div", { class: "metric-value" }, formatValue(value)), el("div", { class: "metric-label" }, label)));
  };
  addMetric("Installs", info.installs);
  addMetric("Min installs", typeof info.minInstalls === "number" ? info.minInstalls : undefined);
  addMetric("Real installs", info.realInstalls);
  addMetric("Ratings", info.ratings);
  addMetric("Reviews", info.reviews);
  addMetric("Daily installs", info.dailyInstalls);
  addMetric("Monthly installs", info.monthlyInstalls);
  addMetric("App age", typeof info.appAgeDays === "number" ? `${info.appAgeDays} days` : undefined);
  if (metrics.length > 0) {
    root.append(section("At a glance", el("div", { class: "metric-grid" }, metrics)));
  }

  // Rating distribution
  if (Array.isArray(info.histogram) && info.histogram.some((value) => Number(value) > 0)) {
    const counts = [0, 1, 2, 3, 4].map((index) => Number(info.histogram[index] ?? 0));
    const max = Math.max(...counts, 1);
    const histogram = el("div", { class: "histogram" });
    for (let star = 5; star >= 1; star--) {
      const count = counts[star - 1] ?? 0;
      histogram.append(
        el(
          "div",
          { class: "hist-row" },
          el("span", { class: "hist-label" }, `${star}★`),
          el(
            "div",
            { class: "hist-track" },
            el("div", { class: "hist-fill", style: `width:${count === 0 ? 0 : Math.max(2, (count / max) * 100)}%` }),
          ),
          el("span", { class: "hist-count" }, fmtNum(count)),
        ),
      );
    }
    root.append(section("Rating distribution", histogram, fmtNum(info.ratings)));
  }

  // Description
  if (has(info.description)) {
    const description = el("p", { class: "description" }, info.description);
    const block = el("div", {}, description);
    if (info.description.length > 900) {
      const toggle = el(
        "button",
        {
          class: "btn btn-ghost text-toggle",
          type: "button",
          onclick: () => {
            const expanded = description.classList.toggle("expanded");
            toggle.textContent = expanded ? "Show less" : "Show more";
          },
        },
        "Show more",
      );
      block.append(toggle);
    }
    root.append(section("Description", block));
  }

  // Screenshots
  const screenshots = Array.isArray(info.screenshots) ? info.screenshots.filter(has) : [];
  if (screenshots.length > 0) {
    const gallery = el("div", { class: "gallery" });
    for (const src of screenshots) {
      gallery.append(
        el("a", { href: src, target: "_blank", rel: "noreferrer noopener" }, safeImage(src, "shot", "Screenshot")),
      );
    }
    root.append(section("Screenshots", gallery, screenshots.length));
  }

  // Promo video
  if (has(info.video) || has(info.videoImage)) {
    const card = el("div", { class: "video-card" });
    if (has(info.videoImage)) card.append(safeImage(info.videoImage, "video-thumb", "Video preview"));
    card.append(
      el(
        "div",
        {},
        el("div", { class: "kv-key" }, "Promo video"),
        has(info.video)
          ? externalLink(info.video, "Watch video ↗")
          : el("span", { class: "field-hint" }, "Poster only"),
      ),
    );
    root.append(section("Video", card));
  }

  // What's new
  const whatsNew = Array.isArray(info.whatsNew)
    ? info.whatsNew.filter(has)
    : has(info.whatsNew)
      ? [String(info.whatsNew)]
      : [];
  if (whatsNew.length > 0) {
    root.append(section("What's new", el("ul", { class: "plain-list" }, whatsNew.map((line) => el("li", {}, line)))));
  }

  // Permissions
  const permissionGroups = Object.entries(info.permissions ?? {}).filter(([, values]) => Array.isArray(values) && values.length > 0);
  if (permissionGroups.length > 0) {
    const groups = el("div", { class: "nested-groups" });
    for (const [category, values] of permissionGroups) {
      groups.append(
        el(
          "div",
          { class: "nested-group" },
          el("h4", { class: "nested-title" }, category, el("span", { class: "count" }, `(${values.length})`)),
          el("div", { class: "chips" }, values.map((value) => el("span", { class: "chip chip-static" }, value))),
        ),
      );
    }
    root.append(section("Permissions", groups, permissionGroups.length));
  }

  // Data safety
  if (Array.isArray(info.dataSafety) && info.dataSafety.length > 0) {
    root.append(section("Data safety", el("ul", { class: "plain-list" }, info.dataSafety.map((line) => el("li", {}, line)))));
  }

  // Store metadata
  const metadata = kvGrid([
    ["Package", info.appId, true],
    ["Category", info.genre],
    ["Category id", info.genreId],
    ["Categories", Array.isArray(info.categories) ? info.categories.join(", ") : undefined],
    ["Released", formatMaybeDate(info.released)],
    ["App age", typeof info.appAgeDays === "number" ? `${fmtNum(info.appAgeDays)} days` : undefined],
    ["Last updated", formatMaybeDate(info.lastUpdated)],
    ["Version", info.version],
    ["Android", has(info.androidVersion) ? formatValue(info.androidVersion) : undefined],
    ["Min API", has(info.minAndroidApi) ? formatValue(info.minAndroidApi) : undefined],
    ["Max API", has(info.maxAndroidApi) ? formatValue(info.maxAndroidApi) : undefined],
    ["App bundle", info.appBundle, true],
    ["Content rating", info.contentRating],
    ["Rating note", info.contentRatingDescription],
    ["Price", price],
    ["Original price", priceLabel(info.originalPrice, info.currency, false)],
    ["On sale", info.sale === undefined ? undefined : info.sale ? "Yes" : "No"],
    ["In-app purchases", info.offersIAP ? info.inAppProductPrice ?? "Yes" : "No"],
    ["Contains ads", info.containsAds === undefined ? undefined : info.containsAds ? "Yes" : "No"],
    ["Available", info.available === undefined ? undefined : info.available ? "Yes" : "No"],
    ["Publisher country", info.publisherCountry],
    ["Developer", info.developer],
    ["Developer id", info.developerId, true],
    ["Developer email", externalLink(info.developerEmail ? `mailto:${info.developerEmail}` : undefined, info.developerEmail)],
    ["Developer website", externalLink(info.developerWebsite, info.developerWebsite)],
    ["Developer phone", info.developerPhone],
    ["Developer address", info.developerAddress],
    ["Privacy policy", externalLink(info.privacyPolicy, info.privacyPolicy)],
    ["Store URL", externalLink(info.appUrl, info.appUrl)],
  ]);
  if (metadata) root.append(section("Store metadata", metadata));

  return root;
}

// ── Card renderer (search / developer / similar / list) ────────────────────

function appCard(item) {
  const meta = [];
  const score = numericScore(item.score, item.scoreText);
  if (score !== undefined && score > 0) meta.push(scoreNode(score));
  if (has(item.installs)) meta.push(el("span", {}, String(item.installs)));
  if (has(item.genre)) meta.push(el("span", {}, item.genre));
  const price = priceLabel(item.price, item.currency, item.free);
  if (price) meta.push(el("span", { class: `price-tag${price === "Free" ? " free" : ""}` }, price));

  const title = item.title ?? item.appId;
  const heading = has(item.url)
    ? el("a", { class: "card-title", href: item.url, target: "_blank", rel: "noreferrer noopener" }, title)
    : el("h3", { class: "card-title" }, title);

  return el(
    "article",
    { class: "app-card" },
    safeImage(item.icon, "card-icon", title),
    el(
      "div",
      { class: "card-body" },
      heading,
      has(item.developer) ? el("p", { class: "card-sub" }, item.developer) : null,
      meta.length > 0 ? el("div", { class: "card-meta" }, dotJoin(meta)) : null,
      has(item.description) ? el("p", { class: "card-desc" }, item.description) : null,
      el(
        "div",
        { class: "card-actions" },
        has(item.appId)
          ? el(
              "button",
              { class: "link-btn", type: "button", onclick: () => inspectApp(item.appId) },
              "Inspect →",
            )
          : null,
        has(item.url)
          ? el("a", { class: "link-btn", href: item.url, target: "_blank", rel: "noreferrer noopener" }, "Play Store ↗")
          : null,
      ),
    ),
  );
}

function renderApps(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return emptyBlock("No apps returned", "The request succeeded but returned no apps for this query and locale.");
  }
  const grid = el("div", { class: "cards" });
  for (const item of items) grid.append(appCard(item));
  return grid;
}

// ── Reviews renderer ───────────────────────────────────────────────────────

function reviewCard(review) {
  const name = review.userName ?? "Anonymous";
  const avatar = has(review.userImage)
    ? safeImage(review.userImage, "avatar", name)
    : el("div", { class: "avatar" }, name.slice(0, 1).toUpperCase());

  const subParts = [formatReviewDate(review.at), has(review.appVersion) ? `v${review.appVersion}` : undefined].filter(Boolean);
  const score = typeof review.score === "number" ? review.score : undefined;

  const foot = [];
  if (typeof review.thumbsUpCount === "number") foot.push(`👍 ${fmtNum(review.thumbsUpCount)} helpful`);
  if (has(review.reviewId)) foot.push(el("span", { class: "mono" }, review.reviewId));

  return el(
    "article",
    { class: "review" },
    el(
      "div",
      { class: "review-head" },
      avatar,
      el(
        "div",
        { class: "review-ident" },
        el("div", { class: "review-name" }, name),
        subParts.length > 0 ? el("div", { class: "review-sub" }, subParts.join(" · ")) : null,
      ),
      score !== undefined
        ? el(
            "div",
            {},
            el("div", { class: "review-score" }, starIcons(score)),
            el("div", { class: "review-sub", style: "text-align:right" }, `${score} / 5`),
          )
        : null,
    ),
    has(review.content)
      ? el("p", { class: "review-content" }, review.content)
      : el("p", { class: "review-content", style: "color:var(--faint)" }, "(no text)"),
    foot.length > 0 ? el("div", { class: "review-foot" }, dotJoin(foot)) : null,
  );
}

function renderReviews(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return emptyBlock("No reviews returned", "The request succeeded but returned no reviews — try another app, count or sort order.");
  }
  const list = el("div", { class: "reviews" });
  for (const review of items) list.append(reviewCard(review));
  return list;
}

// ── Suggestion renderers ───────────────────────────────────────────────────

function suggestionChip(term) {
  return el(
    "button",
    { class: "chip", type: "button", title: `Search "${term}"`, onclick: () => searchTerm(term) },
    term,
  );
}

function renderSuggest(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return emptyBlock("No suggestions", "No autocomplete suggestions for this term and locale.");
  }
  return el(
    "div",
    {},
    el("div", { class: "section-title" }, "Click a suggestion to run it as a search"),
    el("div", { class: "chips" }, items.map(suggestionChip)),
  );
}

function renderNested(data) {
  const entries = Object.entries(data ?? {});
  if (entries.length === 0) {
    return emptyBlock("No suggestions", "No first-level suggestions were returned for this term.");
  }
  const groups = el("div", { class: "nested-groups" });
  for (const [term, suggestions] of entries) {
    const chips = Array.isArray(suggestions) && suggestions.length > 0
      ? el("div", { class: "chips" }, suggestions.map(suggestionChip))
      : el("span", { class: "field-hint" }, "No nested suggestions.");
    groups.append(
      el(
        "div",
        { class: "nested-group" },
        el("h4", { class: "nested-title" }, el("span", { class: "arrow" }, "↳"), term),
        chips,
      ),
    );
  }
  return groups;
}

// ── Method definitions ─────────────────────────────────────────────────────

function localeFields() {
  return [
    { name: "lang", label: "Language (hl)", type: "text", value: "en", placeholder: "en", hint: "e.g. en, fr, pt-BR" },
    { name: "country", label: "Country (gl)", type: "text", value: "us", placeholder: "us", hint: "e.g. us, de, br" },
  ];
}

function arrayMeasure(noun) {
  return (data) => {
    const length = Array.isArray(data) ? data.length : 0;
    return `${length} ${noun}${length === 1 ? "" : "s"}`;
  };
}

const METHODS = [
  {
    id: "app",
    endpoint: "app",
    label: "App details",
    icon: "◉",
    title: "App details",
    description: "Fetch every field the Play Store exposes for a single app: ratings, histogram, installs, screenshots, permissions and more.",
    submitLabel: "Fetch app",
    measure: (data) => `${Object.keys(data).length} fields`,
    fields: [
      { name: "appId", label: "Package id", type: "text", value: "com.whatsapp", placeholder: "com.whatsapp", required: true, wide: true, hint: "The app's unique Play Store id, e.g. com.whatsapp." },
      { name: "assets", label: "Image size", type: "select", options: ["SMALL", "MEDIUM", "LARGE", "ORIGINAL"], value: "MEDIUM", wide: true },
      ...localeFields(),
    ],
    render: renderApp,
  },
  {
    id: "search",
    endpoint: "search",
    label: "Search",
    icon: "⌕",
    title: "Search apps",
    description: "Search the store and get typed result cards, with an optional price filter and result cap.",
    submitLabel: "Search",
    measure: arrayMeasure("app"),
    fields: [
      { name: "query", label: "Query", type: "text", value: "fitness tracker", placeholder: "fitness tracker", required: true, wide: true },
      { name: "count", label: "Max results", type: "number", value: "20", min: "1", placeholder: "20" },
      { name: "price", label: "Price filter", type: "select", options: ["all", "free", "paid"], value: "all" },
      ...localeFields(),
    ],
    render: renderApps,
  },
  {
    id: "reviews",
    endpoint: "reviews",
    label: "Reviews",
    icon: "★",
    title: "User reviews",
    description: "Fetch paginated reviews through the internal RPC, sorted by newest, relevance or rating.",
    submitLabel: "Fetch reviews",
    measure: arrayMeasure("review"),
    fields: [
      { name: "appId", label: "Package id", type: "text", value: "com.whatsapp", placeholder: "com.whatsapp", required: true, wide: true },
      { name: "count", label: "Max reviews", type: "number", value: "25", min: "1", placeholder: "25" },
      { name: "sort", label: "Sort order", type: "select", options: ["NEWEST", "RELEVANT", "RATING"], value: "NEWEST" },
      ...localeFields(),
    ],
    render: renderReviews,
  },
  {
    id: "suggest",
    endpoint: "suggest",
    label: "Suggestions",
    icon: "✦",
    title: "Search suggestions",
    description: "Autocomplete terms from the store — useful for keyword research and ASO. Click a chip to search it.",
    submitLabel: "Get suggestions",
    measure: arrayMeasure("suggestion"),
    fields: [
      { name: "term", label: "Term", type: "text", value: "fitness", placeholder: "fitness", required: true, wide: true },
      { name: "count", label: "Max suggestions", type: "number", value: "5", min: "1", wide: true },
      ...localeFields(),
    ],
    render: renderSuggest,
  },
  {
    id: "suggest-nested",
    endpoint: "suggest-nested",
    label: "Nested suggestions",
    icon: "⤳",
    title: "Nested suggestions",
    description: "Suggestions for every suggestion, one level deep. Second-level requests are spaced by the shared rate limiter.",
    submitLabel: "Get nested suggestions",
    measure: (data) => `${Object.keys(data).length} groups`,
    fields: [
      { name: "term", label: "Term", type: "text", value: "fitness", placeholder: "fitness", required: true, wide: true },
      { name: "count", label: "Max per level", type: "number", value: "3", min: "1", wide: true },
      ...localeFields(),
    ],
    render: renderNested,
  },
  {
    id: "developer",
    endpoint: "developer",
    label: "Developer",
    icon: "◫",
    title: "Developer portfolio",
    description: "Fetch a developer's app cards. Accepts a numeric id (e.g. 5700313618786177705) or a name (e.g. Google LLC).",
    submitLabel: "Fetch developer",
    measure: arrayMeasure("app"),
    fields: [
      { name: "devId", label: "Developer id or name", type: "text", value: "Google LLC", placeholder: "Google LLC", required: true, wide: true },
      { name: "count", label: "Max apps", type: "number", value: "20", min: "1", wide: true },
      ...localeFields(),
    ],
    render: renderApps,
  },
  {
    id: "similar",
    endpoint: "similar",
    label: "Similar apps",
    icon: "⇄",
    title: "Similar apps",
    description: "Follow an app's similar-apps cluster and return the related app cards.",
    submitLabel: "Find similar apps",
    measure: arrayMeasure("app"),
    fields: [
      { name: "appId", label: "Package id", type: "text", value: "com.whatsapp", placeholder: "com.whatsapp", required: true, wide: true },
      { name: "count", label: "Max apps", type: "number", value: "20", min: "1", wide: true },
      ...localeFields(),
    ],
    render: renderApps,
  },
  {
    id: "list",
    endpoint: "list",
    label: "Top charts",
    icon: "☰",
    title: "Top charts",
    description: "Fetch a top chart (free, paid or grossing) for a store category token such as APPLICATION, GAME or SOCIAL.",
    submitLabel: "Fetch chart",
    measure: arrayMeasure("app"),
    fields: [
      { name: "collection", label: "Collection", type: "select", options: ["TOP_FREE", "TOP_PAID", "TOP_GROSSING"], value: "TOP_FREE" },
      { name: "category", label: "Category token", type: "text", value: "APPLICATION", placeholder: "APPLICATION", hint: "e.g. APPLICATION, GAME, SOCIAL" },
      { name: "count", label: "Max apps", type: "number", value: "20", min: "1", wide: true },
      ...localeFields(),
    ],
    render: renderApps,
  },
];

const ERROR_HINTS = {
  InvalidInputError: "Check the form values — package ids look like com.whatsapp, and counts must be positive integers.",
  AppNotFoundError: "No app with that package id exists in the selected language/country. Double-check the id and locale.",
  DeveloperNotFoundError: "Try a numeric developer id or the exact developer name shown on the Play Store.",
  ReviewsNotFoundError: "Google returned no reviews page for this app/locale. Try another app or locale.",
  SuggestNotFoundError: "Suggestions are unavailable for this term. Try a shorter or more common term.",
  ListNotFoundError: "That chart/category combination does not exist for this locale. Try category APPLICATION or GAME.",
  ClusterNotFoundError: "The similar-apps cluster link was rejected. Try another app or locale.",
  DataParsingError: "The fetched page did not match the expected layout. Google may have changed it, or this locale returns a different page.",
  RateLimitError: "Google throttled the request. Wait a few seconds and retry.",
  TimeoutError: "The request timed out. Retry, or check your connection.",
  NetworkError: "The request could not reach the Play Store. Check your connection and retry.",
  HttpStatusError: "The Play Store answered with an error status. Retrying may help.",
};

// ── State + shell rendering ────────────────────────────────────────────────

const state = {
  active: METHODS[0].id,
  values: new Map(),
  lastData: undefined,
};

let requestToken = 0;

function renderTabs() {
  const tabs = document.getElementById("tabs");
  clear(tabs);
  for (const method of METHODS) {
    tabs.append(
      el(
        "button",
        {
          class: "tab",
          type: "button",
          role: "tab",
          "aria-selected": String(method.id === state.active),
          onclick: () => activate(method.id),
        },
        el("span", { class: "tab-icon", "aria-hidden": "true" }, method.icon),
        method.label,
      ),
    );
  }
}

function fieldControl(field, savedValue) {
  const current = savedValue !== undefined ? savedValue : field.value;
  let control;

  if (field.type === "select") {
    control = el("select", { name: field.name, id: `field-${field.name}` });
    for (const option of field.options) {
      const node = el("option", { value: option }, option);
      if (String(current ?? "") === option) node.selected = true;
      control.append(node);
    }
  } else {
    control = el("input", {
      name: field.name,
      id: `field-${field.name}`,
      type: field.type ?? "text",
      placeholder: field.placeholder,
      value: current === undefined ? "" : String(current),
      autocomplete: "off",
      spellcheck: false,
      inputmode: field.type === "number" ? "numeric" : undefined,
      min: field.min,
      max: field.max,
      step: field.step,
      required: field.required,
    });
  }

  return el(
    "div",
    { class: `field${field.wide ? " field-wide" : ""}` },
    el("label", { class: "field-label", for: `field-${field.name}` }, field.label),
    control,
    field.hint ? el("span", { class: "field-hint" }, field.hint) : null,
  );
}

function buildForm(method) {
  const saved = state.values.get(method.id) ?? {};
  const form = el("form", { class: "method-form", id: "method-form" });
  const grid = el("div", { class: "field-grid" });
  for (const field of method.fields) grid.append(fieldControl(field, saved[field.name]));
  form.append(grid);

  const label = method.submitLabel ?? "Run request";
  const submit = el("button", { class: "btn btn-primary", type: "submit" }, label);
  submit.dataset.idle = label;

  form.append(
    el(
      "div",
      { class: "form-actions" },
      submit,
      el("span", { class: "shortcut" }, el("span", { class: "kbd" }, "Ctrl"), el("span", { class: "kbd" }, "↵"), "to run"),
    ),
  );

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    run(method, form, submit);
  });
  form.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  return form;
}

function activate(id, options = {}) {
  const method = METHODS.find((candidate) => candidate.id === id) ?? METHODS[0];
  state.active = method.id;
  state.lastData = undefined;
  // Discard any in-flight request from the previous tab.
  requestToken += 1;

  if (options.updateHash !== false) {
    history.replaceState(null, "", `#${method.id}`);
  }

  document.getElementById("method-title").textContent = method.title;
  document.getElementById("method-description").textContent = method.description;
  document.title = `${method.label} · gplay-scraper UI`;

  renderTabs();

  const formHost = document.getElementById("form-host");
  clear(formHost);
  formHost.append(buildForm(method));

  const resultHost = document.getElementById("result-host");
  clear(resultHost);
  resultHost.append(
    el(
      "div",
      { class: "empty-state" },
      el("div", { class: "empty-icon" }, method.icon),
      el("h2", {}, "Ready when you are"),
      el("p", {}, `Fill in the ${method.label.toLowerCase()} options and run the request against the live Play Store.`),
      el(
        "div",
        { class: "empty-hints" },
        el("span", { class: "kbd" }, "Ctrl"),
        el("span", { class: "kbd" }, "↵"),
        el("span", {}, "runs the form"),
      ),
    ),
  );

  if (options.focus !== false) {
    const first = formHost.querySelector("input, select");
    if (first) first.focus({ preventScroll: true });
  }
}

function collect(method, form) {
  const values = {};
  for (const field of method.fields) {
    const element = form.elements.namedItem(field.name);
    if (!(element instanceof HTMLInputElement) && !(element instanceof HTMLSelectElement)) continue;
    const raw = element.value;
    if (raw === "") continue;
    values[field.name] = field.type === "number" ? Number(raw) : raw;
  }
  return values;
}

// ── Running requests ───────────────────────────────────────────────────────

async function run(method, form, submit) {
  const token = ++requestToken;
  const values = collect(method, form);
  state.values.set(method.id, values);

  for (const control of form.querySelectorAll("input, select, button")) control.disabled = true;
  submit.textContent = "Fetching…";

  showLoading(method);
  const started = performance.now();

  try {
    const response = await fetch(`${API}/${method.endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const payload = await response.json();
    const wallMs = performance.now() - started;

    if (token !== requestToken) return;

    if (!payload.ok) {
      showError(method, payload.error ?? { name: "Error", message: "Unknown error", retryable: false }, wallMs);
      return;
    }
    showResult(method, payload, wallMs);
  } catch (error) {
    if (token !== requestToken) return;
    showError(
      method,
      {
        name: "NetworkError",
        message: error instanceof Error ? error.message : String(error),
        retryable: true,
      },
      performance.now() - started,
    );
  } finally {
    if (token === requestToken) {
      for (const control of form.querySelectorAll("input, select, button")) control.disabled = false;
      submit.textContent = submit.dataset.idle ?? "Run request";
    }
  }
}

function showLoading(method) {
  const host = document.getElementById("result-host");
  clear(host);
  host.append(
    el(
      "div",
      { class: "loading" },
      el("div", { class: "spinner" }),
      el("div", {}, `Fetching ${method.label.toLowerCase()} from the Play Store…`),
      el("div", { class: "field-hint" }, "Requests are rate-limited by the shared client (650 ms minimum)."),
    ),
  );
}

function topbar(method, data, meta, wallMs) {
  const copy = el("button", { class: "btn btn-ghost", type: "button" }, "Copy JSON");
  copy.addEventListener("click", () => copyJson(copy));

  return el(
    "div",
    { class: "result-topbar" },
    el("span", { class: "status-pill status-ok" }, el("span", {}, "●"), "200 OK"),
    el(
      "div",
      { class: "topbar-meta" },
      el("span", {}, method.label),
      el("span", { class: "sep" }, "·"),
      el("span", {}, method.measure(data)),
      el("span", { class: "sep" }, "·"),
      el("span", {}, `server ${meta.ms ?? "?"} ms`),
      el("span", { class: "sep" }, "·"),
      el("span", {}, `round-trip ${(wallMs / 1000).toFixed(2)} s`),
    ),
    el("div", { class: "topbar-actions" }, copy),
  );
}

function showResult(method, payload, wallMs) {
  state.lastData = payload.data;
  const host = document.getElementById("result-host");
  clear(host);
  host.append(
    el(
      "div",
      { class: "result-view" },
      topbar(method, payload.data, payload.meta ?? {}, wallMs),
      method.render(payload.data),
      rawBox(payload.data),
    ),
  );
  scrollOnMobile(host);
}

function showError(method, error, wallMs) {
  state.lastData = { error };
  const host = document.getElementById("result-host");
  const copy = el("button", { class: "btn btn-ghost", type: "button" }, "Copy error");
  copy.addEventListener("click", () => copyJson(copy));

  const facts = [];
  if (has(error.status)) facts.push(`HTTP ${error.status}`);
  if (has(error.resource)) facts.push(`resource: ${error.resource}`);
  if (has(error.id)) facts.push(`id: ${error.id}`);
  if (error.retryable) facts.push("retryable");
  const hint = ERROR_HINTS[error.name];

  clear(host);
  host.append(
    el(
      "div",
      { class: "result-view" },
      el(
        "div",
        { class: "result-topbar" },
        el("span", { class: "status-pill status-error" }, el("span", {}, "●"), "Request failed"),
        el(
          "div",
          { class: "topbar-meta" },
          el("span", {}, method.label),
          el("span", { class: "sep" }, "·"),
          el("span", {}, `round-trip ${(wallMs / 1000).toFixed(2)} s`),
        ),
        el("div", { class: "topbar-actions" }, copy),
      ),
      el(
        "div",
        { class: "error-card" },
        el("h3", {}, `⚠ ${error.name ?? "Error"}`),
        el("p", {}, error.message ?? "Unknown error"),
        facts.length > 0 ? el("div", { class: "error-facts" }, facts.map((fact) => el("span", { class: "badge" }, fact))) : null,
        hint ? el("div", { class: "error-hint" }, hint) : null,
      ),
      rawBox({ error }, "Error details"),
    ),
  );
  scrollOnMobile(host);
}

function scrollOnMobile(host) {
  if (window.matchMedia("(max-width: 980px)").matches) {
    host.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

async function copyJson(button) {
  if (state.lastData === undefined) return;
  const json = JSON.stringify(state.lastData, null, 2);
  try {
    await navigator.clipboard.writeText(json);
    flashButton(button, "Copied!");
  } catch {
    const area = el("textarea", {}, json);
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    flashButton(button, ok ? "Copied!" : "Copy failed");
  }
}

function flashButton(button, message) {
  if (!button.dataset.label) button.dataset.label = button.textContent;
  button.textContent = message;
  window.setTimeout(() => {
    button.textContent = button.dataset.label;
  }, 1500);
}

// ── Cross-method shortcuts ─────────────────────────────────────────────────

function inspectApp(appId) {
  activate("app");
  const form = document.getElementById("method-form");
  const input = form.elements.namedItem("appId");
  if (input instanceof HTMLInputElement) input.value = appId;
  form.requestSubmit();
}

function searchTerm(term) {
  activate("search");
  const form = document.getElementById("method-form");
  const input = form.elements.namedItem("query");
  if (input instanceof HTMLInputElement) input.value = term;
  form.requestSubmit();
}

// ── Health + boot ──────────────────────────────────────────────────────────

async function loadHealth() {
  const health = document.getElementById("health");
  const healthText = document.getElementById("health-text");
  const versionBadge = document.getElementById("version-badge");
  try {
    const response = await fetch(`${API}/health`);
    const payload = await response.json();
    if (!payload.ok) throw new Error("health check failed");
    versionBadge.textContent = `v${payload.data.version}`;
    health.className = "health health-ok";
    healthText.textContent = `${payload.data.runtime} · ${payload.data.methods.length} methods`;
  } catch {
    health.className = "health health-error";
    healthText.textContent = "server offline";
  }
}

function boot() {
  const fromHash = location.hash.slice(1);
  const initial = METHODS.some((method) => method.id === fromHash) ? fromHash : METHODS[0].id;
  activate(initial, { updateHash: false, focus: false });
  loadHealth();

  window.addEventListener("hashchange", () => {
    const id = location.hash.slice(1);
    if (id !== state.active) activate(id, { updateHash: false });
  });
}

boot();
