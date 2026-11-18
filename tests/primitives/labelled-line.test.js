import { describe, expect, test } from "bun:test";

import { labelledLine, stripAnsi } from "../../src/index.js";

describe("labelledLine", () => {
	test("Expands tabs in the prefix and an unwrapped message", () => {
		expect(labelledLine("A\tB", "C\tD", { wrap: false })).toBe("A   B: C   D");
	});

	test("Renders an icon, label, and message", () => {
		const output = labelledLine("Notice", "Check the output.", {
			colour: false,
			icon: "!",
		});

		expect(output).toBe("! Notice: Check the output.");
	});

	test("Renders a line without an icon", () => {
		const output = labelledLine("Notice", "Check the output.", {
			colour: false,
		});

		expect(output).toBe("Notice: Check the output.");
	});

	test("Wraps the message and aligns continuation lines", () => {
		const output = labelledLine("Details", "one two three four", {
			colour: false,
			wrapWidth: 12,
		});

		expect(output).toBe("Details: one two\n         three four");
	});

	test("Uses the terminal width when a wrapping width is not provided", () => {
		const output = labelledLine("Details", "one two three four", {
			colour: false,
			width: 12,
		});

		expect(output).toBe(
			[
				"Details: one",
				`${" ".repeat(9)}two`,
				`${" ".repeat(9)}thr`,
				`${" ".repeat(9)}ee`,
				`${" ".repeat(9)}fou`,
				`${" ".repeat(9)}r`,
			].join("\n"),
		);
	});

	test("Aligns a coloured wide icon and label with a plain prefix", () => {
		const message = "one two three four";

		const plain = labelledLine("CD", message, {
			colour: false,
			icon: "AB",
			width: 16,
		});

		const styled = labelledLine("\u001b[32m面\u001b[0m", message, {
			colour: true,
			icon: "\u001b[31m界\u001b[0m",
			width: 16,
		});

		expect(stripAnsi(styled).replace("界 面", "AB CD")).toBe(plain);
		expect(styled.split("\n")).toHaveLength(3);
	});

	test("Preserves the message when wrapping is disabled", () => {
		const output = labelledLine("Output", "first\nsecond", {
			colour: false,
			wrap: false,
		});

		expect(output).toBe("Output: first\nsecond");
	});

	test("Colours the prefix with the requested tone", () => {
		const output = labelledLine("Warning", "Review the output.", {
			colour: true,
			icon: "!",
			tone: "warning",
		});

		expect(output).toContain("\u001b[38;5;215m");
		expect(stripAnsi(output)).toBe("! Warning: Review the output.");
	});

	test("Restores bold and the line tone after a caller-coloured icon", () => {
		const output = labelledLine("Warning", "Review the output.", {
			colour: true,
			icon: "\u001b[31m!\u001b[0m",
			tone: "warning",
		});

		expect(output).toBe(
			"\u001b[1m\u001b[38;5;215m\u001b[31m!\u001b[0m\u001b[1m\u001b[38;5;215m Warning:\u001b[0m\u001b[0m Review the output.",
		);
	});

	test("Restores bold and the line tone after a caller-coloured label", () => {
		const output = labelledLine("\u001b[32mWarning\u001b[0m", "Review the output.", {
			colour: true,
			icon: "!",
			tone: "warning",
		});

		expect(output).toBe(
			"\u001b[1m\u001b[38;5;215m! \u001b[32mWarning\u001b[0m\u001b[1m\u001b[38;5;215m:\u001b[0m\u001b[0m Review the output.",
		);
	});

	test.each([
		["a reported dark background", "dark", true, "\u001b[38;5;246m"],
		["a reported light background", "light", true, "\u001b[38;5;242m"],
		["a guessed dark background", "dark", false, "\u001b[2m"],
		["the auto theme", "auto", false, "\u001b[2m"],
	])("Keeps a muted prefix unbolded with %s", (_case, theme, backgroundKnown, code) => {
		const output = labelledLine("Quiet", "Details", {
			backgroundKnown,
			colour: true,
			icon: "\u001b[31m-\u001b[0m",
			theme,
			tone: "muted",
		});

		expect(output).toContain(`${code} Quiet:`);
		expect(output).not.toContain("\u001b[1m");
	});
});
