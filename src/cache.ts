/**
 * Local scraperId cache.
 *
 * Creating a scraper (step 1 of the MrScraper flow) costs time and tokens, and
 * the resulting scraperId is reusable. We persist one scraperId per store type
 * under ~/.appspy/scrapers.json so repeat runs skip straight to the "rerun"
 * step.
 *
 * Override the directory with APPSPY_CACHE_DIR (handy for tests / CI).
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { StoreType } from "./types";

/** Shape of the on-disk cache file. */
interface CacheFile {
  /** Map of store type -> scraperId. */
  scrapers: Partial<Record<StoreType, string>>;
}

/** Resolve the cache directory (respecting APPSPY_CACHE_DIR). */
export function cacheDir(): string {
  return process.env.APPSPY_CACHE_DIR?.trim() || path.join(os.homedir(), ".appspy");
}

/** Absolute path to the cache file. */
export function cacheFilePath(): string {
  return path.join(cacheDir(), "scrapers.json");
}

/** Read the cache file, returning an empty cache if missing/corrupt. */
function readCache(): CacheFile {
  try {
    const raw = fs.readFileSync(cacheFilePath(), "utf8");
    const parsed = JSON.parse(raw) as CacheFile;
    if (parsed && typeof parsed === "object" && parsed.scrapers) {
      return parsed;
    }
  } catch {
    // Missing or unreadable cache is fine — we just start fresh.
  }
  return { scrapers: {} };
}

/** Persist the cache file, creating the directory if needed. */
function writeCache(cache: CacheFile): void {
  const dir = cacheDir();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(cacheFilePath(), JSON.stringify(cache, null, 2) + "\n", "utf8");
}

/** Look up a cached scraperId for a store, or undefined if none. */
export function getCachedScraperId(store: StoreType): string | undefined {
  return readCache().scrapers[store];
}

/** Save (or overwrite) the scraperId for a store. */
export function setCachedScraperId(store: StoreType, scraperId: string): void {
  const cache = readCache();
  cache.scrapers[store] = scraperId;
  writeCache(cache);
}

/** Remove the entire cache file. Returns true if a file was deleted. */
export function clearCache(): boolean {
  try {
    fs.unlinkSync(cacheFilePath());
    return true;
  } catch {
    return false;
  }
}
