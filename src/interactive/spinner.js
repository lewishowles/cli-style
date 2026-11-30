import { foreground } from "../formatters/ansi.js";
import { profiles } from "../profiles/profiles.js";
import { status } from "../primitives/status.js";
import { resultTypes } from "../theme/results.js";

// Frame glyphs cycled while a spinner is animating.
const unicodeFrames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const asciiFrames = ["-", "\\", "|", "/"];

// Time between animated frame redraws.
const frameIntervalMs = 80;

// Built from a character code, rather than a string escape, so the control byte stays visible in diffs.
const escapeCharacter = String.fromCharCode(27);

// ANSI cursor and line-clear sequences used only on an interactive TTY.
const hideCursor = `${escapeCharacter}[?25l`;
const showCursor = `${escapeCharacter}[?25h`;
const clearLine = `\r${escapeCharacter}[2K`;

// Profiles that always use the static, non-animated spinner output. The Set also
// accepts undefined so a missing profile can be checked and remains interactive.
/** @type {Set<import("../shared-options.js").ProfileOption | undefined>} */
const nonInteractiveProfiles = new Set([
	profiles.AGENT,
	profiles.CI,
	profiles.JSON,
	profiles.PLAIN,
]);

/**
 * Settings for how the spinner looks and where it writes. The stream defaults to `process.stderr`.
 *
 * @typedef {Partial<Pick<import("../create-cli-style.js").ResolvedCliStyleOptions, "backgroundKnown" | "colour" | "isTty" | "profile" | "theme" | "unicode">> & {stream?: {write: (chunk: string) => unknown}}} SpinnerOptions
 */

/**
 * The active spinner's output, text and timer.
 *
 * @typedef {object} SpinnerState
 * @property {boolean} active Whether the spinner can still print.
 * @property {number} frameIndex The next frame's position.
 * @property {boolean} interactive Whether frames redraw in place.
 * @property {SpinnerOptions} options The options used for each rendered line.
 * @property {NonNullable<SpinnerOptions["stream"]>} stream The stream receiving output.
 * @property {string} text The current spinner text.
 * @property {ReturnType<typeof setInterval> | null} timer The frame timer while animation runs.
 */

// Spinner currently writing output; only one may be active at a time.
/** @type {SpinnerState | null} */
let runningSpinner = null;

// Whether the process-exit cleanup listener has been registered.
let cleanupRegistered = false;

/**
 * Start a spinner and return a manual handle for advanced lifecycle control.
 *
 * @param  {string}  text
 *     Initial spinner text.
 * @param  {SpinnerOptions}  options
 *     Rendering and capability options.
 * @returns  {import("../create-cli-style.js").CliSpinnerHandle}
 *     Handle with `update`, `succeed`, `fail`, and `stop` methods.
 */
export function spinner(text, options = {}) {
	if (runningSpinner !== null) {
		throw new Error("A spinner is already active; stop it before starting another.");
	}

	/** @type {SpinnerState} */
	const state = {
		active: true,
		frameIndex: 0,
		interactive: isInteractive(options),
		options,
		stream: options.stream ?? process.stderr,
		text,
		timer: null,
	};

	runningSpinner = state;
	registerCleanup();
	startSpinnerState(state);

	return {
		fail: (finalText) => finishSpinnerState(state, resultTypes.FAILED, finalText),
		stop: () => stopSpinnerState(state),
		succeed: (finalText) => finishSpinnerState(state, resultTypes.SUCCESS, finalText),
		update: (nextText) => updateSpinnerState(state, nextText),
	};
}

/**
 * Run an async task behind a spinner, resolving or rejecting it unchanged.
 *
 * @template T
 * @param  {string}  text
 *     Spinner text shown while the task runs.
 * @param  {() => T | Promise<T>}  fn
 *     Async task to run.
 * @param  {SpinnerOptions}  options
 *     Rendering and capability options, forwarded to `spinner()`.
 * @returns  {Promise<Awaited<T>>}
 *     Resolved value of `fn`, or its rejection rethrown after cleanup.
 */
export async function runSpinner(text, fn, options = {}) {
	const handle = spinner(text, options);

	try {
		const result = await fn();

		handle.succeed();

		return result;
	} catch (error) {
		handle.fail();

		throw error;
	} finally {
		handle.stop();
	}
}

/**
 * Render one animated spinner frame without starting a timer.
 *
 * @param  {string}  text
 *     Spinner text to show alongside the frame glyph.
 * @param  {number}  frameIndex
 *     Frame position to render.
 * @param  {SpinnerOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered frame line.
 */
export function renderSpinnerFrame(text, frameIndex, options = {}) {
	const frames = options.unicode === false ? asciiFrames : unicodeFrames;
	const glyph = frames[frameIndex % frames.length];
	const colouredGlyph = foreground(glyph, "info", options);

	return `${colouredGlyph} ${text}`;
}

