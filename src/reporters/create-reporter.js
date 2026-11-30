import { isNonEmptyString } from "../patterns/helpers.js";
import { divider } from "../primitives/divider.js";
import { status as renderStatus } from "../primitives/status.js";
import {
	getHighestSeverityResult,
	getResultToken,
	resultTypes,
	severityOrder,
} from "../theme/results.js";

// Reporter output default options.
const reporterDefaults = {
	colour: false,
	unicode: true,
	verbose: false,
};

/**
 * Settings shared by every line in a reporter.
 *
 * @typedef {object} ReporterOptions
 * @property {import("../shared-options.js").ColourOption} [colour] Whether ANSI colour is applied.
 * @property {import("../shared-options.js").ProfileOption} [profile] The output profile used for detail text.
 * @property {import("../shared-options.js").ThemeOption} [theme] The terminal theme used for colours.
 * @property {import("../shared-options.js").UnicodeOption} [unicode] Whether Unicode symbols are used.
 * @property {boolean} [verbose] Whether groups include their detail rows by default.
 */

/**
 * Settings for a reporter divider, including its line and label styling.
 *
 * @typedef {Omit<import("../primitives/divider.js").DividerOptions, "label">} ReporterDividerOptions
 */

/**
 * Settings for a reporter section or status line.
 *
 * @typedef {Omit<import("../primitives/status.js").StatusOptions, "label">} ReporterStatusOptions
 */

/**
 * A result row in a reporter group.
 *
 * @typedef {object} ReporterGroupItem
 * @property {string} [detail] Supporting text shown when the group is verbose.
 * @property {string} [label] The row label. Without one, the row shows the result's own label, such as "Success".
 * @property {import("../theme/results.js").ResultType} [result] The row's result, such as "success" or "failed", which sets its symbol and colour. An unrecognised result shows as unknown.
 */

/**
 * A group row with display text and a recognised result ready to render.
 *
 * @typedef {object} NormalisedReporterGroupItem
 * @property {string} detail Supporting text, or an empty string.
 * @property {string} label The row label or the result's own label.
 * @property {import("../theme/results.js").ResultType} result The recognised result, or "unknown".
 */

/**
 * Settings for a reporter group's summary line and detail rows.
 *
 * @typedef {object} ReporterGroupSummary
 * @property {import("../theme/results.js").ResultType} [result] The group's result. Without one, the group takes the worst result among its rows.
 * @property {string} [summary] The summary text. Without one, the group counts its rows, such as "2 failed, 1 success".
 * @property {boolean} [verbose] Whether this group shows its detail rows. Without one, the group follows the reporter's verbose setting.
 */

/**
 * Settings for a reporter group, combining status line styling with its summary settings.
 *
 * @typedef {ReporterStatusOptions & ReporterGroupSummary} ReporterGroupOptions
 */

/**
 * A reporter that collects rendered output and returns the text each method adds.
 *
 * @typedef {object} Reporter
 * @property {(label: string, detail?: string, options?: ReporterDividerOptions) => string} divider Adds a phase divider.
 * @property {(label: string, items?: ReporterGroupItem[], options?: ReporterGroupOptions) => string} group Adds a group summary and optional detail rows.
 * @property {string[]} lines The rendered entries so far, one per method call. A verbose group's entry spans several lines.
 * @property {() => string} render Joins the collected lines with newlines.
 * @property {(label: string, detail?: string, options?: ReporterStatusOptions) => string} section Adds a section heading.
 * @property {(resultType: import("../theme/results.js").ResultType, label: string, detail?: string, options?: ReporterStatusOptions) => string} status Adds a result status line.
 */

/**
 * Create a pure string reporter for grouped CLI output.
 *
 * @param  {ReporterOptions}  options
 *     Rendering and reporter options.
 * @returns  {Reporter}
 *     Reporter helpers.
 */
export function createReporter(options = {}) {
	const reporterOptions = {
		...reporterDefaults,
		...options,
	};

	/** @type {string[]} */
	const lines = [];

	return {
		divider: (label, detail = "", dividerOptions = {}) =>
			append(
				lines,
				renderReporterDivider(label, detail, {
					...reporterOptions,
					...dividerOptions,
				}),
			),
		group: (label, items = [], groupOptions = {}) =>
			append(
				lines,
				renderGroup(label, items, {
					...reporterOptions,
					...groupOptions,
				}),
			),
		lines,
		render: () => lines.join("\n"),
		section: (label, detail = "", sectionOptions = {}) =>
			append(
				lines,
				renderSection(label, detail, {
					...reporterOptions,
					...sectionOptions,
				}),
			),
		status: (resultType, label, detail = "", statusOptions = {}) =>
			append(
				lines,
				renderReporterStatus(resultType, label, detail, {
					...reporterOptions,
					...statusOptions,
				}),
			),
	};
}

/**
 * Render a reporter phase divider.
 *
 * @param  {string}  label
 *     Divider label.
 * @param  {string}  detail
 *     Optional supporting detail.
 * @param  {ReporterDividerOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered divider.
 */
