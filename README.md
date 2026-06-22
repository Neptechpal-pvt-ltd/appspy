# appspy 🕵️

**App Store & Play Store intelligence from your terminal.**

`appspy` scrapes Apple App Store and Google Play listing pages via the
[MrScraper](https://app.mrscraper.com) AI Scraper API and turns them into clean,
structured data — a colorized summary, a side-by-side comparison table, recent
reviews, and JSON/CSV exports. It's built for mobile developers doing **ASO
research** and **competitor analysis** without copy‑pasting from a browser.

```
┌──────────────────────────┬─────────────┬────────┬──────────┬─────────┬─────────┬──────────────┐
│ App                      │ Store       │ Rating │ #Reviews │ Price   │ Version │ Updated      │
├──────────────────────────┼─────────────┼────────┼──────────┼─────────┼─────────┼──────────────┤
│ Notion: Notes, Tasks, AI │ App Store   │ 4.8 ★  │ 87,000   │ Free    │ 1.7.314 │ 1h ago       │
├──────────────────────────┼─────────────┼────────┼──────────┼─────────┼─────────┼──────────────┤
│ Notion: Notes, Tasks, AI │ Google Play │ 4.7 ★  │ 369,000  │ Install │ —       │ Jun 19, 2026 │
└──────────────────────────┴─────────────┴────────┴──────────┴─────────┴─────────┴──────────────┘

  ▲ Highest rated: Notion: Notes, Tasks, AI (4.8★)
```

---

## Features

- 🔍 **`inspect`** — full, colorized summary of a single app (rating, reviews, price, version, description, recent reviews).
- ⚖️ **`compare`** — side-by-side comparison table of two or more apps, even across stores.
- 💬 **`reviews`** — pull just the most recent user reviews, with `--limit`.
- 🧭 **Auto store detection** — recognizes `apps.apple.com` vs `play.google.com` and adjusts labels.
- 📤 **Exports** — `--json` for pipelines, `--csv <path>` to a spreadsheet.
- ⚡ **Smart caching** — caches the MrScraper `scraperId` per store so repeat runs skip setup and save tokens.
- 🛟 **Friendly errors** — clear messages for missing tokens, bad URLs, and API errors; retries with backoff on 5xx.

---

## Requirements

- **Node.js >= 18** (uses the built‑in global `fetch`).
- A **MrScraper API token** — get one from <https://app.mrscraper.com>.

---

## Install

```bash
git clone <your-repo-url> appspy
cd appspy
npm install
npm run build
```

This compiles TypeScript to `dist/` and marks the CLI executable. You can then
run it with `node dist/index.js …`, or link it globally:

```bash
npm link        # makes the `appspy` command available on your PATH
appspy --help
```

> Prefer not to link? Add an alias: `alias appspy="node $(pwd)/dist/index.js"`.

---

## Configure your token

`appspy` reads the token **only** from the `MRSCRAPER_API_TOKEN` environment
variable — it is never hardcoded.

```bash
cp .env.example .env
# then edit .env:
#   MRSCRAPER_API_TOKEN=atk_your_real_token_here
```

The `.env` file is git‑ignored. You can also just export it in your shell:

```bash
export MRSCRAPER_API_TOKEN=atk_your_real_token_here
```

If the token is missing, `appspy` prints a friendly setup guide and exits.

---

## Usage

```text
appspy <command> [url...] [options]

Commands:
  inspect <url>              scrape a single app and print a formatted summary
  compare <url1> <url2> ...  scrape multiple apps and print a comparison table
  reviews <url>              pull just the recent user reviews
  cache                      inspect or clear the local scraperId cache

Global options:
  --json            output raw JSON instead of formatted text
  --csv <path>      write results to a CSV file at <path>
  --no-cache        ignore the cached scraperId and create a fresh scraper
  -v, --verbose     print verbose diagnostics to stderr
  -V, --version     print the appspy version
  -h, --help        show help
```

### `inspect` — one app, full detail

```bash
appspy inspect "https://apps.apple.com/us/app/notion-notes-docs-tasks/id1232780281"
```

```text
  Notion: Notes, Tasks, AI  · App Store
  https://apps.apple.com/us/app/notion-notes-docs-tasks/id1232780281

  Developer  Notion Labs, Incorporated
  Rating     4.8 ★
  Ratings    87,000
  Price      Free
  Category   Productivity
  Version    1.7.314
  Updated    1h ago

  Description
  Notion is an AI-powered all-in-one workspace that helps individuals and
  teams write notes, manage tasks, organize projects, and collaborate …

  Recent reviews (3)
    1. jason_0_1 ★★★★★ · 09/20/2024
       I literally only use this app for calendar view and data transfer …
```

Export it:

```bash
appspy inspect "<url>" --json            # machine-readable to stdout
appspy inspect "<url>" --csv notion.csv  # spreadsheet-friendly
```

### `compare` — two or more apps, side by side

```bash
appspy compare \
  "https://apps.apple.com/us/app/notion-notes-docs-tasks/id1232780281" \
  "https://play.google.com/store/apps/details?id=notion.id" \
  --csv compare.csv
```

Apps are scraped **in parallel**. If one fails, the others still render and the
failure is reported.

### `reviews` — just the reviews

```bash
appspy reviews "https://play.google.com/store/apps/details?id=notion.id" --limit 10
appspy reviews "<url>" --limit 20 --csv reviews.csv
```

### `cache` — manage the scraperId cache

```bash
appspy cache            # show the cache file path and cached scraperIds
appspy cache --clear    # delete cached scraperIds (forces fresh scrapers)
```

The cache lives at `~/.appspy/scrapers.json` (override with `APPSPY_CACHE_DIR`).

---

## How it works

`appspy` uses MrScraper's two‑step AI Scraper flow:

1. **Create & run** — `POST /api/v1/scrapers-ai` with the app URL, the `general`
   agent, and a natural‑language extraction prompt that includes a concrete JSON
   example. This returns a `scraperId`, which `appspy` caches per store.
2. **Rerun to fetch data** — `POST /api/v1/scrapers-ai-rerun` with the
   `scraperId`. Because the AI extraction runs asynchronously, `appspy` **polls**
   this endpoint until it reports `status: "Finished"`, then reads the structured
   fields from `response.data.data` and normalizes them.

Every request sends `x-api-token` and `Content-Type: application/json`. HTTP
401/403/404/422/429 get specific, friendly messages; 5xx and network errors are
retried with exponential backoff.

---

## 🎬 Demo script (for a screen recording)

Run these in order on camera — short, visual, and they show off every command.
(Tip: run an `inspect` once before recording so the App Store `scraperId` is
cached and the demo is snappy.)

```bash
# 0. Show the help / available commands
appspy --help

# 1. Inspect a single app — full colorized summary
appspy inspect "https://apps.apple.com/us/app/notion-notes-docs-tasks/id1232780281"

# 2. Pull the 3 most recent reviews
appspy reviews "https://apps.apple.com/us/app/notion-notes-docs-tasks/id1232780281" --limit 3

# 3. Compare the App Store vs Google Play listing side by side, export to CSV
appspy compare \
  "https://apps.apple.com/us/app/notion-notes-docs-tasks/id1232780281" \
  "https://play.google.com/store/apps/details?id=notion.id" \
  --csv compare.csv

# 4. Show the JSON export feeding a pipeline (rating only)
appspy inspect "https://play.google.com/store/apps/details?id=notion.id" --json \
  | jq '{name, rating, ratingsCount}'

# 5. Open the CSV in your spreadsheet app to close the demo
open compare.csv
```

---

## Project layout

```
src/
  index.ts          # CLI entry (commander) + top-level error handling
  config.ts         # env/token loading, API base URL & endpoints
  api.ts            # MrScraper client: create, rerun-with-polling, retries
  cache.ts          # ~/.appspy/scrapers.json scraperId cache
  store.ts          # apple/google URL detection + per-store labels
  extract.ts        # extraction prompt + raw→normalized mapping
  output.ts         # summary / table / reviews / JSON / CSV formatting
  ui.ts             # dependency-free spinner + verbose logger
  types.ts          # shared types
  commands/         # inspect / compare / reviews / shared helpers
```

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Missing MrScraper API token` | Set `MRSCRAPER_API_TOKEN` in `.env` or your shell. |
| `Authentication failed (401)` | Token is wrong/expired — regenerate it in the dashboard. |
| `Could not detect a supported app store` | Use a full `apps.apple.com` or `play.google.com` URL. |
| Scrape returns empty fields | Run with `--verbose`; try `appspy cache --clear` then re-run. |
| Slow first run | Expected — the first scrape per store provisions a scraper (30–120s). Subsequent runs are cached. |

---

## License

MIT
