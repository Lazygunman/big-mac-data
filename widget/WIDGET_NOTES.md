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
  CSS/JS, inlined once per page).
- All data is fetched **client-side in the browser** from a public CSV — this
  repo's raw GitHub file by default, or a published Google Sheet.
- Update the CSV/sheet and **every embed everywhere updates automatically** on
  the next page load. No database, no cron, no build step, no asset hosting.

It renders the most recent date in the data file (currently January 2026, 54
countries), ranked by Big Mac price in USD, with the local price and an
over/under-valuation badge switchable between USD / EUR / GBP / JPY / CNY. It has
live search, tap-to-sort columns on desktop, a sort menu on mobile, a card
layout below 640px, ≥16px inputs (so iOS doesn't zoom on focus), and an auto
dark-mode palette.

## Files (all under `widget/`)

| file | purpose |
| ---- | ------- |
| `big-mac-index-widget.php` | WordPress plugin — registers the `[big_mac_index]` shortcode. Reads the sibling `.css`/`.js` and prints them inline **once per page** (guarded by the `BIG_MAC_INDEX_ASSETS_PRINTED` constant). |
| `big-mac-index-widget.js`  | Vanilla JS, no dependencies. Fetches the CSV, parses it (quote-safe), keeps only the most recent `date`, renders the UI, wires up search/sort/currency. Exposes `window.BigMacIndexWidget.{init, boot}` for AJAX-injected pages. |
| `big-mac-index-widget.css` | Mobile-first styles, all namespaced under `.bmi-widget`. |
| `demo.html`                | Standalone preview (links the same `.css`/`.js`). Works over HTTP or as a `file://` URL. |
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
https://raw.githubusercontent.com/lazygunman/big-mac-data/master/output-data/big-mac-full-index.csv
```

It is defined in **one place** — `big_mac_index_default_src()` in
`big-mac-index-widget.php`. The standalone `demo.html` hard-codes the same URL
in its `data-src` attribute, so if you change the default, update both.

⚠️ **Check this URL matches your repo.** It assumes owner `lazygunman`, branch
`master`, and the path `output-data/big-mac-full-index.csv`. If your GitHub
owner casing or default branch differs, fix the URL (or just pass your own
`src=`). `raw.githubusercontent.com` and Google's published CSV both send
`Access-Control-Allow-Origin: *`, so the browser fetch works cross-origin; a CSV
behind your own server may need a CORS header.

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

- [ ] Confirm/fix the `src` default URL for the real repo owner + branch.
- [ ] Optional: add a small bar/sparkline next to each valuation badge.
- [ ] Optional: a "vs your currency" auto-detect from the visitor's locale.
- [ ] Optional: cache the CSV in `localStorage` for a few minutes to cut refetches.
- [ ] Optional: package as a proper plugin zip / add a settings page for the
      default `src`, instead of editing the PHP.
- [ ] Decide whether to open a PR (branch: `claude/big-mac-index-widget-NrvuJ`).

## Working notes

- Branch: **`claude/big-mac-index-widget-NrvuJ`**.
- The CSS/JS are intentionally kept as separate files (not inlined in the PHP
  source) so the plugin and `demo.html` share one copy. The PHP inlines them at
  render time via `readfile()`, so the three files must stay together on disk.
