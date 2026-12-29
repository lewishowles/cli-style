/**
 * An error that the command line can report as text or JSON.
 *
 * @typedef {object} CliError
 * @property {string} code
 *     The stable code scripts can use to identify the failure.
 * @property {number} exitCode
 *     The process status for the failure.
 * @property {string} message
 *     The explanation shared by text and JSON output.
 * @property {string} [title]
 *     The heading for a text error block.
 * @property {string} [hint]
 *     The next step shown below the text error block.
 */

// Control characters can change how the shell or terminal handles a pasted correction.
const controlCharacter = /\p{Cc}/u;

/**
 * Explain an unrecognised root command and point to the command list.
 *
 * @param  {string}  name
 *     The rejected command name.
 * @param  {string[]|undefined}  correction
 *     The original arguments with the command name replaced, if there is a match.
 * @returns  {CliError}
 *     The error with a hint for finding the right command.
 */
export function unknownCommand(name, correction) {
	return {
		code: "UNKNOWN_COMMAND",
		exitCode: 64,
		title: "Unknown command",
		message: `${JSON.stringify(name)} is not a cli-style command.`,
		hint: rootHelpHint("cli-style --help to see every command.", correction),
	};
}

/**
 * Explain an unrecognised root option and point to the option list.
 *
 * @param  {string}  name
 *     The rejected option name.
 * @param  {string[]|undefined}  correction
 *     The original arguments with the option name replaced, if there is a match.
 * @returns  {CliError}
 *     The error with a hint for finding the right option.
 */
export function unknownOption(name, correction) {
	return {
		code: "UNKNOWN_OPTION",
		exitCode: 64,
		title: "Unknown option",
		message: `${JSON.stringify(name)} is not a cli-style option.`,
		hint: rootHelpHint("cli-style --help to see every option.", correction),
	};
}

/**
 * Describe a failed command import for scripts that request JSON.
 *
 * @param  {string}  command
 *     The command whose module failed to load.
 * @returns  {CliError}
 *     The error to report alongside the original exception.
 */
export function commandLoadError(command) {
	return {
		code: "COMMAND_LOAD_FAILED",
		exitCode: 1,
		message: `Could not load the "${command}" command.`,
	};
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
function rootHelpHint(help, correction) {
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
