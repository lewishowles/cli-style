import CoreFoundation
import Foundation

/// Lay out reports using the same sections as the Python adapter.
extension PlainText {
	/// The names shown on transcript labels for recognised roles.
	private static let transcriptRoles = [
		"agent": "Agent", "system": "System", "tool": "Tool", "user": "User",
	]

	/// Show each speaker beside or above their contribution.
	///
	/// - Parameter data: The optional title and transcript entries.
	static func agentTranscript(_ data: [String: Any]) -> String {
		let title = reportText(data["title"], default: "Agent transcript")
		let entries = records(data["entries"]).map(transcriptEntry)

		return report([title] + entries)
	}

	/// Put the speaker above multiple lines or beside a single line.
	///
	/// - Parameter entry: The speaker's role, optional name and content as text or an array.
	private static func transcriptEntry(_ entry: [String: Any]) -> String {
		// Blank lines do not count towards the contribution's length.
		let content = entry["content"]
		let lines =
			(content as? String).map {
				nonEmptyStrings($0.components(separatedBy: "\n"))
			} ?? reportStrings(content)

		guard let firstLine = lines.first else {
			return ""
		}

		let role = transcriptRoles[reportText(entry["role"])] ?? "Participant"
		let name = reportText(entry["name"])
		let label = chip(["label": name.isEmpty ? role : "\(role): \(name)"])

		if lines.count == 1 {
			return "\(label) \(firstLine)"
		}

		return ([label] + lines.map { "  " + $0 }).joined(separator: "\n")
	}

	/// Show a finding with its location, evidence and recommendation.
	///
	/// - Parameter data: The result, finding and optional supporting information.
	static func auditFinding(_ data: [String: Any]) -> String {
		let location = reportText(data["location"])

		return report([
			reportText(data["title"], default: "Audit finding"),
			status([
				"type": reportText(data["result"]),
				"detail": reportText(data["finding"]),
			]),
			location.isEmpty ? "" : row(["label": "Location", "value": location]),
			reportSection("Evidence", reportBullets(data["evidence"])),
			reportSection("Recommendation", reportText(data["recommendation"])),
			reportSection("References", reportBullets(data["references"])),
		])
	}

	/// Show a command's outcome with aligned metadata.
	///
	/// - Parameter data: The result, summary and optional command, exit code, duration and details.
	static func commandResult(_ data: [String: Any]) -> String {
		// Only metadata with a value appears in the report. All values start in the same column.
		let metadata = [
			("Command", reportText(data["command"])),
			("Exit code", wholeNumberText(data["exitCode"])),
			("Duration", reportText(data["duration"])),
		]
		let rows = metadata.compactMap { label, value in
			value.isEmpty
				? nil : row(["label": label, "value": value, "labelWidth": 9])
		}

		return report([
			reportText(data["title"], default: "Command result"),
			status([
				"type": reportText(data["result"]),
				"detail": reportText(data["summary"]),
			]),
			rows.joined(separator: "\n"),
			reportSection("Details", reportBullets(data["details"])),
		])
	}

	/// Group checks, findings, skipped checks and actions under their headings.
	///
	/// - Parameter data: The optional title and the entries for each section.
	static func diagnosticReport(_ data: [String: Any]) -> String {
		// A check needs a name, and a finding needs a message.
		let checks = records(data["checks"]).compactMap { check -> String? in
			let name = reportText(check["name"])

			guard !name.isEmpty else {
				return nil
			}

			return status([
				"type": reportText(check["result"]),
				"detail": reportDetail(name, check["detail"]),
			])
		}
		let findings = records(data["findings"]).compactMap { finding -> String? in
			let message = reportText(finding["message"])

			return message.isEmpty
				? nil
				: status(["type": reportText(finding["result"]), "detail": message])
		}
		let skipped = records(data["skippedChecks"]).compactMap { check -> String? in
			let name = reportText(check["name"])

			return name.isEmpty
				? nil
				: status([
					"type": "skipped",
					"detail": reportDetail(name, check["reason"]),
				])
		}
		// Filter the list first so the displayed action numbers have no gaps.
		let actions = reportStrings(data["nextActions"]).enumerated().map { index, action in
			"\(index + 1). \(action)"
		}

		return report([
			reportText(data["title"], default: "Diagnostic report"),
			reportSection("Checks", checks.joined(separator: "\n")),
			reportSection("Findings", findings.joined(separator: "\n")),
			reportSection("Skipped checks", skipped.joined(separator: "\n")),
			reportSection("Next actions", actions.joined(separator: "\n")),
		])
	}

