import { describe, expect, test } from "bun:test";

import { row, rowGroup, stripAnsi } from "../../src/index.js";

describe("rowGroup", () => {
	test("Aligns rows after expanding label tabs", () => {
		const output = rowGroup({
			rows: [
				{ label: "A\tB", value: "one" },
				{ label: "Short", value: "two" },
			],
		});

		expect(output).toBe("A   B  one\nShort  two");
	});

	test("Aligns rows with different label lengths", () => {
		const rows = [
			{
				label: "Source",
				value: "package.json",
			},
			{
				label: "Selected content root",
				value: "main",
			},
			{
				label: "Checks",
				value: "unit, build",
			},
		];

		const output = rowGroup({
			colour: false,
			rows,
		});

		const expected = rows
			.map((entry) =>
				row(entry.label, entry.value, {
					colour: false,
					labelWidth: "Selected content root".length,
				}),
			)
			.join("\n");

		expect(output).toBe(expected);
	});

	test("Aligns result-bearing and plain rows by displayed label width", () => {
		const rows = [
			{
				label: "Plain",
				value: "one",
			},
			{
				label: "Result",
				result: "failed",
				value: "two",
			},
		];

		const output = rowGroup({
			colour: false,
			rows,
			unicode: false,
		});

		const expected = rows
			.map((entry) =>
				row(entry.label, entry.value, {
					colour: false,
					labelWidth: "x Result".length,
					result: entry.result,
					unicode: false,
				}),
			)
			.join("\n");

		expect(output).toBe(expected);
	});

	test("Aligns coloured wide labels with and without result symbols", () => {
		const plain = rowGroup({
			colour: false,
			rows: [
				{ label: "Label", value: "one" },
				{ label: "Go", result: "failed", value: "two" },
			],
			unicode: false,
		});

		const styled = rowGroup({
			colour: false,
			rows: [
				{ label: "\u001b[31m界面X\u001b[0m", value: "one" },
				{ label: "\u001b[34m界\u001b[0m", result: "failed", value: "two" },
			],
			unicode: false,
		});

		expect(stripAnsi(styled).replace("界面X", "Label").replace("界", "Go")).toBe(plain);
	});

	test("Returns an empty string for an empty rows array", () => {
		expect(rowGroup({ rows: [] })).toBe("");
	});

	test("Preserves per-row colour and separator overrides", () => {
		const output = rowGroup({
			colour: true,
			rows: [
				{
					label: "One",
					labelColour: "success",
					separator: " => ",
					value: "value",
				},
				{
					label: "Longer",
					value: "other",
				},
			],
		});

		expect(output).toContain("\u001b[38;5;114mOne");
		expect(stripAnsi(output).split("\n")[0]).toBe("One    => value");
	});

	test("Dims plain labels while keeping explicit colours and result tones", () => {
		const output = rowGroup({
			colour: true,
			rows: [
				{ label: "Source", value: "main" },
				{ label: "Override", labelColour: "success", value: "yes" },
				{ label: "Failed", result: "failed", value: "details" },
			],
			unicode: false,
		});

		expect(output).toContain("\u001b[2mSource");
		expect(output).toContain("\u001b[38;5;114mOverride");
		expect(output).toContain("\u001b[38;5;210mx Failed");
		expect(stripAnsi(output)).toContain("Source    main");
	});

	test("Uses muted grey for default labels when the background is reported", () => {
		const output = rowGroup({
			backgroundKnown: true,
			colour: true,
			rows: [{ label: "Source", value: "main" }],
			theme: "light",
		});

		expect(output).toContain("\u001b[38;5;242mSource\u001b[0m");
	});

	test("Passes wrapping options through to each row", () => {
		const output = rowGroup({
			colour: false,
			rows: [
				{
					label: "One",
					value: "one two three four",
				},
				{
					label: "Two",
					value: "keeps this raw value together",
					wrap: false,
				},
			],
			wrapWidth: 12,
		});

		expect(output).toContain("One  one two\n     three four");
		expect(output).toContain("Two  keeps this raw value together");
	});

	test("Keeps values unwrapped when a shared label exceeds the terminal width", () => {
		const label = "A".repeat(100);
		const value = "pending (chk_example)";

		const output = rowGroup({
			colour: false,
			rows: [{ label, value }],
			width: 80,
		});

		expect(output).toBe(`${label}  ${value}`);
	});
});
