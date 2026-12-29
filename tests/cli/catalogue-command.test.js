import { describe, expect, test } from "bun:test";

import {
	renderOptions,
	rendererCatalogue,
	rendererNames,
} from "../../src/catalogue/renderer-catalogue.js";
import { parseCatalogueRequest, renderCatalogue } from "../../src/cli/catalogue-command.js";
import {
	parseRenderRequest,
	rendererNames as renderCommandNames,
	renderJsonInput,
} from "../../src/cli/render-command.js";

describe("Catalogue commands", () => {
	test("Lists primitives and patterns", () => {
		const output = renderCatalogue(parseCatalogueRequest("list"));

		expect(output).toContain("primitive");
		expect(output).toContain("pattern");
		expect(output).toContain("progress-bar");
		expect(output).toContain("task-summary");
	});

	test("Describes a renderer and its focused gallery fixture", () => {
		const output = renderCatalogue(parseCatalogueRequest("describe", ["task-summary"]));

		expect(output).toContain("JavaScript: taskSummary");
		expect(output).toContain(
			"Fields: result, task, title, summary, completed, remaining\nRequired: result, task\n",
		);

		expect(output).toContain("cli-style gallery --fixture task-summary");
	});

	test("Omits the required line when every field is optional", () => {
		const output = renderCatalogue(parseCatalogueRequest("describe", ["progress-bar"]));

		expect(output).toContain("Fields: max, value, barWidth, tone\nGallery: ");
		expect(output).not.toContain("Required:");
	});

	test("Describes typed parameters and derives fields from them", () => {
		const status = rendererCatalogue.find((renderer) => renderer.name === "status");

		expect(status.params).toEqual([
			{
				name: "type",
				type: "string",
				required: false,
				default: "unknown",
				adapterRequired: true,
			},
			{
				name: "label",
				type: "string",
				required: false,
				default: "",
			},
			{
				name: "detail",
				type: "string",
				required: false,
				default: "",
			},
		]);
		expect(status.fields).toEqual(status.params.map((param) => param.name));
	});

	test("Describes the complete adapter input contracts", () => {
		const nextStepBlock = rendererCatalogue.find((renderer) => renderer.name === "next-step-block");
		const row = rendererCatalogue.find((renderer) => renderer.name === "row");

		expect(nextStepBlock.params).toEqual([
			{
				name: "next",
				type: "string",
				required: false,
				default: "",
				adapterRequired: true,
				languageNames: {
					python: "next_step",
					swift: "nextStep",
				},
			},
			{
				name: "reason",
				type: "string",
				required: false,
				default: "",
			},
			{
				name: "title",
				type: "string",
				required: false,
				default: null,
				adapterOmit: true,
			},
			{
				name: "commands",
				type: "string[]",
				required: false,
				default: [],
				singular: "command",
			},
			{
				name: "alternatives",
				type: "string[]",
				required: false,
				default: [],
				singular: "alternative",
			},
		]);
		expect(row.params.map((param) => param.name)).toEqual([
			"label",
			"value",
			"result",
			"labelWidth",
			"labelColour",
			"valueColour",
			"separator",
			"wrap",
			"wrapWidth",
		]);
	});

	test("Exposes shared render options with adapter types and defaults", () => {
		expect(renderOptions).toEqual([
			{
				name: "profile",
				type: "string",
				required: false,
				default: null,
			},
			{
				name: "width",
				type: "number",
				required: false,
				default: null,
			},
			{
				name: "plain",
				type: "boolean",
				required: false,
				default: false,
			},
			{
				name: "noColour",
				type: "boolean",
				required: false,
				default: false,
			},
			{
				name: "noUnicode",
				type: "boolean",
				required: false,
				default: false,
			},
			{
				name: "extraArgs",
				type: "string[]",
				required: false,
				default: [],
			},
		]);
	});

	test("Preserves the catalogue field lists", () => {
		expect(rendererCatalogue.map((renderer) => [renderer.name, renderer.fields])).toEqual([
			["agent-transcript", ["entries", "title"]],
			[
				"audit-finding",
				["result", "finding", "location", "recommendation", "evidence", "references", "title"],
			],
			["bar-chart", ["rows", "barWidth"]],
			["bullet-list", ["items", "wrapWidth"]],
			["chip", ["label", "tone"]],
			[
				"command-result",
				["result", "summary", "command", "exitCode", "duration", "details", "title"],
			],
			["compact-data-table", ["columns", "rows", "summary", "title"]],
			["confirmation-result", ["state", "action", "item", "detail", "title"]],
			["diagnostic-report", ["title", "checks", "findings", "skippedChecks", "nextActions"]],
			["diff-block", ["lines", "path", "title"]],
			["divider", ["label", "dividerWidth", "character", "dividerColour", "labelColour"]],
			["empty-state", ["title", "detail"]],
			["error-block", ["title", "lines"]],
			["help", ["title", "tagline", "usage", "sections", "examples", "hint"]],
			["hint", ["message"]],
			["labelled-line", ["label", "message", "icon", "tone", "wrap", "wrapWidth"]],
			["next-step-block", ["next", "reason", "title", "commands", "alternatives"]],
			["panel", ["lines", "title", "tone", "width"]],
			["progress-bar", ["max", "value", "barWidth", "tone"]],
			["quote-block", ["lines", "title", "width"]],
			[
				"row",
				[
					"label",
					"value",
					"result",
					"labelWidth",
					"labelColour",
					"valueColour",
					"separator",
					"wrap",
					"wrapWidth",
				],
			],
			[
				"row-group",
				["rows", "labelWidth", "labelColour", "valueColour", "separator", "wrap", "wrapWidth"],
			],
			["sparkline", ["values", "width", "label", "tone"]],
			["span", ["value", "tone", "weight"]],
			["status", ["type", "label", "detail"]],
			["step", ["label", "state"]],
			["step-progress", ["current", "steps"]],
			["table", ["columns", "rows", "unicode", "width"]],
			["task-summary", ["result", "task", "title", "summary", "completed", "remaining"]],
		]);
	});

	test("Publishes only the public renderer and parameter fields in JSON", () => {
		const request = parseCatalogueRequest("describe", ["next-step-block"]);

		const output = renderCatalogue(request, {
			profile: "json",
		});

		expect(JSON.parse(output)).toEqual({
			ok: true,
			data: {
				renderer: {
					name: "next-step-block",
					category: "pattern",
					api: "nextStepBlock",
					fields: ["next", "reason", "title", "commands", "alternatives"],
					fixture: "next-step-block",
					params: [
						{ name: "next", type: "string", required: true, default: null },
						{ name: "reason", type: "string", required: false, default: "" },
						{ name: "title", type: "string", required: false, default: null },
						{ name: "commands", type: "string[]", required: false, default: [] },
						{ name: "alternatives", type: "string[]", required: false, default: [] },
					],
				},
				warnings: [],
			},
		});
	});

	test.each(rendererNames.map((name) => ({ name })))(
		"Publishes the fields that render requires for $name",
		({ name }) => {
			// Compare the published field list with render's response to an empty object.
			const output = renderCatalogue(parseCatalogueRequest("describe", [name]), {
				profile: "json",
			});

			const response =
				/** @type {{data: {renderer: {params: {name: string, required: boolean}[]}}}} */ (
					JSON.parse(output)
				);

			const requiredFields = response.data.renderer.params
				.filter((param) => param.required)
				.map((param) => param.name);

			const renderRequest = parseRenderRequest([name]);

			if (requiredFields.length === 0) {
				expect(renderJsonInput("{}", renderRequest)).toEqual(expect.any(String));

				return;
			}

			// Match the singular or plural error and the full list of missing fields.
			const fieldLabel = requiredFields.length === 1 ? "a required field" : "required fields";

			try {
				renderJsonInput("{}", renderRequest);
			} catch (error) {
				expect(error).toMatchObject({
					code: "RENDER_INPUT_INVALID",
					message: `The ${name} renderer is missing ${fieldLabel}: ${requiredFields.join(", ")}.`,
				});

				return;
			}

			throw new Error(`Expected render to refuse empty input for ${name}`);
		},
	);

	test.each([
		{ args: [], code: "MISSING_RENDERER", message: "Choose a renderer name." },
		{ args: ["missing"], code: "UNKNOWN_RENDERER", message: '"missing" is not a renderer.' },
	])("Reports $code for an invalid description request", ({ args, code, message }) => {
		try {
			parseCatalogueRequest("describe", args);
			throw new Error("Expected the description request to fail");
		} catch (error) {
			expect(error).toMatchObject({ code, message });
		}
	});

	test("Keeps render validation and catalogue names aligned", () => {
		expect(renderCommandNames).toEqual(rendererNames);
	});
});
