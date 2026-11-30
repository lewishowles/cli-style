// @ts-check

import { bulletList } from "../primitives/bullet-list.js";
import { profiles } from "../profiles/profiles.js";
import { renderTextRole, textRoles } from "../theme/roles.js";

/**
 * Rendering options shared by pattern headings, tables, chips, text and status lines.
 *
 * @typedef {object} PatternOptions
 * @property {import("../shared-options.js").AccentOption} [accent]
 *     The accent colour used for headings and titles.
 * @property {import("../shared-options.js").ColourOption} [colour]
 *     Whether ANSI colour should be applied.
 * @property {import("../shared-options.js").ProfileOption} [profile]
 *     The output profile used for the pattern.
 * @property {import("../shared-options.js").ThemeOption} [theme]
 *     The terminal theme used for coloured text.
 * @property {import("../shared-options.js").UnicodeOption} [unicode]
 *     Whether Unicode symbols should be used.
 * @property {import("../shared-options.js").WidthOption} [width]
 *     The output width in terminal columns, used to wrap and fit the pattern's text.
 */

/**
 * Join a primary label and optional detail.
 *
 * @param  {string}  label
 *     Primary label.
 * @param  {*}  detail
 *     Optional detail value.
 * @param  {PatternOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Combined detail text.
 */
export function formatLabel(label, detail, options) {
	if (!isNonEmptyString(detail)) {
		return label;
	}

	if (!isNonEmptyString(label)) {
		return detail;
	}

	const separator = options.unicode === false ? " - " : " — ";

	return `${label}${separator}${detail}`;
}

/**
 * Check whether a value contains usable text.
 *
 * @param  {*}  value
 *     Value to check.
 * @returns  {value is string}
 *     Whether the value is a non-empty string.
 */
export function isNonEmptyString(value) {
	return typeof value === "string" && value !== "";
}

/**
 * Check whether a value is a non-array object.
 *
 * @param  {*}  value
 *     Value to check.
 * @returns  {boolean}
 *     Whether the value is a record.
 */
export function isRecord(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * Return usable text entries from an uncertain value.
 *
 * @param  {*}  values
 *     Values to normalise.
 * @returns  {string[]}
 *     Non-empty strings.
 */
export function normaliseStringList(values) {
	return Array.isArray(values) ? values.filter(isNonEmptyString) : [];
}

/**
 * Render a titled pattern section.
 *
 * @param  {string}  title
 *     Section title.
 * @param  {string[]}  lines
 *     Section content.
 * @param  {PatternOptions}  options
 *     Rendering options.
 * @param  {boolean}  listItems
 *     Whether to show each line as a bullet point, wrapped to the terminal
 *     width. Pass false for single values, commands, or numbered lines.
 * @returns  {string}
 *     Rendered section.
 */
export function renderSection(title, lines, options, listItems = true) {
	if (lines.length === 0) {
		return "";
	}

	const heading = options.profile === profiles.AGENT ? `## ${title}` : title;

	const content = listItems
		? bulletList(lines, {
				profile: options.profile,
				unicode: options.unicode,
				width: options.width,
			})
		: lines.join("\n");

	// Section headings take the heading style, except in CI output, which stays plain for logs and searches.
	const renderedHeading =
		options.profile === profiles.CI ? heading : renderTextRole(textRoles.HEADING, heading, options);

	return [renderedHeading, content].join("\n");
}

/**
 * Render a pattern title for the active profile.
 *
 * @param  {string}  title
 *     Pattern title.
 * @param  {PatternOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered title.
 */
export function renderTitle(title, options) {
	// Agent output marks the title as a Markdown heading.
	const heading = options.profile === profiles.AGENT ? `# ${title}` : title;

	// CI output is written for logs and searches, so its title stays plain.
	return options.profile === profiles.CI
		? heading
		: renderTextRole(textRoles.TITLE, heading, options);
}
