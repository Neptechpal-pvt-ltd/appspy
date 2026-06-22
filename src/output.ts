/**
 * Output formatting: human-readable summaries & tables, plus JSON/CSV export.
 *
 * Human-facing output goes to stdout via these helpers. `--json` short-circuits
 * to raw JSON so the tool composes cleanly in pipelines.
 */

import fs from "node:fs";
import path from "node:path";

import pc from "picocolors";
import Table from "cli-table3";

import type { AppData, StoreType } from "./types";
import { fieldLabels, storeLabel } from "./store";

/** Placeholder shown for missing values. */
const NA = pc.dim("—");

/** Format an arbitrary scalar for display, dimming nulls. */
function fmt(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") return NA;
  return String(value);
}

/** Format a rating like "4.6 ★". */
function fmtRating(rating: number | null): string {
  if (rating === null) return NA;
  return `${rating.toFixed(1)} ${pc.yellow("★")}`;
}

/** Format a big count with thousands separators (e.g. 1,234,567). */
function fmtCount(count: number | null): string {
  if (count === null) return NA;
  return Math.round(count).toLocaleString("en-US");
}

/** Wrap/clip a long string to a max length with an ellipsis. */
function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return text.slice(0, max - 1).trimEnd() + "…";
}

/* -------------------------------------------------------------------------- */
/* Single-app summary                                                         */
/* -------------------------------------------------------------------------- */

/** Print a colorized, aligned summary for a single app. */
export function printSummary(app: AppData): void {
  const labels = fieldLabels(app.store);
  const out: string[] = [];

  out.push("");
  out.push(`  ${pc.bold(pc.cyan(app.name ?? "Unknown app"))}  ${pc.dim(`· ${storeLabel(app.store)}`)}`);
  out.push(`  ${pc.dim(app.url)}`);
  out.push("");

  const rows: Array<[string, string]> = [
    [labels.developer, fmt(app.developer)],
    ["Rating", fmtRating(app.rating)],
    [labels.ratingsCount, fmtCount(app.ratingsCount)],
    ["Price", fmt(app.price)],
    ["Category", fmt(app.category)],
    ["Version", fmt(app.version)],
    ["Updated", fmt(app.lastUpdated)],
  ];

  const labelWidth = Math.max(...rows.map(([k]) => k.length));
  for (const [key, value] of rows) {
    out.push(`  ${pc.dim(key.padEnd(labelWidth))}  ${value}`);
  }

  if (app.description) {
    out.push("");
    out.push(`  ${pc.dim("Description")}`);
    for (const line of wrap(app.description, 72)) {
      out.push(`  ${line}`);
    }
  }

  if (app.reviews.length > 0) {
    out.push("");
    out.push(`  ${pc.bold(`Recent reviews (${app.reviews.length})`)}`);
    out.push(renderReviews(app, app.reviews.length, "    "));
  }

  out.push("");
  process.stdout.write(out.join("\n") + "\n");
}

/* -------------------------------------------------------------------------- */
/* Reviews                                                                     */
/* -------------------------------------------------------------------------- */

/** Print just the reviews for an app, up to `limit`. */
export function printReviews(app: AppData, limit: number): void {
  const shown = app.reviews.slice(0, limit);
  process.stdout.write("\n");
  process.stdout.write(
    `  ${pc.bold(pc.cyan(app.name ?? "Unknown app"))} ${pc.dim(`· ${storeLabel(app.store)}`)}\n`,
  );
  if (shown.length === 0) {
    process.stdout.write(`  ${pc.dim("No reviews were returned for this app.")}\n\n`);
    return;
  }
  process.stdout.write(renderReviews(app, limit, "  ") + "\n");
}

/** Render a block of reviews with a leading indent. */
function renderReviews(app: AppData, limit: number, indent: string): string {
  const shown = app.reviews.slice(0, limit);
  const blocks = shown.map((r, i) => {
    const stars = r.rating !== null ? pc.yellow("★".repeat(Math.round(r.rating))) : "";
    const author = r.author ?? pc.dim("Anonymous");
    const date = r.date ? pc.dim(` · ${r.date}`) : "";
    const head = `${indent}${pc.dim(`${i + 1}.`)} ${pc.bold(author)} ${stars}${date}`;
    const bodyLines = r.text ? wrap(r.text, 72).map((l) => `${indent}   ${l}`) : [];
    return [head, ...bodyLines].join("\n");
  });
  return blocks.join("\n\n");
}

