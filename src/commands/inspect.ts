/**
 * `appspy inspect <url>` — scrape a single app listing and print a summary.
 */

import { scrapeApp } from "../api";
import { getApiToken } from "../config";
import { detectStore, storeLabel } from "../store";
import { createLogger, Spinner } from "../ui";
import {
  appsToCsv,
  printJson,
  printSummary,
  writeCsvFile,
} from "../output";
import { noteCsvWritten, readCommon, type CommonOptions } from "./shared";

export async function inspectCommand(
  url: string,
  rawOpts: Record<string, unknown>,
): Promise<void> {
  const opts: CommonOptions = readCommon(rawOpts);
  const log = createLogger(opts.verbose ?? false);
  getApiToken(); // fail fast with a clean setup message if the token is missing
  const store = detectStore(url);

  const spinner = new Spinner().start(`Inspecting ${storeLabel(store)} listing…`);
  let app;
  try {
    app = await scrapeApp(url, store, { noCache: !opts.cache, verbose: opts.verbose }, log, spinner);
    spinner.succeed(`Fetched ${app.name ?? url}`);
  } catch (err) {
    spinner.fail("Scrape failed");
    throw err;
  }

  if (opts.json) {
    printJson(app);
  } else {
    printSummary(app);
  }

  if (opts.csv) {
    writeCsvFile(opts.csv, appsToCsv([app]));
    noteCsvWritten(opts.csv);
  }
}
