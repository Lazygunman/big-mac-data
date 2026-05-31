# Big Mac Index Widget

A live, mobile-first **Big Mac Index** ranking for WordPress (inspired by
[worldpopulationreview.com's version](https://worldpopulationreview.com/country-rankings/big-mac-index-by-country)).

The WordPress shortcode outputs **only a container `<div>`**. All the data is
fetched in the browser from a public CSV — either this repo's raw GitHub file or
a [published Google Sheet](#using-a-google-sheet-instead). Update the
sheet/file and **every embed everywhere updates automatically**. No database, no
cron, no extra hosting.

```
[big_mac_index]
```

## What it shows

- The most recent date in the data file (currently January 2026, 54 countries).
- Each country ranked by its Big Mac price in USD, with the local price.
- The over/under-valuation of the local currency, switchable between
  **USD, EUR, GBP, JPY and CNY**.
- Live search, tap-to-sort columns (desktop) and a sort menu (mobile).
- A responsive layout that collapses into cards on phones, with `≥16px` inputs
  so iOS doesn't zoom on focus, plus an automatic dark-mode palette.

## Files

| file | purpose |
| ---- | ------- |
| `big-mac-index-widget.php` | The WordPress plugin (registers the `[big_mac_index]` shortcode). |
| `big-mac-index-widget.css` | Widget styles (inlined by the plugin). |
| `big-mac-index-widget.js`  | Widget logic — fetch, parse, render (inlined by the plugin). |
| `demo.html`                | Standalone preview / non-WordPress embed. |

## Install (WordPress)

1. Copy the whole `widget/` folder into `wp-content/plugins/` and rename it to
   something like `big-mac-index-widget/`.
2. In **Plugins → Installed Plugins**, activate **Big Mac Index Widget**.
3. Add the shortcode to any page, post or widget area:

   ```
   [big_mac_index]
   ```

The plugin reads the sibling `.css`/`.js` files and prints them inline **once per
page**, so multiple shortcodes on one page stay lightweight.

> Prefer a single file (e.g. pasting into a Code Snippets plugin)? Keep the
> three files together in the plugin folder anyway — the PHP loads the CSS/JS
> from beside itself, so they must live on disk next to `big-mac-index-widget.php`.

## Shortcode options

| attribute  | default | description |
| ---------- | ------- | ----------- |
| `src`      | this repo's raw `big-mac-full-index.csv` | Any CSV with the same columns. |
| `currency` | `USD` | Base currency for the valuation column: `USD`, `EUR`, `GBP`, `JPY`, `CNY`. |
| `title`    | `The Big Mac Index` | Heading above the widget. Use `title=""` to hide it. |
| `rows`     | `0` | Limit the number of countries shown (`0` = all). |

Examples:

```
[big_mac_index]
[big_mac_index currency="EUR" rows="15" title="Big Mac prices around the world"]
[big_mac_index src="https://docs.google.com/spreadsheets/d/XXXX/export?format=csv"]
```

## Using a Google Sheet instead

If you'd rather edit data in a spreadsheet than commit to GitHub:

1. Put the data in a sheet with the **same column headers** as
   `big-mac-full-index.csv` (at minimum: `date, iso_a3, currency_code, name,
   local_price, dollar_price, USD_raw, EUR_raw, GBP_raw, JPY_raw, CNY_raw`).
2. **File → Share → Publish to web → Comma-separated values (.csv)**, or use the
   export URL `https://docs.google.com/spreadsheets/d/<ID>/export?format=csv`.
3. Pass it to the shortcode: `[big_mac_index src="…csv URL…"]`.

The widget always keeps **only the rows with the most recent `date`**, so you
can keep history in the same file and it will show the latest snapshot.

## Updating the data

Edit the CSV (commit `output-data/big-mac-full-index.csv`, or edit your Google
Sheet) and every embed picks it up on the next page load — `raw.githubusercontent.com`
and Google's published CSV both serve with only a short cache.

## Notes & limitations

- The data source must allow cross-origin requests. Raw GitHub files and
  published Google Sheets both send `Access-Control-Allow-Origin: *`. A plain
  file behind your own server may need a CORS header.
- Valuation uses the index columns directly: positive means the local currency
  is **overvalued** against the chosen base currency, negative means
  **undervalued**.
- Data and methodology: [The Economist Big Mac index](https://github.com/TheEconomist/big-mac-data).

## Preview without WordPress

Open `demo.html` over HTTP (e.g. `python3 -m http.server` then visit
`/widget/demo.html`). Opening it directly as a `file://` URL also works because
GitHub's CSV is served with permissive CORS.
