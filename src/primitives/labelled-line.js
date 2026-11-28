// @ts-check

import { expandTabs, foreground, restoreStyles, style, visibleWidth } from "../formatters/ansi.js";
import { wrapText } from "../formatters/wrap.js";
import { defaultWeightForTone } from "../theme/colours.js";

// Falls back to the informational tone when no colour token is given.
const defaultColour = "info";

// Sits between the colon-terminated prefix and the message.
const messageSeparator = " ";

/**
 * Rendering options for a labelled line.
 *
 * @typedef {object} LabelledLineOptions
 * @property {import("../shared-options.js").ColourOption} [colour]
 *     Whether ANSI colour should be applied.
 * @property {string} [icon]
 *     An icon shown before the label.
 * @property {import("../shared-options.js").ThemeOption} [theme]
 *     The terminal theme used for the prefix colour.
 * @property {string} [tone]
 *     The colour token for the icon and label; defaults to "info".
 * @property {import("../shared-options.js").WidthOption} [width]
 *     Total line width used to calculate the message width.
 * @property {boolean} [wrap]
 *     Set to false to keep the message on one line instead of wrapping it.
 * @property {import("../shared-options.js").WidthOption} [wrapWidth]
 *     The column width at which the message wraps; takes priority over width.
 */

/**
 * Render an icon, label, and message as one wrapped line.
 *
 * @param  {string}  label
 *     Label shown before the message; omit for an unlabelled line.
 * @param  {string}  message
 *     Message text.
 * @param  {LabelledLineOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered labelled line.
 */
export function labelledLine(label = "", message = "", options = {}) {
	const prefixText = createPrefix(label, options);
	const prefix = renderPrefix(prefixText, options);
	const messageText = expandTabs(String(message));

	if (prefix === "") {
		return messageText;
	}

	if (options.wrap === false) {
		return `${prefix}${messageSeparator}${messageText}`;
	}

	const wrapWidth = resolveWrapWidth(prefix, options);
	const messageLines = wrapText(messageText, wrapWidth);
	const continuationIndent = " ".repeat(visibleWidth(prefix) + visibleWidth(messageSeparator));
	const wrappedMessage = messageLines.join(`\n${continuationIndent}`);

	return `${prefix}${messageSeparator}${wrappedMessage}`;
}

/**
 * Colour the icon and label prefix in the line's tone when colour is on.
 *
 * @param  {string}  prefix
 *     Icon and label prefix. The icon or label may already hold colour.
 * @param  {LabelledLineOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Prefix, coloured when requested.
 */
function renderPrefix(prefix, options) {
	if (prefix === "") {
		return prefix;
	}

	if (options.colour !== true) {
		return prefix;
	}

	// The caller's tone, or "info" when none is given.
	const tone = resolveColour(options);

	// The prefix's weight: bold, or normal for muted lines.
	const weight = defaultWeightForTone(tone);

	// The prefix with its weight and the line's colour switched back on after a coloured icon
	// or label, so the rest of the prefix keeps them.
	const restoredPrefix = restoreStyles(prefix, [
		style("", weight, options),
		foreground("", tone, options),
	]);

	// The whole prefix in the line's colour, ready for its weight.
	const colouredPrefix = foreground(restoredPrefix, tone, options);

	return style(colouredPrefix, weight, options);
}

/**
 * Build the icon and label prefix. The icon or label may already hold colour.
 *
 * @param  {string}  label
 *     Label text.
 * @param  {LabelledLineOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Icon and label joined with a colon and space, or an empty string when both are empty.
 */
function createPrefix(label, options) {
	const labelText = expandTabs(String(label));
	const icon = typeof options.icon === "string" ? expandTabs(options.icon) : "";
	const labelPart = labelText === "" ? "" : `${labelText}:`;

	return [icon, labelPart].filter((part) => part !== "").join(" ");
}

/**
 * Pick the prefix's colour token.
 *
 * @param  {LabelledLineOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Colour token, defaulting to "info" when no tone is given.
 */
function resolveColour(options) {
	if (typeof options.tone === "string" && options.tone !== "") {
		return options.tone;
	}

	return defaultColour;
}

/**
 * Work out how wide the message can be before it wraps.
 *
 * @param  {string}  prefix
 *     The icon and label prefix as it will be printed, including any colour.
 * @param  {LabelledLineOptions}  options
 *     Rendering options.
 * @returns  {number|undefined}
 *     Explicit or derived wrap width, or undefined to use wrapText's own default.
 */
function resolveWrapWidth(prefix, options) {
	if (options.wrapWidth !== undefined) {
		return options.wrapWidth;
	}

	if (options.width !== undefined && Number.isFinite(options.width)) {
		return Math.max(1, options.width - visibleWidth(prefix) - visibleWidth(messageSeparator));
	}

	return undefined;
}
