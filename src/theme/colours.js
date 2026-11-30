// @ts-check

// Semantic colour roles used by renderers and public integrations.
export const colourTokens = {
	accent: "accent",
	background: "background",
	border: "border",
	danger: "danger",
	diffAddedBackground: "diffAddedBackground",
	diffAddedText: "diffAddedText",
	diffRemovedBackground: "diffRemovedBackground",
	diffRemovedText: "diffRemovedText",
	info: "info",
	muted: "muted",
	panelText: "panelText",
	success: "success",
	surface: "surface",
	surfaceRaised: "surfaceRaised",
	text: "text",
	warning: "warning",
};

// Resolved theme names accepted by the public rendering options.
export const themes = /** @type {const} */ ({
	AUTO: "auto",
	DARK: "dark",
	LIGHT: "light",
});

const defaultBackground = "default-background";
const defaultForeground = "default-foreground";

// A direct ANSI-256 colour, such as "ansi-256:30". The index has no leading zeroes; the 0 to 255 range is checked separately.
const ansi256ColourPattern = /^ansi-256:(0|[1-9][0-9]{0,2})$/u;

// Theme palettes keep normal text on the user's terminal foreground.
/** @type {Record<string, Record<string, string>>} */
const palettes = {
	[themes.AUTO]: {
		accent: defaultForeground,
		background: defaultBackground,
		border: defaultForeground,
		danger: defaultForeground,
		diffAddedBackground: defaultBackground,
		diffAddedText: defaultForeground,
		diffRemovedBackground: defaultBackground,
		diffRemovedText: defaultForeground,
		info: defaultForeground,
		muted: defaultForeground,
		panelText: defaultForeground,
		success: defaultForeground,
		surface: defaultBackground,
		surfaceRaised: defaultBackground,
		text: defaultForeground,
		warning: defaultForeground,
		chipAgent: defaultBackground,
		chipDanger: defaultBackground,
		chipInfo: defaultBackground,
		chipNeutral: defaultBackground,
		chipNeutralText: defaultForeground,
		chipSuccess: defaultBackground,
		chipWarning: defaultBackground,
	},
	[themes.DARK]: {
		accent: "ansi-256:116",
		background: defaultBackground,
		border: "ansi-256:239",
		danger: "ansi-256:210",
		diffAddedBackground: "ansi-256:22",
		diffAddedText: "ansi-256:114",
		diffRemovedBackground: "ansi-256:52",
		diffRemovedText: "ansi-256:210",
		info: "ansi-256:117",
		muted: "ansi-256:246",
		panelText: "ansi-256:252",
		success: "ansi-256:114",
		surface: "ansi-256:234",
		surfaceRaised: "ansi-256:236",
		text: defaultForeground,
		warning: "ansi-256:215",
		chipAgent: "ansi-256:58",
		chipDanger: "ansi-256:52",
		chipInfo: "ansi-256:17",
		chipNeutral: "ansi-256:236",
		chipNeutralText: "ansi-256:248",
		chipSuccess: "ansi-256:22",
		chipWarning: "ansi-256:58",
	},
	[themes.LIGHT]: {
		accent: "ansi-256:30",
		background: defaultBackground,
		border: "ansi-256:250",
		danger: "ansi-256:160",
		diffAddedBackground: "ansi-256:194",
		diffAddedText: "ansi-256:22",
		diffRemovedBackground: "ansi-256:224",
		diffRemovedText: "ansi-256:124",
		info: "ansi-256:25",
		muted: "ansi-256:242",
		panelText: "ansi-256:238",
		success: "ansi-256:28",
		surface: "ansi-256:255",
		surfaceRaised: "ansi-256:254",
		text: defaultForeground,
		warning: "ansi-256:94",
		chipAgent: "ansi-256:229",
		chipDanger: "ansi-256:224",
		chipInfo: "ansi-256:153",
		chipNeutral: "ansi-256:254",
		chipNeutralText: "ansi-256:240",
		chipSuccess: "ansi-256:194",
		chipWarning: "ansi-256:229",
	},
};

// Terminal frame colours for gallery-style previews.
export const terminalColours = {
	background: "background",
	border: "border",
	title: "muted",
	trafficLights: {
		close: "danger",
		minimise: "warning",
		zoom: "success",
	},
};

// Chip and pill colour pairs for speaker labels and compact states.
export const chipColours = {
	agent: {
		background: "chipAgent",
		foreground: "warning",
	},
	danger: {
		background: "chipDanger",
		foreground: "danger",
	},
	info: {
		background: "chipInfo",
		foreground: "info",
	},
	neutral: {
		background: "chipNeutral",
		foreground: "chipNeutralText",
	},
	success: {
		background: "chipSuccess",
		foreground: "success",
	},
	user: {
		background: "chipSuccess",
		foreground: "success",
	},
	warning: {
		background: "chipWarning",
		foreground: "warning",
	},
};

// Diff row colours pair forced backgrounds with explicit readable text tokens.
export const diffColours = {
	added: {
		background: "diffAddedBackground",
		foreground: "diffAddedText",
	},
	removed: {
		background: "diffRemovedBackground",
		foreground: "diffRemovedText",
	},
};

