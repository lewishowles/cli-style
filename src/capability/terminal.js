// @ts-check

import { isTheme, themes } from "../theme/colours.js";

// Default terminal width when no stream width is available.
const defaultWidth = 80;

// Known terminal signals support a conservative dark palette when no theme is explicit.
const terminalThemeSignals =
	/** @type {(keyof import("../create-cli-style.js").CliStyleEnvironment)[]} */ ([
		"COLORTERM",
		"TERM_PROGRAM",
	]);

/**
 * Resolve terminal output capabilities from injected args, env, and stream data.
 *
 * @param  {Pick<import("../create-cli-style.js").CliStyleOptions, "argv" | "env" | "stdout" | "theme">}  options
 *     Terminal capability inputs.
 * @returns  {Omit<import("../create-cli-style.js").ResolvedCliStyleOptions, "profile" | "accent">}
 *     Resolved terminal capabilities.
 */
export function resolveTerminalCapabilities(options = {}) {
	const argv = options.argv ?? [];
	const env = options.env ?? {};
	const stdout = options.stdout ?? {};

	const isTty = stdout.isTTY === true;
	const isCi = env.CI === "true" || env.CI === "1";
	const isDumb = env.TERM === "dumb";
	const forceColour = env.FORCE_COLOR !== undefined && env.FORCE_COLOR !== "0";
	const width = resolveWidth(stdout.columns, env.COLUMNS);
	const usesPlain = argv.includes("--plain");

	const colour = resolveColour({
		argv,
		env,
		forceColour,
		isDumb,
		isTty,
		usesPlain,
	});

	const unicode = resolveUnicode({
		argv,
		isDumb,
		usesPlain,
	});

	return {
		// Whether the background was reported by --dark or --light, an explicit theme option, or a recognised COLORFGBG, rather than guessed.
		backgroundKnown:
			readThemeFlag(argv) !== undefined ||
			(isTheme(options.theme) && options.theme !== themes.AUTO) ||
			resolveColourFgBgTheme(env.COLORFGBG) !== themes.AUTO,
		colour,
		isCi,
		isDumb,
		isTty,
		theme: resolveTheme({
			argv,
			env,
			theme: options.theme,
		}),
		unicode,
		width,
	};
}

/**
 * Resolve a terminal theme from explicit overrides and terminal signals.
 *
 * @param  {Pick<import("../create-cli-style.js").CliStyleOptions, "argv" | "env" | "theme">}  options
 *     Theme resolution inputs.
 * @returns  {import("../shared-options.js").ThemeOption}
 *     Resolved light or dark theme.
 */
export function resolveTheme(options = {}) {
	const flagTheme = readThemeFlag(options.argv ?? []);

	if (flagTheme !== undefined) {
		return flagTheme;
	}

	if (isTheme(options.theme) && options.theme !== themes.AUTO) {
		return options.theme;
	}

	const colourFgBgTheme = resolveColourFgBgTheme(options.env?.COLORFGBG);

	if (colourFgBgTheme !== themes.AUTO) {
		return colourFgBgTheme;
	}

	return resolveTerminalSignalTheme(options.env) ?? themes.DARK;
}

/**
 * Resolve a conservative theme from best-effort terminal signals.
 *
 * @param  {import("../create-cli-style.js").CliStyleEnvironment}  env
 *     Environment values to inspect.
 * @returns  {import("../shared-options.js").ThemeOption|undefined}
 *     Dark theme when a known terminal signal is present.
 */
function resolveTerminalSignalTheme(env = {}) {
	if (terminalThemeSignals.some((signal) => env[signal])) {
		return themes.DARK;
	}

	return undefined;
}

/**
 * Resolve known COLORFGBG background slots without guessing custom palettes.
 *
 * @param  {string|undefined}  colourFgBg
 *     Terminal foreground and background capability string.
 * @returns  {import("../shared-options.js").ThemeOption}
 *     Resolved light, dark, or automatic theme.
 */
function resolveColourFgBgTheme(colourFgBg) {
	const background = colourFgBg?.split(";").at(-1);

	if (background === "0" || background === "8") {
		return themes.DARK;
	}

	if (background === "7" || background === "15") {
		return themes.LIGHT;
	}

	return themes.AUTO;
}

/**
 * Read the final explicit theme flag so later command arguments can override earlier ones.
 *
 * @param  {string[]}  argv
 *     CLI arguments to inspect.
 * @returns  {import("../shared-options.js").ThemeOption|undefined}
 *     Explicit theme when present.
 */
function readThemeFlag(argv) {
	let theme;

	for (const argument of argv) {
		if (argument === "--dark") {
			theme = themes.DARK;
		} else if (argument === "--light") {
			theme = themes.LIGHT;
		}
	}

	return theme;
}

/**
 * Resolve colour support from explicit flags and terminal state.
 *
 * @param  {{usesPlain: boolean, argv: string[], env: import("../create-cli-style.js").CliStyleEnvironment, isDumb: boolean, forceColour: boolean, isTty: boolean}}  options
 *     Colour resolution inputs.
 * @returns  {boolean}
 *     Whether coloured output should be used.
 */
function resolveColour(options) {
	if (
		options.usesPlain ||
		options.argv.includes("--no-colour") ||
		options.argv.includes("--no-color") ||
		options.env.NO_COLOR !== undefined ||
		options.isDumb
	) {
		return false;
	}

	return options.forceColour || options.isTty;
}

/**
 * Resolve Unicode support from explicit flags and terminal state.
 *
 * @param  {{usesPlain: boolean, argv: string[], isDumb: boolean}}  options
 *     Unicode resolution inputs.
 * @returns  {boolean}
 *     Whether Unicode symbols should be used.
 */
function resolveUnicode(options) {
	if (options.usesPlain || options.argv.includes("--no-unicode") || options.isDumb) {
		return false;
	}

	return true;
}

/**
 * Resolve the terminal width from the output stream, then `COLUMNS`, then a fixed fallback.
 *
 * @param  {number|undefined}  streamWidth
 *     The column count the output stream reports when it is a terminal.
 * @param  {string|undefined}  columns
 *     The `COLUMNS` environment value, used when the stream reports no width, such as when
 *     output is piped. Anything other than a positive whole number is ignored.
 * @returns  {number}
 *     Usable terminal width.
 */
function resolveWidth(streamWidth, columns) {
	// Number.isInteger does not narrow the type, so the checked width is cast to a number.
	if (Number.isInteger(streamWidth) && /** @type {number} */ (streamWidth) > 0) {
		return /** @type {number} */ (streamWidth);
	}

	const environmentWidth = Number(columns);

	if (Number.isInteger(environmentWidth) && environmentWidth > 0) {
		return environmentWidth;
	}

	return defaultWidth;
}
