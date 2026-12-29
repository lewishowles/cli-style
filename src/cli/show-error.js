import { createCliStyle } from "../create-cli-style.js";
import { errorBlock, hint } from "../primitives/feedback.js";

// Control characters can change how the shell or terminal handles a pasted correction.
const controlCharacter = /\p{Cc}/u;

/**
 * Print a command error and include the original exception for an unexpected failure.
 *
 * @param  {import("./error-codes.js").CliError}  error
 *     The error shared by text and JSON output.
 * @param  {{args: string[], styleArgs: string[], jsonMode: boolean, offset: number}}  context
 *     The original arguments, style options, selected output mode, and index
 *     where the rejecting parser's arguments start.
 * @param  {unknown}  [cause]
 *     The original exception from an unexpected failure.
 * @returns  {number}
 *     The process exit code for this error.
 */
export function showError(error, { args, jsonMode, offset, styleArgs }, cause) {
	// An unexpected failure can throw any value, including undefined.
	const isUnexpected = arguments.length >= 3;

	if (isUnexpected) {
		// Console prints the stack when it receives the original Error object.
		console.error(cause);
	}

	if (jsonMode) {
		console.log(JSON.stringify({ ok: false, error: { code: error.code, message: error.message } }));
	} else if (!isUnexpected && error.title === undefined) {
		console.error(error.message);
	} else if (!isUnexpected) {
		// Error output follows the capabilities of the stream that displays it.
		const { options } = createCliStyle({
			argv: styleArgs,
			env: process.env,
			stdout: process.stderr,
		});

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

		console.error(lines.join("\n"));
	}

	return error.exitCode;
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
