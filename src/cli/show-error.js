import { createCliStyle } from "../create-cli-style.js";
import { errorBlock, hint } from "../primitives/feedback.js";

/**
 * Print a command error and include the original exception for an unexpected failure.
 *
 * @param  {import("./error-codes.js").CliError}  error
 *     The error shared by text and JSON output.
 * @param  {string[]}  argv
 *     Arguments before the end-of-options separator.
 * @param  {unknown}  [cause]
 *     The original exception from an unexpected failure.
 * @returns  {number}
 *     The process exit code for this error.
 */
export function showError(error, argv, cause) {
	// An unexpected failure can throw any value, including undefined.
	const isUnexpected = arguments.length >= 3;

	if (isUnexpected) {
		// Console prints the stack when it receives the original Error object.
		console.error(cause);
	}

	if (argv.includes("--json")) {
		console.log(JSON.stringify({ ok: false, error: { code: error.code, message: error.message } }));
	} else if (!isUnexpected) {
		// Error output follows the capabilities of the stream that displays it.
		const { options } = createCliStyle({ argv, env: process.env, stdout: process.stderr });

		// The error block supplies a default title when the error omits one.
		const lines = ["", errorBlock(error.title, [error.message], options)];

		if (error.hint !== undefined) {
			// Keep the suggested command on one line so it can be copied.
			lines.push("", hint(error.hint, { ...options, wrap: false }));
		}

		console.error(lines.join("\n"));
	}

	return error.exitCode;
}
