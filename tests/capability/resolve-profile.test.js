import { describe, expect, test } from "bun:test";

import { resolveProfile } from "../../src/capability/resolve-profile.js";
import { profiles } from "../../src/index.js";

describe("Profile resolution", () => {
	test("Uses explicit profile when supported", () => {
		const profile = resolveProfile({
			profile: profiles.AGENT,
		});

		expect(profile).toBe(profiles.AGENT);
	});

	test("Falls back to human for unsupported explicit profile", () => {
		const profile = resolveProfile({
			profile: "missing",
		});

		expect(profile).toBe(profiles.HUMAN);
	});

	test("Uses CI profile when CI environment is true", () => {
		const profile = resolveProfile({
			env: {
				CI: "true",
			},
		});

		expect(profile).toBe(profiles.CI);
	});

	test("CLI json flag takes precedence over explicit profile", () => {
		const profile = resolveProfile({
			argv: ["--json"],
			profile: profiles.HUMAN,
		});

		expect(profile).toBe(profiles.JSON);
	});

	test("CLI plain flag takes precedence over explicit profile", () => {
		const profile = resolveProfile({
			argv: ["--plain"],
			profile: profiles.HUMAN,
		});

		expect(profile).toBe(profiles.PLAIN);
	});

	test("Reads profile from equals-style CLI flag", () => {
		const profile = resolveProfile({
			argv: ["--profile=diagnostic"],
		});

		expect(profile).toBe(profiles.DIAGNOSTIC);
	});

	test("Reads profile from separated CLI flag", () => {
		const profile = resolveProfile({
			argv: ["--profile", "agent"],
		});

		expect(profile).toBe(profiles.AGENT);
	});

	test.each([
		{ argv: ["--profile", "agent", "--profile", "ci"] },
		{ argv: ["--profile", "agent", "--profile=ci"] },
		{ argv: ["--profile=agent", "--profile", "ci"] },
		{ argv: ["--profile=agent", "--profile=ci"] },
	])("Uses the last profile in $argv", ({ argv }) => {
		const profile = resolveProfile({ argv });

		expect(profile).toBe(profiles.CI);
	});

	test.each([{ argv: ["--profile"] }, { argv: ["--profile=x"] }])(
		"Uses the human profile for a missing or unknown value in $argv",
		({ argv }) => {
			const profile = resolveProfile({ argv, profile: profiles.AGENT });

			expect(profile).toBe(profiles.HUMAN);
		},
	);
});
