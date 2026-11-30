import { profiles } from "../profiles/profiles.js";
import { status } from "../primitives/status.js";
import { resultTypes } from "../theme/results.js";
import {
	formatLabel,
	isNonEmptyString,
	isRecord,
	normaliseStringList,
	renderSection,
	renderTitle,
} from "./helpers.js";

// Task summaries use a stable title when the caller does not provide one.
const defaultTitle = "Task summary";

/**
 * Content shown in a task summary.
 *
 * @typedef {object} TaskSummaryContent
 * @property {string[]} [completed]
 *     Work that has been completed.
 * @property {string[]} [remaining]
 *     Work still to do.
 * @property {import("../theme/results.js").ResultType} [result]
 *     The result state shown beside the task.
 * @property {string} [summary]
 *     A short supporting summary.
 * @property {string} [task]
 *     The task name.
 * @property {string} [title]
 *     The title shown above the summary.
 */

/**
 * Render completed and remaining work for one task.
 *
 * @param  {TaskSummaryContent}  summary
 *     Structured task summary.
 * @param  {import("./helpers.js").PatternOptions}  options
 *     Rendering options.
 * @returns  {object|string}
 *     Structured JSON input or rendered task summary.
 */
export function taskSummary(summary, options = {}) {
	if (options.profile === profiles.JSON) {
		return summary;
	}

	if (!isRecord(summary)) {
		return "";
	}

	const title = isNonEmptyString(summary.title) ? summary.title : defaultTitle;
	const task = isNonEmptyString(summary.task) ? summary.task : "";
	const detail = formatLabel(task, summary.summary, options);
	const completed = normaliseStringList(summary.completed);
	const remaining = normaliseStringList(summary.remaining);

	const sections = [
		status(summary.result ?? resultTypes.UNKNOWN, detail, options),
		renderSection("Completed", completed, options, true),
		renderSection("Remaining", remaining, options, true),
	].filter((section) => section !== "");

	return [renderTitle(title, options), ...sections].join("\n\n");
}
