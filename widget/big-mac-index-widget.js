/*!
 * Big Mac Index Widget — vanilla JS, no dependencies.
 * Initialises every .bmi-widget on the page, fetches a CSV (raw GitHub file or
 * published Google Sheet), keeps the most recent date and renders a searchable,
 * sortable, mobile-first ranking. Re-runs are safe (idempotent per element).
 */
(function () {
	"use strict";

	var CURRENCIES = {
		USD: { label: "US dollar", symbol: "$", country: "the US" },
		EUR: { label: "euro", symbol: "€", country: "the Eurozone" },
		GBP: { label: "British pound", symbol: "£", country: "the UK" },
		JPY: { label: "Japanese yen", symbol: "¥", country: "Japan" },
		CNY: { label: "Chinese yuan", symbol: "¥", country: "China" }
	};

	/* ---- CSV parsing (handles quoted fields and embedded commas/quotes) ---- */
	function parseCSV(text) {
		var rows = [];
		var row = [];
		var field = "";
		var inQuotes = false;
		text = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
		for (var i = 0; i < text.length; i++) {
			var c = text[i];
			if (inQuotes) {
				if (c === '"') {
					if (text[i + 1] === '"') { field += '"'; i++; }
					else { inQuotes = false; }
				} else { field += c; }
			} else if (c === '"') {
				inQuotes = true;
			} else if (c === ",") {
				row.push(field); field = "";
			} else if (c === "\n") {
				row.push(field); field = "";
				if (row.length > 1 || row[0] !== "") rows.push(row);
				row = [];
			} else {
				field += c;
			}
		}
		if (field !== "" || row.length) { row.push(field); rows.push(row); }
		return rows;
	}

	function toObjects(rows) {
		if (!rows.length) return [];
		var header = rows[0].map(function (h) { return h.trim(); });
		return rows.slice(1).map(function (r) {
			var o = {};
			for (var i = 0; i < header.length; i++) o[header[i]] = (r[i] || "").trim();
			return o;
		});
	}

	/* ---- Formatting ---- */
	function fmtMoney(value, code) {
		var n = parseFloat(value);
		if (!isFinite(n)) return "—";
		try {
			return new Intl.NumberFormat(undefined, {
				style: "currency", currency: code,
				maximumFractionDigits: n >= 1000 ? 0 : 2
			}).format(n);
		} catch (e) {
			return n.toLocaleString(undefined, { maximumFractionDigits: 2 }) + " " + code;
		}
	}
	function fmtUSD(value) {
		var n = parseFloat(value);
		if (!isFinite(n)) return "—";
		return "$" + n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
	}
	function fmtPct(value) {
		var n = parseFloat(value);
		if (!isFinite(n)) return "—";
		var p = n * 100;
		return (p > 0 ? "+" : "") + p.toFixed(1) + "%";
	}
	// Plain-English version of the index: "48% more expensive" / "32% cheaper".
	function fmtCompare(value) {
		var n = parseFloat(value);
		if (!isFinite(n)) return "—";
		var p = Math.round(n * 100);
		if (p === 0) return "Same price";
		return Math.abs(p) + "% " + (p > 0 ? "more expensive" : "cheaper");
	}
	function flagFor(iso2) {
		if (!iso2 || iso2.length !== 2) return "";
		var cp = iso2.toUpperCase().split("").map(function (ch) {
			return 0x1F1E6 + (ch.charCodeAt(0) - 65);
		});
		return String.fromCodePoint(cp[0], cp[1]);
	}

	/* Minimal ISO 3166 alpha-3 -> alpha-2 map for the flag emoji. */
	var ISO3TO2 = {
		ARE:"AE",ARG:"AR",AUS:"AU",AZE:"AZ",BHR:"BH",BRA:"BR",GBR:"GB",CAN:"CA",CHL:"CL",CHN:"CN",
		COL:"CO",CRI:"CR",CZE:"CZ",DNK:"DK",EGY:"EG",EUZ:"EU",HKG:"HK",HUN:"HU",IND:"IN",IDN:"ID",
		ISR:"IL",JPN:"JP",JOR:"JO",KWT:"KW",LBN:"LB",MYS:"MY",MEX:"MX",MDA:"MD",NIC:"NI",NOR:"NO",
		NZL:"NZ",OMN:"OM",PAK:"PK",PER:"PE",PHL:"PH",POL:"PL",QAT:"QA",ROU:"RO",RUS:"RU",SAU:"SA",
		SGP:"SG",ZAF:"ZA",KOR:"KR",LKA:"LK",SWE:"SE",CHE:"CH",TWN:"TW",THA:"TH",TUR:"TR",UKR:"UA",
		USA:"US",URY:"UY",VEN:"VE",VNM:"VN",HRV:"HR",
		// historical / other codes that may appear
		EST:"EE",GTM:"GT",HND:"HN",MAR:"MA",SVK:"SK",SVN:"SI",MKD:"MK",VES:"VE"
	};

	function pickRaw(obj, cur) {
		// "full" file uses USD_raw; the "raw" file uses USD. Support both.
		if (obj[cur + "_raw"] !== undefined && obj[cur + "_raw"] !== "") return obj[cur + "_raw"];
		if (obj[cur] !== undefined && obj[cur] !== "") return obj[cur];
		return "";
	}

	/* ---- Rendering ---- */
	function buildWidget(el, allRows) {
		var baseCur = (el.getAttribute("data-currency") || "USD").toUpperCase();
		if (!CURRENCIES[baseCur]) baseCur = "USD";
		var title = el.getAttribute("data-title") || "";
		var maxRows = parseInt(el.getAttribute("data-rows") || "0", 10) || 0;

		// Keep only rows from the most recent date present in the file.
		var latest = "";
		allRows.forEach(function (r) { if (r.date > latest) latest = r.date; });
		var rows = allRows.filter(function (r) { return r.date === latest && r.name; });

		var prettyDate = "";
		if (latest) {
			var d = new Date(latest + "T00:00:00");
			prettyDate = isNaN(d) ? latest
				: d.toLocaleDateString(undefined, { year: "numeric", month: "long" });
		}
		var latestYear = latest ? latest.slice(0, 4) : "";

		el.classList.add("bmi-auto-dark");
		el.innerHTML = "";

		// Header
		var head = document.createElement("div");
		head.className = "bmi-head";
		head.innerHTML =
			(title ? '<h2 class="bmi-title"></h2>' : "") +
			'<p class="bmi-sub"></p>';
		if (title) {
			// Append the data year (e.g. "… 2026") unless the title already has it.
			var displayTitle = (latestYear && title.indexOf(latestYear) === -1)
				? title + " " + latestYear : title;
			head.querySelector(".bmi-title").textContent = displayTitle;
		}
		head.querySelector(".bmi-sub").textContent =
			(prettyDate ? "Updated " + prettyDate + " • " : "") +
			rows.length + " countries • how Big Mac prices compare with " + CURRENCIES[baseCur].country;
		el.appendChild(head);

		// Summary stat cards: world average, most and least expensive country.
		var stats = document.createElement("div");
		stats.className = "bmi-stats";
		el.appendChild(stats);

		function flagName(iso, name) {
			var f = flagFor(ISO3TO2[iso]);
			return (f ? '<span class="bmi-flag" aria-hidden="true">' + f + "</span> " : "") + name;
		}
		function renderStats(cur) {
			var prices = [], hi = null, lo = null, vals = [];
			rows.forEach(function (r) {
				var p = parseFloat(r.dollar_price);
				if (isFinite(p)) {
					prices.push(p);
					if (!hi || p > hi.p) hi = { p: p, name: r.name, iso: r.iso_a3 };
					if (!lo || p < lo.p) lo = { p: p, name: r.name, iso: r.iso_a3 };
				}
				var v = parseFloat(pickRaw(r, cur));
				if (isFinite(v)) vals.push(v);
			});
			if (!prices.length) { stats.innerHTML = ""; return; }
			var avg = prices.reduce(function (a, b) { return a + b; }, 0) / prices.length;
			var avgVal = vals.length
				? Math.round((vals.reduce(function (a, b) { return a + b; }, 0) / vals.length) * 100) : 0;
			var country = CURRENCIES[cur].country;
			var avgSub = avgVal === 0
				? "about the same as " + country + " on average"
				: Math.abs(avgVal) + "% " + (avgVal > 0 ? "more expensive" : "cheaper") +
					" than " + country + " on average";
			function card(cls, top, value, sub, label) {
				return '<div class="bmi-stat ' + cls + '">' +
					'<div class="bmi-stat-top">' + top + "</div>" +
					'<div class="bmi-stat-value">' + value + "</div>" +
					(sub ? '<div class="bmi-stat-sub">' + sub + "</div>" : "") +
					'<div class="bmi-stat-label">' + label + "</div>" +
				"</div>";
			}
			stats.innerHTML =
				card("bmi-stat--world", "World", fmtUSD(avg), avgSub, "Global average") +
				card("bmi-stat--high", flagName(hi.iso, hi.name), fmtUSD(hi.p), "", "Highest") +
				card("bmi-stat--low", flagName(lo.iso, lo.name), fmtUSD(lo.p), "", "Lowest");
		}
		renderStats(baseCur);

		// World map (choropleth): colours each country by its Big Mac price (USD)
		// with a hover card. Renders only if the bundled jsVectorMap library loaded.
		if (window.jsVectorMap) {
			var mapWrap = document.createElement("div");
			mapWrap.className = "bmi-map";
			var mapCanvas = document.createElement("div");
			mapCanvas.className = "bmi-map-canvas";
			mapWrap.appendChild(mapCanvas);
			var legend = document.createElement("div");
			legend.className = "bmi-legend";
			mapWrap.appendChild(legend);
			el.appendChild(mapWrap);

			// iso2 -> row lookup + price range for the colour scale.
			var byIso2 = {}, mapPrices = [];
			rows.forEach(function (r) {
				var iso2 = ISO3TO2[r.iso_a3];
				var p = parseFloat(r.dollar_price);
				if (iso2 && isFinite(p)) { byIso2[iso2] = r; mapPrices.push(p); }
			});
			var pMin = Math.min.apply(null, mapPrices);
			var pMax = Math.max.apply(null, mapPrices);

			// Soft pastel green -> amber -> red scale (cheap -> expensive).
			function lerp(a, b, t) { return Math.round(a + (b - a) * t); }
			function scaleColor(p) {
				var t = pMax > pMin ? (p - pMin) / (pMax - pMin) : 0.5;
				var stops = [[183, 224, 160], [247, 233, 162], [240, 168, 160]];
				var seg = t <= 0.5 ? 0 : 1;
				var lt = t <= 0.5 ? t / 0.5 : (t - 0.5) / 0.5;
				var c0 = stops[seg], c1 = stops[seg + 1];
				return "rgb(" + lerp(c0[0], c1[0], lt) + "," +
					lerp(c0[1], c1[1], lt) + "," + lerp(c0[2], c1[2], lt) + ")";
			}
			var colorValues = {};
			Object.keys(byIso2).forEach(function (iso2) {
				colorValues[iso2] = scaleColor(parseFloat(byIso2[iso2].dollar_price));
			});

			function mapTooltip(code) {
				var r = byIso2[code];
				if (!r) return "";
				var flag = flagFor(code);
				var cmp = fmtCompare(pickRaw(r, state.cur));
				var cmpTxt = cmp === "Same price"
					? "about the same as " + CURRENCIES[state.cur].country
					: cmp + " than " + CURRENCIES[state.cur].country;
				return '<div class="bmi-maptip-name">' +
						(flag ? '<span class="bmi-flag">' + flag + "</span> " : "") + r.name + "</div>" +
					'<div class="bmi-maptip-price">' + fmtUSD(parseFloat(r.dollar_price)) + "</div>" +
					'<div class="bmi-maptip-cmp">' + cmpTxt + "</div>";
			}

			try {
				new window.jsVectorMap({
					selector: mapCanvas,
					map: "world_merc",
					zoomButtons: true,
					zoomOnScroll: false,
					backgroundColor: "transparent",
					regionStyle: {
						initial: { fill: "#e8eaed", stroke: "#ffffff", strokeWidth: 0.4 },
						hover: { fillOpacity: 0.85 }
					},
					series: { regions: [{ attribute: "fill", attributes: colorValues }] },
					onRegionTooltipShow: function (event, tooltip, code) {
						var html = mapTooltip(code);
						if (html) tooltip.text(html, true);
						else tooltip.text("No data", false);
					}
				});
			} catch (e) { mapWrap.style.display = "none"; }

			legend.innerHTML =
				'<span class="bmi-legend-cap">Cheaper</span>' +
				'<span class="bmi-legend-min">' + fmtUSD(pMin) + "</span>" +
				'<span class="bmi-legend-bar"></span>' +
				'<span class="bmi-legend-max">' + fmtUSD(pMax) + "</span>" +
				'<span class="bmi-legend-cap">Pricier</span>';
		}

		// Controls
		var controls = document.createElement("div");
		controls.className = "bmi-controls";
		var search = document.createElement("input");
		search.type = "search";
		search.className = "bmi-search";
		search.placeholder = "Search a country…";
		search.setAttribute("aria-label", "Search a country");
		var curSel = document.createElement("select");
		curSel.className = "bmi-select";
		curSel.setAttribute("aria-label", "Base currency");
		Object.keys(CURRENCIES).forEach(function (c) {
			var o = document.createElement("option");
			o.value = c; o.textContent = "vs " + c;
			if (c === baseCur) o.selected = true;
			curSel.appendChild(o);
		});
		var sortSel = document.createElement("select");
		sortSel.className = "bmi-select bmi-sort-mobile";
		sortSel.setAttribute("aria-label", "Sort by");
		[
			["price-desc", "Most expensive"],
			["price-asc", "Cheapest"],
			["val-desc", "Most overpriced"],
			["val-asc", "Best value"],
			["name-asc", "Country A–Z"]
		].forEach(function (opt) {
			var o = document.createElement("option");
			o.value = opt[0]; o.textContent = opt[1];
			sortSel.appendChild(o);
		});
		controls.appendChild(search);
		controls.appendChild(curSel);
		controls.appendChild(sortSel);
		el.appendChild(controls);

		// Table
		var wrap = document.createElement("div");
		wrap.className = "bmi-table-wrap";
		var table = document.createElement("table");
		table.className = "bmi-table";
		var COLS = [
			{ key: "rank", label: "#", sortable: false },
			{ key: "name", label: "Country", type: "str" },
			{ key: "dollar", label: "Price (USD)", type: "num" },
			{ key: "val", label: "Compared with the US", type: "num" }
		];
		var thead = document.createElement("thead");
		var htr = document.createElement("tr");
		COLS.forEach(function (col) {
			var th = document.createElement("th");
			th.textContent = col.label;
			if (col.sortable !== false) {
				th.innerHTML = col.label + ' <span class="bmi-arrow"></span>';
				th.dataset.key = col.key;
				th.style.cursor = "pointer";
			}
			htr.appendChild(th);
		});
		thead.appendChild(htr);
		table.appendChild(thead);
		var tbody = document.createElement("tbody");
		table.appendChild(tbody);
		wrap.appendChild(table);
		el.appendChild(wrap);

		// Footer
		var foot = document.createElement("p");
		foot.className = "bmi-foot";
		foot.innerHTML = 'Each figure is how much a Big Mac costs there compared with ' +
			CURRENCIES[baseCur].country + ', using market exchange rates — "more expensive" ' +
			'means it costs more than back home, "cheaper" means less. ' +
			'Source: <a href="https://github.com/TheEconomist/big-mac-data" rel="noopener" target="_blank">The Economist Big Mac index</a>.';
		el.appendChild(foot);

		var state = { sort: "dollar", dir: -1, q: "", cur: baseCur };

		// The "val" column compares each Big Mac price with the base country's, so
		// label it in plain language and track whichever country the dropdown picks.
		function setValHeader() {
			var th = htr.querySelector('th[data-key="val"]');
			if (th) {
				th.innerHTML = "Compared with " + CURRENCIES[state.cur].country +
					' <span class="bmi-arrow"></span>';
			}
		}
		setValHeader();

		function computed() {
			return rows.map(function (r) {
				return {
					name: r.name,
					iso: r.iso_a3,
					local: r.local_price,
					localCode: r.currency_code,
					dollar: parseFloat(r.dollar_price),
					val: parseFloat(pickRaw(r, state.cur))
				};
			});
		}

		function render() {
			var data = computed().filter(function (d) {
				return !state.q || d.name.toLowerCase().indexOf(state.q) !== -1;
			});
			data.sort(function (a, b) {
				var x, y;
				if (state.sort === "name") { x = a.name.toLowerCase(); y = b.name.toLowerCase(); }
				else { x = a[state.sort]; y = b[state.sort]; }
				if (x == null || (typeof x === "number" && isNaN(x))) return 1;
				if (y == null || (typeof y === "number" && isNaN(y))) return -1;
				if (x < y) return -1 * state.dir;
				if (x > y) return 1 * state.dir;
				return 0;
			});
			if (maxRows > 0) data = data.slice(0, maxRows);

			tbody.innerHTML = "";
			if (!data.length) {
				var tr0 = document.createElement("tr");
				var td0 = document.createElement("td");
				td0.colSpan = COLS.length;
				td0.className = "bmi-empty";
				td0.textContent = "No matching countries.";
				tr0.appendChild(td0);
				tbody.appendChild(tr0);
			}
			data.forEach(function (d, i) {
				var tr = document.createElement("tr");

				var tdRank = document.createElement("td");
				tdRank.textContent = i + 1;
				tr.appendChild(tdRank);

				var tdName = document.createElement("td");
				tdName.setAttribute("data-label", "Country");
				var flag = flagFor(ISO3TO2[d.iso]);
				tdName.innerHTML =
					(flag ? '<span class="bmi-flag" aria-hidden="true">' + flag + "</span>" : "") +
					'<span class="bmi-country"></span>' +
					'<div class="bmi-local"></div>';
				tdName.querySelector(".bmi-country").textContent = d.name;
				tdName.querySelector(".bmi-local").textContent =
					fmtMoney(d.local, d.localCode) + " local";
				tr.appendChild(tdName);

				var tdPrice = document.createElement("td");
				tdPrice.setAttribute("data-label", "Price (USD)");
				tdPrice.textContent = fmtUSD(d.dollar);
				tr.appendChild(tdPrice);

				var tdVal = document.createElement("td");
				tdVal.setAttribute("data-label", "Compared with " + CURRENCIES[state.cur].country);
				var cls = isNaN(d.val) ? "zero" : (Math.abs(d.val) < 0.0005 ? "zero" : (d.val > 0 ? "over" : "under"));
				var span = document.createElement("span");
				span.className = "bmi-val " + cls;
				span.textContent = fmtCompare(d.val);
				tdVal.appendChild(span);
				tr.appendChild(tdVal);

				tbody.appendChild(tr);
			});

			// header sort indicators
			htr.querySelectorAll("th[data-key]").forEach(function (th) {
				if (th.dataset.key === state.sort) {
					th.setAttribute("aria-sort", state.dir === 1 ? "ascending" : "descending");
					th.querySelector(".bmi-arrow").textContent = state.dir === 1 ? "▲" : "▼";
				} else {
					th.removeAttribute("aria-sort");
					var a = th.querySelector(".bmi-arrow");
					if (a) a.textContent = "";
				}
			});
		}

		// Events
		search.addEventListener("input", function () {
			state.q = search.value.trim().toLowerCase();
			render();
		});
		curSel.addEventListener("change", function () {
			state.cur = curSel.value;
			head.querySelector(".bmi-sub").textContent =
				(prettyDate ? "Updated " + prettyDate + " • " : "") +
				rows.length + " countries • how Big Mac prices compare with " + CURRENCIES[state.cur].country;
			setValHeader();
			renderStats(state.cur);
			foot.innerHTML = 'Each figure is how much a Big Mac costs there compared with ' +
				CURRENCIES[state.cur].country + ', using market exchange rates — "more expensive" ' +
				'means it costs more than back home, "cheaper" means less. ' +
				'Source: <a href="https://github.com/TheEconomist/big-mac-data" rel="noopener" target="_blank">The Economist Big Mac index</a>.';
			render();
		});
		sortSel.addEventListener("change", function () {
			var parts = sortSel.value.split("-");
			state.sort = parts[0] === "val" ? "val" : (parts[0] === "name" ? "name" : "dollar");
			state.dir = parts[1] === "asc" ? 1 : -1;
			render();
		});
		htr.querySelectorAll("th[data-key]").forEach(function (th) {
			th.addEventListener("click", function () {
				var key = th.dataset.key;
				if (state.sort === key) { state.dir *= -1; }
				else { state.sort = key; state.dir = key === "name" ? 1 : -1; }
				render();
			});
		});

		render();
	}

	function fail(el, msg) {
		el.innerHTML = '<div class="bmi-error"></div>';
		el.querySelector(".bmi-error").textContent = msg;
	}

	function init(el) {
		if (el.getAttribute("data-bmi-ready") === "1") return;
		el.setAttribute("data-bmi-ready", "1");
		var src = el.getAttribute("data-src");
		if (!src) { fail(el, "No data source configured."); return; }
		fetch(src, { cache: "no-cache" })
			.then(function (r) {
				if (!r.ok) throw new Error("HTTP " + r.status);
				return r.text();
			})
			.then(function (text) {
				var data = toObjects(parseCSV(text));
				if (!data.length) throw new Error("empty");
				buildWidget(el, data);
			})
			.catch(function (err) {
				fail(el, "Could not load the Big Mac Index data. " + (err && err.message ? "(" + err.message + ")" : ""));
			});
	}

	function boot() {
		var nodes = document.querySelectorAll(".bmi-widget");
		for (var i = 0; i < nodes.length; i++) init(nodes[i]);
	}

	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", boot);
	} else {
		boot();
	}
	// Expose for themes that inject widgets after load (e.g. AJAX page loads).
	window.BigMacIndexWidget = { init: init, boot: boot };
})();
