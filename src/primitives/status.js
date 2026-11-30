import { foreground, restoreStyles, style } from "../formatters/ansi.js";
import { defaultWeightForTone } from "../theme/colours.js";
import { getResultSymbol, getResultToken, resultTypes } from "../theme/results.js";
import { renderTextRole, textRoles } from "../theme/roles.js";

/**
 * Rendering options for a result status line.
 *
 * @typedef {object} StatusOptions
 * @property {import("../shared-options.js").ColourOption} [colour]
 *     Whether ANSI colour should be applied.
 * @property {string} [label]
 *     Text to show instead of the result type's label.
 * @property {import("../shared-options.js").ProfileOption} [profile]
 *     The output profile used for the detail text.
 * @property {import("../shared-options.js").ThemeOption} [theme]
 *     The terminal theme used for the status colours.
 * @property {import("../shared-options.js").UnicodeOption} [unicode]
 *     Whether Unicode symbols should be used.
 */

/**
 * Render a result status line.
 *
 * @param  {import("../theme/results.js").ResultType}  resultType
 *     Result type to render.
 * @param  {string}  detail
 *     Optional detail text.
 * @param  {StatusOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered status line.
 */
export function status(resultType = resultTypes.UNKNOWN, detail = "", options = {}) {
	const token = getResultToken(resultType);
	const symbol = getResultSymbol(resultType, options);

	const label =
		typeof options.label === "string" && options.label !== "" ? options.label : token.label;

	const prefix = `${symbol} ${label}`;
	const detailText = detail === "" ? "" : ` ${detail}`;

	if (options.colour !== true) {
		return `${prefix}${detailText}`;
	}

	// The prefix's weight: bold, or normal for muted statuses.
	const weight = defaultWeightForTone(token.tone);

	// The prefix with its weight and tone switched back on after a coloured label.
	const restoredPrefix = restoreStyles(prefix, [
		style("", weight, options),
		foreground("", token.tone, options),
	]);

	// The whole prefix in the status tone, then at its weight.
	const colouredPrefix = foreground(restoredPrefix, token.tone, options);
	const renderedPrefix = style(colouredPrefix, weight, options);

	return detailText === ""
		? renderedPrefix
		: `${renderedPrefix}${renderTextRole(textRoles.SECONDARY, detailText, options)}`;
}
