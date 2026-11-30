// @ts-check

import { resolveProfile } from "./capability/resolve-profile.js";
import { resolveTerminalCapabilities } from "./capability/terminal.js";
import { runSpinner, spinner as startSpinner } from "./interactive/spinner.js";
import { help } from "./patterns/help.js";
import { profiles } from "./profiles/profiles.js";
import { createReporter } from "./reporters/create-reporter.js";
import { resolveColourValue } from "./theme/colours.js";
import { renderTextRole } from "./theme/roles.js";

// Direct accent colours use the same six-digit hex form as the ANSI formatter.
const hexColourPattern = /^#[\da-f]{6}$/iu;

/**
 * The environment variables createCliStyle reads when it chooses colour, width, theme and profile.
 *
 * @typedef {object} CliStyleEnvironment
 * @property {string} [CI] Marks a CI run when set to "1" or "true".
 * @property {string} [TERM] The terminal type; "dumb" turns off colour and Unicode.
 * @property {string} [FORCE_COLOR] Turns colour on when set to anything other than "0", unless NO_COLOR, TERM=dumb, --plain, --no-colour or --no-color turns it off.
 * @property {string} [NO_COLOR] Turns colour off whenever it is set.
 * @property {string} [COLUMNS] The width to use when stdout does not report its columns.
 * @property {string} [COLORFGBG] The terminal's foreground and background colour slots, used to pick the theme.
 * @property {string} [COLORTERM] Currently confirms the dark theme default when set.
 * @property {string} [TERM_PROGRAM] Currently confirms the dark theme default when set.
 */

/**
 * The parts of an output stream that createCliStyle reads, so any object with these fields works.
 *
 * @typedef {object} CliStyleOutput
 * @property {boolean} [isTTY] Whether the stream is an interactive terminal.
 * @property {number} [columns] The terminal width in columns.
 */

/**
 * The settings createCliStyle accepts. Each one is optional.
 *
 * @typedef {object} CliStyleOptions
 * @property {string[]} [argv=[]] The command arguments, which can choose the profile, theme and output mode.
 * @property {CliStyleEnvironment} [env={}] The environment variables used to detect the terminal and profile.
 * @property {CliStyleOutput} [stdout={}] The output stream, used to detect colour support and width.
 * @property {import("./shared-options.js").ProfileOption} [profile="human"] The output profile; command flags take precedence, and CI chooses "ci" only when a valid profile is left out. An unknown profile name is ignored.
 * @property {import("./shared-options.js").ThemeOption} [theme="dark"] The terminal theme; --dark and --light take precedence, then this option unless it is "auto", then COLORFGBG, then dark.
 * @property {import("./shared-options.js").AccentOption} [accent] The colour for headings and titles: one colour, or a light and dark pair, each a theme colour name, an `ansi-256:N` palette index or a six-digit hex value.
 * @property {import("./shared-options.js").ColourOption} [colour] Whether to use ANSI colour; detected from the terminal when left out.
 * @property {import("./shared-options.js").UnicodeOption} [unicode] Whether to use Unicode symbols; detected from command flags and the terminal when left out.
 * @property {import("./shared-options.js").WidthOption} [width] The output width; taken from stdout, then COLUMNS, then 80 when left out.
 */

/**
 * The settings every createCliStyle method renders with, after detection and explicit options are combined.
 *
 * @typedef {object} ResolvedCliStyleOptions
 * @property {boolean} backgroundKnown Whether a flag, option or COLORFGBG identified the background.
 * @property {boolean} colour Whether ANSI colour is enabled.
 * @property {boolean} isCi Whether CI is active.
 * @property {boolean} isDumb Whether TERM is "dumb".
 * @property {boolean} isTty Whether stdout is an interactive terminal.
 * @property {import("./shared-options.js").ThemeOption} theme The selected light or dark theme.
 * @property {boolean} unicode Whether Unicode symbols are enabled.
 * @property {number} width The output width in columns.
 * @property {import("./shared-options.js").ProfileOption} profile The selected output profile.
 * @property {CliStyleOptions["accent"]} [accent] The colour for headings and titles when provided.
 */

/**
 * Overrides for one spinner. `stream` is where frames are written, and defaults to stderr.
 *
 * @typedef {Partial<ResolvedCliStyleOptions> & {stream?: {write: (chunk: string) => unknown}}} CliSpinnerOptions
 */

/**
 * The handle for updating or stopping a spinner started by the caller.
 *
 * @typedef {object} CliSpinnerHandle
 * @property {(text: string) => void} update Changes the text shown by an active spinner.
 * @property {(text?: string) => void} succeed Stops the spinner and prints a success result.
 * @property {(text?: string) => void} fail Stops the spinner and prints a failure result.
 * @property {() => void} stop Stops the spinner without printing a result.
 */

/**
 * Starts a spinner that the caller stops, or `run` shows one while a task runs and resolves with its result.
 *
 * @typedef {((text: string, options?: CliSpinnerOptions) => CliSpinnerHandle) & {run: <T>(text: string, fn: () => T | Promise<T>, options?: CliSpinnerOptions) => Promise<Awaited<T>>}} CliStyleSpinner
 */

