/**
 * Shared type definitions for appspy.
 *
 * These describe the *normalized* shape we present to users, independent of
 * however the AI scraper happens to label its raw fields on a given run.
 */

/** Which storefront a URL points at. */
export type StoreType = "apple" | "google";

/** A single user review pulled from a listing page. */
export interface AppReview {
  /** Display name of the reviewer, if available. */
  author: string | null;
  /** Star rating the reviewer gave, 1–5, if available. */
  rating: number | null;
  /** The body text of the review. */
  text: string | null;
  /** When the review was posted, as printed on the page (free-form string). */
  date: string | null;
}

/**
 * Normalized app listing data. Every field is nullable because the AI scraper
 * may not always surface every attribute for every app/region.
 */
export interface AppData {
  /** App / product name. */
  name: string | null;
  /** Developer or publisher name. */
  developer: string | null;
  /** Average star rating (e.g. 4.6). */
  rating: number | null;
  /** Total number of ratings / reviews. */
  ratingsCount: number | null;
  /** Price string as shown (e.g. "Free", "$4.99"). */
  price: string | null;
  /** Primary category (e.g. "Productivity"). */
  category: string | null;
  /** Last-updated date as printed on the page. */
  lastUpdated: string | null;
  /** Current published version string. */
  version: string | null;
  /** Full app description / long copy. */
  description: string | null;
  /** Most recent user reviews. */
  reviews: AppReview[];

  // --- metadata added by appspy itself (not from the scraper) ---
  /** The canonical URL we scraped. */
  url: string;
  /** Detected storefront. */
  store: StoreType;
  /** ISO timestamp of when we fetched this. */
  fetchedAt: string;
}

/** Options that flow down from global CLI flags into the scrape pipeline. */
export interface ScrapeOptions {
  /** Skip the local scraperId cache and create a fresh scraper. */
  noCache?: boolean;
  /** Print verbose diagnostics (request/response details, timings). */
  verbose?: boolean;
}

/** The envelope returned by the MrScraper "rerun" endpoint. */
export interface RerunResponse {
  message?: string;
  data?: {
    status?: string;
    tokenUsage?: number;
    /** The actual extracted fields live here. */
    data?: Record<string, unknown>;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}
