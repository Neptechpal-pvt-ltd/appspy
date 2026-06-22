/**
 * MrScraper AI Scraper API client.
 *
 * Implements the documented two-step flow:
 *   1. POST /api/v1/scrapers-ai          → create & run a scraper, get scraperId
 *   2. POST /api/v1/scrapers-ai-rerun    → re-run it and receive extracted data
 *
 * scraperIds are cached per store so repeat runs skip step 1. HTTP errors are
 * surfaced as friendly messages, and 5xx/network failures are retried with
 * exponential backoff.
 */

import { API_BASE_URL, ENDPOINTS, getApiToken } from "./config";
import {
  getCachedScraperId,
  setCachedScraperId,
  clearCache,
} from "./cache";
import { EXTRACTION_MESSAGE, normalizeAppData } from "./extract";
import type { Logger } from "./ui";
import { Spinner } from "./ui";
import type { AppData, RerunResponse, ScrapeOptions, StoreType } from "./types";

/** How many times to retry transient (5xx / network) failures. */
const MAX_TRANSIENT_RETRIES = 3;

/**
 * A freshly created scraper isn't always ready on the first rerun — the AI
 * extraction runs asynchronously, so the first call may come back with
 * status "Failed"/processing and empty results. We re-call rerun until it
 * reports "Finished" (each poll is cheap: token usage is ~0 until it completes).
 */
const MAX_RERUN_POLLS = 12;
const RERUN_POLL_INTERVAL_MS = 3000;

/** A structured API error carrying the HTTP status and a friendly message. */
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Translate an HTTP status into an actionable, human-readable message. */
function friendlyStatusMessage(status: number, body: unknown): string {
  const detail = extractServerMessage(body);
  const suffix = detail ? ` — ${detail}` : "";
  switch (status) {
    case 401:
      return "Authentication failed (401): your MRSCRAPER_API_TOKEN is missing or invalid.";
    case 403:
      return `Access forbidden (403): your token may lack permission or you've hit a plan limit${suffix}.`;
    case 404:
      return `Not found (404): the scraper or endpoint could not be located${suffix}.`;
    case 422:
      return `Validation error (422): the request was rejected${suffix}.`;
    case 429:
      return `Rate limited (429): too many requests, please slow down${suffix}.`;
    default:
      if (status >= 500) return `MrScraper server error (${status})${suffix}.`;
      return `Request failed (${status})${suffix}.`;
  }
}

/** Try to dig a useful message out of an error response body. */
function extractServerMessage(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const obj = body as Record<string, unknown>;
  const candidate = obj.message ?? obj.error ?? obj.detail ?? obj.errors;
  if (typeof candidate === "string") return candidate;
  if (candidate) {
    try {
      return JSON.stringify(candidate);
    } catch {
      return null;
    }
  }
  return null;
}

/** Sleep helper for backoff. */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Perform a POST request to the API with auth headers, JSON body, friendly
 * error mapping, and retry-with-backoff on 5xx / network errors.
 */
