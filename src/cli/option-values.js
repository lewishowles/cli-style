import { isProfile } from "../profiles/profiles.js";
import { optionValueError, suggestArgument } from "./error-codes.js";
import { choiceFormatter, textProfiles } from "./help.js";

/**
 * An option value and the details needed to replace it in a suggested command.
 *
 * @typedef {{value: string, index: number, prefix: string}} OptionValue
 */

/**
 * Detect a JSON request in the arguments before the end-of-options separator.
 *
 * @param  {string[]}  args
 *     Arguments before the end-of-options separator.
 * @returns  {boolean}
 *     Whether help and errors should use JSON.
 */
export function requestsJson(args) {
	return args.some(
		(argument, index) =>
			argument === "--json" ||
			argument === "--profile=json" ||
			(argument === "--profile" && args[index + 1] === "json"),
	);
}

/**
 * Read a value written after the option or using --name=value.
 *
 * @param  {string}  command
 *     The command whose help explains the option.
 * @param  {string[]}  args
 *     The command arguments.
 * @param  {number}  index
 *     The option's position in the command arguments.
 * @param  {string}  option
 *     The option name as shown in help.
 * @param  {string}  [instruction]
 *     How to supply a valid value when a value is missing.
 * @returns  {OptionValue}
 *     The supplied value and the position of the last consumed argument.
 */
export function readOptionValue(command, args, index, option, instruction) {
	// A separate negative width is a value, while an option or separator starts another argument.
	const prefix = args[index] === option ? "" : `${option}=`;
	const valueIndex = prefix === "" ? index + 1 : index;
	const value = prefix === "" ? args[valueIndex] : args[index].slice(prefix.length);

	if (
		value === undefined ||
		(prefix !== "" && value === "") ||
		(prefix === "" && value.startsWith("-") && !(option === "--width" && Number(value) < 0))
	) {
		throw optionValueError(command, option, undefined, instruction);
	}

	return { value, index: valueIndex, prefix };
}

/**
 * Read the number of terminal columns requested for rendered text.
 *
 * @param  {string}  command
 *     The command whose help explains the width.
 * @param  {string[]}  args
 *     The command arguments.
 * @param  {number}  index
 *     The width option's position in the command arguments.
 * @returns  {{width: number, index: number}}
 *     The requested width and the last position it consumes.
 */
export function readWidth(command, args, index) {
	// The same instruction applies to absent and out-of-range widths.
	const instruction = "Use a whole number above 0.";
	const option = readOptionValue(command, args, index, "--width", instruction);
	const width = Number(option.value);

	if (!Number.isInteger(width) || width <= 0) {
		throw optionValueError(command, "--width", option.value, instruction);
	}

	return { width, index: option.index };
}

/**
 * Check the profile spelling before the command handles the selected output mode.
 *
 * @param  {string}  command
 *     The command whose help lists the profiles.
 * @param  {string[]}  args
 *     The command arguments.
 * @param  {number}  index
 *     The profile option's position in the command arguments.
 * @returns  {number}
 *     The last position the option consumes.
 */
export function validateProfile(command, args, index) {
	// List the profiles that can produce a successful result.
	const instruction = `Choose ${choiceFormatter.format(textProfiles)}.`;

	const {
		index: valueIndex,
		prefix,
		value,
	} = readOptionValue(command, args, index, "--profile", instruction);

	if (!isProfile(value)) {
		const correction = suggestArgument(value, valueIndex, textProfiles, prefix);

		throw optionValueError(command, "--profile", value, instruction, correction);
	}

	return valueIndex;
}
