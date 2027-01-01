import { isProfile, profiles } from "../profiles/profiles.js";

/**
 * Resolve the active output profile from explicit options, flags, and environment.
 *
 * @param  {Pick<import("../create-cli-style.js").CliStyleOptions, "profile" | "argv" | "env">}  options
 *     Profile resolution inputs.
 * @returns  {import("../shared-options.js").ProfileOption}
 *     Resolved profile name.
 */
export function resolveProfile(options = {}) {
	const argv = options.argv ?? [];
	const env = options.env ?? {};

	if (argv.includes("--json")) {
		return profiles.JSON;
	}

	if (argv.includes("--plain")) {
		return profiles.PLAIN;
	}

	const flagProfile = readProfileFlag(argv);

	if (flagProfile !== null) {
		return isProfile(flagProfile) ? flagProfile : profiles.HUMAN;
	}

	if (isProfile(options.profile)) {
		return options.profile;
	}

	if (env.CI === "true" || env.CI === "1") {
		return profiles.CI;
	}

	return profiles.HUMAN;
}

/**
 * Read the last `--profile value` or `--profile=value` from CLI arguments.
 *
 * @param  {string[]}  argv
 *     CLI arguments to inspect.
 * @returns  {string|null}
 *     The selected value, an empty string for a missing value, or null when there is no flag.
 */
function readProfileFlag(argv) {
	// The equals sign separates an inline value from the option name.
	const profilePrefix = "--profile=";

	// Start at the end so either spelling can override an earlier flag.
	for (let index = argv.length - 1; index >= 0; index--) {
		// This argument may contain the value or leave it to the next argument.
		const argument = argv[index];

		if (argument.startsWith(profilePrefix)) {
			return argument.slice(profilePrefix.length);
		}

		if (argument === "--profile") {
			return argv[index + 1] ?? "";
		}
	}

	return null;
}
