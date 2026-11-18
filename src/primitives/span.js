import { foreground, restoreStyles, style } from "../formatters/ansi.js";
import { defaultWeightForTone } from "../theme/colours.js";

// Inline spans use the same informational tone as hints by default.
const defaultTone = "info";

/**
 * Render an inline text span.
 *
 * @param  {string}  value
 *     Text to render.
 * @param  {string}  tone
 *     Colour tone for the span.
 * @param  {object}  options
 *     Rendering options.
 * @param  {boolean}  options.colour
 *     Whether ANSI colour should be applied.
 * @param  {string}  options.weight
 *     Optional ANSI style, defaulting to bold, or normal weight for the muted tone.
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
