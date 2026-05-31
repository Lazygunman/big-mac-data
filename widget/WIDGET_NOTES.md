# Big Mac Index Widget — build notes & handoff

This doc explains what we built, how it works, and how to keep going. It's meant
as a context primer so you (or Claude on another machine) can pick up the work
without re-reading every file.

> Companion docs: `widget/README.md` is the user-facing install/usage guide.
> This file is the developer/continuation context.

## What we built

A live, mobile-first **Big Mac Index** ranking for WordPress, inspired by
[worldpopulationreview.com's version](https://worldpopulationreview.com/country-rankings/big-mac-index-by-country).

The design goal was **zero extra hosting**:

- The WordPress shortcode outputs **only a container `<div>`** (plus the
  CSS/JS and the bundled map library, inlined once per page).
- All data is fetched **client-side in the browser** from a public CSV — a
  published Google Sheet by default (so the data stays public with the repo
  private), or any CSV passed via `src=`.
- Update the sheet and **every embed everywhere updates automatically** on the
  next page load. No database, no cron, no build step, no asset hosting, no CDN.

It renders the most recent date in the data file (currently January 2026, 54
countries) as:

- a **heading** with the data year auto-appended ("Big Mac Index by Country 2026");
- **three summary cards** — global average price, most expensive, cheapest;
- an interactive **world map** (jsVectorMap) shading each country by USD price on
  a soft pastel green→red scale, with a hover card and bottom-left zoom buttons;
- a ranked **table** with the local price and a **plain-English** comparison
  ("48% more expensive" / "32% cheaper") vs the chosen base country, switchable
  between USD / EUR / GBP / JPY / CNY.

It also has live search, tap-to-sort columns on desktop, a sort menu on mobile, a
card layout below 640px, ≥16px inputs (so iOS doesn't zoom on focus), and an auto
dark-mode palette.

## Files (all under `widget/`)

| file | purpose |
| ---- | ------- |
| `big-mac-index-widget.php` | WordPress plugin — registers the `[big_mac_index]` shortcode. Inlines the `.css`/`.js` **and** the `vendor/` map assets **once per page** (guarded by the `BIG_MAC_INDEX_ASSETS_PRINTED` constant). |
| `big-mac-index-widget.js`  | Vanilla JS (no build step). Fetches the CSV, parses it (quote-safe), keeps only the most recent `date`, renders the cards/map/table, wires up search/sort/currency. Builds the map only if `window.jsVectorMap` loaded. |
| `big-mac-index-widget.css` | Mobile-first styles, namespaced under `.bmi-widget` (plus a few `.jvm-*` / `.bmi-maptip-*` rules for the map tooltip, which jsVectorMap appends to `<body>`). |
| `vendor/`                  | Bundled jsVectorMap: `jsvectormap.min.js`, `jsvectormap.min.css`, `world-merc.js` (the world map, ISO-2 keyed). Kept local so there's no CDN and it works offline. |
| `demo.html`                | Standalone preview (links the same assets, vendor first). Works over HTTP; **map needs HTTP, not `file://`** in some browsers. |
| `README.md`                | User-facing install + Google Sheet instructions. |
| `WIDGET_NOTES.md`          | This file. |

## Shortcode options

```
[big_mac_index]
[big_mac_index currency="EUR" rows="15" title="Big Mac prices around the world"]
[big_mac_index src="https://docs.google.com/spreadsheets/d/XXXX/export?format=csv"]
```

| attribute  | default | description |
| ---------- | ------- | ----------- |
| `src`      | repo raw CSV (see below) | Any CSV with the same columns as `big-mac-full-index.csv`. |
| `currency` | `USD`   | Base currency for the valuation column: `USD`, `EUR`, `GBP`, `JPY`, `CNY`. Invalid values fall back to `USD`. |
| `title`    | `The Big Mac Index` | Heading above the widget. `title=""` hides it. |
| `rows`     | `0`     | Limit number of countries shown (`0` = all). |

## The `src` default

```
https://docs.google.com/spreadsheets/d/e/2PACX-1vQPU4h8oqb456RAE1D2ZDu5yY7HEVygA4wJyR5VmooeWO5drgYFPb_8HbWXprCYvzGk9xatr7mlQczQ/pub?output=csv
```

This is the project's data **published to the web as CSV** from a Google Sheet,
so the data stays public (and the widget keeps working) even with the GitHub
repo private. It is defined in **one place** — `big_mac_index_default_src()` in
`big-mac-index-widget.php`. The standalone `demo.html` hard-codes the same URL
in its `data-src` attribute, so if you change the default, update both.

The sheet is the import of `output-data/big-mac-full-index.csv` (full history,
same columns). To refresh the data, edit the sheet (or re-import the CSV) — the
published URL is static, so every embed picks up changes on the next load.

⚠️ Use the **"Publish to web" `/pub?output=csv` URL**, not `/export?format=csv`.
The published URL reliably sends `Access-Control-Allow-Origin: *`, so the browser
fetch works cross-origin. When re-importing the CSV into the sheet, set "Convert
text to numbers, dates and formulas" to **No**, or Sheets rewrites `2026-01-01`
into `1/1/2026` and breaks the latest-date filter.

## Expected data columns

The widget keeps only rows whose `date` equals the maximum `date` in the file
(so you can keep full history in one file). Minimum columns it reads:

```
date, iso_a3, currency_code, name, local_price, dollar_price,
USD_raw, EUR_raw, GBP_raw, JPY_raw, CNY_raw
```

It also accepts the "raw index" file shape where the valuation column is just
`USD` (no `_raw` suffix) — `pickRaw()` tries `<CUR>_raw` first, then `<CUR>`.

Valuation = the raw index value × 100. Positive = local currency **overvalued**
vs the chosen base currency; negative = **undervalued**.

## How it renders (data flow)

1. `boot()` finds every `.bmi-widget` on the page and calls `init(el)` (guarded
   by a `data-bmi-ready` attribute so it never double-renders).
2. `init()` reads `data-src` and `fetch()`es it with `cache: "no-cache"`.
3. `parseCSV()` → `toObjects()` turn the text into row objects keyed by header.
4. `buildWidget()` finds the latest date, filters to it, builds the header,
   controls (search / base-currency / mobile sort), table and footer, then
   `render()` draws the rows and re-draws on every search/sort/currency change.

## How we verified it

Headless render with **jsdom** against the real `output-data/big-mac-full-index.csv`,
confirming: latest-date filter (Jan 2026, 54 countries), correct ranking
(Switzerland $9.08 / +48.4% vs USD), `rows` cap, EUR re-valuation, live search,
header-click sorting with `aria-sort`, and the HTTP-404 error path. `php -l`
passes on the plugin.

To preview locally:

```
python3 -m http.server     # then open http://localhost:8000/widget/demo.html
```

## Continue-from-here ideas / TODO

These are open, not done:

- [x] Confirm/fix the `src` default URL — now points at the published Google
      Sheet CSV (works with the repo private). Verified: CORS `*`, 1948 rows,
      latest date 2026-01-01 (54 countries).
- [ ] Optional: add a small bar/sparkline next to each valuation badge.
- [ ] Optional: a "vs your currency" auto-detect from the visitor's locale.
- [ ] Optional: cache the CSV in `localStorage` for a few minutes to cut refetches.
- [ ] Optional: package as a proper plugin zip / add a settings page for the
      default `src`, instead of editing the PHP.
- [x] Plain-English comparison column, summary cards, and the interactive world
      map (jsVectorMap, bundled in `vendor/`) — shipped.

## Map (jsVectorMap) gotchas — learned the hard way

- **Use `attributes`, not `values`, for direct colours.** In the region series,
  `series.regions[0].values` runs each value through a *scale* and calls
  `scale.getValue()` — with no `scale` it throws
  `Cannot read properties of undefined (reading 'getValue')`. Since we precompute
  exact hex per country, pass them as `attributes: { US:"#..", CH:"#.." }` (with
  `attribute:"fill"`), which sets each region's fill directly, no scale.
- **The constructor defers `_init()` until DOMContentLoaded if
  `document.readyState === "loading"`.** Our widget builds the map *after* the
  async CSV fetch (page already "complete"), so `_init()` runs synchronously and
  any error surfaces immediately — wrap the `new jsVectorMap(...)` in try/catch.
- **Region keys are uppercase ISO-2** (CH, US, TW). Our data is ISO-3, so map via
  the existing `ISO3TO2` table.
- **The tooltip is appended to `<body>`**, outside `.bmi-widget`. So the
  `.jvm-tooltip` / `.bmi-maptip-*` rules are intentionally un-namespaced.
- Map asset load order matters: `jsvectormap.min.js` → `world-merc.js` (registers
  the `world_merc` map onto the global) → our `big-mac-index-widget.js`.

## Working notes

- The CSS/JS are intentionally kept as separate files (not inlined in the PHP
  source) so the plugin and `demo.html` share one copy. The PHP inlines them at
  render time via `readfile()`, so the whole `widget/` folder (including
  `vendor/`) must stay together on disk.
- Verified by headless Chrome screenshot against the live published Sheet: cards
  (avg $4.90, Switzerland $9.08, Taiwan $2.47), map renders with pastel fills +
  legend, zoom buttons bottom-left at 2× size.
