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
 * @param  {string}  profile
 *     Profile name to check.
 * @returns  {boolean}
 *     Whether the profile is supported.
 */
export function isProfile(profile) {
	return profileValues.has(profile);
}