// Panel colours for grouped reports and agent responses.
export const panelColours = {
	background: "surface",
	border: "border",
	danger: "danger",
	info: "info",
	body: "panelText",
	success: "success",
	warning: "warning",
};

/**
 * The colour tokens that tables used before they moved to the shared text
 * roles. These values no longer match what tables render.
 *
 * @deprecated Use the `ui.text` roles instead. This export will be removed in
 * a later release.
 */
export const tableColours = {
	border: "border",
	header: "muted",
	primaryText: "text",
	secondaryText: "muted",
};

// Chart colours for simple bars and positive/negative trend segments.
export const chartColours = {
	barNegative: "warning",
	barPositive: "success",
	barWarning: "warning",
	label: "muted",
	value: "text",
};

// Prompt colours for lightweight interactive flows.
export const promptColours = {
	active: "success",
	inactive: "text",
	marker: "success",
};

// Result tones map semantic outcomes onto colour token names.
export const toneColours = {
	danger: "danger",
	info: "info",
	muted: "muted",
	success: "success",
	warning: "warning",
};

/**
 * Choose the text weight a tone uses when the caller does not set one.
 *
 * Muted text is never bold by default because the muted style can fall back to dim, and
 * bold with dim renders inconsistently across terminals. "normal" deliberately has no
 * style code, so style() and restoreStyles() add nothing for that weight.
 *
 * @param  {string}  tone
 *     The text's colour tone.
 * @returns  {string}
 *     "normal" for muted text, or "bold" for other tones.
 */
export function defaultWeightForTone(tone) {
	return tone === colourTokens.muted ? "normal" : "bold";
}

/**
 * Resolve a colour token by name for the active theme.
 *
 * @param  {string}  colourName
 *     Colour token name.
 * @param  {Pick<import("../create-cli-style.js").CliStyleOptions, "theme">}  options
 *     Rendering options.
 * @returns  {string|null}
 *     ANSI-256, terminal-default, or null when unsupported.
 */
export function getColourToken(colourName, options = {}) {
	return palettes[resolveTheme(options.theme)][colourName] ?? null;
}

/**
 * Resolve a tone to a colour token value.
 *
 * @param  {string}  tone
 *     Semantic tone name.
 * @param  {Pick<import("../create-cli-style.js").CliStyleOptions, "theme">}  options
 *     Rendering options.
 * @returns  {string|null}
 *     ANSI-256, terminal-default, or null when unsupported.
 */
export function getToneColour(tone, options = {}) {
	// Callers may pass any tone name; an unknown one finds no colour token.
	return getColourToken(/** @type {Record<string, string>} */ (toneColours)[tone], options);
}

/**
 * Resolve a colour token, ANSI-256 palette index, or direct hex value.
 *
 * @param  {string}  colour
 *     Colour token name, ANSI-256 palette index, or hex colour.
 * @param  {Partial<Pick<import("../create-cli-style.js").ResolvedCliStyleOptions, "theme">>}  options
 *     Rendering options.
 * @returns  {string|null}
 *     Resolved formatter colour value when supported.
 */
export function resolveColourValue(colour, options = {}) {
	if (colour?.startsWith("#")) {
		return colour;
	}

	if (colour?.startsWith("ansi-256:")) {
		const match = ansi256ColourPattern.exec(colour);

		return match !== null && Number(match[1]) <= 255 ? colour : null;
	}

	return getColourToken(colour, options);
}

/**
 * Check whether a value is a recognised theme name.
 *
 * @param  {string|undefined}  theme
 *     Candidate theme name.
 * @returns  {theme is import("../shared-options.js").ThemeOption}
 *     Whether the theme can select a palette.
 */
export function isTheme(theme) {
	// The theme names as plain strings, so any string can be checked against them.
	const themeValues = /** @type {string[]} */ (Object.values(themes));

	return themeValues.includes(/** @type {string} */ (theme));
}

/**
 * Decide whether muted text uses the terminal's dim attribute instead of the palette grey.
 *
 * The grey is only safe on a background someone reported, because a dark theme picked as a
 * fallback would put the dark-theme grey on what may be a white background. A missing
 * backgroundKnown counts as reported, so a direct renderer call with theme dark or light keeps the grey.
 *
 * @param  {Partial<Pick<import("../create-cli-style.js").ResolvedCliStyleOptions, "backgroundKnown" | "theme">>}  options
 *     Rendering options with the resolved theme and, from createCliStyle, the backgroundKnown flag.
 * @returns  {boolean}
 *     True when the background was guessed or the theme is neither dark nor light.
 */
export function shouldDimMuted(options = {}) {
	return (
		options.backgroundKnown === false ||
		(options.theme !== themes.DARK && options.theme !== themes.LIGHT)
	);
}

/**
 * Resolve an unknown theme to the safe automatic palette.
 *
 * @param  {string|undefined}  theme
 *     Candidate theme name.
 * @returns  {string}
 *     Recognised theme name.
 */
function resolveTheme(theme) {
	return isTheme(theme) ? theme : themes.DARK;
}
