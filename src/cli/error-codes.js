import { closestName } from "./closest-name.js";
import { choiceFormatter } from "./help.js";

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
 * @property {string} title
 *     The heading for a text error block.
 * @property {string} [hint]
 *     The help command and what it shows.
 * @property {{index: number, replacement: string}} [correction]
 *     The argument to replace when suggesting a corrected command.
 */

/**
 * The error reported alongside a stack trace when a command fails unexpectedly.
 *
 * @typedef {Pick<CliError, "code" | "exitCode" | "message">} CommandFailure
 */

// The entry point returns this status without printing a result or an error.
export const commandInterrupted = { exitCode: 130 };

/**
 * Explain an unrecognised root command and point to the command list.
 *
 * @param  {string}  name
 *     The rejected command name.
 * @param  {number}  index
 *     The position of the command in the original arguments.
 * @param  {string[]}  names
 *     The commands shown in root help.
 * @returns  {CliError}
 *     The usage error and its suggested correction, if there is a match.
 */
export function unknownCommand(name, index, names) {
	return {
		code: "UNKNOWN_COMMAND",
		exitCode: 64,
		title: "Unknown command",
		message: `${JSON.stringify(name)} is not a cli-style command.`,
		hint: "cli-style --help to see every command.",
		correction: suggestArgument(name, index, names),
	};
}

/**
 * Explain an unrecognised option at the root or on a command.
 *
 * @param  {string}  command
 *     The command that rejected the option, or an empty string for the root.
 * @param  {string}  argument
 *     The option as typed, including an inline value if present.
 * @param  {number}  [index]
 *     The position of the option in the parser's arguments when a correction can be offered.
 * @param  {string[]}  [names]
 *     The documented options that accept this argument's form.
 * @returns  {CliError}
 *     The usage error and its suggested correction, if there is a match.
 */
export function unknownOption(command, argument, index, names = []) {
	// Preserve the value when suggesting an option written as --name=value.
	const equals = argument.indexOf("=");
	const name = equals === -1 ? argument : argument.slice(0, equals);
	const suffix = equals === -1 ? "" : argument.slice(equals);

	const correction =
		index === undefined ? undefined : suggestArgument(name, index, names, "", suffix);

	return {
		code: "UNKNOWN_OPTION",
		exitCode: 64,
		title: "Unknown option",
		message: `${JSON.stringify(argument)} is not ${command ? `an option for cli-style ${command}` : "a cli-style option"}.`,
		hint: commandHelpHint(command),
		correction,
	};
}

/**
 * Explain an argument that has no place in the command.
 *
 * @param  {string}  command
 *     The command that rejected the argument, or an empty string for the root.
 * @param  {string}  argument
 *     The argument as typed.
 * @returns  {CliError}
 *     The usage error with a pointer to help.
 */
export function unexpectedArgument(command, argument) {
	return {
		code: "UNEXPECTED_ARGUMENT",
		exitCode: 64,
		title: "Unexpected argument",
		message: `Remove ${JSON.stringify(argument)} from this command.`,
		hint: commandHelpHint(command),
	};
}

/**
 * Explain which name a command still needs.
 *
 * @param  {string}  command
 *     The command that needs a name.
 * @param  {"adapter"|"renderer"}  kind
 *     The kind of name the user needs to supply.
 * @param  {string[]}  [names]
 *     The accepted names when they fit in the message.
 * @returns  {CliError}
 *     The usage error with instructions for choosing a name.
 */
export function missingName(command, kind, names) {
	return {
		code: kind === "adapter" ? "MISSING_ADAPTER" : "MISSING_RENDERER",
		exitCode: 64,
		title: `Missing ${kind}`,
		message: names ? `Choose ${choiceFormatter.format(names)}.` : "Choose a renderer name.",
		hint: names
			? `cli-style ${command} --help to see an example.`
			: "cli-style list to see every renderer.",
	};
}

