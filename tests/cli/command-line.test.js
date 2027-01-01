import { execFile, execFileSync, spawnSync } from "node:child_process";
import {
	cpSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { promisify, stripVTControlCharacters } from "node:util";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";

import { rendererNames } from "../../src/catalogue/renderer-catalogue.js";

// Resolve the command and fixture files independently of the test runner's working directory.
const projectRoot = join(import.meta.dir, "../..");

// Ask Node for its absolute path because bun run can put Bun on PATH under the name node.
const nodePath = execFileSync("node", ["-p", "process.versions.bun ? '' : process.execPath"], {
	encoding: "utf8",
}).trim();

if (!nodePath) {
	throw new Error("The command-line tests require Node.js on PATH.");
}

// Use a stable terminal width and profile when asserting redirected output.
const terminalEnv = { ...process.env, CI: "0", COLUMNS: "100", FORCE_COLOR: "0", NO_COLOR: "1" };

// Exercise redirected streams even when the environment requests colour.
const forcedColourEnv = { ...terminalEnv, FORCE_COLOR: "1", NO_COLOR: undefined, TERM: "xterm" };

// Use the same example to check the help wording and to run the command in a shell.
const renderExample = `echo '{"type":"success","label":"Build passed","detail":"184 tests"}' | cli-style render status`;

// These flags appear together wherever the command documents appearance settings.
const appearanceRows = [
	{ term: "--plain" },
	{ term: "--no-colour" },
	{ term: "--no-unicode" },
	{ term: "--light, --dark" },
	{ term: "-h, --help" },
];

// Render and gallery document width and the scope of JSON mode before appearance settings.
const widthAndAppearanceRows = [
	{ term: "--width <columns>" },
	{ term: "--json", description: "Print help and errors as JSON." },
	...appearanceRows,
];

// List and describe both document JSON output and help.
const catalogueOptionRows = [{ term: "--json" }, { term: "-h, --help" }];

// Each case records the command's own usage, example and complete set of help terms.
const commandHelpCases = [
	{
		command: "list",
		usageArgs: "",
		example: "cli-style list --json",
		sections: [{ heading: "Options", rows: catalogueOptionRows }],
	},
	{
		command: "describe",
		usageArgs: " <renderer>",
		example: "cli-style describe progress-bar --json",
		sections: [
			{ heading: "Arguments", rows: [{ term: "<renderer>" }] },
			{ heading: "Options", rows: catalogueOptionRows },
		],
	},
	{
		command: "render",
		usageArgs: " <renderer>",
		example: renderExample,
		sections: [
			{ heading: "Arguments", rows: [{ term: "<renderer>" }] },
			{
				heading: "Options",
				rows: [
					{
						term: "--profile <name>",
						description: "Choose the output style: human, agent, diagnostic, ci or plain.",
					},
					...widthAndAppearanceRows,
				],
			},
		],
	},
	{
		command: "gallery",
		usageArgs: " [variant]",
		example: "cli-style gallery --fixture help --width 64",
		sections: [
			{
				heading: "Arguments",
				rows: [
					{
						term: "[variant]",
						description: "Preview one kind of terminal: current, no-colour, no-unicode or plain.",
					},
				],
			},
			{
				heading: "Options",
				rows: [
					{ term: "--section <name>", description: "Show only primitives or patterns." },
					{
						term: "--fixture <name>",
						description:
							"Show one example: diagnostic-report, reporter, command-result, task-summary, agent-transcript, audit-finding, compact-data-table, compact-data-table-narrow, confirmation-result, next-step-block, diff-block, help, quote-block, sparkline, spinner.",
					},
					{
						term: "--interactive",
						description:
							"Pick a section or example with fzf. Shows the gallery without the picker if fzf is missing or standard input or standard error is not a terminal.",
					},
					{ term: "--variants" },
					{ term: "--profile <name>" },
					...widthAndAppearanceRows,
				],
			},
		],
	},
	{
		command: "adapter-path",
		usageArgs: " <adapter>",
		example: 'source "$(cli-style adapter-path bash)"',
		sections: [
			{
				heading: "Arguments",
				rows: [{ term: "<adapter>", description: "The adapter to find: bash, python or swift." }],
			},
			{
				heading: "Options",
				rows: [
					{ term: "--json", description: "Print the adapter path as JSON." },
					{ term: "-h, --help" },
				],
			},
		],
	},
];

describe("Root command help", () => {
	test.each([{ args: [] }, { args: ["--help"] }, { args: ["-h"] }])(
		"Shows root help for $args",
		({ args }) => {
			const result = runCli(args);

			expect(result).toEqual({
				exitCode: 0,
				stderr: "",
				stdout: expect.stringMatching(/^\ncli-style\n/u),
			});
			expect(result.stdout).toContain("% cli-style <command> [options]");
			expect(result.stdout).toContain("Print the path to the Bash, Python or Swift adapter.");
			expect(result.stdout).toContain(
				"Run cli-style <command> --help to see a command's arguments and options.",
			);
		},
	);

	test.each([{ args: ["--json"] }, { args: ["--help", "--json"] }, { args: ["--json", "-h"] }])(
		"Returns root help as JSON for $args",
		({ args }) => {
			const result = runCli(args);

			expect(result).toEqual({ exitCode: 0, stderr: "", stdout: expect.any(String) });
			expect(readJsonLine(result.stdout)).toEqual({
				ok: true,
				data: {
					title: "cli-style",
					tagline: "Shared terminal output styles for local tools and package commands.",
					usage: "cli-style <command> [options]",
					sections: [
						{
							heading: "Commands",
							rows: expect.arrayContaining([
								{ term: "list", description: "List the available renderers." },
							]),
						},
						{
							heading: "Options",
							rows: [
								{
									term: "--json",
									description: "Print renderers, adapter paths, help and errors as JSON.",
								},
								...appearanceRows,
							].map((row) => expect.objectContaining(row)),
						},
					],
					examples: [
						"cli-style list",
						"cli-style describe status",
						"cli-style gallery --section patterns",
					],
					hint: "Run cli-style <command> --help to see a command's arguments and options.",
					warnings: [],
				},
			});
		},
	);
});

describe("Command help", () => {
	test.each(commandHelpCases)("Shows $command help as text", ({ command, usageArgs, example }) => {
		const result = runCli([command, "--help"]);

		expect(result).toEqual({
			exitCode: 0,
			stderr: "",
			stdout: expect.stringContaining(`\ncli-style ${command}\n`),
		});
		expect(result.stdout).toContain(`% cli-style ${command}${usageArgs} [options]`);
		expect(result.stdout).toContain(`% ${example}`);
	});

	test.each(commandHelpCases)(
		"Shows $command help as one JSON line",
		({ command, usageArgs, example, sections }) => {
			const result = runCli([command, "--help", "--json"]);

			expect(result).toEqual({ exitCode: 0, stderr: "", stdout: expect.any(String) });
			expect(readJsonLine(result.stdout)).toEqual({
				ok: true,
				data: expect.objectContaining({
					title: `cli-style ${command}`,
					tagline: expect.any(String),
					usage: `cli-style ${command}${usageArgs} [options]`,
					sections: sections.map(({ heading, rows }) => ({
						heading,
						rows: rows.map((row) => expect.objectContaining(row)),
					})),
					examples: expect.arrayContaining([example]),
					warnings: [],
				}),
			});
		},
	);

	test("Honours JSON mode before the command name", () => {
		const result = runCli(["--json", "render", "--help"]);

		expect(result).toEqual({ exitCode: 0, stderr: "", stdout: expect.any(String) });
		expect(readJsonLine(result.stdout)).toMatchObject({
			ok: true,
			data: { title: "cli-style render", warnings: [] },
		});
	});

	test.each([
		{ args: ["render", "missing-renderer", "-h"], title: "render" },
		{ args: ["gallery", "--interactive", "--help", "--fixture"], title: "gallery" },
	])("Shows $title help before checking arguments", ({ args, title }) => {
		expect(runCli(args)).toEqual({
			exitCode: 0,
			stderr: "",
			stdout: expect.stringContaining(`\ncli-style ${title}\n`),
		});
	});

	test("Leaves help after the end-of-options separator to the command", () => {
		expect(runCli(["gallery", "--", "--help"])).toEqual({
			exitCode: 64,
			stderr: expect.stringContaining('Remove "--" from this command.'),
			stdout: "",
		});
	});

	test("Shows render help while standard input is still open", async () => {
		// execFile leaves its input pipe open, so a read from stdin would hit the timeout.
		const { stderr, stdout } = await promisify(execFile)(
			nodePath,
			[join(projectRoot, "bin/cli-style.js"), "render", "status", "--help"],
			{ cwd: projectRoot, env: terminalEnv, killSignal: "SIGKILL", timeout: 2_000 },
		);

		// execFile rejects on a non-zero exit or on timeout.
		expect({ stderr, stdout }).toEqual({
			stderr: "",
			stdout: expect.stringContaining("\ncli-style render\n"),
		});
	});

	test("Runs the render example copied from help", () => {
		// Link this checkout's command under the name shown in help, as a package install does.
		const directory = mkdtempSync(join(tmpdir(), "cli-style-render-example-"));

		try {
			symlinkSync(join(projectRoot, "bin/cli-style.js"), join(directory, "cli-style"));

			// The linked command comes first, so the shell cannot pick an installed cli-style instead.
			const path = [directory, dirname(nodePath), process.env.PATH].join(delimiter);

			const result = spawnSync("sh", ["-c", renderExample], {
				cwd: projectRoot,
				encoding: "utf8",
				env: { ...terminalEnv, PATH: path },
				killSignal: "SIGKILL",
				stdio: ["ignore", "pipe", "pipe"],
				timeout: 2_000,
			});

			expect(result.error).toBeUndefined();
			expect({ exitCode: result.status, stderr: result.stderr, stdout: result.stdout }).toEqual({
				exitCode: 0,
				stderr: "",
				stdout: expect.stringContaining("Build passed"),
			});
			expect(result.stdout).toContain("184 tests");
		} finally {
			rmSync(directory, { force: true, recursive: true });
		}
	});
});

test("Renders a status when started directly with only Node on PATH", () => {
	// The search path contains only the Node link, even if Bun is installed next to Node.
	const directory = mkdtempSync(join(tmpdir(), "cli-style-node-only-"));

	try {
		symlinkSync(nodePath, join(directory, "node"));

		// Start the executable directly so the operating system selects the interpreter.
		const result = spawnSync(join(projectRoot, "bin/cli-style.js"), ["render", "status"], {
			cwd: projectRoot,
			encoding: "utf8",
			env: { ...terminalEnv, PATH: directory },
			input: '{"type":"success","label":"Build passed"}',
			killSignal: "SIGKILL",
			timeout: 2_000,
		});

		expect(result.error).toBeUndefined();
		expect({ exitCode: result.status, stderr: result.stderr, stdout: result.stdout }).toEqual({
			exitCode: 0,
			stderr: "",
			stdout: expect.stringContaining("Build passed"),
		});
	} finally {
		rmSync(directory, { force: true, recursive: true });
	}
});

describe("Root usage errors", () => {
	test("Suggests a corrected command after the error block", () => {
		const result = runCli(["rendr", "status"]);

		expect(result).toEqual({
			exitCode: 64,
			stdout: "",
			stderr: expect.stringMatching(/^\n[^\n]/u),
		});
		expect(result.stderr).toContain("Error: Unknown command");
		expect(result.stderr).toContain('"rendr" is not a cli-style command.');
		expect(result.stderr).toEndWith(
			"\n\ni Hint: Run cli-style render status, or cli-style --help to see every command.\n",
		);
	});

	test("Suggests a corrected root option and keeps the command", () => {
		const result = runCli(["--no-clour", "list"]);

		expect(result).toEqual({
			exitCode: 64,
			stdout: "",
			stderr: expect.stringContaining("Error: Unknown option"),
		});
		expect(result.stderr).toContain('"--no-clour" is not a cli-style option.');
		expect(result.stderr).toEndWith(
			"\n\ni Hint: Run cli-style --no-colour list, or cli-style --help to see the commands and shared options.\n",
		);
	});

	test("Suggests the spelling shown in help for --no-colur", () => {
		const result = runCli(["--no-colur", "list"]);

		expect(result).toEqual({
			exitCode: 64,
			stdout: "",
			stderr: expect.stringContaining("Run cli-style --no-colour list, or cli-style --help"),
		});
	});

	test.each([
		{
			args: ["rendr", "status", "--json"],
			code: "UNKNOWN_COMMAND",
			message: '"rendr" is not a cli-style command.',
		},
		{
			args: ["--json", "--no-clour", "list"],
			code: "UNKNOWN_OPTION",
			message: '"--no-clour" is not a cli-style option.',
		},
	])("Returns $code as one JSON line", ({ args, code, message }) => {
		const result = runCli(args);

		expect(result).toEqual({ exitCode: 64, stderr: "", stdout: expect.any(String) });
		expect(readJsonLine(result.stdout)).toEqual({ ok: false, error: { code, message } });
	});

	test("Quotes the original arguments in the nearest correction and keeps JSON literal after --", () => {
		const result = runCli([
			"lsit",
			"two words",
			"it's $literal",
			"",
			"=example",
			"--width=64",
			"--",
			"--json",
		]);

		expect(result).toEqual({
			exitCode: 64,
			stdout: "",
			stderr: expect.stringContaining(
				"Run cli-style list 'two words' 'it'\\''s $literal' '' '=example' --width=64 -- --json,",
			),
		});
	});

	test("Points straight to help when the correction would keep a tab", () => {
		const result = runCli(["lsit", "two\tcolumns"]);

		expect(result).toEqual({
			exitCode: 64,
			stdout: "",
			stderr: expect.stringContaining("Error: Unknown command"),
		});
		expect(result.stderr).toEndWith("\n\ni Hint: Run cli-style --help to see every command.\n");
	});

	test("Suggests a correction when the rejected command name contains a tab", () => {
		const result = runCli(["list\t"]);

		expect(result).toEqual({
			exitCode: 64,
			stdout: "",
			stderr: expect.stringContaining("Error: Unknown command"),
		});
		expect(result.stderr).toEndWith(
			"\n\ni Hint: Run cli-style list, or cli-style --help to see every command.\n",
		);
	});

	test("Points straight to help for a short unknown option", () => {
		const result = runCli(["-v", "list"]);

		expect(result).toEqual({
			exitCode: 64,
			stdout: "",
			stderr: expect.stringContaining('"-v" is not a cli-style option.'),
		});
		expect(result.stderr).toEndWith(
			"\n\ni Hint: Run cli-style --help to see the commands and shared options.\n",
		);
	});

	test("Points straight to help when no command is close", () => {
		const result = runCli(["frobnicate", "status"]);

		expect(result).toEqual({
			exitCode: 64,
			stdout: "",
			stderr: expect.stringContaining('"frobnicate" is not a cli-style command.'),
		});
		expect(result.stderr).toEndWith("\n\ni Hint: Run cli-style --help to see every command.\n");
	});
});

test("Lists primitives and patterns after a blank line", () => {
	const result = runCli(["list"]);

	expect(result).toEqual({
		exitCode: 0,
		stderr: "",
		stdout: expect.stringMatching(/^\nprimitive\n[\s\S]+\n\npattern\n/u),
	});
	expect(result.stdout).toContain("  progress-bar  progressBar\n");
	expect(result.stdout).toContain("  task-summary  taskSummary\n");
});

test("Lists renderers in one JSON success result", () => {
	const result = runCli(["list", "--json"]);

	expect(result).toEqual({ exitCode: 0, stderr: "", stdout: expect.any(String) });

	// Check the envelope before reading the renderer records.
	const response = /** @type {{data: {renderers: {name: string}[]}}} */ (
		readJsonLine(result.stdout)
	);

	expect(response).toEqual({ ok: true, data: { renderers: expect.any(Array), warnings: [] } });
	expect(response.data.renderers.map((renderer) => renderer.name)).toEqual(rendererNames);
	expect(response.data.renderers.find((renderer) => renderer.name === "next-step-block")).toEqual({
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
	});
});

test("Describes a renderer after a blank line and accepts the no-color alias", () => {
	expect(runCli(["--no-color", "describe", "status"])).toEqual({
		exitCode: 0,
		stderr: "",
		stdout: [
			"",
			"status",
			"Category: primitive",
			"JavaScript: status",
			"Fields: type, label, detail",
			"Required: type",
			"Gallery: No focused fixture.",
			"",
		].join("\n"),
	});
});

test("Describes a renderer in one JSON success result", () => {
	const result = runCli(["describe", "status", "--json"]);

	expect(result).toEqual({ exitCode: 0, stderr: "", stdout: expect.any(String) });
	expect(readJsonLine(result.stdout)).toEqual({
		ok: true,
		data: {
			renderer: {
				name: "status",
				category: "primitive",
				api: "status",
				fields: ["type", "label", "detail"],
				params: [
					{ name: "type", type: "string", required: true, default: null },
					{ name: "label", type: "string", required: false, default: "" },
					{ name: "detail", type: "string", required: false, default: "" },
				],
			},
			warnings: [],
		},
	});
});

test("Prints the adapter path by itself for shell scripts", () => {
	const result = runCli(["adapter-path", "bash"]);

	expect(result).toEqual({
		exitCode: 0,
		stderr: "",
		stdout: `${join(projectRoot, "adapters/bash/cli-style.sh")}\n`,
	});
});

test.each([
	{ args: ["--json", "adapter-path", "bash"] },
	{ args: ["adapter-path", "bash", "--json"] },
])("Prints the adapter path in one JSON success result for $args", ({ args }) => {
	const result = runCli(args);

	expect(result).toEqual({ exitCode: 0, stderr: "", stdout: expect.any(String) });
	expect(readJsonLine(result.stdout)).toEqual({
		ok: true,
		data: { adapter: "bash", path: join(projectRoot, "adapters/bash/cli-style.sh"), warnings: [] },
	});
});

test("Rejects a stray separator before the command and ignores JSON mode after it", () => {
	// A flag before the separator keeps Bun from consuming the separator itself.
	expect(runCli(["--plain", "--", "list", "--json"])).toEqual({
		exitCode: 64,
		stderr: expect.stringContaining('Remove "--" from this command.'),
		stdout: "",
	});
});

test("Keeps JSON mode selected before a stray separator", () => {
	const result = runCli(["--json", "describe", "--", "status"]);

	expect(result).toEqual({ exitCode: 64, stderr: "", stdout: expect.any(String) });
	expect(readJsonLine(result.stdout)).toEqual({
		ok: false,
		error: { code: "UNEXPECTED_ARGUMENT", message: 'Remove "--" from this command.' },
	});
});

// Each mistake is exercised with text output and with a leading --json flag.
const usageErrors = [
	{
		args: ["list", "--jsno"],
		code: "UNKNOWN_OPTION",
		message: '"--jsno" is not an option for cli-style list.',
		hint: "Run cli-style list --json, or cli-style list --help to see its options.",
	},
	{
		args: ["describe", "statsu"],
		code: "UNKNOWN_RENDERER",
		message: '"statsu" is not a renderer.',
		hint: "Run cli-style describe status, or cli-style list to see every renderer.",
	},
	{
		args: ["describe"],
		code: "MISSING_RENDERER",
		message: "Choose a renderer name.",
		hint: "Run cli-style list to see every renderer.",
	},
	{
		args: ["render", "status", "--width", "abc"],
		code: "INVALID_OPTION_VALUE",
		message: '"abc" is not a valid --width. Use a whole number above 0.',
		hint: "Run cli-style render --help to see its options.",
	},
	{
		args: ["render"],
		code: "MISSING_RENDERER",
		message: "Choose a renderer name.",
		hint: "Run cli-style list to see every renderer.",
	},
	{
		args: ["gallery", "--section", "pattrens"],
		code: "UNKNOWN_GALLERY_SECTION",
		message: '"pattrens" is not a gallery section. Choose primitives or patterns.',
		hint: "Run cli-style gallery --section patterns, or cli-style gallery --help to see its options.",
	},
	{
		args: ["gallery", "--fixture=hepl"],
		code: "UNKNOWN_GALLERY_FIXTURE",
		message: '"hepl" is not a gallery fixture.',
		hint: "Run cli-style gallery --fixture=help, or cli-style gallery --help to see every fixture.",
	},
	{
		args: ["adapter-path", "bash", "--jsno"],
		code: "UNKNOWN_OPTION",
		message: '"--jsno" is not an option for cli-style adapter-path.',
		hint: "Run cli-style adapter-path bash --json, or cli-style adapter-path --help to see its options.",
	},
	{
		args: ["adapter-path", "bsah"],
		code: "UNKNOWN_ADAPTER",
		message: '"bsah" is not an adapter. Choose bash, python or swift.',
		hint: "Run cli-style adapter-path bash, or cli-style adapter-path --help to see its options.",
	},
	{
		args: ["adapter-path"],
		code: "MISSING_ADAPTER",
		message: "Choose bash, python or swift.",
		hint: "Run cli-style adapter-path --help to see an example.",
	},
];

test.each(usageErrors)("Explains $code for $args in text", ({ args, message, hint }) => {
	const result = runCli(args, { env: forcedColourEnv });

	expect(result).toEqual({ exitCode: 64, stdout: "", stderr: expect.stringContaining(message) });
	expect(result.stderr).toContain(hint);
	expect(result.stderr).not.toContain("\u001b");
});

test.each(usageErrors)("Explains $code for $args in JSON", ({ args, code, message }) => {
	const result = runCli(["--json", ...args]);

	expect(result).toEqual({ exitCode: 64, stderr: "", stdout: expect.any(String) });
	expect(readJsonLine(result.stdout)).toEqual({ ok: false, error: { code, message } });
});

test.each([
	{ args: ["--profile=agent", "--profile", "ci"], showsAccent: false },
	{ args: ["--profile=ci", "--profile", "agent"], showsAccent: true },
])("Styles the render error using the last profile in $args", ({ args, showsAccent }) => {
	const result = runCli(["render", "list", ...args], { env: forcedColourEnv });

	expect(result).toEqual({
		exitCode: 64,
		stderr: expect.stringContaining('"list" is not a renderer.'),
		stdout: "",
	});
	expect(result.stderr.includes("▌")).toBe(showsAccent);
});

test("Keeps prefix options, inline values and shell quotes in an option correction", () => {
	const result = runCli(["--plain", "render", "status", "--widht=42", "it's extra"]);

	expect(result).toEqual({
		exitCode: 64,
		stdout: "",
		stderr: expect.stringContaining(
			"Run cli-style --plain render status --width=42 'it'\\''s extra',",
		),
	});
});

test.each([
	{
		args: ["--plain", "list", "--profile=json"],
		code: "UNKNOWN_OPTION",
		message: '"--profile=json" is not an option for cli-style list.',
	},
	{
		args: ["rendr", "--profile=json"],
		code: "UNKNOWN_COMMAND",
		message: '"rendr" is not a cli-style command.',
	},
	{
		args: ["render", "status", "--profile=json"],
		code: "JSON_OUTPUT_UNSUPPORTED",
		message: "The render command produces styled text. Use --json for help and errors only.",
	},
	{
		args: ["gallery", "--json"],
		code: "JSON_OUTPUT_UNSUPPORTED",
		message: "The gallery command produces styled text. Use --json for help and errors only.",
	},
	{
		args: ["adapter-path", "bash", "--profile=json"],
		code: "UNKNOWN_OPTION",
		message: '"--profile=json" is not an option for cli-style adapter-path.',
	},
	{
		args: ["describe", "status", "--profile=json"],
		code: "UNKNOWN_OPTION",
		message: '"--profile=json" is not an option for cli-style describe.',
	},
	{
		args: ["render", "status", "--width", "abc", "--json"],
		code: "INVALID_OPTION_VALUE",
		message: '"abc" is not a valid --width. Use a whole number above 0.',
	},
])("Reports $code when $args selects JSON mode", ({ args, code, message }) => {
	const result = runCli(args);

	expect(result).toEqual({ exitCode: 64, stderr: "", stdout: expect.any(String) });
	expect(readJsonLine(result.stdout)).toEqual({ ok: false, error: { code, message } });
});

test.each([
	{ input: "nope", message: "Render input must be valid JSON." },
	{ input: "[]", message: "Render input must be a JSON object." },
	{ input: "", message: "No input was received." },
])("Explains unusable render input $input without colour", ({ input, message }) => {
	const result = runCli(["render", "chip"], { env: forcedColourEnv, input });

	expect(result).toEqual({
		exitCode: 65,
		stderr: expect.stringContaining("Unusable render input"),
		stdout: "",
	});
	expect(result.stderr).toContain(message);
	expect(result.stderr).toContain("Run cli-style describe chip to see the fields to use.");
	expect(result.stderr).not.toContain("\u001b");
});

test.each([
	{ noColour: undefined, expectColour: true },
	{ noColour: "1", expectColour: false },
])(
	"Uses terminal colour for render errors when NO_COLOR=$noColour",
	({ noColour, expectColour }) => {
		// Let the CLI detect terminal colour while testing both NO_COLOR settings.
		const result = runRenderWithTerminalError("nope", {
			...terminalEnv,
			FORCE_COLOR: undefined,
			NO_COLOR: noColour,
			TERM: "xterm-256color",
		});

		expect(result).toEqual({
			exitCode: 65,
			stderr: expect.stringContaining("Unusable render input"),
			stdout: "",
		});
		expect(result.stderr).toContain("Render input must be valid JSON.");
		expect(result.stderr.includes("\u001b[")).toBe(expectColour);
	},
);

test("Keeps a throwing renderer's stack trace in colour on a terminal", () => {
	// A numeric label throws only while the renderer styles output, even though stdout is redirected.
	const result = runRenderWithTerminalError('{"label":4}', forcedColourEnv);

	expect(result).toEqual({ exitCode: 1, stderr: expect.stringContaining("\u001b["), stdout: "" });

	// Match the exception and its frame regardless of where Bun inserts colour codes.
	const stackTrace = stripVTControlCharacters(result.stderr);

	expect(stackTrace).toContain("TypeError");
	expect(stackTrace).toContain("value.replace is not a function");
	expect(stackTrace).toMatch(/\bat [^\r\n]*chip\.js:\d+:\d+/u);
});

test("Explains how to pipe JSON when standard input is a terminal", () => {
	const result = runCliWithTerminalInput(["render", "chip"]);

	expect(result).toEqual({
		exitCode: 64,
		stderr: expect.stringContaining("Render input required"),
		stdout: "",
	});
	expect(result.stderr).toContain(renderExample);
	expect(result.stderr).toContain("cli-style describe chip");
	expect(result.stderr).not.toContain("cli-style render chip");
});

test("Reports argument mistakes before checking terminal input", () => {
	expect(runCliWithTerminalInput(["render", "chip", "--width", "0"])).toEqual({
		exitCode: 64,
		stderr: expect.stringContaining('"0" is not a valid --width.'),
		stdout: "",
	});
});

test("Shows render help with terminal input", () => {
	expect(runCliWithTerminalInput(["render", "chip", "--help"])).toEqual({
		exitCode: 0,
		stderr: "",
		stdout: expect.stringContaining("\ncli-style render\n"),
	});
});

describe("Gallery picker", () => {
	// Both the shared stand-in and the empty search directory live here until the group finishes.
	let pickerDirectory = "";

	beforeAll(() => {
		pickerDirectory = mkdtempSync(join(tmpdir(), "cli-style-picker-"));
		mkdirSync(join(pickerDirectory, "empty"));

		// The CLI finds this file when it looks for fzf.
		const pickerPath = join(pickerDirectory, "fzf");

		// Require Escape support before producing the response selected by the test.
		// Only shell built-ins work, because the search path holds nothing but this program.
		const pickerScript = [
			"#!/bin/sh",
			'case " $* " in *" --expect=esc "*) ;; *) exit 2 ;; esac',
			'case "$CLI_STYLE_TEST_PICKER_RESPONSE" in',
			"  select) printf '\\nfixture:help\\n' ;;",
			"  escape) printf 'esc\\nfixture:help\\n' ;;",
			"  no-match) exit 1 ;;",
			"  interrupt) exit 130 ;;",
			"  error) printf 'Picker failed' >&2; exit 2 ;;",
			"  empty) exit 0 ;;",
			"  *) printf 'Unknown picker response' >&2; exit 2 ;;",
			"esac",
			"",
		].join("\n");

		writeFileSync(pickerPath, pickerScript, { mode: 0o755 });

		// Give the first launch its own time limit outside the timed tests.
		const timeout = 3_000;

		const result = spawnSync(pickerPath, ["--expect=esc"], {
			encoding: "utf8",
			env: { PATH: pickerDirectory, CLI_STYLE_TEST_PICKER_RESPONSE: "empty" },
			killSignal: "SIGKILL",
			timeout,
		});

		if (result.error) {
			throw new Error(
				`Could not launch the gallery picker stand-in during setup (limit ${timeout} ms): ${result.error.message}`,
			);
		}

		if (result.status !== 0) {
			throw new Error(
				`The gallery picker stand-in failed during setup (${result.signal ?? `exit ${result.status}`}). ${result.stderr}`,
			);
		}
	});

	afterAll(() => {
		if (pickerDirectory) {
			rmSync(pickerDirectory, { force: true, recursive: true });
		}
	});

	test("Shows the chosen example on Enter", () => {
		// Compare with the same example requested directly.
		const { stdout } = runCli(["gallery", "--plain", "--fixture", "help"]);
		const result = runGalleryPicker("select");

		expect(result).toEqual({ exitCode: 0, stderr: "", stdout });
		expect(result.stdout).toContain("Usage");
	});

	test.each([
		{ action: "Escape", pickerResponse: "escape" },
		{ action: "Enter without a match", pickerResponse: "no-match" },
	])("Shows only cancellation on $action", ({ pickerResponse }) => {
		const result = runGalleryPicker(pickerResponse);

		expect(result).toEqual({
			exitCode: 0,
			stderr: "",
			stdout: "\nGallery picker\n\n- Cancelled\n",
		});
	});

	test("Exits silently with code 130 on Ctrl+C", () => {
		const result = runGalleryPicker("interrupt");

		expect(result).toEqual({ exitCode: 130, stderr: "", stdout: "" });
	});

	test.each([
		{
			reason: "fzf reports an error",
			pickerResponse: "error",
			stderr: "Picker failed",
		},
		{ reason: "fzf is missing", pickerResponse: undefined, stderr: "" },
		{ reason: "fzf exits successfully without a choice", pickerResponse: "empty", stderr: "" },
	])("Shows the whole gallery when $reason", ({ pickerResponse, stderr }) => {
		const { stdout } = runCli(["gallery", "--plain"]);
		const result = runGalleryPicker(pickerResponse);

		expect(result).toEqual({ exitCode: 0, stderr, stdout });
		expect(result.stdout).toContain("CLI style gallery");
	});

	test.each([
		{ stream: "standard input", terminalInput: false, terminalError: true },
		{ stream: "standard error", terminalInput: true, terminalError: false },
	])("Skips the picker when $stream is redirected", ({ terminalError, terminalInput }) => {
		const { stdout } = runCli(["gallery", "--plain"]);
		// If the CLI opens the picker, the stand-in interrupts the command.
		const result = runGalleryPicker("interrupt", { terminalError, terminalInput });

		expect(result).toEqual({ exitCode: 0, stderr: "", stdout });
		expect(result.stdout).toContain("CLI style gallery");
	});

	/**
	 * Run the gallery with the shared stand-in or with no fzf on the search path.
	 *
	 * @param  {string}  [pickerResponse]
	 *     The response the stand-in should produce. Omit to use the empty search directory.
	 * @param  {{terminalError?: boolean, terminalInput?: boolean}}  [options]
	 *     Which streams to connect to the terminal.
	 * @returns  {{exitCode: number|null, stderr: string, stdout: string}}
	 *     The gallery command's exit code and both output streams.
	 */
	function runGalleryPicker(pickerResponse, { terminalError = true, terminalInput = true } = {}) {
		// Plain output makes terminal and redirected results directly comparable.
		const args = ["gallery", "--plain", "--interactive"];

		return runCliWithTerminalInput(args, {
			commandPath: pickerResponse === undefined ? join(pickerDirectory, "empty") : pickerDirectory,
			env: { ...terminalEnv, CLI_STYLE_TEST_PICKER_RESPONSE: pickerResponse },
			terminalError,
			terminalInput,
		});
	}
});

test("Keeps a throwing renderer's message and stack frames without colour", () => {
	const result = runCli(["render", "chip"], {
		env: forcedColourEnv,
		input: '{"label":4}',
	});

	expect(result).toEqual({ exitCode: 1, stderr: expect.stringContaining("TypeError"), stdout: "" });
	expect(result.stderr).toContain("value.replace is not a function");
	expect(result.stderr).toMatch(/\bat [^\r\n]*chip\.js:\d+:\d+/u);
	expect(result.stderr).not.toContain("\u001b");
});

test("Keeps forced colour in successful render output", () => {
	const result = runCli(["render", "chip"], {
		env: forcedColourEnv,
		input: '{"label":"Ready"}',
	});

	expect(result).toEqual({
		exitCode: 0,
		stderr: "",
		stdout: expect.stringContaining("\u001b["),
	});
	expect(result.stdout).toContain("Ready");
});

test("Reports broken command imports and unexpected failures while root help remains available", () => {
	// Replace a command module in isolation, so the real checkout stays runnable.
	const fixture = mkdtempSync(join(tmpdir(), "cli-style-command-line-"));

	// Match the exception's message and the frame for the module we broke.
	const loadFailure =
		/\bTest command module failed to load\r?\n[ \t]+at [^\r\n]*[/\\]src[/\\]cli[/\\]render-command\.js:\d+:\d+/mu;

	// Both the stack on stderr and any JSON on stdout must be plain under forced colour.
	const fixtureOptions = { env: forcedColourEnv, root: fixture };

	try {
		cpSync(join(projectRoot, "bin"), join(fixture, "bin"), { recursive: true });
		cpSync(join(projectRoot, "src"), join(fixture, "src"), { recursive: true });
		symlinkSync(join(projectRoot, "node_modules"), join(fixture, "node_modules"), "junction");
		writeFileSync(
			join(fixture, "src/cli/render-command.js"),
			'throw new Error("Test command module failed to load");\n',
		);

		expect(runCli(["--help"], { root: fixture })).toEqual({
			exitCode: 0,
			stderr: "",
			stdout: expect.stringContaining("% cli-style <command> [options]"),
		});

		const failedImport = runCli(["render", "status"], fixtureOptions);

		expect(failedImport).toEqual({
			exitCode: 1,
			stderr: expect.stringMatching(loadFailure),
			stdout: "",
		});
		expect(failedImport.stderr).not.toContain("\u001b");

		const result = runCli(["--json", "render", "status"], fixtureOptions);

		expect(result).toEqual({
			exitCode: 1,
			stderr: expect.stringMatching(loadFailure),
			stdout: expect.any(String),
		});
		expect(result.stderr).not.toContain("\u001b");
		expect(readJsonLine(result.stdout)).toEqual({
			ok: false,
			error: { code: "COMMAND_LOAD_FAILED", message: 'Could not load the "render" command.' },
		});

		// A second fixture loads successfully and throws only when the command runs.
		writeFileSync(
			join(fixture, "src/cli/render-command.js"),
			[
				"export const renderCommandHelp = {};",
				"export function parseRenderRequest() { return { renderer: 'status' }; }",
				"export function requirePipedInput() {}",
				'export function renderJsonInput() { throw new Error("Test rendering failed"); }',
			].join("\n"),
		);

		// The error and its stack both belong on standard error in every output mode.
		const runtimeFailure =
			/\bTest rendering failed\r?\n[ \t]+at [^\r\n]*render-command\.js:\d+:\d+/mu;

		expect(runCli(["render", "status"], fixtureOptions)).toEqual({
			exitCode: 1,
			stderr: expect.stringMatching(runtimeFailure),
			stdout: "",
		});

		const failedRender = runCli(["render", "status", "--profile=json"], fixtureOptions);

		expect(failedRender).toEqual({
			exitCode: 1,
			stderr: expect.stringMatching(runtimeFailure),
			stdout: expect.any(String),
		});
		expect(failedRender.stderr).not.toContain("\u001b");
		expect(readJsonLine(failedRender.stdout)).toEqual({
			ok: false,
			error: { code: "COMMAND_FAILED", message: 'Could not run the "render" command.' },
		});
	} finally {
		rmSync(fixture, { recursive: true, force: true });
	}
});

/**
 * Run the real entry point with redirected output and optional piped input.
 *
 * @param  {string[]}  args
 *     Arguments to pass after the binary.
 * @param  {{env?: NodeJS.ProcessEnv, input?: string, root?: string}}  [options]
 *     The environment, input text and package directory to use.
 * @returns  {{exitCode: number|null, stderr: string, stdout: string}}
 *     The process exit code and both output streams. A signal leaves the exit code null.
 */
function runCli(args, { env = terminalEnv, input = "", root = projectRoot } = {}) {
	// A hung process fails the test instead of waiting for terminal input.
	const result = spawnSync(nodePath, [join(root, "bin/cli-style.js"), ...args], {
		cwd: root,
		encoding: "utf8",
		env,
		input,
		killSignal: "SIGKILL",
		timeout: 2_000,
	});

	expect(result.error).toBeUndefined();

	return { exitCode: result.status, stderr: result.stderr, stdout: result.stdout };
}

/**
 * Give the CLI a terminal while capturing both output streams separately.
 *
 * @param  {string[]}  args
 *     Arguments to pass after the binary.
 * @param  {{commandPath?: string, env?: NodeJS.ProcessEnv, terminalError?: boolean, terminalInput?: boolean}}  [options]
 *     The CLI's search path, environment and which streams to connect to the terminal.
 * @returns  {{exitCode: number|null, stderr: string, stdout: string}}
 *     The exit code from the command and its redirected output.
 */
function runCliWithTerminalInput(
	args,
	{
		commandPath = terminalEnv.PATH,
		env = terminalEnv,
		terminalError = false,
		terminalInput = true,
	} = {},
) {
	// Capture stdout in a file so it does not mix with stderr on the pseudo-terminal.
	const directory = mkdtempSync(join(tmpdir(), "cli-style-terminal-input-"));
	const stdoutPath = join(directory, "stdout");
	const stderrPath = join(directory, "stderr");

	// A test can redirect either stream independently to check whether the CLI skips the picker.
	const inputRedirect = terminalInput ? "" : " < /dev/null";
	const errorRedirect = terminalError ? "" : ' 2> "$CLI_STYLE_TEST_STDERR"';

	// Set the search path inside the shell so script still runs from the test runner's path.
	const command = `export PATH="$CLI_STYLE_TEST_PATH"; exec "$@" > "$CLI_STYLE_TEST_STDOUT"${inputRedirect}${errorRedirect}`;
	const shellArgs = ["/bin/sh", "-c", command, "sh", nodePath, "bin/cli-style.js", ...args];

	try {
		const result = spawnSync("script", pseudoTerminalArgs(shellArgs), {
			cwd: projectRoot,
			encoding: "utf8",
			env: {
				...env,
				CLI_STYLE_TEST_PATH: commandPath,
				CLI_STYLE_TEST_STDERR: stderrPath,
				CLI_STYLE_TEST_STDOUT: stdoutPath,
			},
			killSignal: "SIGKILL",
			timeout: 2_000,
		});

		expect(result.error).toBeUndefined();
		expect(result.stderr).toBe("");

		// macOS script can add this end-of-input echo to the start of the terminal output.
		const scriptEofEcho = "^D\b\b";

		// Keep the CLI's standard error available regardless of how it was captured.
		let stderr = terminalError ? result.stdout : readFileSync(stderrPath, "utf8");

		if (terminalError && stderr.startsWith(scriptEofEcho)) {
			stderr = stderr.slice(scriptEofEcho.length);
		}

		return {
			exitCode: result.status,
			stderr,
			stdout: readFileSync(stdoutPath, "utf8"),
		};
	} finally {
		rmSync(directory, { force: true, recursive: true });
	}
}

/**
 * Run render chip with piped input and standard error attached to a terminal.
 *
 * @param  {string}  input
 *     The text to pipe to the renderer.
 * @param  {NodeJS.ProcessEnv}  env
 *     The settings that control whether the renderer and the terminal use colour.
 * @returns  {{exitCode: number|null, stderr: string, stdout: string}}
 *     The exit code, standard error shown on the terminal and redirected standard output.
 */
function runRenderWithTerminalError(input, env) {
	// Redirect stdout so only the CLI's standard error reaches the terminal.
	const directory = mkdtempSync(join(tmpdir(), "cli-style-terminal-error-"));
	// Keep standard output available for assertions.
	const stdoutPath = join(directory, "stdout");
	// Pass the input as a separate shell argument so the shell leaves it intact.
	const command = 'printf "%s" "$3" | "$1" bin/cli-style.js render chip > "$2"';
	// Pass the Node path, output path and input to the shell as positional arguments.
	const shellArgs = ["sh", "-c", command, "sh", nodePath, stdoutPath, input];

	try {
		// script reads the controlling end of the pseudo-terminal while the CLI runs.
		const result = spawnSync("script", pseudoTerminalArgs(shellArgs), {
			cwd: projectRoot,
			encoding: "utf8",
			env,
			killSignal: "SIGKILL",
			timeout: 2_000,
		});

		expect(result.error).toBeUndefined();
		expect(result.stderr).toBe("");

		return {
			exitCode: result.status,
			stderr: result.stdout,
			stdout: readFileSync(stdoutPath, "utf8"),
		};
	} finally {
		rmSync(directory, { force: true, recursive: true });
	}
}

/**
 * Run a command under script and preserve its exit code on macOS and Linux.
 *
 * @param  {string[]}  command
 *     The command and its arguments as separate shell words.
 * @returns  {string[]}
 *     The arguments for the platform's script command.
 */
function pseudoTerminalArgs(command) {
	if (process.platform === "darwin") {
		return ["-q", "/dev/null", ...command];
	}

	// Util-linux takes a shell command and needs -e to preserve its exit status.
	return [
		"-qe",
		"-c",
		command.map((word) => `'${word.replaceAll("'", "'\\''")}'`).join(" "),
		"/dev/null",
	];
}

/**
 * Check that a JSON response contains exactly one line before parsing it.
 *
 * @param  {string}  stdout
 *     The complete standard output from the command.
 * @returns  {unknown}
 *     The parsed JSON value for the test to assert against.
 */
function readJsonLine(stdout) {
	expect(stdout).toMatch(/^[^\r\n]+\n$/u);

	return JSON.parse(stdout);
}
