import { inspect, stripVTControlCharacters } from "node:util";

import { createCliStyle } from "../create-cli-style.js";
import { errorBlock, hint } from "../primitives/feedback.js";

// Control characters can change how the shell or terminal handles a pasted correction.
const controlCharacter = /\p{Cc}/u;

/**
 * The original arguments, style options, selected output mode and parser offset.
 *
 * @typedef {{args: string[], styleArgs: string[], jsonMode: boolean, offset: number}} ErrorContext
 */

/**
 * Explain a CLI mistake as an error block or a single JSON line.
 *
 * @param  {import("./error-codes.js").CliError}  error
 *     The mistake and any suggested correction.
 * @param  {ErrorContext}  context
 *     The display options and the arguments available for a correction.
 * @returns  {number}
 *     The process exit code for this error.
 */
export function showExpectedError(error, { args, jsonMode, offset, styleArgs }) {
	if (jsonMode) {
		showJsonError(error);

		return error.exitCode;
	}

	const options = errorStyleOptions(styleArgs);

	// Leave a blank line above the error block to separate it from the command.
	const lines = ["", errorBlock(error.title, [error.message], options)];

	if (error.hint !== undefined) {
		// A parser reports the position in its own arguments. Keep every other shell word.
		const correction = error.correction;

		const correctedArgs =
			correction === undefined
				? undefined
				: args.map((argument, index) => {
						return index === offset + correction.index ? correction.replacement : argument;
					});

		// Keep the suggested command on one line so it can be copied.
		lines.push("", hint(formatErrorHint(error.hint, correctedArgs), { ...options, wrap: false }));
	}

	process.stderr.write(`${lines.join("\n")}\n`);

	return error.exitCode;
}

/**
 * Print the original exception to standard error and include a JSON error when requested.
 *
 * @param  {import("./error-codes.js").CommandFailure}  error
 *     The failure to report to scripts.
 * @param  {unknown}  cause
 *     The value that was thrown, which can be undefined.
 * @param  {Pick<ErrorContext, "jsonMode" | "styleArgs">}  context
 *     The selected output mode and style arguments.
 * @returns  {number}
 *     The process exit code for this failure.
 */
export function showUnexpectedError(error, cause, { jsonMode, styleArgs }) {
	if (errorStyleOptions(styleArgs).colour) {
		console.error(cause);
	} else {
		// Bun's console.error adds colour when FORCE_COLOR is set, so format the exception without it.
		// Strip any colour codes already present in the exception's message too.
		process.stderr.write(`${stripVTControlCharacters(inspect(cause, { colors: false }))}\n`);
	}

	if (jsonMode) {
		showJsonError(error);
	}

	return error.exitCode;
}

/**
 * Write the same single-line JSON error for expected and unexpected failures.
 *
 * @param  {import("./error-codes.js").CommandFailure}  error
 *     The code and message that scripts can read.
 */
function showJsonError(error) {
	console.log(JSON.stringify({ ok: false, error: { code: error.code, message: error.message } }));
}

/**
 * Resolve error styling for standard error, with colour available only on a terminal.
 *
 * @param  {string[]}  styleArgs
 *     The command-line arguments that control appearance.
 * @returns  {import("../create-cli-style.js").ResolvedCliStyleOptions}
 *     The presentation options for diagnostics.
 */
function errorStyleOptions(styleArgs) {
	return createCliStyle({
		argv: styleArgs,
		// Leaving out the option lets createCliStyle detect terminal colour.
		...(process.stderr.isTTY ? {} : { colour: false }),
		env: process.env,
		stdout: process.stderr,
	}).options;
}

/**
 * Point to help and include a corrected command when its arguments can be pasted on one line.
 *
 * @param  {string}  help
 *     The help command and what it shows.
 * @param  {string[]|undefined}  correction
 *     The arguments to suggest, if there is a match.
 * @returns  {string}
 *     The hint shown after the error message.
 */
function formatErrorHint(help, correction) {
	if (correction === undefined || correction.some((argument) => controlCharacter.test(argument))) {
		return `Run ${help}`;
	}

	return `Run cli-style ${correction.map(quoteArgument).join(" ")}, or ${help}`;
}

/**
 * Quote an argument so it can be pasted into a shell as one word.
 *
 * @param  {string}  argument
 *     A single argument without control characters.
 * @returns  {string}
 *     A shell word that evaluates to the same argument.
 */
function quoteArgument(argument) {
	// Zsh can expand a leading equals sign to an executable path.
	if (!argument.startsWith("=") && /^[\w./:=+-]+$/u.test(argument)) {
		return argument;
	}

	return `'${argument.replaceAll("'", "'\\''")}'`;
}
