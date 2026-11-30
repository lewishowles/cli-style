// @ts-check

import { foreground, restoreStyles, style } from "../formatters/ansi.js";
import { defaultWeightForTone } from "../theme/colours.js";

// Inline spans use the same informational tone as hints by default.
const defaultTone = "info";

/**
 * Rendering options for an inline text span.
 *
 * @typedef {object} SpanOptions
 * @property {import("../shared-options.js").ColourOption} [colour]
 *     Whether ANSI colour should be applied.
 * @property {import("../shared-options.js").ThemeOption} [theme]
 *     The terminal theme used for the span's colours.
 * @property {string} [weight]
 *     ANSI style; defaults to bold, or normal for the muted tone.
 */

/**
 * Render an inline text span.
 *
 * @param  {string}  value
 *     Text to render.
 * @param  {string}  tone
 *     Colour tone for the span.
 * @param  {SpanOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered span.
 */
export function span(value = "", tone = defaultTone, options = {}) {
	if (options.colour !== true) {
		return value;
	}

	// The weight the options ask for, otherwise bold, or normal weight for muted spans.
	const weight = options.weight ?? defaultWeightForTone(tone);

	// The text with the span's weight and tone switched back on after any coloured text.
	const restoredValue = restoreStyles(value, [
		style("", weight, options),
		foreground("", tone, options),
	]);

	const renderedValue = foreground(restoredValue, tone, options);

	return style(renderedValue, weight, options);
}
