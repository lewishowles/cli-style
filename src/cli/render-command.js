import { agentTranscript } from "../patterns/agent-transcript.js";
import { auditFinding } from "../patterns/audit-finding.js";
import { commandResult } from "../patterns/command-result.js";
import { compactDataTable } from "../patterns/compact-data-table.js";
import { confirmationResult } from "../patterns/confirmation-result.js";
import { diagnosticReport } from "../patterns/diagnostic-report.js";
import { diffBlock } from "../patterns/diff-block.js";
import { help } from "../patterns/help.js";
import { nextStepBlock } from "../patterns/next-step-block.js";
import { quoteBlock } from "../patterns/quote-block.js";
import { taskSummary } from "../patterns/task-summary.js";
import { barChart } from "../primitives/bar-chart.js";
import { bulletList } from "../primitives/bullet-list.js";
import { chip } from "../primitives/chip.js";
import { divider } from "../primitives/divider.js";
import { emptyState, errorBlock, hint } from "../primitives/feedback.js";
import { labelledLine } from "../primitives/labelled-line.js";
import { panel } from "../primitives/panel.js";
import { progressBar } from "../primitives/progress-bar.js";
import { row } from "../primitives/row.js";
import { rowGroup } from "../primitives/row-group.js";
import { sparkline } from "../primitives/sparkline.js";
import { span } from "../primitives/span.js";
import { status } from "../primitives/status.js";
import { step, stepProgress } from "../primitives/step-progress.js";
import { table } from "../primitives/table.js";
import { isProfile, profiles } from "../profiles/profiles.js";
import { textOutputHelpOptions } from "./help.js";

export { rendererNames } from "../catalogue/renderer-catalogue.js";

// Render help shows how to pipe a complete JSON object to a named renderer.
export const renderCommandHelp = {
	title: "cli-style render",
	tagline: "Render JSON from standard input as styled text.",
	usage: "cli-style render <renderer> [options]",
	sections: [
		{
			heading: "Arguments",
			rows: [
				{ term: "<renderer>", description: "A name from cli-style list.", annotation: "required" },
			],
		},
		{ heading: "Options", rows: textOutputHelpOptions },
	],
	examples: [
		`echo '{"type":"success","label":"Build passed","detail":"184 tests"}' | cli-style render status`,
	],
	hint: "Run cli-style describe <renderer> to see the fields to put in the JSON.",
};

/**
 * A validated renderer name and an optional output width.
 *
 * @typedef {{renderer: string, width?: number}} RenderRequest
 */

// The renderers the render command calls by name. Each one receives the caller's JSON as parsed, without checking its fields, so its input is typed any.
/** @type {Record<string, (input: Record<string, any>, options: Partial<import("../create-cli-style.js").ResolvedCliStyleOptions>) => string | object>} */
const renderers = {
	"agent-transcript": (input, options) => agentTranscript(input, options),
	"audit-finding": (input, options) => auditFinding(input, options),
	"bar-chart": (input, options) =>
		barChart({
			...input,
			...options,
		}),
	"bullet-list": (input, options) =>
		bulletList(input.items, {
			...input,
			...options,
			width: input.width ?? options.width,
		}),
	chip: (input, options) =>
		chip(input.label, input.tone, {
			...input,
			...options,
		}),
	"command-result": (input, options) => commandResult(input, options),
	"compact-data-table": (input, options) => compactDataTable(input, options),
	"confirmation-result": (input, options) => confirmationResult(input, options),
	"diagnostic-report": (input, options) => diagnosticReport(input, options),
	"diff-block": (input, options) => diffBlock(input, options),
	divider: (input, options) =>
		divider({
			...input,
			...options,
		}),
	"empty-state": (input, options) =>
		emptyState(input.title, input.detail, {
			...input,
			...options,
		}),
	"error-block": (input, options) =>
		errorBlock(input.title, input.lines, {
			...input,
			...options,
			width: input.width ?? options.width,
		}),
	help,
	hint: (input, options) =>
		hint(input.message, {
			...input,
			...options,
		}),
	"labelled-line": (input, options) =>
		labelledLine(input.label, input.message, {
			...input,
			...options,
			width: input.width ?? options.width,
		}),
	"next-step-block": (input, options) => nextStepBlock(input, options),
	"quote-block": (input, options) => quoteBlock(input, options),
	panel: (input, options) =>
		panel({
			...input,
			...options,
			width: input.width ?? options.width,
		}),
	"progress-bar": (input, options) =>
		progressBar({
			...input,
			...options,
		}),
	row: (input, options) =>
		row(input.label, input.value, {
			...input,
			...options,
			width: input.width ?? options.width,
		}),
	"row-group": (input, options) =>
		rowGroup({
			...input,
			...options,
			width: input.width ?? options.width,
		}),
	sparkline: (input, options) =>
		sparkline({
			...input,
			...options,
			width: input.width ?? options.width,
		}),
	span: (input, options) =>
		span(input.value, input.tone, {
			...input,
			...options,
		}),
	status: (input, options) =>
		status(input.type, input.detail, {
			...input,
			...options,
		}),
	step: (input, options) =>
		step(input.label, input.state, {
			...input,
			...options,
		}),
	"step-progress": (input, options) =>
		stepProgress({
			...input,
			...options,
		}),
	table: (input, options) =>
		table({
			...input,
			...options,
			width: input.width ?? options.width,
		}),
	"task-summary": (input, options) => taskSummary(input, options),
};

