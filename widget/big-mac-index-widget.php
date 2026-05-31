<?php
/**
 * Plugin Name:       Big Mac Index Widget
 * Plugin URI:        https://github.com/lazygunman/big-mac-data
 * Description:        Shortcode that renders a live, mobile-first Big Mac Index ranking. Outputs only a container <div>; the data is fetched client-side from a public CSV (raw GitHub file or a published Google Sheet), so updating the source updates every embed automatically. Zero extra hosting.
 * Version:           1.0.0
 * Author:            big-mac-data
 * License:           MIT
 *
 * USAGE
 * -----
 * Basic:           [big_mac_index]
 * Custom source:   [big_mac_index src="https://docs.google.com/spreadsheets/d/XXXX/export?format=csv"]
 * Options:         [big_mac_index currency="USD" title="The Big Mac Index" rows="0"]
 *
 * Shortcode attributes:
 *   src      Data URL. A CSV with the same columns as big-mac-full-index.csv.
 *            Default: this repo's raw GitHub file.
 *   currency Base currency for the valuation column: USD | EUR | GBP | JPY | CNY. Default USD.
 *   title    Heading shown above the widget. Empty string hides it.
 *   rows     Max number of countries to show (0 = all). Default 0.
 *
 * If you are not on WordPress, see demo.html for a drop-in standalone version.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit; // No direct access.
}

if ( ! function_exists( 'big_mac_index_shortcode' ) ) {

	/**
	 * Default public data source: the big-mac-data sheet published to the web as CSV.
	 * Published Google Sheets serve with Access-Control-Allow-Origin: * and a short
	 * cache, so the data can stay public even when the GitHub repo is private.
	 */
	function big_mac_index_default_src() {
		return 'https://docs.google.com/spreadsheets/d/e/2PACX-1vQPU4h8oqb456RAE1D2ZDu5yY7HEVygA4wJyR5VmooeWO5drgYFPb_8HbWXprCYvzGk9xatr7mlQczQ/pub?output=csv';
	}

	/**
	 * Render the shortcode. Outputs just the container plus the assets (printed once).
	 */
	function big_mac_index_shortcode( $atts ) {
		$atts = shortcode_atts(
			array(
				'src'      => big_mac_index_default_src(),
				'currency' => 'USD',
				'title'    => 'Big Mac Index by Country',
				'rows'     => '0',
			),
			$atts,
			'big_mac_index'
		);

		$currency = strtoupper( preg_replace( '/[^A-Za-z]/', '', $atts['currency'] ) );
		$allowed  = array( 'USD', 'EUR', 'GBP', 'JPY', 'CNY' );
		if ( ! in_array( $currency, $allowed, true ) ) {
			$currency = 'USD';
		}

		ob_start();

		// Print CSS + JS only once per page, no matter how many widgets are embedded.
		if ( ! defined( 'BIG_MAC_INDEX_ASSETS_PRINTED' ) ) {
			define( 'BIG_MAC_INDEX_ASSETS_PRINTED', true );
			echo big_mac_index_assets(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- static markup.
		}
		?>
		<div class="bmi-widget"
			data-src="<?php echo esc_attr( $atts['src'] ); ?>"
			data-currency="<?php echo esc_attr( $currency ); ?>"
			data-title="<?php echo esc_attr( $atts['title'] ); ?>"
			data-rows="<?php echo esc_attr( (int) $atts['rows'] ); ?>">
			<div class="bmi-loading">Loading Big Mac Index&hellip;</div>
		</div>
		<?php

		return ob_get_clean();
	}

	add_shortcode( 'big_mac_index', 'big_mac_index_shortcode' );

	/**
	 * The widget's CSS + JS. Kept inline so the plugin is fully self-contained
	 * (zero extra hosting). The markup below is identical to demo.html.
	 */
	function big_mac_index_assets() {
		ob_start();
		// CSS and JS are stored alongside this file so the demo and plugin can share them.
		// The bundled jsVectorMap library (vendor/) powers the world map; it is inlined
		// here too so the plugin stays fully self-contained (no CDN, works offline).
		echo "<style id=\"bmi-vendor-css\">\n";
		readfile( __DIR__ . '/vendor/jsvectormap.min.css' );
		echo "\n</style>\n";
		echo "<style id=\"bmi-css\">\n";
		readfile( __DIR__ . '/big-mac-index-widget.css' );
		echo "\n</style>\n";
		// Library first, then the world-map data (which registers onto it), then our widget.
		echo "<script id=\"bmi-vendor-js\">\n";
		readfile( __DIR__ . '/vendor/jsvectormap.min.js' );
		echo "\n</script>\n";
		echo "<script id=\"bmi-map-data\">\n";
		readfile( __DIR__ . '/vendor/world-merc.js' );
		echo "\n</script>\n";
		echo "<script id=\"bmi-js\">\n";
		readfile( __DIR__ . '/big-mac-index-widget.js' );
		echo "\n</script>\n";
		return ob_get_clean();
	}
}
