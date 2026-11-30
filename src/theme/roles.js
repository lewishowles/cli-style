// @ts-check

import { foreground, restoreStyles, style } from "../formatters/ansi.js";
import { colourTokens, themes } from "./colours.js";

// The kinds of text a renderer or user can name, such as a heading or a placeholder, so they never pick colours themselves.
export const textRoles = {
	ANNOTATION: "annotation",
	COMMAND: "command",
	HEADING: "heading",
	HINT: "hint",
	PLACEHOLDER: "placeholder",
	PROMPT: "prompt",
	SECONDARY: "secondary",
	TEXT: "text",
	TITLE: "title",
};

// The styles each role uses: bold, italic, muted text, or the accent colour.
/** @type {Record<string, { attributes: string[], colour?: string }>} */
const roleStyles = {
	[textRoles.ANNOTATION]: { attributes: [], colour: colourTokens.muted },
	[textRoles.COMMAND]: { attributes: ["bold"] },
	[textRoles.HEADING]: { attributes: [], colour: colourTokens.accent },
	[textRoles.HINT]: { attributes: ["italic"], colour: colourTokens.muted },
	[textRoles.PLACEHOLDER]: { attributes: [], colour: colourTokens.muted },
	[textRoles.PROMPT]: { attributes: [], colour: colourTokens.muted },
	[textRoles.SECONDARY]: { attributes: [], colour: colourTokens.muted },
	[textRoles.TEXT]: { attributes: [] },
	[textRoles.TITLE]: { attributes: ["bold"], colour: colourTokens.accent },
};

/**
 * Render text according to a named role and the resolved terminal options.
 *
 * @param  {string}  role
 *     One of the public text roles.
 * @param  {string}  value
 *     Text to render.
 * @param  {Partial<Pick<import("../create-cli-style.js").ResolvedCliStyleOptions, "accent" | "colour" | "profile" | "theme">>}  options
 *     Resolved colour, theme, profile, and accent options.
 * @returns  {string}
 *     Styled text, or the original text when colour is off or the profile is plain or JSON.
 * @throws  {RangeError}
 *     When the role is not one of the public text roles.
 */
export function renderTextRole(role, value, options = {}) {
	if (!Object.hasOwn(roleStyles, role)) {
		throw new RangeError(`Unknown text role: ${String(role)}`);
	}

	const roleStyle = roleStyles[role];

	if (options.colour !== true || options.profile === "json" || options.profile === "plain") {
		return value;
	}

	const roleColour = resolveRoleColour(roleStyle, options);

	const wrappers = roleStyle.attributes.map(
		(attribute) => (/** @type {string} */ text) => style(text, attribute, options),
	);

	// Colour opens first so every quiet role, including hints, starts with the same dim or grey code.
	if (roleColour !== undefined) {
		wrappers.unshift((text) => foreground(text, roleColour, options));
	}

	if (wrappers.length === 0) {
		return value;
	}

	const openingCodes = wrappers.map((wrap) => wrap(""));

	let renderedValue = restoreStyles(value, openingCodes);

	for (const wrap of [...wrappers].reverse()) {
		renderedValue = wrap(renderedValue);
	}

	return renderedValue;
}

/**
 * Pick the colour a role draws: the muted token for quiet roles, the accent for titles and headings.
 *
 * @param  {{attributes: string[], colour?: string}}  roleStyle
 *     The role's entry from roleStyles.
 * @param  {Partial<Pick<import("../create-cli-style.js").ResolvedCliStyleOptions, "accent" | "theme">>}  options
 *     Resolved theme and optional accent.
 * @returns  {string|undefined}
 *     A colour token or direct colour value, or undefined when the role has no colour.
 */
function resolveRoleColour(roleStyle, options) {
	if (roleStyle.colour === undefined || roleStyle.colour === colourTokens.muted) {
		return roleStyle.colour;
	}

	return resolveAccent(options);
}

/**
 * Pick the user's accent colour for the current theme, or the theme's own accent when none was set.
 *
 * @param  {Partial<Pick<import("../create-cli-style.js").ResolvedCliStyleOptions, "accent" | "theme">>}  options
 *     Resolved theme and optional accent.
 * @returns  {string}
 *     A colour token or direct colour value.
 */
function resolveAccent(options) {
	if (options.accent === undefined) {
		return colourTokens.accent;
	}

	if (typeof options.accent === "string") {
		return options.accent;
	}

	return options.theme === themes.LIGHT ? options.accent.light : options.accent.dark;
}