/**
 * Explain a renderer name that is absent from the catalogue.
 *
 * @param  {string}  name
 *     The renderer name as typed.
 * @param  {number}  index
 *     The position of the renderer in the command arguments.
 * @param  {string[]}  names
 *     The names listed in the catalogue.
 * @returns  {CliError}
 *     The usage error with a pointer to the catalogue.
 */
export function unknownRenderer(name, index, names) {
	return {
		code: "UNKNOWN_RENDERER",
		exitCode: 64,
		title: "Unknown renderer",
		message: `${JSON.stringify(name)} is not a renderer.`,
		hint: "cli-style list to see every renderer.",
		correction: suggestArgument(name, index, names),
	};
}

/**
 * Explain an option that needs a value or whose value is invalid.
 *
 * @param  {string}  command
 *     The command that rejected the option.
 * @param  {string}  option
 *     The option name as shown in help.
 * @param  {string|undefined}  value
 *     The rejected value, or undefined when the user omitted it.
 * @param  {string}  [instruction]
 *     How to choose a valid value, when help alone is insufficient.
 * @param  {CliError["correction"]}  [correction]
 *     The argument to replace when a likely value is known.
 * @returns  {CliError}
 *     The usage error and a pointer to the command's options.
 */
export function optionValueError(command, option, value, instruction, correction) {
	// Join the rejection and its remedy into the message shared by text and JSON.
	const message =
		value === undefined
			? `${option} needs a value.`
			: `${JSON.stringify(value)} is not a valid ${option}.`;

	return {
		code: value === undefined ? "MISSING_OPTION_VALUE" : "INVALID_OPTION_VALUE",
		exitCode: 64,
		title: value === undefined ? "Missing value" : "Invalid value",
		message: instruction === undefined ? message : `${message} ${instruction}`,
		hint: commandHelpHint(command),
		correction,
	};
}

/**
 * Explain a rejected name from a short list of accepted values.
 *
 * @param  {string}  command
 *     The command that rejected the name.
 * @param  {string}  kind
 *     The group of names, such as adapter or gallery variant.
 * @param  {string}  name
 *     The rejected name.
 * @param  {CliError["correction"]}  correction
 *     The likely correction when a name is close.
 * @param  {string[]}  names
 *     The accepted names that the message lists.
 * @param  {"a"|"an"}  [article]
 *     The article to use before the group name in the message.
 * @returns  {CliError}
 *     The usage error with the available choices and a pointer to help.
 */
export function unknownName(command, kind, name, correction, names, article = "a") {
	return {
		code: `UNKNOWN_${kind.toUpperCase().replaceAll(" ", "_")}`,
		exitCode: 64,
		title: `Unknown ${kind}`,
		message: `${JSON.stringify(name)} is not ${article} ${kind}. Choose ${choiceFormatter.format(names)}.`,
		hint: commandHelpHint(command),
		correction,
	};
}

/**
 * Explain a rejected gallery fixture and point to the fixture list in help.
 *
 * @param  {string}  name
 *     The rejected fixture name.
 * @param  {CliError["correction"]}  correction
 *     The likely correction when a fixture name is close.
 * @returns  {CliError}
 *     The usage error with a pointer to gallery help.
 */
export function unknownGalleryFixture(name, correction) {
	return {
		code: "UNKNOWN_GALLERY_FIXTURE",
		exitCode: 64,
		title: "Unknown gallery fixture",
		message: `${JSON.stringify(name)} is not a gallery fixture.`,
		hint: "cli-style gallery --help to see every fixture.",
		correction,
	};
}

/**
 * Explain why a successful text-only command cannot run in JSON mode.
 *
 * @param  {string}  command
 *     The command that produces styled text.
 * @returns  {CliError}
 *     The usage error with a pointer to the available options.
 */
export function jsonOutputUnsupported(command) {
	return {
		code: "JSON_OUTPUT_UNSUPPORTED",
		exitCode: 64,
		title: "JSON output unavailable",
		message: `The ${command} command produces styled text. Use --json for help and errors only.`,
		hint: commandHelpHint(command),
	};
}

