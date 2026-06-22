/**
 * Extraction prompt + normalization.
 *
 * `EXTRACTION_MESSAGE` is the natural-language instruction we hand the AI
 * scraper. `normalizeAppData` then maps whatever JSON the scraper returns into
 * our strict {@link AppData} shape — defensively, because field names and value
 * formats vary between runs, stores, and regions.
 */

import type { AppData, AppReview, StoreType } from "./types";

/**
 * The natural-language extraction instruction sent in the `message` field.
 *
 * The MrScraper AI agent requires a concrete JSON *example* in the prompt to
 * lock in the output schema — a fields-only description makes the run fail with
 * "No JSON example found in thread values". So we describe the fields AND give
 * an example object; the agent then returns matching keys at response.data.data.
 *
 * NOTE: the prompt is fixed when a scraper is created (rerun does not resend
 * it). Changing this message requires creating a fresh scraper — clear the
 * cache (`appspy cache --clear`) after editing it.
 */
export const EXTRACTION_MESSAGE = [
  "Extract structured data from this mobile app store listing page.",
  "Return ONLY a single JSON object matching this example shape exactly.",
  "Use null for any field that is unavailable, and include up to the 5 most",
  "recent user reviews.",
  "",
  JSON.stringify(
    {
      name: "Example App",
      developer: "Example Developer, Inc.",
      rating: 4.6,
      ratingsCount: 12000,
      price: "Free",
      category: "Productivity",
      lastUpdated: "Jun 10, 2026",
      version: "1.2.3",
      description: "The full app description text...",
      reviews: [
        { author: "Jane D.", rating: 5, text: "Love this app!", date: "Jun 1, 2026" },
      ],
    },
    null,
    2,
  ),
].join("\n");

/** Lower-cases and strips non-alphanumerics so key matching is forgiving. */
function canon(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Build a lookup of canonicalized-key -> value for a raw object, so we can
 * match "ratingsCount", "ratings_count", "Ratings Count", etc. uniformly.
 */
function indexKeys(obj: Record<string, unknown>): Map<string, unknown> {
  const map = new Map<string, unknown>();
  for (const [k, v] of Object.entries(obj)) {
    map.set(canon(k), v);
  }
  return map;
}

/** First non-empty value among candidate keys, or undefined. */
function pick(index: Map<string, unknown>, candidates: string[]): unknown {
  for (const c of candidates) {
    const v = index.get(canon(c));
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return undefined;
}

/** Coerce a value to a trimmed string, or null. */
function asString(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v === "string") return v.trim() || null;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return null;
}

/**
 * Parse a number from messy inputs: "4.6", "4.6 out of 5", "1,234",
 * "1.2M", "3.4K reviews", etc. Returns null if nothing numeric is found.
 */
function asNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v !== "string") return null;

  const s = v.trim();
  // Capture a leading number plus an optional K/M/B suffix.
  const match = s.match(/([\d.,]+)\s*([kmb])?/i);
  if (!match) return null;

  const numeric = parseFloat(match[1].replace(/,/g, ""));
  if (!Number.isFinite(numeric)) return null;

  const suffix = match[2]?.toLowerCase();
  const multiplier = suffix === "k" ? 1e3 : suffix === "m" ? 1e6 : suffix === "b" ? 1e9 : 1;
  return numeric * multiplier;
}

/** Normalize a single raw review object. */
function normalizeReview(raw: unknown): AppReview | null {
  if (!raw || typeof raw !== "object") {
    // Some scrapers return reviews as plain strings.
    const text = asString(raw);
    return text ? { author: null, rating: null, text, date: null } : null;
  }
  const idx = indexKeys(raw as Record<string, unknown>);
  return {
    author: asString(pick(idx, ["author", "name", "user", "username", "reviewer"])),
    rating: asNumber(pick(idx, ["rating", "stars", "score"])),
    text: asString(pick(idx, ["text", "review", "body", "content", "comment"])),
    date: asString(pick(idx, ["date", "datetime", "time", "posted", "updated"])),
  };
}

/** Pull and normalize the reviews array from raw scraper output. */
function normalizeReviews(index: Map<string, unknown>): AppReview[] {
  const raw = pick(index, ["reviews", "recentReviews", "userReviews", "comments"]);
  if (!Array.isArray(raw)) return [];
  return raw
    .map(normalizeReview)
    .filter((r): r is AppReview => r !== null && (r.text !== null || r.author !== null));
}

/**
 * Map the raw scraper payload (`response.data.data`) into our normalized
 * {@link AppData}. Unknown/missing fields become null rather than throwing.
 */
export function normalizeAppData(
  raw: Record<string, unknown>,
  url: string,
  store: StoreType,
): AppData {
  const idx = indexKeys(raw);

  return {
    name: asString(pick(idx, ["name", "appName", "title", "appTitle"])),
    developer: asString(pick(idx, ["developer", "publisher", "developerName", "seller", "author"])),
    rating: asNumber(pick(idx, ["rating", "averageRating", "avgRating", "stars", "starRating"])),
    ratingsCount: asNumber(
      pick(idx, ["ratingsCount", "reviewsCount", "numberOfRatings", "totalRatings", "ratings", "reviewCount", "totalReviews"]),
    ),
    price: asString(pick(idx, ["price", "cost"])),
    category: asString(pick(idx, ["category", "genre", "primaryCategory"])),
    lastUpdated: asString(pick(idx, ["lastUpdated", "updated", "updatedOn", "lastUpdate", "releaseDate"])),
    version: asString(pick(idx, ["version", "currentVersion", "appVersion"])),
    description: asString(pick(idx, ["description", "appDescription", "about", "summary"])),
    reviews: normalizeReviews(idx),
    url,
    store,
    fetchedAt: new Date().toISOString(),
  };
}
