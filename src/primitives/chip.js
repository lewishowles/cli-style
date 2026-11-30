// @ts-check

import { background, foreground, restoreStyles, style } from "../formatters/ansi.js";
import { chipColours } from "../theme/colours.js";

// Chip style used when the requested tone is not configured.
const fallbackTone = "neutral";

/**
 * Rendering options for a compact label chip.
 *
 * @typedef {object} ChipOptions
 * @property {import("../shared-options.js").ColourOption} [colour]
 *     Whether ANSI colour should be applied.
 * @property {import("../shared-options.js").ThemeOption} [theme]
 *     The terminal theme: "dark" or "light" picks the chip colours, and "auto" leaves the chip unstyled.
 */

/**
 * Render a compact label chip.
 *
 * @param  {string}  label
 *     Label text to render.
 * @param  {string}  tone
 *     Chip tone to use.
 * @param  {ChipOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered chip.
 */
export function chip(label, tone = fallbackTone, options = {}) {
	// Chip tones are any string a user passes, so an unknown tone looks up as missing and falls back to the neutral chip.
	const palette =
		/** @type {Record<string, (typeof chipColours)[keyof typeof chipColours] | undefined>} */ (
			chipColours
		);

	const token = palette[tone] ?? chipColours[fallbackTone];

	if (options.colour !== true || options.theme === "auto") {
		return `[${label}]`;
	}

	// The label with the chip's fill, bold and tone switched back on after any coloured text,
	// so the rest of the chip keeps its look.
	const restoredLabel = restoreStyles(label, [
		background("", token.background, options),
		style("", "bold", options),
		foreground("", token.foreground, options),
	]);

	const paddedLabel = ` ${restoredLabel} `;
	const colouredLabel = foreground(paddedLabel, token.foreground, options);
	const boldLabel = style(colouredLabel, "bold", options);

	return background(boldLabel, token.background, options);
}
