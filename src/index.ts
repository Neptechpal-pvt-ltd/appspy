#!/usr/bin/env node
/**
 * appspy — App Store & Play Store intelligence CLI.
 *
 * Entry point: wires up commander, defines the inspect/compare/reviews/cache
 * commands, and centralizes top-level error handling & exit codes.
 */

import { Command } from "commander";
import pc from "picocolors";

import { inspectCommand } from "./commands/inspect";
import { compareCommand } from "./commands/compare";
import { reviewsCommand } from "./commands/reviews";
import { addCommonOptions, reportError } from "./commands/shared";
import { cacheFilePath, clearCache, getCachedScraperId } from "./cache";

/** Keep in sync with package.json. */
const VERSION = "1.0.0";

function buildProgram(): Command {
  const program = new Command();

  program
    .name("appspy")
    .description(
      "Scrape, compare, and export App Store & Google Play listings via the MrScraper AI Scraper API.",
    )
    .version(VERSION, "-V, --version", "print the appspy version")
    .showHelpAfterError(pc.dim("(run `appspy --help` for usage)"))
    .addHelpText(
      "after",
      [
        "",
        "Examples:",
        "  $ appspy inspect https://apps.apple.com/us/app/notion/id1232780281",
        "  $ appspy compare <appleUrl> <googleUrl> --csv out.csv",
        "  $ appspy reviews <url> --limit 10 --json",
        "",
        "Configure your token in a .env file (see .env.example).",
      ].join("\n"),
    );

  // appspy inspect <url>
  addCommonOptions(
    program
      .command("inspect")
      .description("scrape a single app listing and print a formatted summary")
      .argument("<url>", "App Store or Google Play listing URL"),
  ).action((url: string, opts: Record<string, unknown>) => inspectCommand(url, opts));

  // appspy compare <url1> <url2> [...urls]
  addCommonOptions(
    program
      .command("compare")
      .description("scrape multiple apps and print a side-by-side comparison table")
      .argument("<urls...>", "two or more listing URLs to compare"),
  ).action((urls: string[], opts: Record<string, unknown>) => compareCommand(urls, opts));

  // appspy reviews <url> [--limit N]
  addCommonOptions(
    program
      .command("reviews")
      .description("pull just the most recent user reviews for an app")
      .argument("<url>", "App Store or Google Play listing URL")
      .option("-l, --limit <n>", "maximum number of reviews to show", "5"),
  ).action((url: string, opts: Record<string, unknown>) => reviewsCommand(url, opts));

  // appspy cache [--clear]
  program
    .command("cache")
    .description("inspect or clear the local scraperId cache")
    .option("--clear", "delete the cached scraperIds")
    .action((opts: Record<string, unknown>) => {
      if (opts.clear) {
        const removed = clearCache();
        process.stdout.write(
          removed
            ? `${pc.green("✔")} Cleared cache → ${pc.cyan(cacheFilePath())}\n`
            : `${pc.dim("Nothing to clear — no cache file found.")}\n`,
        );
        return;
      }
      process.stdout.write(`Cache file: ${pc.cyan(cacheFilePath())}\n`);
      process.stdout.write(
        `  apple:  ${getCachedScraperId("apple") ?? pc.dim("(none)")}\n` +
          `  google: ${getCachedScraperId("google") ?? pc.dim("(none)")}\n`,
      );
    });

  return program;
}

/** True if --verbose/-v appears anywhere in argv (for top-level error detail). */
function argvWantsVerbose(): boolean {
  return process.argv.includes("--verbose") || process.argv.includes("-v");
}

async function main(): Promise<void> {
  const program = buildProgram();
  await program.parseAsync(process.argv);
}

main().catch((err) => {
  process.exitCode = reportError(err, argvWantsVerbose());
});
