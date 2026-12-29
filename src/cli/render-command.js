import { getRenderRequiredFields, rendererNames } from "../catalogue/renderer-catalogue.js";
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
import {
	jsonOutputUnsupported,
	missingName,
	renderInputError,
	renderInputRequired,
	unexpectedArgument,
	unknownOption,
	unknownRenderer,
} from "./error-codes.js";
import { appearanceFlags, sharedOptionNames, textOutputHelpOptions } from "./help.js";
import { readWidth, validateProfile } from "./option-values.js";

export { rendererNames };

// This payload is an example for the status renderer.
const statusExample = `echo '{"type":"success","label":"Build passed","detail":"184 tests"}' | cli-style render status`;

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
	examples: [statusExample],
	hint: "Run cli-style describe <renderer> to see the fields to put in the JSON.",
};

/**
 * A validated renderer name and an optional output width.
 *
 * @typedef {{renderer: string, width?: number}} RenderRequest
 */

// Each renderer receives the parsed JSON once every needed field is present. Field types are not checked, so the input is typed any.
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

// Profile and width take values in either option form.
const valueOptions = ["--profile", "--width"];

// Corrections use the option spellings shown in help.
const optionNames = [...valueOptions, ...sharedOptionNames];

/**
 * Parse render command arguments.
 *
 * @param  {string[]}  args
 *     Arguments after the render command.
 * @param  {boolean}  [jsonMode]
 *     Whether the entry point selected JSON for this invocation.
 * @returns  {RenderRequest}
 *     Render request.
 */
export function parseRenderRequest(args = [], jsonMode = false) {
	// A render request needs one renderer and can override the output width.
	/** @type {Partial<RenderRequest>} */
	const request = { renderer: undefined, width: undefined };

	for (let index = 0; index < args.length; index += 1) {
		// Compare only the option name, so --name=value matches too. Errors still quote the whole argument.
		const argument = args[index];
		const option = argument.split("=", 1)[0];

		if (option === "--profile") {
			index = validateProfile("render", args, index);
		} else if (option === "--width") {
			const widthOption = readWidth("render", args, index);

			request.width = widthOption.width;
			index = widthOption.index;
		} else if (appearanceFlags.has(argument) || argument === "--json") {
			// The entry point resolves appearance and output mode before loading the command.
		} else if (argument === "--" || (!argument.startsWith("-") && request.renderer !== undefined)) {
			throw unexpectedArgument("render", argument);
		} else if (argument.startsWith("-")) {
			throw unknownOption(
				"render",
				argument,
				index,
				option === argument ? optionNames : valueOptions,
			);
		} else if (!Object.hasOwn(renderers, argument)) {
			throw unknownRenderer(argument, index, rendererNames);
		} else {
			request.renderer = argument;
		}
	}

	requireRenderer(request);

	if (jsonMode) {
		throw jsonOutputUnsupported("render");
	}

	return request;
}

/**
 * Require a renderer before the parsed request can be used.
 *
 * @param  {Partial<RenderRequest>}  request
 *     The request with the options and any renderer supplied on the command line.
 * @returns  {asserts request is RenderRequest}
 *     Returns only when the request includes a renderer.
 */
function requireRenderer(request) {
	if (request.renderer === undefined) {
		throw missingName("render", "renderer");
	}
}

/**
 * Refuse terminal input so render cannot wait for JSON typed by hand.
 *
 * @param  {RenderRequest}  request
 *     The validated request, whose renderer determines the help to show.
 * @param  {boolean}  [isTerminal]
 *     Whether standard input is a terminal.
 */
export function requirePipedInput(request, isTerminal) {
	if (isTerminal) {
		throw renderInputRequired(request.renderer, statusExample);
	}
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
	const input = parseJsonObject(json, request.renderer);

	requireRenderFields(input, request.renderer);

	const renderer = renderers[request.renderer];

	// The command parser accepts only text output, so the selected renderer returns text.
	return /** @type {string} */ (
		renderer(input, {
			...options,
			width: request.width ?? options.width,
		})
	);
}

/**
 * Report all required fields that are absent before calling the renderer.
 *
 * @param  {object}  input
 *     Parsed JSON object. A field with an empty value or null counts as present.
 * @param  {string}  renderer
 *     The renderer whose fields the input must supply.
 */
function requireRenderFields(input, renderer) {
	// Only keys supplied in the JSON count towards the renderer's requirements.
	const missingFields = getRenderRequiredFields(renderer).filter(
		(field) => !Object.hasOwn(input, field),
	);

	if (missingFields.length === 0) {
		return;
	}

	// Match the wording to the number of fields the user needs to add.
	const fieldLabel = missingFields.length === 1 ? "a required field" : "required fields";

	throw renderInputError(
		`The ${renderer} renderer is missing ${fieldLabel}: ${missingFields.join(", ")}.`,
		renderer,
	);
}

/**
 * Parse JSON stdin into an object accepted by renderers.
 *
 * @param  {string}  json
 *     JSON input.
 * @param  {string}  renderer
 *     The renderer whose fields the input must supply.
 * @returns  {object}
 *     Parsed input object.
 */
function parseJsonObject(json, renderer) {
	if (json.trim() === "") {
		throw renderInputError(
			"No input was received. Pipe a JSON object into cli-style render.",
			renderer,
		);
	}

	let input;

	try {
		input = JSON.parse(json);
	} catch {
		throw renderInputError("Render input must be valid JSON.", renderer);
	}

	if (input === null || Array.isArray(input) || typeof input !== "object") {
		throw renderInputError("Render input must be a JSON object.", renderer);
	}

	return input;
}
