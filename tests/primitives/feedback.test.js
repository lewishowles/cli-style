import { describe, expect, test } from "bun:test";

import { emptyState, errorBlock, hint, stripAnsi } from "../../src/index.js";

describe("Feedback primitives", () => {
	test("Renders a hint with an explicit label", () => {
		const output = hint("Run with --fix to apply changes.", {
			colour: false,
		});

		expect(output).toBe("i Hint: Run with --fix to apply changes.");
	});

	test("Renders an empty state with optional detail", () => {
		const output = emptyState("No matching packages", "Try a broader query.", {
			colour: false,
		});

		expect(output).toBe("– No matching packages Try a broader query.");
	});

	test("Uses ASCII symbols when Unicode is disabled", () => {
		const output = emptyState("No results", "", {
			colour: false,
			unicode: false,
		});

		expect(output).toBe("- No results");
	});

	test("Renders errors as danger panels", () => {
		const output = errorBlock("Configuration invalid", ["Missing required field: package"], {
			colour: false,
			width: 40,
		});

		expect(output).toBe(
			[
				"▌                                       ",
				"▌  × Error: Configuration invalid       ",
				"▌  Missing required field: package      ",
				"▌                                       ",
			].join("\n"),
		);
	});

	test("Keeps CI errors undecorated and grep-friendly", () => {
		const output = errorBlock("Configuration invalid", ["Missing required field: package"], {
			colour: false,
			profile: "ci",
			unicode: false,
		});

		expect(output).toBe(
			["x Error: Configuration invalid", "Missing required field: package"].join("\n"),
		);
	});

	test("Uses safe defaults for omitted feedback content", () => {
		const hintOutput = hint();

		const errorOutput = errorBlock(undefined, "Invalid details", {
			colour: false,
			profile: "ci",
			unicode: false,
		});

		expect(hintOutput).toBe("i Hint: ");
		expect(errorOutput).toBe("x Error: Failed");
	});

	test("Colours feedback without changing its text", () => {
		const hintOutput = hint("Review the warning.", {
			colour: true,
		});

		const emptyOutput = emptyState("No results", "", {
			colour: true,
		});

		const errorOutput = errorBlock("Build failed", ["Compilation stopped."], {
			colour: true,
		});

		expect(hintOutput.startsWith("\u001b[2m\u001b[3m")).toBe(true);
		expect(emptyOutput).toContain("\u001b[2m");
		expect(errorOutput).toContain("\u001b[38;5;210m");
		expect(stripAnsi(hintOutput)).toBe("i Hint: Review the warning.");
		expect(stripAnsi(emptyOutput)).toBe("– No results");
		expect(stripAnsi(errorOutput)).toContain("× Error: Build failed");
	});

	test("Restores the empty-state prefix tone after caller-coloured title text", () => {
		const output = emptyState("\u001b[31mGone\u001b[0m again", "Try later.", {
			colour: true,
			unicode: false,
		});

		expect(output).toContain("\u001b[31mGone\u001b[0m\u001b[2m again");
		expect(output).not.toContain("\u001b[1m");
		expect(stripAnsi(output)).toBe("- Gone again Try later.");
	});

	test.each([
		["a reported dark background", "dark", true, "\u001b[38;5;246m"],
		["a reported light background", "light", true, "\u001b[38;5;242m"],
		["a guessed dark background", "dark", false, "\u001b[2m"],
		["the auto theme", "auto", false, "\u001b[2m"],
	])("Keeps an empty-state prefix unbolded with %s", (_case, theme, backgroundKnown, code) => {
		const output = emptyState("No results", "Try later.", {
			backgroundKnown,
			colour: true,
			theme,
		});

		expect(output).toContain(code);
		expect(output).not.toContain("\u001b[1m");
	});
});
