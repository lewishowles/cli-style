// @ts-check

import { expandTabs, foreground, padVisible, visibleWidth } from "../formatters/ansi.js";
import { chartColours } from "../theme/colours.js";

// Chart bars use the same compact default width as progress bars.
const defaultWidth = 20;

/**
 * One labelled value in a bar chart.
 *
 * @typedef {object} BarChartRow
 * @property {string} label
 *     The label shown beside the bar.
 * @property {"warning"} [tone]
 *     Mark a non-negative bar as a warning.
 * @property {number} value
 *     The value used to scale the bar.
 */

/**
 * Options for a chart with a shared bar scale.
 *
 * @typedef {object} BarChartOptions
 * @property {number} [barWidth]
 *     The number of characters used by the largest bar.
 * @property {import("../shared-options.js").ColourOption} [colour]
 *     Whether ANSI colour should be applied.
 * @property {BarChartRow[]} [rows]
 *     The labelled values to render.
 * @property {import("../shared-options.js").ThemeOption} [theme]
 *     The terminal theme used for chart colours.
 * @property {import("../shared-options.js").UnicodeOption} [unicode]
 *     Whether Unicode bar characters should be used.
 */

/**
 * Render multiple labelled values against a shared scale.
 *
 * @param  {BarChartOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered bar chart.
 */
export function barChart(options = {}) {
	const rows = normaliseRows(options.rows);

	if (rows.length === 0) {
		return "";
	}

	const labelWidth = Math.max(...rows.map((row) => visibleWidth(row.label)));
	const maximum = Math.max(...rows.map((row) => Math.abs(row.value)), 1);
	const width = normaliseWidth(options.barWidth);

	return rows.map((row) => renderRow(row, labelWidth, maximum, width, options)).join("\n");
}

/**
 * Return rows with usable labels and values.
 *
 * @param  {BarChartRow[] | undefined}  rows
 *     Requested chart rows.
 * @returns  {BarChartRow[]}
 *     Valid chart rows.
 */
function normaliseRows(rows) {
	if (!Array.isArray(rows)) {
		return [];
	}

	return rows
		.filter(
			(row) =>
				row !== null &&
				typeof row === "object" &&
				typeof row.label === "string" &&
				row.label !== "" &&
				Number.isFinite(row.value),
		)
		.map((row) => ({ ...row, label: expandTabs(row.label) }));
}

/**
 * Return a usable integer bar width.
 *
 * @param  {number | undefined}  width
 *     Requested bar width.
 * @returns  {number}
 *     Positive integer width.
 */
function normaliseWidth(width) {
	if (typeof width !== "number" || !Number.isFinite(width)) {
		return defaultWidth;
	}

	return Math.max(Math.floor(width), 1);
}

/**
 * Render one aligned chart row.
 *
 * @param  {BarChartRow}  row
 *     Chart row.
 * @param  {number}  labelWidth
 *     Shared label width.
 * @param  {number}  maximum
 *     Largest absolute chart value.
 * @param  {number}  width
 *     Maximum bar width.
 * @param  {BarChartOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered chart row.
 */
function renderRow(row, labelWidth, maximum, width, options) {
	const barWidth = Math.round((Math.abs(row.value) / maximum) * width);
	const symbol = options.unicode === false ? "#" : "█";
	const bar = symbol.repeat(barWidth).padEnd(width, " ");
	const label = padVisible(row.label, labelWidth);

	if (options.colour !== true) {
		return `${label}  ${bar} ${row.value}`;
	}

	const renderedLabel = foreground(label, chartColours.label, options);

	const renderedBar =
		barWidth === 0 ? "" : foreground(bar.slice(0, barWidth), barColour(row), options);

	const barPadding = bar.slice(barWidth);
	const renderedValue = foreground(String(row.value), chartColours.value, options);

	return `${renderedLabel}  ${renderedBar}${barPadding} ${renderedValue}`;
}

/**
 * Return the colour for a chart row.
 *
 * @param  {BarChartRow}  row
 *     Chart row.
 * @returns  {string}
 *     Colour token or hex value.
 */
function barColour(row) {
	if (row.value < 0) {
		return chartColours.barNegative;
	}

	if (row.tone === "warning") {
		return chartColours.barWarning;
	}

	return chartColours.barPositive;
}