/* -------------------------------------------------------------------------- */
/* Comparison table                                                            */
/* -------------------------------------------------------------------------- */

/** Print a side-by-side comparison table of multiple apps. */
export function printComparison(apps: AppData[]): void {
  const table = new Table({
    head: [
      pc.bold("App"),
      pc.bold("Store"),
      pc.bold("Rating"),
      pc.bold("#Reviews"),
      pc.bold("Price"),
      pc.bold("Version"),
      pc.bold("Updated"),
    ],
    style: { head: [], border: [] },
    wordWrap: true,
  });

  for (const app of apps) {
    table.push([
      truncate(app.name ?? "Unknown", 28),
      storeLabel(app.store),
      fmtRating(app.rating),
      fmtCount(app.ratingsCount),
      fmt(app.price),
      fmt(app.version),
      fmt(app.lastUpdated),
    ]);
  }

  process.stdout.write("\n" + table.toString() + "\n");

  // Highlight the leader by rating, if we have enough signal.
  const rated = apps.filter((a) => a.rating !== null);
  if (rated.length > 1) {
    const best = rated.reduce((a, b) => (a.rating! >= b.rating! ? a : b));
    process.stdout.write(
      `\n  ${pc.green("▲")} Highest rated: ${pc.bold(best.name ?? "—")} ` +
        `${pc.dim(`(${best.rating!.toFixed(1)}★)`)}\n`,
    );
  }
  process.stdout.write("\n");
}

/* -------------------------------------------------------------------------- */
/* JSON                                                                        */
/* -------------------------------------------------------------------------- */

/** Pretty-print one app or an array of apps as JSON to stdout. */
export function printJson(data: AppData | AppData[]): void {
  process.stdout.write(JSON.stringify(data, null, 2) + "\n");
}

/* -------------------------------------------------------------------------- */
/* CSV                                                                         */
/* -------------------------------------------------------------------------- */

/** RFC-4180-ish field escaping. */
function csvCell(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/** Build a CSV string for one or more apps (scalar fields). */
export function appsToCsv(apps: AppData[]): string {
  const header = [
    "store",
    "name",
    "developer",
    "rating",
    "ratingsCount",
    "price",
    "category",
    "version",
    "lastUpdated",
    "url",
    "fetchedAt",
    "description",
  ];
  const lines = [header.join(",")];
  for (const a of apps) {
    lines.push(
      [
        a.store,
        a.name,
        a.developer,
        a.rating,
        a.ratingsCount,
        a.price,
        a.category,
        a.version,
        a.lastUpdated,
        a.url,
        a.fetchedAt,
        a.description,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return lines.join("\n") + "\n";
}

/** Build a CSV string of reviews across one or more apps. */
export function reviewsToCsv(apps: AppData[]): string {
  const header = ["app", "store", "author", "rating", "text", "date"];
  const lines = [header.join(",")];
  for (const a of apps) {
    for (const r of a.reviews) {
      lines.push(
        [a.name, a.store, r.author, r.rating, r.text, r.date].map(csvCell).join(","),
      );
    }
  }
  return lines.join("\n") + "\n";
}

/** Write a CSV string to disk, creating parent dirs as needed. */
export function writeCsvFile(filePath: string, csv: string): void {
  const dir = path.dirname(path.resolve(filePath));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filePath, csv, "utf8");
}

/* -------------------------------------------------------------------------- */
/* Misc helpers                                                                */
/* -------------------------------------------------------------------------- */

/** Word-wrap text to a column width, returning an array of lines. */
function wrap(text: string, width: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if ((line + " " + word).trim().length > width) {
      if (line) lines.push(line);
      line = word;
    } else {
      line = (line + " " + word).trim();
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Re-exported for callers that want the store label. */
export function headingFor(store: StoreType): string {
  return storeLabel(store);
}
