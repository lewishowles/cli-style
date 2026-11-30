import { profiles } from "../profiles/profiles.js";
import { status } from "../primitives/status.js";
import { resultTypes } from "../theme/results.js";
import { formatLabel, isNonEmptyString, isRecord, renderSection, renderTitle } from "./helpers.js";

// Diagnostic reports use a stable title when the caller does not provide one.
const defaultTitle = "Diagnostic report";

/**
 * One check shown in a diagnostic report.
 *
 * @typedef {object} DiagnosticCheck
 * @property {string} [detail]
 *     Additional information shown after the name.
 * @property {string} name
 *     The check name. A check without a name is left out.
 * @property {import("../theme/results.js").ResultType} [result]
 *     The result state shown beside the check.
 */

/**
 * One finding shown in a diagnostic report.
 *
 * @typedef {object} DiagnosticFinding
 * @property {string} message
 *     The finding text. A finding without a message is left out.
 * @property {import("../theme/results.js").ResultType} [result]
 *     The result state shown beside the finding.
 */

/**
 * One skipped check shown in a diagnostic report.
 *
 * @typedef {object} DiagnosticSkippedCheck
 * @property {string} name
 *     The skipped check name. An entry without a name is left out.
 * @property {string} [reason]
 *     The reason shown after the name.
 */

/**
 * Content shown in a diagnostic report.
 *
 * @typedef {object} DiagnosticReportContent
 * @property {DiagnosticCheck[]} [checks]
 *     Completed checks to show.
 * @property {DiagnosticFinding[]} [findings]
 *     Findings to show.
 * @property {string[]} [nextActions]
 *     Follow-up actions shown in order.
 * @property {DiagnosticSkippedCheck[]} [skippedChecks]
 *     Checks that did not run.
 * @property {string} [title]
 *     The title shown above the report.
 */

/**
 * Render check summaries, findings, skipped checks, and next actions.
 *
 * @param  {DiagnosticReportContent}  report
 *     Structured diagnostic report.
 * @param  {import("./helpers.js").PatternOptions}  options
 *     Rendering options.
 * @returns  {object|string}
 *     Structured JSON input or rendered diagnostic text.
 */
export function diagnosticReport(report, options = {}) {
	if (options.profile === profiles.JSON) {
		return report;
	}

	if (!isRecord(report)) {
		return "";
	}

	const sections = [
		renderChecks(report.checks, options),
		renderFindings(report.findings, options),
		renderSkippedChecks(report.skippedChecks, options),
		renderNextActions(report.nextActions, options),
	].filter((section) => section !== "");

	const title =
		typeof report.title === "string" && report.title !== "" ? report.title : defaultTitle;

	return [renderTitle(title, options), ...sections].join("\n\n");
}

/**
 * Render completed check summaries.
 *
 * @param  {DiagnosticCheck[]|undefined}  checks
 *     Checks to render.
 * @param  {import("./helpers.js").PatternOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered checks section.
 */
function renderChecks(checks, options) {
	const validChecks = Array.isArray(checks)
		? checks.filter((check) => isRecord(check) && isNonEmptyString(check.name))
		: [];

	const lines = validChecks.map((check) =>
		status(check.result, formatLabel(check.name, check.detail, options), options),
	);

	// Status lines already start with a symbol, so only agent Markdown adds bullets.
	return renderSection("Checks", lines, options, options.profile === profiles.AGENT);
}

/**
 * Render diagnostic findings.
 *
 * @param  {DiagnosticFinding[]|undefined}  findings
 *     Findings to render.
 * @param  {import("./helpers.js").PatternOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered findings section.
 */
function renderFindings(findings, options) {
	const validFindings = Array.isArray(findings)
		? findings.filter((finding) => isRecord(finding) && isNonEmptyString(finding.message))
		: [];

	const lines = validFindings.map((finding) => status(finding.result, finding.message, options));

	// Only agent Markdown adds bullets beside the status symbol.
	return renderSection("Findings", lines, options, options.profile === profiles.AGENT);
}

/**
 * Render skipped checks.
 *
 * @param  {DiagnosticSkippedCheck[]|undefined}  skippedChecks
 *     Skipped checks to render.
 * @param  {import("./helpers.js").PatternOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered skipped-check section.
 */
function renderSkippedChecks(skippedChecks, options) {
	const validChecks = Array.isArray(skippedChecks)
		? skippedChecks.filter((check) => isRecord(check) && isNonEmptyString(check.name))
		: [];

	const lines = validChecks.map((check) =>
		status(resultTypes.SKIPPED, formatLabel(check.name, check.reason, options), options),
	);

	// Only agent Markdown adds bullets beside the status symbol.
	return renderSection("Skipped checks", lines, options, options.profile === profiles.AGENT);
}

/**
 * Render ordered next actions.
 *
 * @param  {string[]|undefined}  nextActions
 *     Actions to render.
 * @param  {import("./helpers.js").PatternOptions}  options
 *     Rendering options.
 * @returns  {string}
 *     Rendered next-action section.
 */
function renderNextActions(nextActions, options) {
	const validActions = Array.isArray(nextActions) ? nextActions.filter(isNonEmptyString) : [];
	const lines = validActions.map((action, index) => `${index + 1}. ${action}`);

	return renderSection("Next actions", lines, options, false);
}
