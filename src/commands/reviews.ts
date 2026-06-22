/**
 * `appspy reviews <url> [--limit N]` — pull just the recent reviews for an app.
 */

import { scrapeApp } from "../api";
import { getApiToken } from "../config";
import { detectStore, storeLabel } from "../store";
import { createLogger, Spinner } from "../ui";
import { printJson, printReviews, reviewsToCsv, writeCsvFile } from "../output";
import { noteCsvWritten, readCommon, type CommonOptions } from "./shared";

interface ReviewsOptions extends CommonOptions {
  limit?: string | number;
}

export async function reviewsCommand(
  url: string,
  rawOpts: Record<string, unknown>,
): Promise<void> {
  const opts: ReviewsOptions = { ...readCommon(rawOpts), limit: rawOpts.limit as string | undefined };
  const log = createLogger(opts.verbose ?? false);
  getApiToken(); // fail fast with a clean setup message if the token is missing
  const store = detectStore(url);

  const limit = parseLimit(opts.limit);

  const spinner = new Spinner().start(`Fetching reviews from ${storeLabel(store)}…`);
  let app;
  try {
    app = await scrapeApp(url, store, { noCache: !opts.cache, verbose: opts.verbose }, log, spinner);
    spinner.succeed(`Fetched ${app.reviews.length} review(s) for ${app.name ?? url}`);
  } catch (err) {
    spinner.fail("Scrape failed");
    throw err;
  }

  if (opts.json) {
    // For reviews --json, emit just the reviews slice for convenience.
    printJson({ ...app, reviews: app.reviews.slice(0, limit) });
  } else {
    printReviews(app, limit);
  }

  if (opts.csv) {
    const sliced = { ...app, reviews: app.reviews.slice(0, limit) };
    writeCsvFile(opts.csv, reviewsToCsv([sliced]));
    noteCsvWritten(opts.csv);
  }
}

/** Parse and validate the --limit flag (defaults to 5). */
function parseLimit(value: string | number | undefined): number {
  if (value === undefined) return 5;
  const n = typeof value === "number" ? value : parseInt(value, 10);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`Invalid --limit value: ${value}. Expected a positive integer.`);
  }
  return n;
}
