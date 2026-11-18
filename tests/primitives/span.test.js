import { describe, expect, test } from "bun:test";

import { hint, span, stripAnsi } from "../../src/index.js";

describe("span", () => {
	test("Returns plain text when colour is disabled", () => {
		const output = span("npm run docs:readme", "info", {
			colour: false,
		});

		expect(output).toBe("npm run docs:readme");
	});

	test("Colours and weights inline text", () => {
		const output = span("npm run docs:readme", "info", {
			colour: true,
		});

		expect(output).toContain("\u001b[1m");
		expect(output).toContain("\u001b[38;5;117m");
		expect(stripAnsi(output)).toBe("npm run docs:readme");
	});

	test("Restores the span weight and tone after caller-coloured text", () => {
		const output = span("\u001b[31mred\u001b[0m rest", "info", { colour: true });

		expect(output).toContain("\u001b[31mred\u001b[0m\u001b[1m\u001b[38;5;117m rest");
		expect(stripAnsi(output)).toBe("red rest");
	});

	test("Composes inside hint messages", () => {
		const command = span("npm run docs:readme", "info", {
			colour: true,
		});

		const output = hint(`Run ${command} before release.`, {
			colour: true,
		});

		expect(output).toContain("\u001b[38;5;117m");
		expect(stripAnsi(output)).toBe("i Hint: Run npm run docs:readme before release.");
	});

	test.each([
		["a reported dark background", "dark", true, "\u001b[38;5;246m"],
		["a reported light background", "light", true, "\u001b[38;5;242m"],
		["a guessed dark background", "dark", false, "\u001b[2m"],
		["the auto theme", "auto", false, "\u001b[2m"],
	])("Uses normal weight for a muted span with %s", (_case, theme, backgroundKnown, code) => {
		const output = span("\u001b[31mQuiet\u001b[0m again", "muted", {
			backgroundKnown,
			colour: true,
			theme,
		});

		expect(output).toContain(code);
		expect(output).not.toContain("\u001b[1m");
		expect(stripAnsi(output)).toBe("Quiet again");
	});

	test("Honours an explicit bold weight on a muted span", () => {
		const output = span("Quiet", "muted", { colour: true, theme: "dark", weight: "bold" });

		expect(output).toContain("\u001b[1m");
	});
});
