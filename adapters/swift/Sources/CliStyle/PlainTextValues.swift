import CoreFoundation
import Foundation

/// Share value formatting and text measurement across plain layouts.
extension PlainText {
	/// Unicode scalars that occupy two terminal columns in the Python layout.
	private static let wideScalar = try? NSRegularExpression(pattern: #"\p{ea=W}|\p{ea=F}"#)

	/// Keep records in input order so malformed entries do not hide usable rows.
	///
	/// - Parameter value: A list that may contain records and other values.
	static func records(_ value: Any?) -> [[String: Any]] {
		(value as? [Any] ?? []).compactMap { $0 as? [String: Any] }
	}

	/// Read a numeric width, or return nil when there is no usable width.
	///
	/// - Parameter value: A number of columns rounded towards zero.
	static func columnCount(_ value: Any?) -> Int? {
		(value as? NSNumber).flatMap { Int(exactly: $0.doubleValue.rounded(.towardZero)) }
	}

	/// Pad text to a minimum number of terminal columns.
	///
	/// - Parameter text: The text to align.
	/// - Parameter width: The minimum display width in columns.
	static func pad(_ text: String, to width: Int) -> String {
		// Wider text is shown in full.
		let spaces = width > 0 ? max(0, width - displayWidth(text)) : 0

		return text + String(repeating: " ", count: spaces)
	}

	/// Replace tabs with spaces at four-column stops, as Python does.
	///
	/// - Parameter text: The label, separator or cell to expand.
	static func expandTabs(_ text: String) -> String {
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
	static func displayWidth(_ text: String) -> Int {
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
	static func indentAfterLineBreaks(_ text: String, by columns: Int) -> String {
		text.replacingOccurrences(of: "\n", with: "\n" + String(repeating: " ", count: columns))
	}

	/// Keep the non-empty strings in a group of optional fields.
	///
	/// - Parameter values: Fields in the order they should appear.
	static func nonEmptyStrings(_ values: [Any?]) -> [String] {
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
	static func plainValue(_ value: Any?) -> String {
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
	static func scalarText(_ value: Any) -> String {
		// A Swift cast to Bool also accepts some NSNumbers, so check the Foundation type.
		if let number = value as? NSNumber, CFGetTypeID(number) == CFBooleanGetTypeID() {
			return number.boolValue ? "true" : "false"
		}

		return String(describing: value)
	}

	/// Treat absent optionals and Foundation nulls as the same missing value.
	///
	/// - Parameter value: A field that may hold nested optionals or NSNull.
	static func unwrapped(_ value: Any?) -> Any? {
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
}
