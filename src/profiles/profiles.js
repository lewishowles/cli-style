// Supported output profiles for terminal rendering.
export const profiles = /** @type {const} */ ({
	AGENT: "agent",
	CI: "ci",
	DIAGNOSTIC: "diagnostic",
	HUMAN: "human",
	JSON: "json",
	PLAIN: "plain",
});

// Profile names accepted by public APIs and CLI flags, held as plain strings so isProfile
// can check any input.
/** @type {Set<string>} */
const profileValues = new Set(Object.values(profiles));

/**
 * Check whether a profile name is supported.
 *
 * @param  {string|undefined}  profile
 *     Profile name to check.
 * @returns  {profile is import("../shared-options.js").ProfileOption}
 *     Whether the profile is supported.
 */
export function isProfile(profile) {
	// Set.has accepts any value, so an undefined profile is checked as a string and simply not found.
	return profileValues.has(/** @type {string} */ (profile));
}
