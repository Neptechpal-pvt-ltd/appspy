/**
 * `appspy compare <url1> <url2> [...urls]` — scrape several apps and print a
 * side-by-side comparison table.
 */

import pc from "picocolors";

import { scrapeApp } from "../api";
import { getApiToken } from "../config";
import { detectStore } from "../store";
import { createLogger, Spinner } from "../ui";
import {
  appsToCsv,
  printComparison,
  printJson,
  writeCsvFile,
} from "../output";
import { noteCsvWritten, readCommon, type CommonOptions } from "./shared";
import type { AppData } from "../types";

export async function compareCommand(
  urls: string[],
  rawOpts: Record<string, unknown>,
): Promise<void> {
  const opts: CommonOptions = readCommon(rawOpts);
  const log = createLogger(opts.verbose ?? false);

  if (urls.length < 2) {
    throw new Error("compare needs at least two URLs. Try: appspy compare <url1> <url2>");
  }

  getApiToken(); // fail fast with a clean setup message if the token is missing

  // Validate every URL up front so we fail fast on a bad store.
  const targets = urls.map((url) => ({ url, store: detectStore(url) }));

  const spinner = new Spinner().start(`Scraping ${targets.length} apps in parallel…`);
  let done = 0;

  // Scrape concurrently — each can take 30–120s, so serial would be painful.
  const settled = await Promise.allSettled(
    targets.map(({ url, store }) =>
      scrapeApp(url, store, { noCache: !opts.cache, verbose: opts.verbose }, log).then((app) => {
        done += 1;
        spinner.update(`Scraped ${done}/${targets.length}…`);
        return app;
      }),
    ),
  );

  const apps: AppData[] = [];
  const failures: string[] = [];
  settled.forEach((result, i) => {
    if (result.status === "fulfilled") apps.push(result.value);
    else failures.push(`${targets[i].url} — ${describeReason(result.reason)}`);
  });

  if (apps.length === 0) {
    spinner.fail("All scrapes failed");
    throw new Error(
      "Could not scrape any of the provided URLs:\n  " + failures.join("\n  "),
    );
  }

  spinner.succeed(`Scraped ${apps.length}/${targets.length} apps`);

  if (failures.length > 0) {
    process.stderr.write(
      pc.yellow(`\n⚠ ${failures.length} app(s) failed:\n  `) + failures.join("\n  ") + "\n",
    );
  }

  if (opts.json) {
    printJson(apps);
  } else {
    printComparison(apps);
  }

  if (opts.csv) {
    writeCsvFile(opts.csv, appsToCsv(apps));
    noteCsvWritten(opts.csv);
  }
}

/** Short, friendly description of a rejection reason. */
function describeReason(reason: unknown): string {
  if (reason instanceof Error) return reason.message;
  return String(reason);
}
