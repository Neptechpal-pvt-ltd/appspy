/**
 * Store-type detection and per-store presentation helpers.
 *
 * appspy auto-detects whether a URL points at Apple's App Store or Google
 * Play, and adjusts labels (e.g. "Ratings" vs "Reviews") accordingly.
 */

import type { StoreType } from "./types";

/** Thrown when a URL doesn't look like a supported storefront. */
export class UnknownStoreError extends Error {
  constructor(url: string) {
    super(
      `Could not detect a supported app store from URL: ${url}\n` +
        "Expected an apps.apple.com or play.google.com link.",
    );
    this.name = "UnknownStoreError";
  }
}

/**
 * Detect the storefront from a URL's hostname.
 * Throws {@link UnknownStoreError} for unsupported hosts.
 */
export function detectStore(url: string): StoreType {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    throw new UnknownStoreError(url);
  }

  if (host.endsWith("apps.apple.com") || host.endsWith("itunes.apple.com")) {
    return "apple";
  }
  if (host.endsWith("play.google.com")) {
    return "google";
  }
  throw new UnknownStoreError(url);
}

/** Human-readable storefront name for headings/output. */
export function storeLabel(store: StoreType): string {
  return store === "apple" ? "App Store" : "Google Play";
}

/** Short tag used in cache keys and compact output. */
export function storeTag(store: StoreType): string {
  return store === "apple" ? "apple" : "google";
}

/**
 * Per-store field labels. Apple says "Ratings", Google says "Reviews", etc.
 * Keeps the rest of the app store-agnostic.
 */
export function fieldLabels(store: StoreType): {
  ratingsCount: string;
  developer: string;
} {
  if (store === "apple") {
    return { ratingsCount: "Ratings", developer: "Developer" };
  }
  return { ratingsCount: "Reviews", developer: "Developer" };
}
