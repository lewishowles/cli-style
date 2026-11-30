import { expandTabs, foreground, padVisible, visibleWidth } from "../formatters/ansi.js";
import { wrapText } from "../formatters/wrap.js";
import { getResultSymbol, getResultToken } from "../theme/results.js";
import { renderTextRole, textRoles } from "../theme/roles.js";

// Rows use a compact gap that still reads cleanly in plain terminals.
const defaultSeparator = "  ";

// Keeps a wrapped value within a typical narrow terminal column.
const defaultWrapWidth = 64;

// Avoid character-per-line wrapping when labels leave no useful value width.
const minimumWrapWidth = 10;

/**
 * Rendering options for a labelled value row.
 *
 * @typedef {object} RowOptions
 * @property {import("../shared-options.js").ColourOption} [colour]
 *     Whether ANSI colour should be applied.
 * @property {string} [labelColour]
 *     The colour token for the label.
 * @property {import("../shared-options.js").WidthOption} [labelWidth]
 *     Minimum label width before the separator.
 * @property {import("../shared-options.js").ProfileOption} [profile]
 *     The output profile; json and plain turn off the dimmed label colour used
 *     when neither labelColour nor result is set.
 * @property {import("../theme/results.js").ResultType} [result]
 *     A result state whose symbol and colour appear with the row.
 * @property {string} [separator]
 *     Text between the label and value.
 * @property {import("../shared-options.js").ThemeOption} [theme]
 *     The terminal theme used for the row colours.
 * @property {import("../shared-options.js").UnicodeOption} [unicode]
 *     Whether Unicode result symbols should be used.
 * @property {string} [valueColour]
 *     The colour token for the value.
 * @property {import("../shared-options.js").WidthOption} [width]
 *     Total row width used to calculate the available value width. When a long
 *     label leaves less than the minimum wrap width, the value stays on one line.
 * @property {boolean} [wrap]
 *     Set to false to keep the value on one line instead of wrapping it.
 * @property {import("../shared-options.js").WidthOption} [wrapWidth]
 *     The column width at which the value wraps; takes priority over width.
 */

/**
 * Render a labelled value row.
 *
 * @param  {string}  label
 *     Label text to render.
 * @param  {string}  value
 *     Value text to render.
 * @param  {RowOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered row.
 */
export function row(label, value = "", options = {}) {
	const resultToken = resolveResultToken(options);
	const displayLabel = expandTabs(renderDisplayLabel(label, resultToken, options));
	const labelWidth = Math.max(visibleWidth(displayLabel), options.labelWidth ?? 0);
	const labelText = padVisible(displayLabel, labelWidth);
	const renderedLabel = renderLabel(labelText, options);

	if (value === "") {
		return renderedLabel;
	}

	// The value as text with tabs turned into spaces, used for both the one-line and the wrapped row.
	const expandedValue = expandTabs(String(value));
	const renderedValue = renderValue(expandedValue, options);
	const separator = expandTabs(options.separator ?? defaultSeparator);
	const unwrappedRow = `${renderedLabel}${separator}${renderedValue}`;

	if (options.wrap === false) {
		return unwrappedRow;
	}

	const availableWrapWidth =
		options.width !== undefined && Number.isFinite(options.width)
			? options.width - labelWidth - visibleWidth(separator)
			: defaultWrapWidth;

	const hasExplicitWrapWidth = options.wrapWidth !== undefined && options.wrapWidth !== null;

	if (!hasExplicitWrapWidth && availableWrapWidth < minimumWrapWidth) {
		return unwrappedRow;
	}

	const wrapWidth = options.wrapWidth ?? availableWrapWidth;

	const valueLines = wrapText(expandedValue, wrapWidth);
	const continuationIndent = " ".repeat(labelWidth + visibleWidth(separator));
	const renderedValueLines = valueLines.map((line) => renderValue(line, options));
	const wrappedValue = renderedValueLines.join(`\n${continuationIndent}`);

	return `${renderedLabel}${separator}${wrappedValue}`;
}

/**
 * Resolve the row's optional result token.
 *
 * @param  {RowOptions}  options
 *     Rendering options.
 * @returns  {ReturnType<typeof getResultToken>|null}
 *     Result token when a row result is provided.
 */
function resolveResultToken(options) {
	// A JavaScript caller can still pass an empty string, which means no result.
	if (typeof options.result !== "string" || options.result.length === 0) {
		return null;
	}

	return getResultToken(options.result);
}

/**
 * Render the visible row label, including any result symbol.
 *
 * @param  {string}  label
 *     Label text to render.
 * @param  {ReturnType<typeof getResultToken>|null}  resultToken
 *     Optional result token.
 * @param  {RowOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Label text with any result prefix.
 */
function renderDisplayLabel(label, resultToken, options) {
	if (resultToken === null) {
		return label;
	}

	const symbol = getResultSymbol(options.result, options);

	return `${symbol} ${label}`;
}

/**
 * Render a row label.
 *
 * @param  {string}  label
 *     Label text to render.
 * @param  {RowOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered label.
 */
function renderLabel(label, options) {
	if (options.colour !== true) {
		return label;
	}

	// A colour from the caller or the row's result wins over the default dimmed label.
	const colour = getLabelColour(options);

	return colour === undefined
		? renderTextRole(textRoles.SECONDARY, label, options)
		: foreground(label, colour, options);
}

/**
 * Render a row value.
 *
 * @param  {string}  value
 *     Value text to render.
 * @param  {RowOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered value.
 */
function renderValue(value, options) {
	if (options.colour !== true) {
		return value;
	}

	const colour = getValueColour(options);

	if (colour === undefined) {
		return value;
	}

	return foreground(value, colour, options);
}

/**
 * Resolve the colour token for the row label.
 *
 * @param  {RowOptions}  options
 *     Rendering options.
 * @returns  {string|undefined}
 *     Colour token for the label, or undefined when the label uses the
 *     default dimmed style.
 */
function getLabelColour(options) {
	if (options.labelColour !== undefined) {
		return options.labelColour;
	}

	// A JavaScript caller can still pass an empty string, which means no result.
	if (typeof options.result === "string" && options.result.length > 0) {
		return getResultToken(options.result).tone;
	}

	return undefined;
}

/**
 * Resolve the colour token for the row value.
 *
 * @param  {RowOptions}  options
 *     Rendering options.
 * @returns  {string|undefined}
 *     Colour token for the value.
 */
function getValueColour(options) {
	if (options.valueColour !== undefined) {
		return options.valueColour;
	}

	// A JavaScript caller can still pass an empty string, which means no result.
	if (typeof options.result === "string" && options.result.length > 0) {
		return getResultToken(options.result).tone;
	}

	return undefined;
}