async function apiPost<T>(
  endpoint: string,
  body: Record<string, unknown>,
  log: Logger,
): Promise<T> {
  const token = getApiToken();
  const url = `${API_BASE_URL}${endpoint}`;

  let lastError: unknown;
  for (let attempt = 0; attempt <= MAX_TRANSIENT_RETRIES; attempt++) {
    if (attempt > 0) {
      const backoff = Math.min(1000 * 2 ** (attempt - 1), 8000);
      log.debug(`retry ${attempt}/${MAX_TRANSIENT_RETRIES} after ${backoff}ms`);
      await sleep(backoff);
    }

    let res: Response;
    try {
      log.debug(`POST ${endpoint}`, JSON.stringify(body).slice(0, 200));
      res = await fetch(url, {
        method: "POST",
        headers: {
          "x-api-token": token,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(body),
      });
    } catch (err) {
      // Network-level failure — retry.
      lastError = new ApiError(
        `Network error contacting MrScraper: ${(err as Error).message}`,
      );
      log.debug("network error", (err as Error).message);
      continue;
    }

    const raw = await res.text();
    const parsed = safeJsonParse(raw);
    log.debug(`← ${res.status} (${raw.length} bytes)`);

    if (res.ok) {
      return parsed as T;
    }

    const apiError = new ApiError(
      friendlyStatusMessage(res.status, parsed),
      res.status,
      parsed,
    );

    // Retry only on transient server errors; fail fast on 4xx.
    if (res.status >= 500 && attempt < MAX_TRANSIENT_RETRIES) {
      lastError = apiError;
      continue;
    }
    throw apiError;
  }

  throw lastError instanceof Error
    ? lastError
    : new ApiError("Request failed after multiple retries.");
}

/** Parse JSON, returning the raw string if it isn't valid JSON. */
function safeJsonParse(raw: string): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

/** Pull a scraperId out of a create-response, wherever the API placed it. */
function extractScraperId(response: unknown): string | undefined {
  if (!response || typeof response !== "object") return undefined;
  const obj = response as Record<string, any>;
  const candidate =
    obj.scraperId ??
    obj.id ??
    obj.data?.scraperId ??
    obj.data?.id ??
    obj.scraper?.id;
  return candidate != null ? String(candidate) : undefined;
}

/**
 * Step 1: create & run a scraper for the given URL. Returns the scraperId.
 * The create call only *provisions* the scraper — results come from rerun.
 */
async function createScraper(url: string, log: Logger): Promise<string> {
  const response = await apiPost<unknown>(
    ENDPOINTS.create,
    { url, agent: "general", message: EXTRACTION_MESSAGE },
    log,
  );
  const scraperId = extractScraperId(response);
  if (!scraperId) {
    throw new ApiError(
      "Scraper was created but no scraperId was returned by the API.",
      undefined,
      response,
    );
  }
  log.debug("created scraperId", scraperId);
  return scraperId;
}

/** A single rerun call. */
async function rerunOnce(
  scraperId: string,
  url: string,
  log: Logger,
): Promise<RerunResponse> {
  return apiPost<RerunResponse>(ENDPOINTS.rerun, { scraperId, url, maxRetry: 3 }, log);
}

/**
 * Distinguish a finished extraction payload (our clean fields) from the raw run
 * object the API returns while still processing (which carries an `html` blob).
 */
function isExtractionPayload(data: unknown): data is Record<string, unknown> {
  if (!data || typeof data !== "object") return false;
  const obj = data as Record<string, unknown>;
  if ("html" in obj) return false; // raw run state, not the finished result
  return (
    "name" in obj || "reviews" in obj || "developer" in obj || "description" in obj
  );
}

/**
 * Step 2: rerun an existing scraper, polling until the AI extraction reports
 * "Finished", and return the extracted fields (response.data.data).
 */
async function fetchExtraction(
  scraperId: string,
  url: string,
  log: Logger,
  spinner?: Spinner,
): Promise<Record<string, unknown>> {
  let last: RerunResponse | undefined;

  for (let attempt = 1; attempt <= MAX_RERUN_POLLS; attempt++) {
    if (attempt > 1) {
      spinner?.update(`Waiting for extraction to finish… (poll ${attempt}/${MAX_RERUN_POLLS})`);
      await sleep(RERUN_POLL_INTERVAL_MS);
    }

    last = await rerunOnce(scraperId, url, log);
    const status = last?.data?.status;
    const data = last?.data?.data;
    log.debug(`rerun poll ${attempt}: status=${String(status)}`);

    if (status === "Finished" && isExtractionPayload(data)) {
      return data;
    }
  }

  const status = last?.data?.status;
  const err = last?.data?.error;
  throw new ApiError(
    `Scrape did not finish after ${MAX_RERUN_POLLS} attempts` +
      `${status ? ` (last status: ${String(status)})` : ""}` +
      `${err ? `: ${String(err)}` : ""}.`,
    undefined,
    last,
  );
}

/**
 * Full pipeline for one app URL: resolve a scraperId (from cache or by
 * creating one), rerun to fetch data, and normalize it into {@link AppData}.
 *
 * If a cached scraperId has gone stale (404 on rerun), we transparently drop
 * the cache and recreate it once.
 */
export async function scrapeApp(
  url: string,
  store: StoreType,
  options: ScrapeOptions,
  log: Logger,
  spinner?: Spinner,
): Promise<AppData> {
  const useCache = !options.noCache;
  let scraperId = useCache ? getCachedScraperId(store) : undefined;

  if (scraperId) {
    log.debug(`using cached scraperId for ${store}:`, scraperId);
  } else {
    spinner?.update(`Creating ${store} scraper (first run can take a moment)…`);
    scraperId = await createScraper(url, log);
    setCachedScraperId(store, scraperId);
  }

  spinner?.update(`Scraping ${url} … (this can take 30–120s)`);

  let raw: Record<string, unknown>;
  try {
    raw = await fetchExtraction(scraperId, url, log, spinner);
  } catch (err) {
    // A stale cached scraperId → recreate once and retry.
    if (err instanceof ApiError && err.status === 404 && useCache) {
      log.debug("cached scraperId stale; recreating");
      clearCache();
      spinner?.update("Cached scraper expired — recreating…");
      scraperId = await createScraper(url, log);
      setCachedScraperId(store, scraperId);
      raw = await fetchExtraction(scraperId, url, log, spinner);
    } else {
      throw err;
    }
  }

  return normalizeAppData(raw, url, store);
}
