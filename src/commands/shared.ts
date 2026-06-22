/**
 * Shared plumbing for CLI commands: common option typing, option attachment,
 * and centralized error handling with sensible exit codes.
 */

import { Command } from "commander";
import pc from "picocolors";

import { MissingTokenError, tokenSetupMessage } from "../config";
import { UnknownStoreError } from "../store";
import { ApiError } from "../api";

/** Options shared by every command (mirrors the global flags). */
export interface CommonOptions {
  json?: boolean;
  csv?: string;
  /** commander stores --no-cache as `cache: false`. */
  cache?: boolean;
  verbose?: boolean;
}

/** Exit codes used across the CLI. */
export const EXIT = {
  OK: 0,
  RUNTIME: 1,
  CONFIG: 2,
} as const;

/** Attach the shared global flags to a command. */
export function addCommonOptions(cmd: Command): Command {
  return cmd
    .option("--json", "output raw JSON instead of formatted text")
    .option("--csv <path>", "write results to a CSV file at <path>")
    .option("--no-cache", "ignore the local scraperId cache and create a fresh scraper")
    .option("-v, --verbose", "print verbose diagnostics to stderr");
}

/** Normalize commander's option bag into {@link CommonOptions}. */
export function readCommon(opts: Record<string, unknown>): CommonOptions {
  return {
    json: Boolean(opts.json),
    csv: typeof opts.csv === "string" ? opts.csv : undefined,
    cache: opts.cache !== false,
    verbose: Boolean(opts.verbose),
  };
}

/**
 * Print a friendly error to stderr and return the appropriate exit code.
 * Keeps stack traces hidden unless --verbose is set.
 */
export function reportError(err: unknown, verbose = false): number {
  if (err instanceof MissingTokenError) {
    process.stderr.write("\n" + tokenSetupMessage() + "\n\n");
    return EXIT.CONFIG;
  }
  if (err instanceof UnknownStoreError) {
    process.stderr.write(`\n${pc.red("✖")} ${err.message}\n\n`);
    return EXIT.CONFIG;
  }
  if (err instanceof ApiError) {
    process.stderr.write(`\n${pc.red("✖")} ${err.message}\n`);
    if (verbose && err.details) {
      process.stderr.write(pc.dim(`  details: ${JSON.stringify(err.details)}\n`));
    }
    process.stderr.write("\n");
    return EXIT.RUNTIME;
  }

  const message = err instanceof Error ? err.message : String(err);
  process.stderr.write(`\n${pc.red("✖")} ${message}\n`);
  if (verbose && err instanceof Error && err.stack) {
    process.stderr.write(pc.dim(err.stack + "\n"));
  }
  process.stderr.write("\n");
  return EXIT.RUNTIME;
}

/** Note (to stderr) that a CSV file was written. */
export function noteCsvWritten(path: string): void {
  process.stderr.write(`${pc.green("✔")} Wrote CSV → ${pc.cyan(path)}\n`);
}
