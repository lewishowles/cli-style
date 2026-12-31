import Foundation

/// Show progress and charts with the same plain layouts as the Python adapter.
extension PlainText {
	/// Show an ASCII bar beside the percentage and original count.
	///
	/// - Parameter data: The current value, maximum and optional bar width.
	static func progressBar(_ data: [String: Any]) -> String {
		// A progress range needs a positive denominator.
		let requestedMaximum = finiteNumber(data["max"])
		let maximum = requestedMaximum.flatMap { $0.doubleValue > 0 ? $0 : nil } ?? NSNumber(value: 100)
		let value = finiteNumber(data["value"]) ?? NSNumber(value: 0)

		// Clamp the bar and percentage while retaining the original count.
		let ratio = min(max(value.doubleValue / maximum.doubleValue, 0), 1)
		let width = barWidth(data["barWidth"])
		let filled = Int(exactly: roundHalfUp(Double(width) * ratio)) ?? width
		let percentage = Int(roundHalfUp(ratio * 100))
		let bar = String(repeating: "#", count: filled) + String(repeating: "-", count: width - filled)

		return "[\(bar)] \(percentage)% (\(numberText(value))/\(numberText(maximum)))"
	}

	/// Number the named steps and mark their position relative to the current step.
	///
	/// - Parameter data: The step labels and zero-based position among the non-empty labels.
	static func stepProgress(_ data: [String: Any]) -> String {
		// Only visible labels contribute to the step count.
		let steps = nonEmptyStrings(data["steps"] as? [Any] ?? [])
		guard !steps.isEmpty else {
			return ""
		}

		// Bound the requested position before converting it to an index.
		let requested = finiteNumber(data["current"])?.doubleValue ?? 0
		let current = Int(min(max(requested.rounded(.down), 0), Double(steps.count - 1)))

		return steps.enumerated().map { index, label in
			// The selected step separates completed steps from pending ones.
			let state: String
			if index < current {
				state = "complete"
			} else if index == current {
				state = "current"
			} else {
				state = "pending"
			}

			return "\(index + 1)/\(steps.count) " + step(["label": label, "state": state])
		}.joined(separator: "\n")
	}

	/// Align the labels and numbers around bars that show the magnitude of each value.
	///
	/// - Parameter data: The labelled rows and optional bar width.
	static func barChart(_ data: [String: Any]) -> String {
		// Keep rows that can label a finite value, and expand tabs before measuring.
		let rows: [(label: String, value: NSNumber)] = records(data["rows"]).compactMap { row in
			guard let label = row["label"] as? String, !label.isEmpty,
				let value = finiteNumber(row["value"])
			else {
				return nil
			}

			return (expandTabs(label), value)
		}

		guard let labelWidth = rows.map({ displayWidth($0.label) }).max() else {
			return ""
		}

		// Scale both signs together and keep the scale at least one.
		let maximum = max(1, rows.map { abs($0.value.doubleValue) }.max() ?? 0)
		let width = barWidth(data["barWidth"])

		return rows.map { label, value in
			// Use spaces after each bar so the signed values start in the same column.
			let scaled = (abs(value.doubleValue) / maximum) * Double(width)
			let filled = Int(exactly: roundHalfUp(scaled)) ?? width
			let bar = pad(String(repeating: "#", count: filled), to: width)

			return "\(pad(label, to: labelWidth))  \(bar) \(numberText(value))"
		}.joined(separator: "\n")
	}

	/// Summarise a series with its latest, minimum and maximum values.
	///
	/// - Parameter data: The values in time order and an optional label.
	static func sparkline(_ data: [String: Any]) -> String {
		guard let entries = data["values"] as? [Any], !entries.isEmpty else {
			return ""
		}

		// A gap would make the latest value or range misleading.
		let values = entries.compactMap(finiteNumber)
		guard values.count == entries.count, let latest = values.last,
			let minimum = values.min(by: { $0.compare($1) == .orderedAscending }),
			let maximum = values.max(by: { $0.compare($1) == .orderedAscending })
		else {
			return ""
		}

		// The summary can stand on its own when there is no label.
		let label = data["label"] as? String ?? ""
		let summary = "latest=\(numberText(latest)) min=\(numberText(minimum)) max=\(numberText(maximum))"

		return label.isEmpty ? summary : "\(label): \(summary)"
	}

	/// Floor the width to a positive column count and default to 20 when it cannot be used.
	///
	/// - Parameter value: The optional width shared by progress bars and bar charts.
	private static func barWidth(_ value: Any?) -> Int {
		guard let number = finiteNumber(value),
			let width = Int(exactly: number.doubleValue.rounded(.down))
		else {
			return 20
		}

		return max(width, 1)
	}

	/// Round to the nearest count, with exact halves going up.
	///
	/// - Parameter value: A non-negative percentage or scaled bar length.
	private static func roundHalfUp(_ value: Double) -> Double {
		// Compare the fraction directly so a value just below half stays below half.
		let lower = value.rounded(.down)

		return value - lower >= 0.5 ? lower + 1 : lower
	}
}