// Global rendering flags accepted after `render <renderer>`.
const globalRenderingFlags = new Set([
	"--dark",
	"--light",
	"--no-color",
	"--no-colour",
	"--no-unicode",
	"--plain",
]);

// Renderer names exposed for help text and tests.

/**
 * Parse render command arguments.
 *
 * @param  {string[]}  args
 *     Arguments after the render command.
 * @returns  {RenderRequest}
 *     Render request.
 */
export function parseRenderRequest(args = []) {
	/** @type {Partial<RenderRequest>} */
	const request = {
		renderer: undefined,
		width: undefined,
	};

	for (let index = 0; index < args.length; index += 1) {
		const argument = args[index];

		if (argument === "--profile") {
			validateRenderProfile(readOptionValue(args, index, argument));
			index += 1;
		} else if (argument.startsWith("--profile=")) {
			validateRenderProfile(readInlineOptionValue(argument, "--profile"));
		} else if (argument === "--width") {
			request.width = readWidthValue(readOptionValue(args, index, argument));
			index += 1;
		} else if (argument.startsWith("--width=")) {
			request.width = readWidthValue(readInlineOptionValue(argument, "--width"));
		} else if (argument === "--json") {
			throw new Error("Render does not support json output");
		} else if (globalRenderingFlags.has(argument)) {
			// Accepted here because createCliStyle() has already resolved these flags.
		} else if (argument.startsWith("-")) {
			throw new Error(`Unknown render option: ${argument}`);
		} else if (request.renderer !== undefined) {
			throw new Error(`Unexpected render argument: ${argument}`);
		} else {
			request.renderer = argument;
		}
	}

	validateRequest(request);

	return request;
}

/**
 * Render caller-provided JSON through a named renderer.
 *
 * @param  {string}  json
 *     JSON input from stdin.
 * @param  {RenderRequest}  request
 *     Parsed render request.
 * @param  {Partial<import("../create-cli-style.js").ResolvedCliStyleOptions>}  options
 *     Resolved render options.
 * @returns  {string}
 *     Rendered text.
 */
export function renderJsonInput(json, request, options = {}) {
	if (options.profile === profiles.JSON) {
		throw new Error("Render does not support json output");
	}

	const input = parseJsonObject(json);
	const renderer = renderers[request.renderer];

	// The JSON profile is rejected above, so the selected renderer returns text.
	return /** @type {string} */ (
		renderer(input, {
			...options,
			width: request.width ?? options.width,
		})
	);
}

/**
 * Read a required inline option value.
 *
 * @param  {string}  argument
 *     Full `--option=value` argument.
 * @param  {string}  option
 *     Option name.
 * @returns  {string}
 *     Option value.
 */
function readInlineOptionValue(argument, option) {
	const value = argument.slice(`${option}=`.length);

	if (value === "") {
		throw new Error(`Missing value for ${option}`);
	}

	return value;
}

/**
 * Read a required option value.
 *
 * @param  {string[]}  args
 *     Command arguments.
 * @param  {number}  index
 *     Option index.
 * @param  {string}  option
 *     Option name.
 * @returns  {string}
 *     Option value.
 */
function readOptionValue(args, index, option) {
	const value = args[index + 1];

	if (value === undefined || value.startsWith("-")) {
		throw new Error(`Missing value for ${option}`);
	}

	return value;
}

/**
 * Parse a render width option.
 *
 * @param  {string}  value
 *     Width argument value.
 * @returns  {number}
 *     Positive integer width.
 */
function readWidthValue(value) {
	const width = Number(value);

	if (!Number.isInteger(width) || width <= 0) {
		throw new Error("Render width must be a positive integer");
	}

	return width;
}

/**
 * Validate a render text profile.
 *
 * @param  {string}  profile
 *     Requested output profile.
 * @returns  {void}
 */
function validateRenderProfile(profile) {
	if (!isProfile(profile)) {
		throw new Error(`Unknown profile: ${profile}`);
	}

	if (profile === profiles.JSON) {
		throw new Error("Render does not support json output");
	}
}

/**
 * Validate render request values.
 *
 * @param  {Partial<RenderRequest>}  request
 *     Parsed render request.
 * @returns  {asserts request is RenderRequest}
 *     Returns only when the request names a known renderer; throws otherwise.
 */
function validateRequest(request) {
	if (request.renderer === undefined) {
		throw new Error("Missing renderer");
	}

	if (!Object.hasOwn(renderers, request.renderer)) {
		throw new Error(`Unknown renderer: ${request.renderer}`);
	}
}

/**
 * Parse JSON stdin into an object accepted by renderers.
 *
 * @param  {string}  json
 *     JSON input.
 * @returns  {object}
 *     Parsed input object.
 */
function parseJsonObject(json) {
	let input;

	try {
		input = JSON.parse(json);
	} catch {
		throw new Error("Render input must be valid JSON");
	}

	if (input === null || Array.isArray(input) || typeof input !== "object") {
		throw new Error("Render input must be a JSON object");
	}

	return input;
}
