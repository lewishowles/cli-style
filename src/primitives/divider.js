// @ts-check

import { expandTabs, foreground, visibleWidth } from "../formatters/ansi.js";

// Dividers use enough width to read as a section break in compact output.
const defaultWidth = 40;

// Hyphen keeps the divider stable in plain and ASCII-only terminals.
const defaultCharacter = "-";

// Divider colour should expose the border token in diagnostic output.
const defaultColour = "border";

/**
 * Rendering options for a horizontal divider.
 *
 * @typedef {object} DividerOptions
 * @property {string} [character]
 *     The character to repeat.
 * @property {import("../shared-options.js").ColourOption} [colour]
 *     Whether ANSI colour should be applied.
 * @property {string} [dividerColour]
 *     The colour token for the divider.
 * @property {import("../shared-options.js").WidthOption} [dividerWidth]
 *     The divider width in columns.
 * @property {string} [label]
 *     An optional label shown before the divider line.
 * @property {string} [labelColour]
 *     The colour token for the label.
 * @property {import("../shared-options.js").ThemeOption} [theme]
 *     The terminal theme used for the divider colours.
 */

/**
 * Render a horizontal divider.
 *
 * @param  {DividerOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered divider.
 */
export function divider(options = {}) {
	const character = options.character ?? defaultCharacter;
	const label = expandTabs(options.label ?? "");
	const width = options.dividerWidth ?? defaultWidth;
	const lineWidth = Math.max(width - visibleWidth(label) - labelGap(label), 0);
	const line = character.repeat(lineWidth);
	const output = label === "" ? line : `${label} ${line}`;

	if (options.colour !== true) {
		return output;
	}

	if (label === "") {
		return foreground(line, options.dividerColour ?? defaultColour, options);
	}

	const renderedLabel = foreground(label, options.labelColour ?? "info", options);
	const renderedLine = foreground(line, options.dividerColour ?? defaultColour, options);

	return `${renderedLabel} ${renderedLine}`;
}

/**
 * Return the label spacing used inside the requested divider width.
 *
 * @param  {string}  label
 *     Divider label.
 * @returns  {number}
 *     Width reserved for label gap.
 */
function labelGap(label) {
	return label === "" ? 0 : 1;
}
