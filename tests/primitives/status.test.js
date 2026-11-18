import { describe, expect, test } from "bun:test";

import { resultTypes, status, stripAnsi } from "../../src/index.js";

describe("status", () => {
	test("Renders readable plain status", () => {
		const output = status(resultTypes.SUCCESS, "Build passed", {
			colour: false,
			unicode: true,
		});

		expect(output).toBe("✓ Success Build passed");
	});

	test("Renders ASCII fallback when Unicode is disabled", () => {
		const output = status(resultTypes.SUCCESS, "Build passed", {
			colour: false,
			unicode: false,
		});

		expect(output).toBe("OK Success Build passed");
	});

	test("Renders informational progress status", () => {
		const output = status(resultTypes.INFO, "vue-use", {
			colour: false,
			label: "Syncing external skill",
			unicode: true,
		});

		expect(output).toBe("→ Syncing external skill vue-use");
	});

	test("Renders unchanged no-op status", () => {
		const output = status(resultTypes.UNCHANGED, "already exists", {
			colour: false,
			label: "AGENTS.md",
			unicode: true,
		});

		expect(output).toBe("↪ AGENTS.md already exists");
	});

	test("Renders status without detail text", () => {
		const output = status(resultTypes.WARNING, "", {
			colour: false,
			unicode: true,
		});

		expect(output).toBe("⚠ Warning");
	});

	test("Allows a pattern-specific status label", () => {
		const output = status(resultTypes.SUCCESS, "Delete project", {
			colour: false,
			label: "Confirmed",
		});

		expect(output).toBe("✓ Confirmed Delete project");
	});

	test("Falls back to unknown status", () => {
		const output = status("missing", "State unclear", {
			colour: false,
			unicode: true,
		});

		expect(output).toBe("? Unknown State unclear");
	});

	test("Colours and bolds status prefix when colour is enabled", () => {
		const output = status(resultTypes.FAILED, "Secrets scan", {
			colour: true,
			unicode: false,
		});

		expect(output).toBe(
			"\u001b[1m\u001b[38;5;210mx Failed\u001b[0m\u001b[0m\u001b[2m Secrets scan\u001b[0m",
		);
		expect(stripAnsi(output)).toBe("x Failed Secrets scan");
	});

	test("Keeps successful and warning results coloured while dimming their details", () => {
		const success = status(resultTypes.SUCCESS, "Passed", { colour: true });
		const warning = status(resultTypes.WARNING, "Review", { colour: true });

		expect(success).toContain("\u001b[38;5;114m✓ Success");
		expect(warning).toContain("\u001b[38;5;215m⚠ Warning");
		expect(success).toContain("\u001b[2m Passed\u001b[0m");
		expect(warning).toContain("\u001b[2m Review\u001b[0m");
	});

	test.each([
		["dark", "\u001b[38;5;246m"],
		["light", "\u001b[38;5;242m"],
	])("Uses one muted grey for status and detail on a reported %s background", (theme, code) => {
		const output = status(resultTypes.UNCHANGED, "No change", {
			backgroundKnown: true,
			colour: true,
			theme,
		});

		expect(output).toContain(`${code}↪ Unchanged`);
		expect(output).toContain(`${code} No change\u001b[0m`);
		expect(output).not.toContain("\u001b[1m");
	});

	test("Dims a muted status when the background is guessed", () => {
		const output = status(resultTypes.UNCHANGED, "No change", {
			backgroundKnown: false,
			colour: true,
			theme: "dark",
		});

		expect(output).toContain("\u001b[2m↪ Unchanged");
		expect(output).toContain("\u001b[2m No change\u001b[0m");
		expect(output).not.toContain("\u001b[1m");
	});

	test("Keeps a muted status unbolded in the auto theme", () => {
		const output = status(resultTypes.SKIPPED, "No change", { colour: true, theme: "auto" });

		expect(output).toContain("\u001b[2m– Skipped");
		expect(output).not.toContain("\u001b[1m");
	});

	test.each([resultTypes.SKIPPED, resultTypes.UNKNOWN])(
		"Keeps the %s status prefix unbolded",
		(resultType) => {
			const output = status(resultType, "Details", { colour: true, theme: "light" });

			expect(output).toContain("\u001b[38;5;242m");
			expect(output).not.toContain("\u001b[1m");
		},
	);

	test("Restores the prefix weight and tone after caller-coloured label text", () => {
		const output = status(resultTypes.FAILED, "Details", {
			colour: true,
			label: "\u001b[31mBroken\u001b[0m again",
			unicode: false,
		});

		expect(output).toContain("\u001b[31mBroken\u001b[0m\u001b[1m\u001b[38;5;210m again");
		expect(stripAnsi(output)).toBe("x Broken again Details");
	});
});
