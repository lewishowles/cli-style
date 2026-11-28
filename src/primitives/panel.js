// @ts-check

import {
	background,
	expandTabs,
	foreground,
	restoreStyles,
	visibleWidth,
} from "../formatters/ansi.js";
import { defaultWidth } from "../formatters/width.js";
import { wrapText } from "../formatters/wrap.js";
import { profiles } from "../profiles/profiles.js";
import { panelColours } from "../theme/colours.js";
import { renderTextRole, textRoles } from "../theme/roles.js";

// The narrowest panel that still leaves one column for content beside the accent and padding.
const minimumWidth = 6;

// Info is the neutral semantic accent for grouped explanatory content.
const defaultTone = "info";

/**
 * @typedef {Exclude<keyof typeof import("../theme/colours.js").panelColours, "background" | "border" | "body">} PanelToneOption
 *     A panel tone, such as "info" or "danger", which sets the colour of a panel's left edge.
 */

/**
 * Options for a grouped panel.
 *
 * @typedef {object} PanelOptions
 * @property {import("../shared-options.js").AccentOption} [accent]
 *     The accent colour for the title.
 * @property {import("../shared-options.js").ColourOption} [colour]
 *     Whether ANSI colour should be applied.
 * @property {string[]} [lines]
 *     The lines shown inside the panel. Longer lines wrap to fit.
 * @property {import("../shared-options.js").ProfileOption} [profile]
 *     The output profile used for the panel.
 * @property {import("../shared-options.js").ThemeOption} [theme]
 *     The terminal theme used for the panel colours.
 * @property {string} [title]
 *     An optional heading shown above the lines.
 * @property {PanelToneOption} [tone]
 *     The colour of the panel's left edge. Defaults to info.
 * @property {import("../shared-options.js").UnicodeOption} [unicode]
 *     Whether Unicode symbols should be used.
 * @property {import("../shared-options.js").WidthOption} [width]
 *     Total panel width, including the left bar and padding; defaults to 80 columns.
 *     Widths below 6 are raised to 6, which leaves room for one character of content.
 */

/**
 * Render a grouped block with a semantic left accent.
 *
 * @param  {PanelOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered panel.
 */
export function panel(options = {}) {
	const lines = options.lines ?? [];

	if (options.profile === profiles.CI) {
		return expandTabs(
			[...(options.title === undefined ? [] : [options.title]), ...lines].join("\n"),
		);
	}

	const width = Math.max(options.width ?? defaultWidth, minimumWidth);
	const panelLines = ["", ...(options.title === undefined ? [] : [options.title]), ...lines, ""];

	return panelLines
		.flatMap((line, index) =>
			renderLine(line, width, index === 1 && options.title !== undefined, options),
		)
		.join("\n");
}

/**
 * Render one content line, wrapped across as many panel lines as it needs.
 *
 * @param  {string}  line
 *     Content line.
 * @param  {number}  width
 *     Total panel width.
 * @param  {boolean}  isTitle
 *     Whether the line is the panel title.
 * @param  {PanelOptions}  options
 *     Rendering options.
 * @returns  {string[]}
 *     The panel lines, each exactly `width` columns wide, unless a wide character
 *     does not fit in a panel at its minimum width.
 */
function renderLine(line, width, isTitle, options) {
	const accent = options.unicode === false ? "|" : "▌";
	const contentWidth = width - 5;
	// Whether this line is drawn with ANSI colour.
	const useColour = options.colour === true;

	return wrapText(line, contentWidth).map((visibleLine) => {
		// Spaces that fill the line to the content width on screen. A wide character can
		// overflow a very narrow panel, so the count never drops below zero.
		const padding = " ".repeat(Math.max(0, contentWidth - visibleWidth(visibleLine)));

		// The title line takes the title style; body lines keep the panel's body colour.
		const renderedLine = isTitle
			? renderTextRole(textRoles.TITLE, visibleLine, options)
			: visibleLine;

		// The line with its inner margins, ready for the panel colours.
		const content = `  ${renderedLine}${padding}  `;

		if (!useColour) {
			return `${accent}${content}`;
		}

		const renderedAccent = renderPanelColour(accent, options);

		// The content with the panel colours switched back on wherever coloured text inside
		// switches them off, so the panel background carries on to the right edge.
		const restoredContent = restoreStyles(content, [
			background("", panelColours.background, options),
			foreground("", panelColours.body, options),
		]);

		const renderedContent = foreground(
			background(restoredContent, panelColours.background, options),
			panelColours.body,
			options,
		);

		return `${renderedAccent}${renderedContent}`;
	});
}

/**
 * Apply the panel's semantic colour.
 *
 * @param  {string}  value
 *     Panel text to colour.
 * @param  {PanelOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Coloured panel text.
 */
function renderPanelColour(value, options) {
	const tone = panelColours[options.tone ?? defaultTone] ?? panelColours[defaultTone];

	return foreground(value, tone, options);
}
