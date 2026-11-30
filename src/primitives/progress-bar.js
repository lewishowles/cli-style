// @ts-check

import { foreground } from "../formatters/ansi.js";
import { getToneColour } from "../theme/colours.js";

// Progress bars balance useful resolution with compact terminal output.
const defaultWidth = 20;

// Success is the default tone for work progressing normally.
const defaultTone = "success";

// Invalid maxima fall back to a percentage-friendly range.
const defaultMaximum = 100;

/**
 * Options for a single progress bar.
 *
 * @typedef {object} ProgressBarOptions
 * @property {number} [barWidth]
 *     The number of characters used by the bar.
 * @property {import("../shared-options.js").ColourOption} [colour]
 *     Whether ANSI colour should be applied.
 * @property {number} [max]
 *     The maximum progress value.
 * @property {import("../shared-options.js").ThemeOption} [theme]
 *     The terminal theme used for the bar colours.
 * @property {import("../shared-options.js").ResultToneOption} [tone]
 *     The colour of completed progress.
 * @property {import("../shared-options.js").UnicodeOption} [unicode]
 *     Whether Unicode bar characters should be used.
 * @property {number} [value]
 *     The current progress value.
 */

/**
 * Render a single value against a maximum.
 *
 * @param  {ProgressBarOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered progress bar.
 */
export function progressBar(options = {}) {
	const maximum = normaliseMaximum(options.max);
	const value = normaliseValue(options.value);
	const width = normaliseWidth(options.barWidth);
	const ratio = Math.min(Math.max(value / maximum, 0), 1);
	const filledWidth = Math.round(width * ratio);
	const emptyWidth = width - filledWidth;
	const symbols = barSymbols(options);
	const filled = symbols.filled.repeat(filledWidth);
	const empty = symbols.empty.repeat(emptyWidth);
	const percentage = Math.round(ratio * 100);
	const numericText = `${percentage}% (${value}/${maximum})`;

	if (options.colour !== true) {
		return `[${filled}${empty}] ${numericText}`;
	}

	const tone = options.tone && getToneColour(options.tone) !== null ? options.tone : defaultTone;
	const renderedFilled = filled === "" ? "" : foreground(filled, tone, options);
	const renderedEmpty = empty === "" ? "" : foreground(empty, "muted", options);

	return `[${renderedFilled}${renderedEmpty}] ${numericText}`;
}

/**
 * Return progress characters for the active capability.
 *
 * @param  {ProgressBarOptions}  options
 *     Rendering options.
 * @returns  {{filled: string, empty: string}}
 *     Filled and empty progress symbols.
 */
function barSymbols(options) {
	if (options.unicode === false) {
		return {
			empty: "-",
			filled: "#",
		};
	}

	return {
		empty: "░",
		filled: "█",
	};
}

/**
 * Return a usable maximum.
 *
 * @param  {number | undefined}  maximum
 *     Requested maximum.
 * @returns  {number}
 *     Positive finite maximum.
 */
function normaliseMaximum(maximum) {
	if (typeof maximum !== "number" || !Number.isFinite(maximum) || maximum <= 0) {
		return defaultMaximum;
	}

	return maximum;
}

/**
 * Return a usable progress value.
 *
 * @param  {number | undefined}  value
 *     Requested progress value.
 * @returns  {number}
 *     Finite progress value.
 */
function normaliseValue(value) {
	return typeof value === "number" && Number.isFinite(value) ? value : 0;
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
