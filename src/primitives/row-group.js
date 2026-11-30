import { expandTabs, visibleWidth } from "../formatters/ansi.js";
import { getResultSymbol } from "../theme/results.js";
import { row } from "./row.js";

/**
 * A row entry with its own rendering options. labelWidth is left out because
 * the group sets one shared label width for every row.
 *
 * @typedef {Omit<import("./row.js").RowOptions, "labelWidth"> & {label: string, value?: string}} RowGroupEntry
 */

/**
 * Rendering options shared by a group of rows. Group options apply to every
 * row. result is set per row because the shared label width only counts each
 * row's own result symbol.
 *
 * @typedef {Omit<import("./row.js").RowOptions, "result"> & {rows?: RowGroupEntry[]}} RowGroupOptions
 */

/**
 * Render related labelled values against a shared label width.
 *
 * @param  {RowGroupOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered row group.
 */
export function rowGroup(options = {}) {
	const rows = normaliseRows(options.rows);

	if (rows.length === 0) {
		return "";
	}

	const labelWidth = Math.max(
		...rows.map((entry) => displayedLabelWidth(entry, options)),
		options.labelWidth ?? 0,
	);

	return rows
		.map((entry) =>
			row(entry.label, entry.value ?? "", {
				...options,
				...entry,
				labelWidth,
			}),
		)
		.join("\n");
}

/**
 * Return rows with usable labels.
 *
 * @param  {RowGroupEntry[]|undefined}  rows
 *     Requested row entries.
 * @returns  {RowGroupEntry[]}
 *     Valid row entries.
 */
function normaliseRows(rows) {
	if (!Array.isArray(rows)) {
		return [];
	}

	return rows.filter(
		(entry) =>
			entry !== null &&
			typeof entry === "object" &&
			typeof entry.label === "string" &&
			entry.label !== "",
	);
}

/**
 * Count the columns a row's label fills, including its result symbol when it
 * has one.
 *
 * @param  {RowGroupEntry}  entry
 *     Row entry.
 * @param  {RowGroupOptions}  options
 *     Group rendering options.
 * @returns  {number}
 *     The number of terminal columns the label takes up.
 */
function displayedLabelWidth(entry, options) {
	// A JavaScript caller can still pass an empty string, which means no result.
	if (typeof entry.result !== "string" || entry.result.length === 0) {
		return visibleWidth(expandTabs(entry.label));
	}

	const entryOptions = {
		...options,
		...entry,
	};

	const symbol = getResultSymbol(entry.result, entryOptions);

	return visibleWidth(expandTabs([symbol, entry.label].join(" ")));
}
