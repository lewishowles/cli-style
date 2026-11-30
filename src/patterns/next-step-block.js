// @ts-check

import { profiles } from "../profiles/profiles.js";
import { row } from "../primitives/row.js";
import {
	isNonEmptyString,
	isRecord,
	normaliseStringList,
	renderSection,
	renderTitle,
} from "./helpers.js";

// Next-step blocks use a stable title when the caller does not provide one.
const defaultTitle = "Next step";

/**
 * The next action and its supporting context.
 *
 * @typedef {object} NextStepBlockContent
 * @property {string[]} [alternatives]
 *     Other actions the reader can take.
 * @property {string[]} [commands]
 *     Commands needed for the next action.
 * @property {string} [next]
 *     The primary action.
 * @property {string} [reason]
 *     The reason to take that action.
 * @property {string} [title]
 *     The heading shown above the action.
 */

/**
 * Render the first concrete follow-up action and supporting context.
 *
 * @param  {NextStepBlockContent}  nextStep
 *     Structured next-step block.
 * @param  {import("./helpers.js").PatternOptions}  options
 *     Rendering options.
 * @returns  {object|string}
 *     Structured JSON input or rendered next-step block.
 */
export function nextStepBlock(nextStep, options = {}) {
	if (options.profile === profiles.JSON) {
		return nextStep;
	}

	if (!isRecord(nextStep)) {
		return "";
	}

	const title = isNonEmptyString(nextStep.title) ? nextStep.title : defaultTitle;
	const next = renderNext(nextStep.next, options);

	const reason = isNonEmptyString(nextStep.reason)
		? renderSection("Why", [nextStep.reason], options, false)
		: "";

	const commands = renderCommands(nextStep.commands, options);

	const alternatives = normaliseStringList(nextStep.alternatives);

	const sections = [
		next,
		reason,
		commands,
		renderSection("Alternatives", alternatives, options, true),
	].filter((section) => section !== "");

	return [renderTitle(title, options), ...sections].join("\n\n");
}

/**
 * Render the primary next action.
 *
 * @param  {*}  next
 *     Primary next action.
 * @param  {import("./helpers.js").PatternOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered next action.
 */
function renderNext(next, options) {
	if (!isNonEmptyString(next)) {
		return "";
	}

	if (options.profile === profiles.AGENT) {
		return renderSection("Next", [next], options, false);
	}

	return row("Next", next, {
		...options,
		labelWidth: 4,
	});
}

/**
 * Render commands as shell text.
 *
 * @param  {*}  commands
 *     Commands to render.
 * @param  {import("./helpers.js").PatternOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered commands.
 */
function renderCommands(commands, options) {
	const validCommands = normaliseStringList(commands);

	if (validCommands.length === 0) {
		return "";
	}

	if (options.profile === profiles.AGENT) {
		return ["## Commands", "```sh", ...validCommands, "```"].join("\n");
	}

	return renderSection(
		"Commands",
		validCommands.map((command) => `$ ${command}`),
		options,
		false,
	);
}