	/// Show the next action, its reason and any commands or alternatives.
	///
	/// - Parameter data: The optional title, action and supporting information.
	static func nextStepBlock(_ data: [String: Any]) -> String {
		let next = reportText(data["next"])
		let commands = reportStrings(data["commands"]).map { "$ " + $0 }

		return report([
			reportText(data["title"], default: "Next step"),
			next.isEmpty ? "" : row(["label": "Next", "value": next]),
			reportSection("Why", reportText(data["reason"])),
			reportSection("Commands", commands.joined(separator: "\n")),
			reportSection("Alternatives", reportBullets(data["alternatives"])),
		])
	}

	/// Show a task result and what is completed or still remaining.
	///
	/// - Parameter data: The result, task name, summary and optional lists.
	static func taskSummary(_ data: [String: Any]) -> String {
		let detail = reportDetail(data["task"], data["summary"])

		return report([
			reportText(data["title"], default: "Task summary"),
			status(["type": reportText(data["result"]), "detail": detail]),
			reportSection("Completed", reportBullets(data["completed"])),
			reportSection("Remaining", reportBullets(data["remaining"])),
		])
	}

	/// Leave a blank line between the visible parts of the report.
	///
	/// - Parameter sections: The title and sections, with absent sections represented by empty strings.
	private static func report(_ sections: [String]) -> String {
		sections.filter { !$0.isEmpty }.joined(separator: "\n\n")
	}

	/// Show the heading above the section when there is content.
	///
	/// - Parameter heading: The name of the section.
	/// - Parameter content: The section's plain text.
	private static func reportSection(_ heading: String, _ content: String) -> String {
		content.isEmpty ? "" : "\(heading)\n\(content)"
	}

	/// Join the name and any supporting text on one status line.
	///
	/// - Parameter label: The item name, when supplied as text.
	/// - Parameter detail: The supporting information, when supplied as text.
	private static func reportDetail(_ label: Any?, _ detail: Any?) -> String {
		nonEmptyStrings([label, detail]).joined(separator: " - ")
	}

	/// Use a non-empty string as supplied and fall back for other values.
	///
	/// - Parameter value: The candidate report field.
	/// - Parameter fallback: The text to use when the field has no text.
	private static func reportText(_ value: Any?, default fallback: String = "") -> String {
		nonEmptyStrings([value]).first ?? fallback
	}

	/// Keep non-empty strings from an array in the supplied order.
	///
	/// - Parameter value: The candidate list of report entries.
	private static func reportStrings(_ value: Any?) -> [String] {
		nonEmptyStrings(value as? [Any] ?? [])
	}

	/// Show text entries as bullets.
	///
	/// - Parameter value: The candidate list of report entries.
	private static func reportBullets(_ value: Any?) -> String {
		bulletList(["items": reportStrings(value)])
	}

	/// Show a whole number without a trailing decimal zero.
	///
	/// - Parameter value: The candidate exit code.
	/// - Returns: The number as text, or empty text for fractions, booleans, non-finite numbers and other types.
	private static func wholeNumberText(_ value: Any?) -> String {
		// Foundation booleans can cast to numbers, including zero and one.
		guard let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID()
		else {
			return ""
		}

		// Preserve integer precision without converting through a floating-point value.
		let numberType = String(cString: number.objCType)
		guard numberType == "d" || numberType == "f" else {
			return number.stringValue
		}

		let decimal = number.doubleValue
		guard decimal.isFinite, decimal.rounded(.towardZero) == decimal else {
			return ""
		}

		let text = String(decimal)

		return text.hasSuffix(".0") ? String(text.dropLast(2)) : text
	}
}
