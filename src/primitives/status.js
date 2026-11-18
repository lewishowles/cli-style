import { foreground, restoreStyles, style } from "../formatters/ansi.js";
import { defaultWeightForTone } from "../theme/colours.js";
import { getResultSymbol, getResultToken, resultTypes } from "../theme/results.js";
import { renderTextRole, textRoles } from "../theme/roles.js";

/**
 * Render a result status line.
 *
 * @param  {string}  resultType
 *     Result type to render.
 * @param  {string}  detail
 *     Optional detail text.
 * @param  {object}  options
 *     Rendering options.
 * @param  {boolean}  options.colour
 *     Whether ANSI colour should be applied.
 * @param  {string}  options.label
 *     Optional text label override.
 * @param  {boolean}  options.unicode
 *     Whether Unicode symbols should be used.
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
