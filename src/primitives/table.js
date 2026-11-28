// @ts-check

import { expandTabs, padVisible, sliceVisible, visibleWidth } from "../formatters/ansi.js";
import { defaultWidth, minimumWidth, normaliseWidth } from "../formatters/width.js";
import { renderTextRole, textRoles } from "../theme/roles.js";

// Columns use a compact but readable gap.
const columnSeparator = "  ";

/**
 * A labelled column with an optional width cap.
 *
 * @typedef {object} TableColumn
 * @property {string} key
 *     The field to read from each row.
 * @property {string} label
 *     The column heading, also used as the label in the narrow layout.
 * @property {number} [maxWidth]
 *     The widest the column may grow, in characters.
 * @property {"wrap" | "truncate"} [overflow]
 *     How values wider than maxWidth show: "truncate" (the default) cuts them short
 *     with an ellipsis, and "wrap" moves the rest onto further lines.
 */

/**
 * A table record whose fields are read by column key.
 *
 * @typedef {Record<string, unknown>} TableRow
 */

/**
 * Options for a table with a narrow-width fallback.
 *
 * @typedef {object} TableOptions
 * @property {import("../shared-options.js").AccentOption} [accent]
 *     The accent colour for the column headings.
 * @property {import("../shared-options.js").ColourOption} [colour]
 *     Whether ANSI colour should be applied.
 * @property {TableColumn[]} [columns]
 *     The columns to show, in order.
 * @property {import("../shared-options.js").ProfileOption} [profile]
 *     The output profile used for table text.
 * @property {TableRow[]} [rows]
 *     The records to show.
 * @property {import("../shared-options.js").ThemeOption} [theme]
 *     The terminal theme used for table text.
 * @property {import("../shared-options.js").UnicodeOption} [unicode]
 *     Whether Unicode rule characters should be used.
 * @property {import("../shared-options.js").WidthOption} [width]
 *     Available output width.
 */

/**
 * Render tabular data with a narrow-width key/value fallback.
 *
 * @param  {TableOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered table.
 */
export function table(options = {}) {
	const columns = normaliseColumns(options.columns);
	const rows = normaliseRows(options.rows);

	if (columns.length === 0 || rows.length === 0) {
		return "";
	}

	const widths = columnWidths(columns, rows);

	const naturalWidth =
		widths.reduce((total, width) => total + width, 0) +
		columnSeparator.length * (columns.length - 1);

	const requestedWidth =
		options.width !== undefined && Number.isFinite(options.width) ? options.width : undefined;

	// Let a requested width smaller than minimumWidth pass through unclamped.
	const minimumTableWidth =
		requestedWidth === undefined
			? minimumWidth
			: Math.max(1, Math.min(requestedWidth, minimumWidth));

	const availableWidth = normaliseWidth(requestedWidth, {
		defaultWidth,
		minWidth: minimumTableWidth,
	});

	if (naturalWidth > availableWidth) {
		return renderBlocks(columns, rows, options);
	}

	return renderTable(columns, rows, widths, options);
}

/**
 * Return columns with usable keys and labels.
 *
 * @param  {TableColumn[]|undefined}  columns
 *     Requested columns.
 * @returns  {TableColumn[]}
 *     Valid columns.
 */
function normaliseColumns(columns) {
	if (!Array.isArray(columns)) {
		return [];
	}

	return columns
		.filter(
			(column) =>
				column !== null &&
				typeof column === "object" &&
				typeof column.key === "string" &&
				column.key !== "" &&
				typeof column.label === "string" &&
				column.label !== "",
		)
		.map((column) => ({ ...column, label: expandTabs(column.label) }));
}

/**
 * Return object records suitable for rendering.
 *
 * @param  {TableRow[]|undefined}  rows
 *     Requested rows.
 * @returns  {TableRow[]}
 *     Valid rows.
 */
function normaliseRows(rows) {
	if (!Array.isArray(rows)) {
		return [];
	}

	return rows.filter((row) => row !== null && typeof row === "object");
}

/**
 * Calculate the display width of each column.
 *
 * @param  {TableColumn[]}  columns
 *     Table columns.
 * @param  {TableRow[]}  rows
 *     Table records.
 * @returns  {number[]}
 *     Column widths.
 */
function columnWidths(columns, rows) {
	return columns.map((column) => {
		const naturalWidth = Math.max(
			visibleWidth(column.label),
			...rows.map((row) => visibleWidth(cellValue(row[column.key]))),
		);

		const maxWidth = columnMaxWidth(column);

		return maxWidth === null ? naturalWidth : Math.min(naturalWidth, maxWidth);
	});
}

/**
 * Return a column's configured width cap, if any.
 *
 * @param  {TableColumn}  column
 *     Table column.
 * @returns  {number|null}
 *     Normalised maxWidth, or null when the column has none.
 */
function columnMaxWidth(column) {
	if (column.maxWidth === undefined || !Number.isFinite(column.maxWidth) || column.maxWidth < 1) {
		return null;
	}

	return normaliseWidth(column.maxWidth, {
		defaultWidth: 1,
		minWidth: 1,
	});
}

