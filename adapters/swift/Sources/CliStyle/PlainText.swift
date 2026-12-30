import CoreFoundation
import Foundation

/// Render cli-style output in plain text when the command is missing or cannot start.
enum PlainText {
	/// The renderers that have their own plain layouts.
	private static let layouts: [String: ([String: Any]) -> String] = [
		"error-block": errorBlock,
		"help": help,
		"hint": hint,
		"span": span,
		"status": status,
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
