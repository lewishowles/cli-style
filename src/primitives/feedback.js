import { getResultSymbol, resultTypes } from "../theme/results.js";
import { renderTextRole, textRoles } from "../theme/roles.js";
import { labelledLine } from "./labelled-line.js";
import { panel } from "./panel.js";

/**
 * Rendering options for an informational hint.
 *
 * @typedef {object} HintOptions
 * @property {import("../shared-options.js").ColourOption} [colour]
 *     Whether ANSI colour should be applied.
 * @property {string} [icon]
 *     The icon shown before the Hint label; defaults to "i".
 * @property {import("../shared-options.js").ProfileOption} [profile]
 *     The output profile used for the hint text.
 * @property {import("../shared-options.js").ThemeOption} [theme]
 *     The terminal theme used for the hint text.
 * @property {import("../shared-options.js").WidthOption} [width]
 *     Total line width used to wrap the hint.
 * @property {boolean} [wrap]
 *     Whether the hint text wraps onto further lines.
 * @property {import("../shared-options.js").WidthOption} [wrapWidth]
 *     The column at which the hint text wraps; takes priority over width.
 */

/**
 * Rendering options for an empty-state message.
 *
 * @typedef {object} EmptyStateOptions
 * @property {import("../shared-options.js").ColourOption} [colour]
 *     Whether ANSI colour should be applied.
 * @property {import("../shared-options.js").ProfileOption} [profile]
 *     The output profile used for the title.
 * @property {import("../shared-options.js").ThemeOption} [theme]
 *     The terminal theme used for the title.
 * @property {import("../shared-options.js").UnicodeOption} [unicode]
 *     Whether Unicode symbols should be used.
 */

/**
 * Rendering options for a structured error block.
 *
 * @typedef {object} ErrorBlockOptions
 * @property {import("../shared-options.js").AccentOption} [accent]
 *     The accent colour for the panel title.
 * @property {import("../shared-options.js").ColourOption} [colour]
 *     Whether ANSI colour should be applied.
 * @property {import("../shared-options.js").ProfileOption} [profile]
 *     The output profile used for the panel.
 * @property {import("../shared-options.js").ThemeOption} [theme]
 *     The terminal theme used for the panel colours.
 * @property {import("../shared-options.js").UnicodeOption} [unicode]
 *     Whether Unicode symbols should be used.
 * @property {import("../shared-options.js").WidthOption} [width]
 *     Total panel width, including the left bar and padding; defaults to 80 columns.
 */

/**
 * Render an informational hint.
 *
 * @param  {string}  message
 *     Hint text.
 * @param  {HintOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered hint.
 */
export function hint(message = "", options = {}) {
	// The hint style dims the whole line, so the label and icon get no colour of their own.
	const line = labelledLine("Hint", message, {
		icon: "i",
		...options,
		colour: false,
	});

	return renderTextRole(textRoles.HINT, line, options);
}

/**
 * Render an empty-state message.
 *
 * @param  {string}  title
 *     Empty-state title.
 * @param  {string}  detail
 *     Optional supporting detail.
 * @param  {EmptyStateOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered empty state.
 */
export function emptyState(title = "No results", detail = "", options = {}) {
	const symbol = getResultSymbol(resultTypes.SKIPPED, options);
	const prefix = `${symbol} ${title}`;
	const detailText = detail === "" ? "" : ` ${detail}`;

	if (options.colour !== true) {
		return `${prefix}${detailText}`;
	}

	// The symbol and title in the quiet secondary style. They are not bold, so they stay quiet
	// when the secondary style falls back to dim.
	const renderedPrefix = renderTextRole(textRoles.SECONDARY, prefix, options);

	return `${renderedPrefix}${detailText}`;
}

/**
 * Render a structured error block.
 *
 * @param  {string}  title
 *     Error title.
 * @param  {string[]}  lines
 *     Supporting error details.
 * @param  {ErrorBlockOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered error block.
 */
export function errorBlock(title = "Failed", lines = [], options = {}) {
	const symbol = getResultSymbol(resultTypes.FAILED, options);
	const detailLines = Array.isArray(lines) ? lines : [];

	return panel({
		...options,
		lines: detailLines,
		title: `${symbol} Error: ${title}`,
		tone: "danger",
	});
}
