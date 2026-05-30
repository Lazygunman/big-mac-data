/*!
 * Big Mac Index Widget — vanilla JS, no dependencies.
 * Initialises every .bmi-widget on the page, fetches a CSV (raw GitHub file or
 * published Google Sheet), keeps the most recent date and renders a searchable,
 * sortable, mobile-first ranking. Re-runs are safe (idempotent per element).
 */
(function () {
	"use strict";

	var CURRENCIES = {
		USD: { label: "US dollar", symbol: "$" },
		EUR: { label: "euro", symbol: "€" },
		GBP: { label: "British pound", symbol: "£" },
		JPY: { label: "Japanese yen", symbol: "¥" },
		CNY: { label: "Chinese yuan", symbol: "¥" }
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

		el.classList.add("bmi-auto-dark");
		el.innerHTML = "";

		// Header
		var head = document.createElement("div");
		head.className = "bmi-head";
		head.innerHTML =
			(title ? '<h2 class="bmi-title"></h2>' : "") +
			'<p class="bmi-sub"></p>';
		if (title) head.querySelector(".bmi-title").textContent = title;
		head.querySelector(".bmi-sub").textContent =
			(prettyDate ? "Updated " + prettyDate + " • " : "") +
			rows.length + " countries • valuation vs the " + CURRENCIES[baseCur].label;
		el.appendChild(head);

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
			["val-desc", "Most overvalued"],
			["val-asc", "Most undervalued"],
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
			{ key: "val", label: "Valuation", type: "num" }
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
		foot.innerHTML = 'Positive = local currency overvalued vs the ' +
			CURRENCIES[baseCur].label + '; negative = undervalued. ' +
			'Source: <a href="https://github.com/TheEconomist/big-mac-data" rel="noopener" target="_blank">The Economist Big Mac index</a>.';
		el.appendChild(foot);

		var state = { sort: "dollar", dir: -1, q: "", cur: baseCur };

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
				tdVal.setAttribute("data-label", "vs " + state.cur);
				var cls = isNaN(d.val) ? "zero" : (Math.abs(d.val) < 0.0005 ? "zero" : (d.val > 0 ? "over" : "under"));
				var span = document.createElement("span");
				span.className = "bmi-val " + cls;
				span.textContent = fmtPct(d.val);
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
				rows.length + " countries • valuation vs the " + CURRENCIES[state.cur].label;
			foot.innerHTML = 'Positive = local currency overvalued vs the ' +
				CURRENCIES[state.cur].label + '; negative = undervalued. ' +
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