/**
 * The object createCliStyle returns. Every method uses the resolved options.
 *
 * @typedef {object} CliStyle
 * @property {ResolvedCliStyleOptions} options The settings every method renders with.
 * @property {(data: Parameters<typeof help>[0]) => ReturnType<typeof help>} help Renders a help screen, or returns its data in JSON mode.
 * @property {(value: unknown) => void} print Prints a value and a newline to the process's stdout, not the `stdout` option.
 * @property {(options?: Parameters<typeof createReporter>[0]) => ReturnType<typeof createReporter>} reporter Creates a reporter; its options override the resolved ones.
 * @property {CliStyleSpinner} spinner Starts a spinner, or runs an async task behind one with `spinner.run`.
 * @property {(role: Parameters<typeof renderTextRole>[0], value: string) => string} text Styles text with a named text role.
 * @property {(value: string) => void} write Writes text without a newline to the process's stdout, not the `stdout` option.
 */

/**
 * Create a CLI style renderer with stable, testable defaults.
 *
 * @param  {CliStyleOptions}  options
 *     Optional profile, terminal, colour, and width settings.
 * @returns  {CliStyle}
 *     Renderer helpers and resolved options.
 * @throws  {TypeError}
 *     When `accent` is not a colour or a complete light and dark pair.
 */
export function createCliStyle(options = {}) {
	const capabilities = resolveTerminalCapabilities(options);

	if (options.accent !== undefined && !isValidAccent(options.accent, capabilities)) {
		throw new TypeError("accent must be a colour or a { light, dark } colour pair");
	}

	/** @type {ResolvedCliStyleOptions} */
	const resolvedOptions = {
		...capabilities,
		profile: resolveProfile(options),
	};

	applyExplicitOption(resolvedOptions, options, "accent");
	applyExplicitOption(resolvedOptions, options, "colour");
	applyExplicitOption(resolvedOptions, options, "unicode");
	applyExplicitOption(resolvedOptions, options, "width");

	const spinner = (
		/** @type {string} */ text,
		/** @type {CliSpinnerOptions} */ spinnerOptions = {},
	) =>
		startSpinner(text, {
			...resolvedOptions,
			...spinnerOptions,
		});

	/** @type {CliStyleSpinner["run"]} */
	spinner.run = (text, fn, spinnerOptions = {}) =>
		runSpinner(text, fn, {
			...resolvedOptions,
			...spinnerOptions,
		});

	return {
		options: resolvedOptions,
		help: (data) => help(data, resolvedOptions),
		print: (value) => {
			console.log(value);
		},
		reporter: (reporterOptions = {}) =>
			createReporter({
				...resolvedOptions,
				...reporterOptions,
			}),
		spinner,
		text: (role, value) => renderTextRole(role, value, resolvedOptions),
		write: (value) => {
			process.stdout.write(value);
		},
	};
}

/**
 * Check that an accent resolves to a supported colour on each requested theme.
 *
 * @param  {NonNullable<CliStyleOptions["accent"]>}  accent
 *     A shared colour or a light and dark colour pair.
 * @param  {Pick<ResolvedCliStyleOptions, "theme">}  options
 *     Resolved terminal options for colour tokens.
 * @returns  {boolean}
 *     Whether both themes can render the accent.
 */
function isValidAccent(accent, options) {
	if (typeof accent === "string") {
		return isValidAccentColour(accent, options);
	}

	return (
		accent !== null &&
		typeof accent === "object" &&
		isValidAccentColour(accent.light, options) &&
		isValidAccentColour(accent.dark, options)
	);
}

/**
 * Check a direct hex or ANSI-256 colour, or an existing colour token, before rendering it.
 *
 * @param  {string}  colour
 *     Accent colour to check.
 * @param  {Pick<ResolvedCliStyleOptions, "theme">}  options
 *     Resolved terminal options for colour tokens.
 * @returns  {boolean}
 *     Whether the formatter can render the colour.
 */
function isValidAccentColour(colour, options) {
	if (typeof colour !== "string") {
		return false;
	}

	return colour.startsWith("#")
		? hexColourPattern.test(colour)
		: resolveColourValue(colour, options) !== null;
}

/**
 * Apply an explicit option override when provided.
 *
 * @param  {ResolvedCliStyleOptions}  target
 *     Resolved options to update.
 * @param  {CliStyleOptions}  source
 *     Caller-provided options.
 * @param  {"accent" | "colour" | "unicode" | "width"}  key
 *     Option key to copy.
 * @returns  {void}
 */
function applyExplicitOption(target, source, key) {
	if (Object.hasOwn(source, key)) {
		// TypeScript can't tell that both objects share a value type for the given key, so the assignment
		// goes through a plain record type.
		/** @type {Record<string, unknown>} */ (target)[key] = source[key];
	}
}

export { profiles };
