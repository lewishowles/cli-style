import { describe, expect, test } from "bun:test";

import { parseGalleryRequest } from "../../src/cli/gallery-command.js";
import { visibleWidth } from "../../src/formatters/ansi.js";
import { renderGallery } from "../../src/gallery/render-gallery.js";

describe("parseGalleryRequest", () => {
	test("Defaults to the current terminal variant", () => {
		expect(parseGalleryRequest([])).toEqual({
			fixture: undefined,
			interactive: false,
			section: undefined,
			variant: "current",
			variants: false,
			width: undefined,
		});
	});

	test("Parses variants, sections, fixtures, and variants mode", () => {
		expect(parseGalleryRequest(["no-colour", "--section", "patterns"])).toEqual({
			fixture: undefined,
			interactive: false,
			section: "patterns",
			variant: "no-colour",
			variants: false,
			width: undefined,
		});
		expect(parseGalleryRequest(["plain", "--fixture", "audit-finding"])).toEqual({
			fixture: "audit-finding",
			interactive: false,
			section: undefined,
			variant: "plain",
			variants: false,
			width: undefined,
		});
		expect(parseGalleryRequest(["--fixture", "confirmation-result"]).fixture).toBe(
			"confirmation-result",
		);
		expect(parseGalleryRequest(["--fixture", "next-step-block"]).fixture).toBe("next-step-block");
		expect(parseGalleryRequest(["--fixture", "diff-block"]).fixture).toBe("diff-block");
		expect(parseGalleryRequest(["--fixture", "quote-block"]).fixture).toBe("quote-block");
		expect(parseGalleryRequest(["--fixture", "reporter"]).fixture).toBe("reporter");
		expect(parseGalleryRequest(["--fixture", "sparkline"]).fixture).toBe("sparkline");
		expect(parseGalleryRequest(["--variants"])).toEqual({
			fixture: undefined,
			interactive: false,
			section: undefined,
			variant: "current",
			variants: true,
			width: undefined,
		});
		expect(parseGalleryRequest(["--matrix"])).toEqual({
			fixture: undefined,
			interactive: false,
			section: undefined,
			variant: "current",
			variants: true,
			width: undefined,
		});
	});

	test("Renders the sparkline fixture across all variants", () => {
		const output = renderGallery(
			{
				colour: false,
				unicode: true,
			},
			{
				fixture: "sparkline",
				variants: true,
				width: 64,
			},
		);

		expect(output.match(/Sparkline/g)).toHaveLength(4);
		expect(output).toContain("Rising");
		expect(output).toContain("Falling");
		expect(output).toContain("Flat");
		expect(output).toContain("Negative");
		expect(output).toContain("Narrow mixed");
	});

	test("Clamps coloured gallery lines by visible columns", () => {
		const width = 24;
		const output = renderGallery({ colour: true, unicode: true }, { section: "primitives", width });
		const lines = output.split("\n");

		expect(lines.every((line) => visibleWidth(line) <= width)).toBe(true);
		expect(lines.some((line) => line.endsWith("\u001b[0m~"))).toBe(true);
	});

	test("Renders the diff-block fixture across all variants", () => {
		const output = renderGallery(
			{
				colour: false,
				unicode: true,
			},
			{
				fixture: "diff-block",
				variants: true,
				width: 72,
			},
		);

		expect(output.match(/Renderer change \(\+1 -1\)/g)).toHaveLength(4);
		expect(output).toContain("102 + return nextStep;");
		expect(output).toContain("101     - return currentStep;");
		expect(output).toContain("100       const currentStep = getStep();");
	});

	test("Renders the quote-block fixture across all variants", () => {
		const output = renderGallery(
			{
				colour: false,
				unicode: true,
			},
			{
				fixture: "quote-block",
				variants: true,
				width: 72,
			},
		);

		expect(output.match(/Command output/g)).toHaveLength(4);
		expect(output).toContain("│ A command can return");
		expect(output).toContain("| A command can return");
	});

	test("Fills diff rows only in colour-enabled gallery variants", () => {
		for (const palette of [
			{
				addedBackground: "\u001b[48;5;22m",
				addedText: "\u001b[38;5;114m",
				theme: "dark",
			},
			{
				addedBackground: "\u001b[48;5;194m",
				addedText: "\u001b[38;5;22m",
				theme: "light",
			},
		]) {
			const output = renderGallery(
				{
					colour: true,
					theme: palette.theme,
					unicode: true,
				},
				{
					fixture: "diff-block",
					variants: true,
					width: 72,
				},
			);

			const currentStart = output.indexOf("Current terminal");
			const noColourStart = output.indexOf("No colour");
			const noUnicodeStart = output.indexOf("No Unicode");
			const plainStart = output.indexOf("Plain");
			const current = output.slice(currentStart, noColourStart);
			const noColour = output.slice(noColourStart, noUnicodeStart);
			const noUnicode = output.slice(noUnicodeStart, plainStart);
			const plain = output.slice(plainStart);

			expect(current).toContain(palette.addedBackground);
			expect(current).toContain(palette.addedText);
			expect(noColour).not.toContain("\u001b[48;");
			expect(noUnicode).toContain(palette.addedBackground);
			expect(plain).not.toContain("\u001b[48;");
		}
	});

	test("Colours sparkline trends only in colour-enabled variants", () => {
		const output = renderGallery(
			{
				colour: true,
				theme: "dark",
				unicode: true,
			},
			{
				fixture: "sparkline",
				variants: true,
				width: 64,
			},
		);

		const currentStart = output.indexOf("Current terminal");
		const noColourStart = output.indexOf("No colour");
		const noUnicodeStart = output.indexOf("No Unicode");
		const plainStart = output.indexOf("Plain");
		const current = output.slice(currentStart, noColourStart);
		const noColour = output.slice(noColourStart, noUnicodeStart);
		const noUnicode = output.slice(noUnicodeStart, plainStart);
		const plain = output.slice(plainStart);
		const risingLine = (section) => section.split("\n").find((line) => line.includes("Rising:"));

		expect(risingLine(current)).toContain("\u001b[");
		expect(risingLine(noColour)).not.toContain("\u001b[");
		expect(risingLine(noUnicode)).toContain("\u001b[");
		expect(risingLine(plain)).not.toContain("\u001b[");
	});

	test("Parses global rendering flags and width", () => {
		expect(parseGalleryRequest(["--plain", "--profile", "agent", "--width", "32"])).toEqual({
			fixture: undefined,
			interactive: false,
			section: undefined,
			variant: "current",
			variants: false,
			width: 32,
		});
		expect(parseGalleryRequest(["--profile=ci", "--width=48"]).width).toBe(48);
		expect(parseGalleryRequest(["--no-colour", "--no-unicode"]).variant).toBe("current");
		expect(parseGalleryRequest(["--light"]).variant).toBe("current");
		expect(parseGalleryRequest(["--dark"]).variant).toBe("current");
	});

	test("Parses interactive mode", () => {
		expect(parseGalleryRequest(["--interactive"])).toEqual({
			fixture: undefined,
			interactive: true,
			section: undefined,
			variant: "current",
			variants: false,
			width: undefined,
		});
	});

	test("Accepts an inline section and uses the last valid selection", () => {
		expect(parseGalleryRequest(["--section=patterns"]).section).toBe("patterns");

		expect(
			parseGalleryRequest([
				"--section",
				"primitives",
				"--section=patterns",
				"--fixture=help",
				"--fixture",
				"reporter",
			]),
		).toMatchObject({ section: "patterns", fixture: "reporter" });
	});

	test.each([
		{
			args: ["--help"],
			code: "UNKNOWN_OPTION",
			message: '"--help" is not an option for cli-style gallery.',
		},
		{
			args: ["-h"],
			code: "UNKNOWN_OPTION",
			message: '"-h" is not an option for cli-style gallery.',
		},
		{
			args: ["missing"],
			code: "UNKNOWN_GALLERY_VARIANT",
			message:
				'"missing" is not a gallery variant. Choose current, no-colour, no-unicode or plain.',
		},
		{
			args: ["current", "plain"],
			code: "UNEXPECTED_ARGUMENT",
			message: 'Remove "plain" from this command.',
		},
		{
			args: ["--section"],
			code: "MISSING_OPTION_VALUE",
			message: "--section needs a value. Choose primitives or patterns.",
		},
		{
			args: ["--section", "pattens", "--section", "patterns"],
			code: "UNKNOWN_GALLERY_SECTION",
			message: '"pattens" is not a gallery section. Choose primitives or patterns.',
		},
		{
			args: ["--fixture", "hlep", "--fixture=help"],
			code: "UNKNOWN_GALLERY_FIXTURE",
			message: '"hlep" is not a gallery fixture.',
		},
		{
			args: ["--fixture", "missing"],
			code: "UNKNOWN_GALLERY_FIXTURE",
			message: '"missing" is not a gallery fixture.',
		},
		{
			args: ["--profile", "missing"],
			code: "INVALID_OPTION_VALUE",
			message: '"missing" is not a valid --profile. Choose human, agent, diagnostic, ci or plain.',
		},
		{
			args: ["--profile=json"],
			jsonMode: true,
			code: "JSON_OUTPUT_UNSUPPORTED",
			message: "The gallery command produces styled text. Use --json for help and errors only.",
		},
		{
			args: ["--interactive", "--json"],
			jsonMode: true,
			code: "JSON_OUTPUT_UNSUPPORTED",
			message: "The gallery command produces styled text. Use --json for help and errors only.",
		},
		{
			args: ["--interactive", "--width", "0"],
			code: "INVALID_OPTION_VALUE",
			message: '"0" is not a valid --width. Use a whole number above 0.',
		},
	])("Reports $code for gallery arguments $args", ({ args, code, jsonMode, message }) => {
		try {
			parseGalleryRequest(args, jsonMode);
			throw new Error("Expected the gallery request to fail");
		} catch (error) {
			expect(error).toMatchObject({ code, message });
		}
	});
});
