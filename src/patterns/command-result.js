import { profiles } from "../profiles/profiles.js";
import { row } from "../primitives/row.js";
import { status } from "../primitives/status.js";
import { resultTypes } from "../theme/results.js";
import {
	isNonEmptyString,
	isRecord,
	normaliseStringList,
	renderSection,
	renderTitle,
} from "./helpers.js";

// Command results use a stable title when the caller does not provide one.
const defaultTitle = "Command result";

/**
 * Content shown in a command result.
 *
 * @typedef {object} CommandResultContent
 * @property {string} [command]
 *     The executed command.
 * @property {string[]} [details]
 *     Supporting result details.
 * @property {string} [duration]
 *     The human-readable command duration.
 * @property {number} [exitCode]
 *     The command exit code.
 * @property {import("../theme/results.js").ResultType} [result]
 *     The result state shown beside the summary.
 * @property {string} [summary]
 *     A short outcome summary.
 * @property {string} [title]
 *     The title shown above the result.
 */

/**
 * Render one command outcome with metadata and supporting details.
 *
 * @param  {CommandResultContent}  result
 *     Structured command result.
 * @param  {import("./helpers.js").PatternOptions}  options
 *     Rendering options.
 * @returns  {object|string}
 *     Structured JSON input or rendered command result.
 */
export function commandResult(result, options = {}) {
	if (options.profile === profiles.JSON) {
		return result;
	}

	if (!isRecord(result)) {
		return "";
	}

	const title = isNonEmptyString(result.title) ? result.title : defaultTitle;
	const metadata = renderMetadata(result, options);
	const details = normaliseStringList(result.details);
	const summary = isNonEmptyString(result.summary) ? result.summary : "";

	const sections = [
		status(result.result ?? resultTypes.UNKNOWN, summary, options),
		metadata,
		renderSection("Details", details, options, true),
	].filter((section) => section !== "");

	return [renderTitle(title, options), ...sections].join("\n\n");
}

/**
 * Render command metadata for human or agent output.
 *
 * @param  {CommandResultContent}  result
 *     Structured command result.
 * @param  {import("./helpers.js").PatternOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered metadata.
 */
function renderMetadata(result, options) {
	const entries = [
		isNonEmptyString(result.command) ? ["Command", result.command] : null,
		Number.isInteger(result.exitCode) ? ["Exit code", String(result.exitCode)] : null,
		isNonEmptyString(result.duration) ? ["Duration", result.duration] : null,
	].filter((entry) => entry !== null);

	if (options.profile === profiles.AGENT) {
		const lines = entries.map(([label, value]) => `- ${label}: ${value}`);

		return renderSection("Metadata", lines, options, false);
	}

	return entries
		.map(([label, value]) =>
			row(label, value, {
				...options,
				labelWidth: 9,
			}),
		)
		.join("\n");
}
