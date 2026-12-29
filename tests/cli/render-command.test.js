import { describe, expect, test } from "bun:test";

import {
	parseRenderRequest,
	renderJsonInput,
	rendererNames,
} from "../../src/cli/render-command.js";
import { profiles } from "../../src/profiles/profiles.js";

describe("parseRenderRequest", () => {
	test("Parses renderer and render options", () => {
		expect(
			parseRenderRequest(["status", "--plain", "--profile", "agent", "--width", "48"]),
		).toEqual({
			renderer: "status",
			width: 48,
		});
		expect(parseRenderRequest(["task-summary", "--profile=ci", "--width=64"]).width).toBe(64);
		expect(parseRenderRequest(["divider", "--no-colour", "--no-unicode"]).renderer).toBe("divider");
	});

	test.each([
		{ args: [], code: "MISSING_RENDERER", message: "Choose a renderer name." },
		{ args: ["missing"], code: "UNKNOWN_RENDERER", message: '"missing" is not a renderer.' },
		{
			args: ["status", "extra"],
			code: "UNEXPECTED_ARGUMENT",
			message: 'Remove "extra" from this command.',
		},
		{
			args: ["status", "--profile", "missing"],
			code: "INVALID_OPTION_VALUE",
			message: '"missing" is not a valid --profile. Choose human, agent, diagnostic, ci or plain.',
		},
		{
			args: ["status", "--profile=json"],
			jsonMode: true,
			code: "JSON_OUTPUT_UNSUPPORTED",
			message: "The render command produces styled text. Use --json for help and errors only.",
		},
		{
			args: ["status", "--json"],
			jsonMode: true,
			code: "JSON_OUTPUT_UNSUPPORTED",
			message: "The render command produces styled text. Use --json for help and errors only.",
		},
		{
			args: ["status", "--width", "0"],
			code: "INVALID_OPTION_VALUE",
			message: '"0" is not a valid --width. Use a whole number above 0.',
		},
	])("Reports $code for render arguments $args", ({ args, code, jsonMode, message }) => {
		try {
			parseRenderRequest(args, jsonMode);
			throw new Error("Expected the render request to fail");
		} catch (error) {
			expect(error).toMatchObject({ code, message });
		}
	});
});

