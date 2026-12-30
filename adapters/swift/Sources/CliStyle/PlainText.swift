import CoreFoundation
import Foundation

/// Render cli-style output in plain text when the command is missing or cannot start.
enum PlainText {
	/// The renderers that have their own plain layouts.
	private static let layouts: [String: ([String: Any]) -> String] = [
		"bullet-list": bulletList,
		"chip": chip,
		"compact-data-table": compactDataTable,
		"confirmation-result": confirmationResult,
		"divider": divider,
		"empty-state": emptyState,
		"error-block": errorBlock,
		"help": help,
		"hint": hint,
		"labelled-line": labelledLine,
		"panel": panel,
		"quote-block": quoteBlock,
		"row": row,
		"row-group": rowGroup,
		"span": span,
		"status": status,
		"step": step,
		"table": table,
	]

	/// ASCII markers and default labels match those in `src/theme/results.js`.
	private static let statusTokens: [String: (marker: String, label: String)] = [
		"failed": ("x", "Failed"),
		"info": (">", "Info"),
		"partial": ("!", "Partial"),
		"skipped": ("-", "Skipped"),
		"success": ("OK", "Success"),
		"unchanged": ("-", "Unchanged"),
		"warning": ("!", "Warning"),
	]

	/// Confirmation outcomes use the same labels and markers as the Python layout.
	private static let confirmationTokens: [String: (marker: String, label: String)] = [
		"cancelled": ("-", "Cancelled"),
		"confirmed": ("OK", "Confirmed"),
		"declined": ("!", "Declined"),
		"failed": ("x", "Failed"),
	]

	/// Step markers take precedence over the shared result markers.
	private static let stepMarkers = ["complete": "OK", "current": "...", "pending": "-"]