/**
 * Determine whether a spinner should animate on the current output target.
 *
 * @param  {SpinnerOptions}  options
 *     Rendering and capability options.
 * @returns  {boolean}
 *     Whether the spinner can animate.
 */
function isInteractive(options) {
	return options.isTty === true && !nonInteractiveProfiles.has(options.profile);
}

/**
 * Write the initial spinner output for a state, starting the frame timer when interactive.
 *
 * @param  {SpinnerState}  state
 *     Spinner state to start.
 * @returns  {void}
 */
function startSpinnerState(state) {
	if (!state.interactive) {
		state.stream.write(
			`${status(resultTypes.INFO, "", { ...state.options, label: state.text })}\n`,
		);

		return;
	}

	state.stream.write(hideCursor);
	renderFrame(state);

	state.timer = setInterval(() => tickSpinnerState(state), frameIntervalMs);
	state.timer.unref?.();
}

/**
 * Advance and redraw the animated frame for a state.
 *
 * @param  {SpinnerState}  state
 *     Spinner state to advance.
 * @returns  {void}
 */
function tickSpinnerState(state) {
	state.frameIndex += 1;

	renderFrame(state);
}

/**
 * Redraw the current animated frame in place.
 *
 * @param  {SpinnerState}  state
 *     Spinner state to render.
 * @returns  {void}
 */
function renderFrame(state) {
	state.stream.write(
		`${clearLine}${renderSpinnerFrame(state.text, state.frameIndex, state.options)}`,
	);
}

/**
 * Update the text shown by an active spinner.
 *
 * @param  {SpinnerState}  state
 *     Spinner state to update.
 * @param  {string}  nextText
 *     Replacement spinner text.
 * @returns  {void}
 */
function updateSpinnerState(state, nextText) {
	if (!state.active) {
		return;
	}

	state.text = nextText;

	if (state.interactive) {
		renderFrame(state);
	}
}

/**
 * Stop a spinner without printing a result line.
 *
 * @param  {SpinnerState}  state
 *     Spinner state to stop.
 * @returns  {void}
 */
function stopSpinnerState(state) {
	if (!state.active) {
		return;
	}

	state.active = false;
	clearSpinnerTimer(state);

	if (state.interactive) {
		state.stream.write(`${clearLine}${showCursor}`);
	}

	if (runningSpinner === state) {
		runningSpinner = null;
	}
}

/**
 * Stop a spinner and print a success or fail result line.
 *
 * @param  {SpinnerState}  state
 *     Spinner state to finish.
 * @param  {import("../theme/results.js").ResultType}  resultType
 *     Result type to display, from `resultTypes`.
 * @param  {string|undefined}  finalText
 *     Optional replacement text for the result line.
 * @returns  {void}
 */
function finishSpinnerState(state, resultType, finalText) {
	if (!state.active) {
		return;
	}

	state.active = false;
	clearSpinnerTimer(state);

	const label = finalText ?? state.text;
	const line = status(resultType, "", { ...state.options, label });

	if (state.interactive) {
		state.stream.write(`${clearLine}${showCursor}${line}\n`);
	} else {
		state.stream.write(`${line}\n`);
	}

	if (runningSpinner === state) {
		runningSpinner = null;
	}
}

/**
 * Clear an active state's frame timer, when one exists.
 *
 * @param  {SpinnerState}  state
 *     Spinner state to clear.
 * @returns  {void}
 */
function clearSpinnerTimer(state) {
	if (state.timer !== null) {
		clearInterval(state.timer);
		state.timer = null;
	}
}

/**
 * Restore the cursor for an active, interactive spinner, stop its frame timer, and clear the
 * running reference.
 *
 * @returns  {void}
 */
function restoreRunningSpinner() {
	if (runningSpinner !== null) {
		clearSpinnerTimer(runningSpinner);

		if (runningSpinner.interactive) {
			runningSpinner.stream.write(`${clearLine}${showCursor}`);
		}
	}

	runningSpinner = null;
}

/**
 * Restore the cursor on SIGINT, then re-raise the signal so the process still terminates with
 * Node's default SIGINT exit code. A listener that did not re-raise would silently replace that
 * default termination, leaving the process running whenever other work still holds the event loop
 * open.
 *
 * @returns  {void}
 */
function handleSpinnerSigint() {
	restoreRunningSpinner();
	process.removeListener("SIGINT", handleSpinnerSigint);
	process.kill(process.pid, "SIGINT");
}

/**
 * Register process-exit and SIGINT listeners, once, that restore the cursor for an interrupted spinner.
 *
 * @returns  {void}
 */
function registerCleanup() {
	if (cleanupRegistered) {
		return;
	}

	cleanupRegistered = true;

	process.on("exit", restoreRunningSpinner);
	process.on("SIGINT", handleSpinnerSigint);
}