/**
 * Split a cell's value into the lines it renders as within a fixed-width column.
 *
 * @param  {string}  value
 *     Cell value.
 * @param  {Pick<TableColumn, "overflow">}  column
 *     Table column, read for its overflow mode.
 * @param  {number}  width
 *     Column width.
 * @returns  {string[]}
 *     Lines the cell renders as, each no wider on screen than the column
 *     unless one character is wider than the whole column. A value that does
 *     not fit is cut to one line with a trailing ellipsis, or split across
 *     lines when the column's overflow is 'wrap'. Coloured text keeps its
 *     colour on every line.
 */
function columnLines(value, column, width) {
	if (visibleWidth(value) <= width) {
		return [value];
	}

	if (column.overflow === "wrap") {
		const lines = [];

		let remaining = value;

		while (remaining !== "") {
			let { head, tail } = sliceVisible(remaining, width);

			if (visibleWidth(head) === 0 && tail !== "") {
				// In a one-column cell, a two-column character gets a line of its own so wrapping always moves forward.
				({ head, tail } = sliceVisible(remaining, 2));
			}

			lines.push(head);
			remaining = tail;
		}

		return lines;
	}

	return [`${sliceVisible(value, width - 1).head}…`];
}

/**
 * Render a wide aligned table.
 *
 * @param  {TableColumn[]}  columns
 *     Table columns.
 * @param  {TableRow[]}  rows
 *     Table records.
 * @param  {number[]}  widths
 *     Column widths.
 * @param  {TableOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered table.
 */
function renderTable(columns, rows, widths, options) {
	const header = columns
		.map((column, index) => {
			const headerLine = columnLines(column.label, { overflow: "truncate" }, widths[index])[0];

			return renderHeader(padColumn(headerLine, widths[index], index, columns.length), options);
		})
		.join(columnSeparator);

	const ruleCharacter = options.unicode === false ? "-" : "─";
	const rule = widths.map((width) => ruleCharacter.repeat(width)).join(columnSeparator);

	// The rule under the header, dimmed so it stays behind the text.
	const renderedRule = renderTextRole(textRoles.SECONDARY, rule, options);

	const body = rows.flatMap((row) => {
		const lines = columns.map((column, index) =>
			columnLines(cellValue(row[column.key]), column, widths[index]),
		);

		const lineCount = Math.max(...lines.map((column) => column.length));

		return Array.from(
			{
				length: lineCount,
			},
			(_, lineIndex) =>
				columns
					.map((column, index) =>
						renderCell(
							padColumn(lines[index][lineIndex] ?? "", widths[index], index, columns.length),
							index,
							options,
						),
					)
					.join(columnSeparator),
		);
	});

	return [header, renderedRule, ...body].join("\n");
}

/**
 * Pad columns except the final visible value.
 *
 * @param  {string}  value
 *     Column text.
 * @param  {number}  width
 *     Calculated column width.
 * @param  {number}  index
 *     Zero-based column position.
 * @param  {number}  columnCount
 *     Total visible columns.
 * @returns  {string}
 *     Padded column text.
 */
function padColumn(value, width, index, columnCount) {
	return index === columnCount - 1 ? value : padVisible(value, width);
}

/**
 * Render records as separated key/value blocks.
 *
 * @param  {TableColumn[]}  columns
 *     Table columns.
 * @param  {TableRow[]}  rows
 *     Table records.
 * @param  {TableOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered key/value blocks.
 */
function renderBlocks(columns, rows, options) {
	const labelWidth = Math.max(...columns.map((column) => visibleWidth(column.label)));

	return rows
		.map((row) =>
			columns
				.map((column) => {
					const label = renderHeader(padVisible(column.label, labelWidth), options);
					const value = renderCell(cellValue(row[column.key]), 0, options);

					return `${label}${columnSeparator}${value}`;
				})
				.join("\n"),
		)
		.join("\n\n");
}

/**
 * Convert a cell value to display text.
 *
 * @param  {*}  value
 *     Cell value.
 * @returns  {string}
 *     Display text.
 */
function cellValue(value) {
	return value === null || value === undefined ? "" : expandTabs(String(value));
}

/**
 * Render table header text.
 *
 * @param  {string}  value
 *     Header text.
 * @param  {TableOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered header.
 */
function renderHeader(value, options) {
	return renderTextRole(textRoles.HEADING, value, options);
}

/**
 * Render table cell text.
 *
 * @param  {string}  value
 *     Cell text.
 * @param  {number}  columnIndex
 *     Zero-based column position.
 * @param  {TableOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered cell.
 */
function renderCell(value, columnIndex, options) {
	// The first column names the row, so it reads as normal text; later columns are dimmed detail.
	const role = columnIndex === 0 ? textRoles.TEXT : textRoles.SECONDARY;

	return renderTextRole(role, value, options);
}