	/// Unicode scalars that occupy two terminal columns in the Python layout.
	private static let wideScalar = try? NSRegularExpression(pattern: #"\p{ea=W}|\p{ea=F}"#)

	/// Use the renderer's plain layout when available and indented field lines otherwise.
	///
	/// - Parameter renderer: The renderer name accepted by the cli-style command.
	/// - Parameter data: The fields supplied to the renderer.
	static func render(_ renderer: String, data: [String: Any]) -> String {
		if let layout = layouts[renderer] {
			return layout(data)
		}

		// Omit unset fields at the top level and keep the contents of nested records.
		let fields = data.compactMapValues(nonEmptyValue)

		return recordLines(fields).joined(separator: "\n")
	}

	/// Put the title and each error detail on separate lines.
	///
	/// - Parameter data: The error title and optional detail lines.
	private static func errorBlock(_ data: [String: Any]) -> String {
		// The default applies when the title is absent or null.
		let title = unwrapped(data["title"]).map { plainValue($0) } ?? "Failed"
		let details = (data["lines"] as? [Any] ?? []).map { plainValue($0) }

		return (["x Error: \(title)"] + details).joined(separator: "\n")
	}

	/// Show a help screen with a blank line at each end.
	///
	/// - Parameter data: The optional title, tagline, usage, sections, examples and hint.
	private static func help(_ data: [String: Any]) -> String {
		// The first empty line leaves room above the title.
		var lines = [""] + nonEmptyStrings([data["title"], data["tagline"]])

		appendCommands(to: &lines, heading: "Usage", commands: data["usage"])

		for section in data["sections"] as? [[String: Any]] ?? [] {
			appendSection(to: &lines, section: section)
		}

		appendCommands(to: &lines, heading: "Examples", commands: data["examples"])

		if let hint = data["hint"] as? String, !hint.isEmpty {
			// Indent every hint line, including those after an explicit line break.
			lines += ["", "  " + indentAfterLineBreaks(hint, by: 2)]
		}

		lines.append("")

		return lines.joined(separator: "\n")
	}

	/// Prefix a hint and align continuation lines under its message.
	///
	/// - Parameter data: The message and optional icon. An empty icon leaves the label on its own.
	private static func hint(_ data: [String: Any]) -> String {
		// Use the default icon only when the field is absent.
		let icon = (data["icon"] ?? "i") as? String ?? ""
		let prefix = icon.isEmpty ? "Hint: " : "\(icon) Hint: "
		let message = data["message"] as? String ?? ""

		return prefix + indentAfterLineBreaks(message, by: displayWidth(prefix))
	}

	/// Return the span content for use on its own or inside another renderer.
	///
	/// - Parameter data: The value and any styling options supplied by the caller.
	private static func span(_ data: [String: Any]) -> String {
		plainValue(data["value"])
	}

	/// Show the ASCII marker, label and optional detail for a result.
	///
	/// - Parameter data: The result type and any label and detail the caller supplies.
	private static func status(_ data: [String: Any]) -> String {
		// Unsupported types use the same marker and label as an unknown result.
		let type = data["type"] as? String ?? ""
		let token = statusTokens[type] ?? (marker: "?", label: "Unknown")
		let label = data["label"] as? String ?? ""
		let detail = plainValue(data["detail"])

		return nonEmptyStrings([token.marker, label.isEmpty ? token.label : label, detail])
			.joined(separator: " ")
	}

	/// Add a help heading when there are commands to show below it.
	///
	/// - Parameter lines: The help lines to extend.
	/// - Parameter heading: The heading to show above the commands.
	/// - Parameter commands: One or more commands, without their prompt prefix.
	private static func appendCommands(to lines: inout [String], heading: String, commands: Any?) {
		// A single command uses the same layout as a list.
		let entries = commands as? [Any?] ?? [commands]
		let commandLines = nonEmptyStrings(entries).map { "  % \($0)" }

		if !commandLines.isEmpty {
			lines += ["", heading] + commandLines
		}
	}

	/// Add a help section and align descriptions within it.
	///
	/// - Parameter lines: The help lines to extend.
	/// - Parameter section: The optional heading and its command or option rows.
	private static func appendSection(to lines: inout [String], section: [String: Any]) {
		guard let rows = section["rows"] as? [[String: Any]], !rows.isEmpty else {
			return
		}

		// Every description starts two columns after the widest term.
		let terms = rows.map { $0["term"] as? String ?? "" }
		let widths = terms.map(displayWidth)
		let termWidth = widths.max() ?? 0
		let heading = section["heading"] as? String ?? ""

		lines.append("")
		if !heading.isEmpty {
			lines.append(heading.prefix(1).uppercased() + heading.dropFirst())
		}

		for index in rows.indices {
			// An annotation follows the description or stands on its own.
			let row = rows[index]
			let description = nonEmptyStrings([row["description"], row["annotation"]]).joined(
				separator: " ")
			let term = "  " + terms[index]

			guard !description.isEmpty else {
				lines.append(term)
				continue
			}

			let gap = String(repeating: " ", count: termWidth - widths[index] + 2)
			lines.append(term + gap + indentAfterLineBreaks(description, by: termWidth + 4))
		}
	}

	/// Put a label and optional result marker beside its value.
	///
	/// - Parameter data: The label, value, result, separator and minimum label width.
	private static func row(_ data: [String: Any]) -> String {
		formatRow(
			rowLabel(data), width: columnCount(data["labelWidth"]) ?? 0,
			value: data["value"], separator: data["separator"])
	}

	/// Align related rows at a shared label width.
	///
	/// - Parameter data: The rows, shared separator and minimum label width.
	private static func rowGroup(_ data: [String: Any]) -> String {
		// Only rows with a visible label contribute to the shared width.
		let rows = records(data["rows"]).filter {
			!nonEmptyStrings([$0["label"]]).isEmpty
		}
		let labels = rows.map(rowLabel)
		let width = max(
			columnCount(data["labelWidth"]) ?? 0, labels.map(displayWidth).max() ?? 0)

		return zip(labels, rows).map { label, row in
			formatRow(
				label, width: width, value: row["value"],
				separator: row["separator"] ?? data["separator"])
		}.joined(separator: "\n")
	}

	/// Include the result marker and expand tabs before measuring the label.
	///
	/// - Parameter data: The label and optional result for one row.
	private static func rowLabel(_ data: [String: Any]) -> String {
		// A row without a result has no marker.
		let label = plainValue(data["label"])

		guard let result = data["result"] as? String, !result.isEmpty else {
			return expandTabs(label)
		}

		// An unrecognised result uses the same marker as an unknown status.
		let marker = statusTokens[result]?.marker ?? "?"

		return expandTabs("\(marker) \(label)")
	}

	/// Place a value after its padded label and align any continuation lines.
	///
	/// - Parameter label: The displayed label, including any result marker.
	/// - Parameter width: The minimum label width in columns.
	/// - Parameter value: The content shown beside the label.
	/// - Parameter separator: The gap before the value. An absent or null gap uses two spaces.
	private static func formatRow(_ label: String, width: Int, value: Any?, separator: Any?)
		-> String
	{
		// A missing value leaves the padded label on its own.
		let paddedLabel = pad(label, to: width)
		let valueText = expandTabs(plainValue(value))

		guard !valueText.isEmpty else {
			return paddedLabel
		}

		// An explicitly empty separator keeps the label and value adjacent.
		let prefix =
			paddedLabel
			+ expandTabs(unwrapped(separator).map { plainValue($0) } ?? "  ")

		return prefix + indentAfterLineBreaks(valueText, by: displayWidth(prefix))
	}

	/// Show a header, rule and aligned cells at their full width.
	///
	/// - Parameter data: The column definitions and row records.
	private static func table(_ data: [String: Any]) -> String {
		// A column needs both a field key and a heading.
		let columns = records(data["columns"]).compactMap {
			column -> (key: String, label: String)? in
			guard let key = column["key"] as? String, !key.isEmpty,
				let label = column["label"] as? String, !label.isEmpty
			else {
				return nil
			}

			return (key, label)
		}
		let rows = records(data["rows"])

		guard !columns.isEmpty, !rows.isEmpty else {
			return ""
		}

		// Measure all lines of each cell, including cells in the header.
		let header = columns.map { cellLines($0.label) }
		let body = rows.map { row in columns.map { cellLines(row[$0.key]) } }
		let tableRows = [header] + body
		let widths = columns.indices.map { index in
			tableRows.lazy.flatMap { $0[index] }.map(displayWidth).max() ?? 0
		}

		// The rule uses the same column gaps as the rest of the table.
		let rule = widths.map { String(repeating: "-", count: $0) }.joined(separator: "  ")
		let lines =
			tableLines(header, widths: widths) + [rule]
			+ body.flatMap { tableLines($0, widths: widths) }

		return lines.joined(separator: "\n")
	}

	/// Keep explicit line breaks and expand tabs before measuring a table cell.
	///
	/// - Parameter value: The heading or row field shown in the cell.
	private static func cellLines(_ value: Any?) -> [String] {
		expandTabs(plainValue(value)).components(separatedBy: "\n")
	}

	/// Align adjacent cells across explicit line breaks.
	///
	/// - Parameter cells: The lines in each cell of one table row.
	/// - Parameter widths: The display width of each column.
	private static func tableLines(_ cells: [[String]], widths: [Int]) -> [String] {
		// The tallest cell determines how many lines the row occupies.
		let height = cells.map(\.count).max() ?? 0

		return (0..<height).map { line in
			cells.enumerated().map { column, cell in
				// Short cells leave the column empty, and the last cell needs no padding.
				let text = line < cell.count ? cell[line] : ""

				return column == cells.count - 1
					? text : pad(text, to: widths[column])
			}.joined(separator: "  ")
		}
	}

	/// Introduce a populated table with a title and optional summary.
	///
	/// - Parameter data: The table fields and optional title and summary.
	private static func compactDataTable(_ data: [String: Any]) -> String {
		// A heading only appears when there is a table to show.
		let contents = table(data)

		guard !contents.isEmpty else {
			return ""
		}

		// The default heading matches the Python renderer.
		let title = plainValue(data["title"])
		let heading = nonEmptyStrings([
			title.isEmpty ? "Data" : title, plainValue(data["summary"]),
		])

		return (heading + ["", contents]).joined(separator: "\n")
	}

	/// Show list items and their children with ASCII bullets.
	///
	/// - Parameter data: The text entries or records that supply text and child items.
	private static func bulletList(_ data: [String: Any]) -> String {
		bulletLines(data["items"], depth: 0).joined(separator: "\n")
	}

	/// Indent each list level by two spaces and align continuation lines under the item text.
	///
	/// - Parameter items: The items at this level of the list.
	/// - Parameter depth: The number of enclosing list items.
	private static func bulletLines(_ items: Any?, depth: Int) -> [String] {
		// Continuation text starts immediately after the bullet and space.
		let prefix = String(repeating: "  ", count: depth) + "* "

		return (items as? [Any] ?? []).flatMap { item -> [String] in
			// A record supplies both the displayed text and any children.
			let record = item as? [String: Any]
			let textValue: Any? = record == nil ? item : record?["text"]

			guard let text = textValue as? String,
				!text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
			else {
				return []
			}

			return [prefix + indentAfterLineBreaks(text, by: prefix.count)]
				+ bulletLines(record?["items"], depth: depth + 1)
		}
	}

	/// Put the panel title and body on separate lines without borders.
	///
	/// - Parameter data: The optional title and body lines.
	private static func panel(_ data: [String: Any]) -> String {
		// An explicit empty title still contributes a line.
		let heading = unwrapped(data["title"]).map { [plainValue($0)] } ?? []
		let lines = (data["lines"] as? [Any] ?? []).map { plainValue($0) }

		return (heading + lines).joined(separator: "\n")
	}

	/// Mark each physical quote line and show its source above the quote.
	///
	/// - Parameter data: The optional source title and lines of text.
	private static func quoteBlock(_ data: [String: Any]) -> String {
		// Preserve blank lines within a quote and ignore entries without text.
		let lines = (data["lines"] as? [Any] ?? []).flatMap { line -> [String] in
			guard let text = line as? String else {
				return []
			}

			return text.components(separatedBy: "\n").map { "| " + $0 }
		}

		guard !lines.isEmpty else {
			return ""
		}

		// A title sits outside the quote markers.
		let title = plainValue(data["title"])

		return (nonEmptyStrings([title]) + lines).joined(separator: "\n")
	}

	/// Introduce a message with an optional icon and label.
	///
	/// - Parameter data: The icon, label and message.
	private static func labelledLine(_ data: [String: Any]) -> String {
		// The colon belongs to the label, so an icon can also stand on its own.
		let label = plainValue(data["label"])
		let parts = nonEmptyStrings([
			plainValue(data["icon"]), label.isEmpty ? "" : label + ":",
		])
		let message = plainValue(data["message"])

		guard !parts.isEmpty else {
			return message
		}

		// Continuation lines start at the same column as the message.
		let prefix = parts.joined(separator: " ") + " "

		return prefix + indentAfterLineBreaks(message, by: displayWidth(prefix))
	}

	/// Show an empty result with the skipped marker and optional supporting text.
	///
	/// - Parameter data: The optional title and detail.
	private static func emptyState(_ data: [String: Any]) -> String {
		// The default title applies only when the field is absent.
		let title = plainValue(data["title"] ?? "No results")
		let detail = plainValue(data["detail"])

		return "- " + title + (detail.isEmpty ? "" : " " + detail)
	}

	/// Show the confirmation outcome and any supporting detail.
	///
	/// - Parameter data: The state, title, action, item and detail.
	private static func confirmationResult(_ data: [String: Any]) -> String {
		// Each confirmation state has its own wording and a shared result marker.
		let state = plainValue(data["state"])
		let token = confirmationTokens[state] ?? (marker: "?", label: "Unknown")

		// The item can stand on its own when no action is supplied.
		let summary = nonEmptyStrings([
			plainValue(data["action"]), plainValue(data["item"]),
		])
		.joined(separator: " - ")
		let outcome = nonEmptyStrings([token.marker, token.label, summary]).joined(
			separator: " ")
		let title = plainValue(data["title"])
		let detail = plainValue(data["detail"])

		// Keep supporting text in its own section when supplied.
		let sections =
			[title.isEmpty ? "Confirmation result" : title, outcome]
			+ (detail.isEmpty ? [] : ["Detail\n" + detail])

		return sections.joined(separator: "\n\n")
	}

	/// Keep a chip distinct by enclosing its label in brackets.
	///
	/// - Parameter data: The chip label.
	private static func chip(_ data: [String: Any]) -> String {
		"[\(plainValue(data["label"]))]"
	}

	/// Fill a section break to its requested width.
	///
	/// - Parameter data: The optional label, rule width and repeated character.
	private static func divider(_ data: [String: Any]) -> String {
		// The width includes the label and the space after it.
		let label = plainValue(data["label"])
		let prefix = label.isEmpty ? "" : label + " "
		let width = columnCount(data["dividerWidth"]) ?? 40
		let character = unwrapped(data["character"]).map { plainValue($0) } ?? "-"

		// Keep the full label even when it fills or exceeds the requested width.
		let ruleWidth = width > 0 ? max(0, width - displayWidth(prefix)) : 0

		return prefix + String(repeating: character, count: ruleWidth)
	}

	/// Mark a step with its position or result in the workflow.
	///
	/// - Parameter data: The optional label and state.
	private static func step(_ data: [String: Any]) -> String {
		// Step states take precedence over shared result states.
		let state = plainValue(data["state"] ?? "pending")
		let marker = stepMarkers[state] ?? statusTokens[state]?.marker ?? "?"

		return "\(marker) \(plainValue(data["label"]))"
	}

	/// Keep records in input order so malformed entries do not hide usable rows.
	///
	/// - Parameter value: A list that may contain records and other values.
	private static func records(_ value: Any?) -> [[String: Any]] {
		(value as? [Any] ?? []).compactMap { $0 as? [String: Any] }
	}

	/// Read a numeric width, or return nil when there is no usable width.
	///
	/// - Parameter value: A number of columns rounded towards zero.
	private static func columnCount(_ value: Any?) -> Int? {
		(value as? NSNumber).flatMap { Int(exactly: $0.doubleValue.rounded(.towardZero)) }
	}

	/// Pad text to a minimum number of terminal columns.
	///
	/// - Parameter text: The text to align.
	/// - Parameter width: The minimum display width in columns.
	private static func pad(_ text: String, to width: Int) -> String {
		// Wider text is shown in full.
		let spaces = width > 0 ? max(0, width - displayWidth(text)) : 0

		return text + String(repeating: " ", count: spaces)
	}

	/// Replace tabs with spaces at four-column stops, as Python does.
	///
	/// - Parameter text: The label, separator or cell to expand.
	private static func expandTabs(_ text: String) -> String {
		// Python counts Unicode code points here, and resets at a carriage return or newline.
		var column = 0
		var expanded = ""

		for scalar in text.unicodeScalars {
			switch scalar {
			case "\t":
				let spaces = 4 - column % 4
				expanded += String(repeating: " ", count: spaces)
				column += spaces
			case "\r", "\n":
				expanded.unicodeScalars.append(scalar)
				column = 0
			default:
				expanded.unicodeScalars.append(scalar)
				column += 1
			}
		}

		return expanded
	}

	/// Measure terminal columns using the same Unicode categories as the Python layout.
	///
	/// - Parameter text: Text whose width determines the alignment of surrounding content.
	private static func displayWidth(_ text: String) -> Int {
		text.unicodeScalars.reduce(0) { width, scalar in
			switch scalar.properties.generalCategory {
			case .format, .enclosingMark, .nonspacingMark:
				return width
			default:
				// Measure one scalar at a time so combining marks do not change the result.
				let character = String(scalar)
				let range = NSRange(location: 0, length: character.utf16.count)
				let isWide = wideScalar?.firstMatch(in: character, range: range) != nil

				return width + (isWide ? 2 : 1)
			}
		}
	}

	/// Indent continuation lines while leaving the first line in place.
	///
	/// - Parameter text: The displayed text, which may contain line breaks.
	/// - Parameter columns: The number of spaces that align each continuation line.
	private static func indentAfterLineBreaks(_ text: String, by columns: Int) -> String {
		text.replacingOccurrences(of: "\n", with: "\n" + String(repeating: " ", count: columns))
	}

	/// Keep the non-empty strings in a group of optional fields.
	///
	/// - Parameter values: Fields in the order they should appear.
	private static func nonEmptyStrings(_ values: [Any?]) -> [String] {
		values.compactMap { value in
			guard let text = value as? String, !text.isEmpty else {
				return nil
			}

			return text
		}
	}

	/// Convert a field to text using the Python layout's value conventions.
	///
	/// - Parameter value: A field to show within a plain layout.
	private static func plainValue(_ value: Any?) -> String {
		guard let value = unwrapped(value) else {
			return ""
		}

		if let array = value as? [Any] {
			return array.map { plainValue($0) }.joined(separator: ",")
		}

		if let record = value as? [String: Any] {
			// Reject values like NaN before Foundation attempts to serialise the record.
			guard
				JSONSerialization.isValidJSONObject(record),
				let json = try? JSONSerialization.data(
					withJSONObject: record, options: [.sortedKeys, .withoutEscapingSlashes])
			else {
				return ""
			}

			return String(decoding: json, as: UTF8.self)
		}

		return scalarText(value)
	}

	/// Keep numeric values distinct from booleans, including Foundation values.
	///
	/// - Parameter value: A non-null scalar that can be displayed as text.
	private static func scalarText(_ value: Any) -> String {
		// A Swift cast to Bool also accepts some NSNumbers, so check the Foundation type.
		if let number = value as? NSNumber, CFGetTypeID(number) == CFBooleanGetTypeID() {
			return number.boolValue ? "true" : "false"
		}

		return String(describing: value)
	}

	/// Treat absent optionals and Foundation nulls as the same missing value.
	///
	/// - Parameter value: A field that may hold nested optionals or NSNull.
	private static func unwrapped(_ value: Any?) -> Any? {
		guard let value = value, !(value is NSNull) else {
			return nil
		}

		// An optional can be stored inside Any and must be opened before formatting.
		let mirror = Mirror(reflecting: value)

		if mirror.displayStyle == .optional {
			return unwrapped(mirror.children.first?.value)
		}

		return value
	}

	/// Keep a top-level field when it has a value to show.
	///
	/// - Parameter value: A field in the input to a renderer without its own plain layout.
	private static func nonEmptyValue(_ value: Any) -> Any? {
		guard let value = unwrapped(value) else {
			return nil
		}

		switch value {
		case let text as String where text.isEmpty:
			return nil
		case let array as [Any] where array.isEmpty:
			return nil
		case let record as [String: Any] where record.isEmpty:
			return nil
		default:
			return value
		}
	}

	/// Show record fields in sorted order at the current indentation level.
	///
	/// - Parameter record: The fields at one level of the input.
	private static func recordLines(_ record: [String: Any]) -> [String] {
		record.sorted { $0.key < $1.key }.flatMap { key, value in
			let label = "\(key):"
			let lines = valueLines(value)

			if lines.isCollection {
				return [label] + lines.text.map { "  " + $0 }
			}

			// An empty first line needs no space after the colon.
			let text = lines.text[0]
			let firstLine = text.isEmpty ? label : "\(label) \(text)"

			return [firstLine] + lines.text.dropFirst().map { "  " + $0 }
		}
	}

	/// Show array items in input order with a dash before each item.
	///
	/// - Parameter array: The items at one level of the input.
	private static func arrayLines(_ array: [Any]) -> [String] {
		array.flatMap { value in
			let lines = valueLines(value).text
			// An empty first line needs no space after the dash.
			let firstLine = lines[0].isEmpty ? "-" : "- " + lines[0]

			return [firstLine] + lines.dropFirst().map { "  " + $0 }
		}
	}

	/// Render a field before its parent adds the key or list marker.
	///
	/// - Parameter value: A field or an array item.
	/// - Returns: One or more text lines and whether a record key needs its own line.
	private static func valueLines(_ value: Any) -> (text: [String], isCollection: Bool) {
		guard let value = unwrapped(value) else {
			return (["null"], false)
		}

		if let record = value as? [String: Any] {
			return record.isEmpty ? (["{}"], false) : (recordLines(record), true)
		}

		if let array = value as? [Any] {
			return array.isEmpty ? (["[]"], false) : (arrayLines(array), true)
		}

		return (scalarText(value).components(separatedBy: "\n"), false)
	}
}