export function renderReporterDivider(label, detail = "", options = {}) {
	return divider({
		...options,
		label: formatLabel(label, detail),
	});
}

/**
 * Render a reporter group without mutating a reporter instance.
 *
 * @param  {string}  label
 *     Group label.
 * @param  {ReporterGroupItem[]}  items
 *     Child result rows.
 * @param  {ReporterGroupOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered group.
 */
export function renderGroup(label, items = [], options = {}) {
	const normalisedItems = normaliseItems(items);

	const resultType =
		options.result ?? getHighestSeverityResult(normalisedItems.map((item) => item.result));

	const summary = options.summary ?? summariseItems(normalisedItems);
	const groupLine = renderReporterStatus(resultType, label, summary, options);

	if (options.verbose !== true || normalisedItems.length === 0) {
		return groupLine;
	}

	const detailLines = normalisedItems.map((item) => {
		const line = renderReporterStatus(item.result, item.label, item.detail, options);

		return `  ${line}`;
	});

	return [groupLine, ...detailLines].join("\n");
}

/**
 * Render a reporter section heading.
 *
 * @param  {string}  label
 *     Section label.
 * @param  {string}  detail
 *     Optional detail.
 * @param  {ReporterStatusOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered section row.
 */
export function renderSection(label, detail = "", options = {}) {
	return renderReporterStatus(resultTypes.INFO, label, detail, options);
}

/**
 * Render one reporter status row.
 *
 * @param  {import("../theme/results.js").ResultType}  resultType
 *     Result type.
 * @param  {string}  label
 *     Row label.
 * @param  {string}  detail
 *     Optional detail.
 * @param  {ReporterStatusOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered status row.
 */
export function renderReporterStatus(resultType, label, detail = "", options = {}) {
	return renderStatus(resultType, detail, {
		...options,
		label,
	});
}

/**
 * Append a rendered line to the reporter state.
 *
 * @param  {string[]}  lines
 *     Reporter lines.
 * @param  {string}  value
 *     Rendered value.
 * @returns  {string}
 *     Appended value.
 */
function append(lines, value) {
	lines.push(value);

	return value;
}

/**
 * Combine a label and optional detail for compact phase dividers.
 *
 * @param  {string}  label
 *     Main label.
 * @param  {string}  detail
 *     Optional supporting detail.
 * @returns  {string}
 *     Combined label.
 */
function formatLabel(label, detail) {
	if (!isNonEmptyString(detail)) {
		return label;
	}

	return `${label} · ${detail}`;
}

/**
 * Drop group entries that are not objects, and give each remaining row a label, a detail
 * string and a recognised result.
 *
 * @param  {ReporterGroupItem[]}  items
 *     The group rows passed to the reporter.
 * @returns  {NormalisedReporterGroupItem[]}
 *     Rows ready to render, each with display text and a result of "unknown" when the
 *     original was missing or not recognised.
 */
function normaliseItems(items) {
	if (!Array.isArray(items)) {
		return [];
	}

	return items
		.filter((item) => item !== null && typeof item === "object")
		.map((item) => {
			const token = /** @type {{ label: string }} */ (
				getResultToken(item.result ?? resultTypes.UNKNOWN)
			);

			return {
				detail: isNonEmptyString(item.detail) ? /** @type {string} */ (item.detail) : "",
				label: isNonEmptyString(item.label) ? /** @type {string} */ (item.label) : token.label,
				result:
					token === getResultToken(resultTypes.UNKNOWN)
						? resultTypes.UNKNOWN
						: (item.result ?? resultTypes.UNKNOWN),
			};
		});
}

/**
 * Summarise grouped items by result label.
 *
 * @param  {NormalisedReporterGroupItem[]}  items
 *     Normalised group items.
 * @returns  {string}
 *     Human-readable count summary.
 */
function summariseItems(items) {
	if (items.length === 0) {
		return "";
	}

	const counts = new Map();

	for (const item of items) {
		counts.set(item.result, (counts.get(item.result) ?? 0) + 1);
	}

	return [...counts.entries()]
		.sort(([left], [right]) => resultPriority(left) - resultPriority(right))
		.map(([resultType, count]) => formatCount(resultType, count))
		.join(", ");
}

/**
 * Format a result count.
 *
 * @param  {string}  resultType
 *     Result type.
 * @param  {number}  count
 *     Result count.
 * @returns  {string}
 *     Count label.
 */
function formatCount(resultType, count) {
	const token = /** @type {{ label: string }} */ (getResultToken(resultType));
	const label = token.label.toLowerCase();

	return `${count} ${label}`;
}

/**
 * Resolve a result's severity index.
 *
 * @param  {string}  resultType
 *     Result type.
 * @returns  {number}
 *     Priority index.
 */
function resultPriority(resultType) {
	const highestResult = getHighestSeverityResult([resultType]);

	return severityOrder.indexOf(highestResult);
}
