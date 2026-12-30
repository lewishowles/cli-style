import Foundation

/// Render diffs with ASCII markers and optional line numbers.
extension PlainText {
	/// The line types and markers accepted by the Python layout.
	private static let diffPrefixes = ["added": "+ ", "context": "  ", "header": "@@ ", "removed": "- "]

	/// A marked line and its usable positions in the old and new files.
	private typealias DiffLine = (type: String, markedText: String, oldNumber: String, newNumber: String)

	/// Show the diff and attach the change counts to the first heading when there is a gutter.
	///
	/// - Parameter data: The diff lines and optional title and path.
	static func diffBlock(_ data: [String: Any]) -> String {
		// A heading on its own does not describe a diff.
		let lines = records(data["lines"]).compactMap(diffLine)
		guard !lines.isEmpty else {
			return ""
		}

		// Only a fully numbered diff shows the counts.
		let width = diffGutterWidth(lines)
		let body = lines.map { markedDiffLine($0, width: width) }.joined(separator: "\n")
		let added = lines.filter { $0.type == "added" }.count
		let removed = lines.filter { $0.type == "removed" }.count
		let summary = width > 0 && (added > 0 || removed > 0) ? "(+\(added) -\(removed))" : ""

		// The path stays on its own line when there is a title.
		let title = data["title"] as? String ?? ""
		let path = data["path"] as? String ?? ""
		let pathLine = path.isEmpty ? "" : "Path: \(path)"
		let heading = [title.isEmpty ? pathLine : title, summary]
			.filter { !$0.isEmpty }.joined(separator: " ")

		return report([heading, title.isEmpty ? "" : pathLine, body])
	}

	/// Keep recognised lines with text, including empty text.
	///
	/// - Parameter record: A line's type, text and optional numbers from either file.
	private static func diffLine(_ record: [String: Any]) -> DiffLine? {
		guard let type = record["type"] as? String, let prefix = diffPrefixes[type],
			let text = record["text"] as? String
		else {
			return nil
		}

		// Additions have no position in the old file and removals have none in the new file.
		let oldNumber = type == "added" ? "" : diffNumber(record["oldLineNumber"])
		let newNumber = type == "removed" ? "" : diffNumber(record["newLineNumber"])

		return (type, prefix + text, oldNumber, newNumber)
	}

	/// Use a shared width for both columns when every code line has its required numbers.
	///
	/// - Parameter lines: The recognised diff lines. Header positions do not contribute to the width.
	private static func diffGutterWidth(_ lines: [DiffLine]) -> Int {
		// Zero removes the gutter from every line.
		var width = 0

		for line in lines where line.type != "header" {
			guard line.type == "added" || !line.oldNumber.isEmpty,
				line.type == "removed" || !line.newNumber.isEmpty
			else {
				return 0
			}

			width = max(width, line.oldNumber.count, line.newNumber.count)
		}

		return width
	}

	/// Keep the marker visible on every line, with aligned positions when there is a gutter.
	///
	/// - Parameter line: A marked diff line and its usable positions.
	/// - Parameter width: The minimum number of columns per position, or zero for no gutter.
	private static func markedDiffLine(_ line: DiffLine, width: Int) -> String {
		guard width > 0 else {
			return line.markedText
		}

		// An unchanged context position is shown once.
		let newNumber = line.type == "context" && line.oldNumber == line.newNumber ? "" : line.newNumber
		let oldColumn = diffNumberColumn(line.oldNumber, width: width)
		let newColumn = diffNumberColumn(newNumber, width: width)

		return "\(oldColumn) \(newColumn) \(line.markedText)"
	}

	/// Right-align a position and show it in full if it exceeds the gutter width.
	///
	/// - Parameter number: A line number as text, or an empty string for a blank column.
	/// - Parameter width: The minimum column width.
	private static func diffNumberColumn(_ number: String, width: Int) -> String {
		String(repeating: " ", count: max(0, width - number.count)) + number
	}

	/// Use only positive whole numbers as positions in a file.
	///
	/// - Parameter value: A potential old or new line number.
	private static func diffNumber(_ value: Any?) -> String {
		guard let number = value as? NSNumber, number.doubleValue > 0 else {
			return ""
		}

		return wholeNumberText(number)
	}
}
