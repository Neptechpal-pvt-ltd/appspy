/**
 * Configuration & environment loading.
 *
 * The MrScraper API token is read *only* from the environment
 * (process.env.MRSCRAPER_API_TOKEN) — it is never hardcoded anywhere in this
 * project. `dotenv` loads it from a local .env file for convenience.
 */

import { config as loadDotenv } from "dotenv";
import pc from "picocolors";

// Populate process.env from a local .env file (no-op if the file is absent).
loadDotenv();

/** Base URL for the MrScraper AI Scraper API. */
export const API_BASE_URL = "https://api.app.mrscraper.com";

/** Endpoints (relative to API_BASE_URL). */
export const ENDPOINTS = {
  /** Create & run a scraper for the first time. */
  create: "/api/v1/scrapers-ai",
  /** Re-run an existing scraper to fetch fresh results. */
  rerun: "/api/v1/scrapers-ai-rerun",
} as const;

/**
 * Thrown when the API token is missing. Carries a friendly, actionable message
 * so the CLI can print setup guidance instead of a stack trace.
 */
export class MissingTokenError extends Error {
  constructor() {
    super("MRSCRAPER_API_TOKEN is not set.");
    this.name = "MissingTokenError";
  }
}

/**
 * Read and validate the API token from the environment.
 * Throws {@link MissingTokenError} if it is absent or blank.
 */
export function getApiToken(): string {
  const token = process.env.MRSCRAPER_API_TOKEN?.trim();
  if (!token) {
    throw new MissingTokenError();
  }
  return token;
}

/** A human-friendly setup message shown when the token is missing. */
export function tokenSetupMessage(): string {
  return [
    pc.bold(pc.red("✖ Missing MrScraper API token.")),
    "",
    "appspy needs a MrScraper API token to talk to the AI Scraper API.",
    "",
    pc.bold("Set it up in three steps:"),
    `  ${pc.dim("1.")} Copy the example env file:   ${pc.cyan("cp .env.example .env")}`,
    `  ${pc.dim("2.")} Open ${pc.cyan(".env")} and paste your token:`,
    `       ${pc.dim("MRSCRAPER_API_TOKEN=atk_xxxxxxxxxxxxxxxx")}`,
    `  ${pc.dim("3.")} Re-run your command.`,
    "",
    `Get a token from your dashboard: ${pc.underline("https://app.mrscraper.com")}`,
    "",
    pc.dim("Tip: you can also export MRSCRAPER_API_TOKEN in your shell."),
  ].join("\n");
}