/**
 * Explain why piped render input cannot be used.
 *
 * @param  {string}  message
 *     What was wrong with the input.
 * @param  {string}  renderer
 *     The renderer whose fields the user needs.
 * @returns  {CliError}
 *     The data error with a pointer to the renderer's fields.
 */
export function renderInputError(message, renderer) {
	return {
		code: "RENDER_INPUT_INVALID",
		exitCode: 65,
		title: "Unusable render input",
		message,
		hint: describeRendererHint(renderer),
	};
}

/**
 * Show how to supply JSON when render is started with terminal input.
 *
 * @param  {string}  renderer
 *     The renderer chosen on the command line.
 * @param  {string}  example
 *     A complete command that pipes JSON to a renderer.
 * @returns  {CliError}
 *     The usage error with an example and a pointer to the chosen renderer's fields.
 */
export function renderInputRequired(renderer, example) {
	return {
		code: "RENDER_INPUT_REQUIRED",
		exitCode: 64,
		title: "Render input required",
		message: "Pipe a JSON object into cli-style render.",
		hint: `${example} for an example, then run ${describeRendererHint(renderer)}`,
	};
}

/**
 * Point to the fields for the renderer chosen on the command line.
 *
 * @param  {string}  renderer
 *     The name accepted by render and describe.
 * @returns  {string}
 *     The describe command and what it shows.
 */
function describeRendererHint(renderer) {
	return `cli-style describe ${renderer} to see the fields to use.`;
}

/**
 * Describe an unexpected failure while running a command.
 *
 * @param  {string}  command
 *     The command that failed.
 * @returns  {CommandFailure}
 *     The error to report alongside the original exception.
 */
export function commandFailed(command) {
	return {
		code: "COMMAND_FAILED",
		exitCode: 1,
		message: `Could not run the "${command}" command.`,
	};
}

/**
 * Find a replacement for one word of the command, retaining any inline option syntax.
 *
 * @param  {string}  value
 *     The rejected option, name or value.
 * @param  {number}  index
 *     The position of the argument in the parser's arguments.
 * @param  {string[]}  names
 *     The accepted spellings that can replace it.
 * @param  {string}  [prefix]
 *     The inline option name and equals sign when correcting its value.
 * @param  {string}  [suffix]
 *     The equals sign and value when correcting an inline option's name.
 * @returns  {CliError["correction"]}
 *     The replacement when there is a close spelling.
 */
export function suggestArgument(value, index, names, prefix = "", suffix = "") {
	// An exact match cannot repair the command.
	const match = closestName(
		value,
		names.filter((name) => name !== value),
	);

	if (match !== undefined) {
		return { index, replacement: `${prefix}${match}${suffix}` };
	}
}

/**
 * Recognise a plain CLI error caught at the entry point.
 *
 * @param  {unknown}  error
 *     The value thrown by a command.
 * @returns  {error is CliError}
 *     Whether the value contains the fields used by the CLI printer.
 */
export function isCliError(error) {
	return (
		error !== null &&
		typeof error === "object" &&
		"code" in error &&
		typeof error.code === "string" &&
		"exitCode" in error &&
		typeof error.exitCode === "number" &&
		"message" in error &&
		typeof error.message === "string" &&
		"title" in error &&
		typeof error.title === "string"
	);
}

/**
 * Point to help for the root or one of its commands.
 *
 * @param  {string}  command
 *     The command name, or an empty string for the root.
 * @returns  {string}
 *     The help command and what it shows.
 */
function commandHelpHint(command) {
	return command
		? `cli-style ${command} --help to see its options.`
		: "cli-style --help to see the commands and shared options.";
}

/**
 * Describe a failed command import for scripts that request JSON.
 *
 * @param  {string}  command
 *     The command whose module failed to load.
 * @returns  {CommandFailure}
 *     The error to report alongside the original exception.
 */
export function commandLoadError(command) {
	return {
		code: "COMMAND_LOAD_FAILED",
		exitCode: 1,
		message: `Could not load the "${command}" command.`,
	};
}