describe("renderJsonInput", () => {
	test("Renders a primitive from caller JSON", () => {
		const output = renderJsonInput(
			JSON.stringify({
				detail: "184 tests",
				label: "Build passed",
				type: "success",
			}),
			parseRenderRequest(["status"]),
			{
				colour: false,
				profile: profiles.HUMAN,
				unicode: true,
				width: 80,
			},
		);

		expect(output).toBe("✓ Build passed 184 tests");
	});

	test("Renders a sparkline from caller JSON", () => {
		const output = renderJsonInput(
			JSON.stringify({
				label: "Latency",
				values: [1, 4, 2],
			}),
			parseRenderRequest(["sparkline"]),
			{
				colour: false,
				profile: profiles.HUMAN,
				unicode: false,
				width: 3,
			},
		);

		expect(output).toContain("Latency: .#-");
		expect(output).toContain("latest=2 min=1 max=4");
	});

	test("Renders a pattern from caller JSON", () => {
		const output = renderJsonInput(
			JSON.stringify({
				completed: ["Added render command"],
				remaining: ["Add adapters"],
				result: "success",
				task: "Add the render command",
				title: "Task summary",
			}),
			parseRenderRequest(["task-summary"]),
			{
				colour: false,
				profile: profiles.HUMAN,
				unicode: true,
				width: 80,
			},
		);

		expect(output).toContain("Task summary");
		expect(output).toContain("• Added render command");
		expect(output).toContain("• Add adapters");
	});

	test("Renders help from caller JSON at the requested width", () => {
		// A term that pushes its description onto a separate line at 24 columns.
		const content = {
			title: "project-tool",
			usage: "project-tool [options]",
			sections: [
				{ heading: "options", rows: [{ term: "--quiet", description: "Hide progress." }] },
			],
			examples: "project-tool --quiet",
		};

		// The CLI width takes precedence over the detected width.
		const output = renderJsonInput(
			JSON.stringify(content),
			parseRenderRequest(["help", "--width", "24"]),
			{ colour: false, width: 80 },
		);

		expect(output).toBe(
			[
				"",
				"project-tool",
				"",
				"Usage",
				"  % project-tool [options]",
				"",
				"Options",
				"  --quiet",
				"    Hide progress.",
				"",
				"Examples",
				"  % project-tool --quiet",
				"",
			].join("\n"),
		);
	});

	test("Uses the panel width from caller JSON without a CLI width", () => {
		const output = renderJsonInput(
			JSON.stringify({
				lines: ["A long line that must wrap"],
				width: 20,
			}),
			parseRenderRequest(["panel"]),
			{
				colour: false,
				profile: profiles.HUMAN,
				unicode: true,
				width: 80,
			},
		);

		expect(output.split("\n").every((line) => line.length <= 20)).toBe(true);
	});

	test("Uses the error-block width from caller JSON without a CLI width", () => {
		const output = renderJsonInput(
			JSON.stringify({
				lines: ["A long line that must wrap"],
				title: "Failure",
				width: 20,
			}),
			parseRenderRequest(["error-block"]),
			{
				colour: false,
				profile: profiles.HUMAN,
				unicode: true,
				width: 80,
			},
		);

		expect(output.split("\n").every((line) => line.length <= 20)).toBe(true);
	});

	test("Uses the bullet-list width from caller JSON without a CLI width", () => {
		const output = renderJsonInput(
			JSON.stringify({
				items: ["A long bullet item that must wrap within the payload width"],
				width: 24,
			}),
			parseRenderRequest(["bullet-list"]),
			{
				colour: false,
				profile: profiles.HUMAN,
				unicode: true,
				width: 80,
			},
		);

		expect(output.split("\n").every((line) => line.length <= 24)).toBe(true);
	});

	test("Uses the labelled-line width from caller JSON without a CLI width", () => {
		const output = renderJsonInput(
			JSON.stringify({
				label: "Status",
				message: "A long labelled message that must wrap within the payload width",
				width: 24,
			}),
			parseRenderRequest(["labelled-line"]),
			{
				colour: false,
				profile: profiles.HUMAN,
				unicode: true,
				width: 80,
			},
		);

		expect(output.split("\n").every((line) => line.length <= 24)).toBe(true);
	});

	test("Uses the row width from caller JSON without a CLI width", () => {
		const output = renderJsonInput(
			JSON.stringify({
				label: "Status",
				value: "A long row value that must wrap within the payload width",
				width: 24,
			}),
			parseRenderRequest(["row"]),
			{
				colour: false,
				profile: profiles.HUMAN,
				unicode: true,
				width: 80,
			},
		);

		expect(output.split("\n").every((line) => line.length <= 24)).toBe(true);
	});

	test("Uses the row-group width from caller JSON without a CLI width", () => {
		const output = renderJsonInput(
			JSON.stringify({
				rows: [
					{
						label: "Status",
						value: "A long row-group value that must wrap within the payload width",
					},
				],
				width: 24,
			}),
			parseRenderRequest(["row-group"]),
			{
				colour: false,
				profile: profiles.HUMAN,
				unicode: true,
				width: 80,
			},
		);

		expect(output.split("\n").every((line) => line.length <= 24)).toBe(true);
	});

	test("Uses the table width from caller JSON without a CLI width", () => {
		const output = renderJsonInput(
			JSON.stringify({
				columns: [
					{ key: "name", label: "Name" },
					{ key: "status", label: "Status" },
					{ key: "detail", label: "Detail" },
				],
				rows: [
					{
						detail: "Requires manual review",
						name: "Build",
						status: "Passed with warning",
					},
				],
				width: 40,
			}),
			parseRenderRequest(["table"]),
			{
				colour: false,
				profile: profiles.HUMAN,
				unicode: true,
				width: 80,
			},
		);

		expect(output.split("\n").every((line) => line.length <= 40)).toBe(true);
	});

	test("Uses the sparkline width from caller JSON without a CLI width", () => {
		const output = renderJsonInput(
			JSON.stringify({
				label: "Latency",
				values: [0, 1, 2, 3, 4, 5],
				width: 3,
			}),
			parseRenderRequest(["sparkline"]),
			{
				colour: false,
				profile: profiles.HUMAN,
				unicode: false,
				width: 80,
			},
		);

		expect(output.split(" latest=")[0]).toBe("Latency: .=#");
	});

	test("Renders a structured diff block from caller JSON", () => {
		const output = renderJsonInput(
			JSON.stringify({
				lines: [
					{
						text: "next()",
						type: "header",
					},
					{
						text: "return next;",
						type: "added",
					},
				],
			}),
			parseRenderRequest(["diff-block"]),
			{
				colour: false,
				profile: profiles.CI,
				unicode: false,
			},
		);

		expect(output).toBe(["@@ next()", "+ return next;"].join("\n"));
	});

	test("Renders a quoted block from caller JSON", () => {
		const output = renderJsonInput(
			JSON.stringify({
				lines: ["The command returned more text than fits", "Done"],
				title: "Command output",
			}),
			parseRenderRequest(["quote-block", "--width", "20"]),
			{
				colour: false,
				profile: profiles.CI,
				unicode: false,
			},
		);

		expect(output).toBe(
			["Command output", "| The command", "| returned more text", "| than fits", "| Done"].join(
				"\n",
			),
		);
	});

	test.each([
		{
			renderer: "table",
			input: "{}",
			message: "The table renderer is missing required fields: columns, rows.",
		},
		{
			renderer: "status",
			input: '{"tyep":"success"}',
			message: "The status renderer is missing a required field: type.",
		},
		{
			renderer: "bar-chart",
			input: "{}",
			message: "The bar-chart renderer is missing a required field: rows.",
		},
		{
			renderer: "diff-block",
			input: "{}",
			message: "The diff-block renderer is missing a required field: lines.",
		},
		{
			renderer: "quote-block",
			input: "{}",
			message: "The quote-block renderer is missing a required field: lines.",
		},
		{
			renderer: "sparkline",
			input: "{}",
			message: "The sparkline renderer is missing a required field: values.",
		},
		{
			renderer: "step-progress",
			input: "{}",
			message: "The step-progress renderer is missing a required field: steps.",
		},
	])("Names the missing fields for $renderer with input $input", ({ input, message, renderer }) => {
		try {
			renderJsonInput(input, parseRenderRequest([renderer]));
			throw new Error("Expected rendering to fail");
		} catch (error) {
			expect(error).toMatchObject({
				code: "RENDER_INPUT_INVALID",
				exitCode: 65,
				hint: `cli-style describe ${renderer} to see the fields to use.`,
				message,
			});
		}
	});

	test.each([
		{ renderer: "span", input: '{"value":""}' },
		{ renderer: "table", input: '{"columns":[],"rows":[]}' },
		{ renderer: "table", input: '{"columns":[],"rows":null}' },
	])(
		"Renders $renderer when the supplied fields have empty values ($input)",
		({ input, renderer }) => {
			expect(renderJsonInput(input, parseRenderRequest([renderer]))).toBe("");
		},
	);

	test("Renders a divider from defaults when the JSON object is empty", () => {
		expect(renderJsonInput("{}", parseRenderRequest(["divider"]))).toBe("-".repeat(40));
	});

	test.each([
		{
			input: " \n\t",
			message: "No input was received. Pipe a JSON object into cli-style render.",
		},
		{
			input: "{",
			message: "Render input must be valid JSON.",
		},
		{
			input: "[]",
			message: "Render input must be a JSON object.",
		},
		{
			input: "null",
			message: "Render input must be a JSON object.",
		},
		{
			input: '"text"',
			message: "Render input must be a JSON object.",
		},
		{
			input: "4",
			message: "Render input must be a JSON object.",
		},
	])("Explains why render cannot use $input", ({ input, message }) => {
		try {
			renderJsonInput(input, parseRenderRequest(["chip"]));
			throw new Error("Expected rendering to fail");
		} catch (error) {
			expect(error).toMatchObject({
				code: "RENDER_INPUT_INVALID",
				exitCode: 65,
				hint: "cli-style describe chip to see the fields to use.",
				message,
			});
		}
	});

	test("Exposes stable renderer names", () => {
		expect(rendererNames).toContain("status");
		expect(rendererNames).toContain("span");
		expect(rendererNames).toContain("task-summary");
		expect(rendererNames).toContain("diagnostic-report");
		expect(rendererNames).toContain("diff-block");
		expect(rendererNames).toContain("quote-block");
		expect(rendererNames).toContain("sparkline");
	});
});
