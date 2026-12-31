import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, test } from "bun:test";
import { createCliStyle, stripAnsi } from "../../src/index.js";

// Prefix emitted by the macOS `script` command before pseudo-terminal output.
const pseudoTerminalPrefix = `^D${String.fromCharCode(8)}${String.fromCharCode(8)}`;

// The longest each Python process may run before it is stopped, so a hung process fails its test
// instead of blocking the whole suite.
const pythonSpawnTimeout = 10_000;

// Adapters must receive plain diagnostics even when a caller forces colour.
const forcedColourEnv = {
	...process.env,
	CI: "0",
	FORCE_COLOR: "1",
	NO_COLOR: undefined,
	TERM: "xterm",
};

// The Swift package's source directory, relative to the repository root.
const swiftAdapterPath = "adapters/swift/Sources/CliStyle";

// The wrapper source also lists the renderers exercised by the fallback test.
const swiftWrappersPath = join(swiftAdapterPath, "Wrappers.swift");

// Every probe that builds the adapter needs these package sources.
const swiftAdapterSources = [
	join(swiftAdapterPath, "CliStyle.swift"),
	swiftWrappersPath,
	join(swiftAdapterPath, "PlainText.swift"),
	join(swiftAdapterPath, "PlainTextCharts.swift"),
	join(swiftAdapterPath, "PlainTextDiff.swift"),
	join(swiftAdapterPath, "PlainTextReports.swift"),
	join(swiftAdapterPath, "PlainTextValues.swift"),
];

// Shell commands pass the same sources as separate arguments.
const swiftAdapterShellSources = swiftAdapterSources.join(" ");

// Both adapters render the same command help, including an option with a default.
const helpContent = {
	title: "project-tool",
	tagline: "Inspect project files and report the checks that need attention.",
	usage: ["project-tool check <path> [options]"],
	sections: [
		{
			heading: "commands",
			rows: [{ term: "check <path>", description: "Inspect a project path." }],
		},
		{
			heading: "options",
			rows: [
				{
					term: "--format <name>",
					description: "Choose the report format.",
					annotation: "(default: text)",
				},
			],
		},
	],
	examples: ["project-tool check src/"],
	hint: "Run project-tool check --help for more options.",
};

/**
 * Run a Python fallback fixture with a missing command and forced colour.
 *
 * @param  {string[]}  source
 *     Python lines that print one JSON result.
 * @returns  {*}
 *     The decoded fixture output.
 */
function runPythonFallback(source) {
	// The missing command path is absolute so it bypasses PATH lookup.
	const script = [
		"import json",
		"from adapters.python import cli_style",
		"missing = {'binary': '/missing/cli-style'}",
		...source,
	].join("\n");

	// Capture stderr separately so unexpected diagnostics fail the fixture.
	const result = spawnSync("python3", ["-c", script], {
		encoding: "utf8",
		env: forcedColourEnv,
		timeout: pythonSpawnTimeout,
	});

	expect(result.error).toBeUndefined();
	expect(result.stderr).toBe("");
	expect(result.status).toBe(0);

	return JSON.parse(result.stdout);
}

/**
 * Run a Python status render with optional terminal and environment inputs.
 *
 * @param  {object}  options
 *     Test inputs for the adapter process.
 * @returns  {object}
 *     Spawned process result.
 */
function runPythonStatus(options = {}) {
	const environment = {
		...process.env,
		TERM: "xterm-256color",
	};

	delete environment.FORCE_COLOR;
	delete environment.NO_COLOR;
	Object.assign(environment, options.environment ?? {});

	const ttySetup = options.isTty
		? [
				"class TtyStdout:",
				"    def __init__(self, stream):",
				"        self.stream = stream",
				"    def isatty(self):",
				"        return True",
				"    def write(self, value):",
				"        return self.stream.write(value)",
				"    def flush(self):",
				"        return self.stream.flush()",
				"sys.stdout = TtyStdout(sys.stdout)",
			]
		: [];

	const renderArguments = ["binary='./bin/cli-style.js'", options.renderOptions]
		.filter(Boolean)
		.join(", ");

	const script = [
		"import sys",
		"from adapters.python.cli_style import render",
		...ttySetup,
		`output = render('status', {'type': 'success', 'label': 'Build passed', 'detail': '184 tests'}, ${renderArguments})`,
		"print(output)",
	].join("\n");

	return spawnSync("python3", ["-c", script], {
		encoding: "utf8",
		env: environment,
		timeout: pythonSpawnTimeout,
	});
}

/**
 * Remove terminal-driver control bytes from output captured by `script`.
 *
 * @param  {string}  value
 *     Captured pseudo-terminal output.
 * @returns  {string}
 *     Output without terminal-driver framing.
 */
function normalisePseudoTerminalOutput(value) {
	const output = value.startsWith(pseudoTerminalPrefix)
		? value.slice(pseudoTerminalPrefix.length)
		: value;

	return output.replaceAll("\r", "");
}

/**
 * Assert that a Swift adapter subprocess succeeded with useful failure details.
 *
 * @param  {object}  result
 *     Spawned process result.
 * @param  {string}  description
 *     Command description for failure output.
 * @returns  {void}
 *     Nothing when the command succeeded; throws with the exit code and stderr when it failed, so
 *     a failing Swift run can be diagnosed from the test log alone.
 */
function expectSwiftCommandSuccess(result, description) {
	if (result.status !== 0) {
		const stderr = result.stderr.trim() || "(no stderr output)";

		throw new Error(`${description} failed with exit code ${result.status}: ${stderr}`);
	}
}

describe("Adapter smoke tests", () => {
	test("Bash adapter renders through cli-style render", () => {
		const result = spawnSync(
			"bash",
			[
				"-c",
				[
					"source adapters/bash/cli-style.sh",
					"CLI_STYLE_BIN=\"$PWD/bin/cli-style.js\" cli_style_render status --plain <<'JSON'",
					'{"type":"success","label":"Build passed","detail":"184 tests"}',
					"JSON",
				].join("\n"),
			],
			{
				encoding: "utf8",
			},
		);

		expect(result.status).toBe(0);
		expect(result.stdout.trim()).toBe("OK Build passed 184 tests");
		expect(result.stderr).toBe("");
	});

	test("Bash adapter passes through the plain diagnostic and exit code for invalid JSON", () => {
		const result = spawnSync(
			"bash",
			[
				"-c",
				'source adapters/bash/cli-style.sh && CLI_STYLE_BIN="$PWD/bin/cli-style.js" cli_style_render status',
			],
			{
				encoding: "utf8",
				env: forcedColourEnv,
				input: "nope",
				killSignal: "SIGKILL",
				timeout: 2_000,
			},
		);

		expect(result.error).toBeUndefined();
		expect(result.status).toBe(65);
		expect(result.stdout).toBe("");
		expect(result.stderr).toContain("Render input must be valid JSON.");
		expect(result.stderr).toContain("cli-style describe status");
		expect(result.stderr).not.toContain("\u001b");
	});

	test("Bash adapter can be sourced from cli-style adapter-path", () => {
		const result = spawnSync(
			"bash",
			[
				"-c",
				[
					'source "$(bin/cli-style.js adapter-path bash)"',
					"CLI_STYLE_BIN=\"$PWD/bin/cli-style.js\" cli_style_render status --plain <<'JSON'",
					'{"type":"success","label":"Build passed","detail":"184 tests"}',
					"JSON",
				].join("\n"),
			],
			{
				encoding: "utf8",
			},
		);

		expect(result.status).toBe(0);
		expect(result.stdout.trim()).toBe("OK Build passed 184 tests");
		expect(result.stderr).toBe("");
	});

	test("Bash adapter convenience functions escape dynamic strings", () => {
		const result = spawnSync(
			"bash",
			[
				"-c",
				[
					"source adapters/bash/cli-style.sh",
					"label='Saved \"config\"'",
					"value='C:\\repo\\setup.json'",
					"message='Run \"dry-run\" before C:\\repo\\setup.json'",
					'CLI_STYLE_BIN="$PWD/bin/cli-style.js" cli_style_status success "$label" "$value" --plain',
					'CLI_STYLE_BIN="$PWD/bin/cli-style.js" cli_style_row "Config" "$value" --plain',
					'CLI_STYLE_BIN="$PWD/bin/cli-style.js" cli_style_row "Bundle" "over budget" failed --plain',
					'command="$(CLI_STYLE_BIN="$PWD/bin/cli-style.js" cli_style_span "npm run docs:readme" info --plain)"',
					'CLI_STYLE_BIN="$PWD/bin/cli-style.js" cli_style_hint "Run $command before release" --plain',
					'CLI_STYLE_BIN="$PWD/bin/cli-style.js" cli_style_hint "$message" --plain',
					'CLI_STYLE_BIN="$PWD/bin/cli-style.js" cli_style_divider "$label" --plain',
					'CLI_STYLE_BIN="$PWD/bin/cli-style.js" cli_style_row "Config" "$value" --label-width 10 --separator " => " --plain',
					'unset NO_COLOR; FORCE_COLOR=1 CLI_STYLE_BIN="$PWD/bin/cli-style.js" cli_style_span "Weighted" info --weight dim',
					'unset NO_COLOR; FORCE_COLOR=1 CLI_STYLE_BIN="$PWD/bin/cli-style.js" cli_style_row "Source" "value"',
					'CLI_STYLE_BIN="$PWD/bin/cli-style.js" cli_style_divider "Saved" --divider-width 8 --plain',
				].join("\n"),
			],
			{
				encoding: "utf8",
				env: {
					...process.env,
					TERM: "xterm-256color",
				},
			},
		);

		const lines = result.stdout.trim().split("\n");

		expect(result.status).toBe(0);
		expect(lines[0]).toBe('OK Saved "config" C:\\repo\\setup.json');
		expect(lines[1]).toBe("Config  C:\\repo\\setup.json");
		expect(lines[2]).toBe("x Bundle  over budget");
		expect(lines[3]).toBe("i Hint: Run npm run docs:readme before release");
		expect(lines[4]).toBe('i Hint: Run "dry-run" before C:\\repo\\setup.json');
		expect(lines[5].startsWith('Saved "config" ')).toBe(true);
		expect(lines[6]).toBe("Config     => C:\\repo\\setup.json");
		expect(lines[7]).toContain("\u001b[2m");
		expect(stripAnsi(lines[7])).toBe("Weighted");
		expect(lines[8]).toBe("\u001b[2mSource\u001b[0m  value");
		expect(lines[9]).toBe("Saved --");
		expect(result.stderr).toBe("");
	});

	test("Bash adapter pattern convenience functions escape dynamic strings", () => {
		const result = spawnSync(
			"bash",
			[
				"-c",
				[
					"source adapters/bash/cli-style.sh",
					"command='bun run \"test:unit\"'",
					"detail='See C:\\repo\\logs\\unit.txt'",
					'CLI_STYLE_BIN="$PWD/bin/cli-style.js" cli_style_command_result success "Unit tests passed" "$command" 0 "1.2s" "$detail" --plain',
					'CLI_STYLE_BIN="$PWD/bin/cli-style.js" cli_style_audit_finding warning "Button label is vague" "src/App.vue:42" "Use a specific action label" "Found \\"Continue\\"" "WCAG 2.4.6" --plain',
					'CLI_STYLE_BIN="$PWD/bin/cli-style.js" cli_style_task_summary partial "Adopt cli-style" "Bash wrappers added" "Updated adapter" "Update downstream scripts" --plain',
					'CLI_STYLE_BIN="$PWD/bin/cli-style.js" cli_style_confirmation_result confirmed "Publish release" "v0.6.0" "Tag push starts npm publish" --plain',
					'CLI_STYLE_BIN="$PWD/bin/cli-style.js" cli_style_next_step_block "Update helpers scripts" "Wrappers are now available" "scripts/setup.sh --check" "Keep literal JSON for aggregate reports" --plain',
				].join("\n"),
			],
			{
				encoding: "utf8",
			},
		);

		const output = result.stdout;

		expect(result.status).toBe(0);
		expect(output).toContain("Command result");
		expect(output).toContain('Command    bun run "test:unit"');
		expect(output).toContain("See C:\\repo\\logs\\unit.txt");
		expect(output).toContain("Audit finding");
		expect(output).toContain('Found "Continue"');
		expect(output).toContain("Task summary");
		expect(output).toContain("* Updated adapter");
		expect(output).toContain("Confirmation result");
		expect(output).toContain("Tag push starts npm publish");
		expect(output).toContain("Next step");
		expect(output).toContain("$ scripts/setup.sh --check");
		expect(result.stderr).toBe("");
	});

	test("Bash adapter fails clearly when cli-style is unavailable", () => {
		const result = spawnSync(
			"bash",
			[
				"-c",
				[
					"source adapters/bash/cli-style.sh",
					"CLI_STYLE_BIN=\"/missing/cli-style\" cli_style_render status <<'JSON'",
					"{}",
					"JSON",
				].join("\n"),
			],
			{
				encoding: "utf8",
			},
		);

		expect(result.status).toBe(127);
		expect(result.stderr).toContain("cli-style binary not found: /missing/cli-style");
	});

	test("Python adapter renders through cli-style render", () => {
		const result = spawnSync(
			"python3",
			[
				"-c",
				[
					"from adapters.python.cli_style import render",
					"output = render('status', {'type': 'success', 'label': 'Build passed', 'detail': '184 tests'}, binary='./bin/cli-style.js', plain=True)",
					"print(output)",
				].join("\n"),
			],
			{
				encoding: "utf8",
				timeout: pythonSpawnTimeout,
			},
		);

		expect(result.status).toBe(0);
		expect(result.stdout.trim()).toBe("OK Build passed 184 tests");
		expect(result.stderr).toBe("");
	}, 30000);

	// Python requires a dict but json.dumps writes NaN as a token that JSON does not allow.
	test.each([
		{ label: "float('nan')", message: /Render input must be valid JSON\./u },
		{ label: "4", message: /\bTypeError:[\s\S]*\bat [^\r\n]*chip\.js:\d+:\d+/u },
	])("Python adapter reports a plain diagnostic for chip label $label", ({ label, message }) => {
		const result = spawnSync(
			"python3",
			[
				"-c",
				[
					'"""Expose the CLI diagnostic as reported by the Python render API."""',
					"import sys",
					"from adapters.python.cli_style import CliStyleRenderError, render",
					"try:",
					`    render('chip', {'label': ${label}}, binary='./bin/cli-style.js')`,
					"except CliStyleRenderError as error:",
					"    sys.exit(str(error))",
				].join("\n"),
			],
			{
				encoding: "utf8",
				env: forcedColourEnv,
				killSignal: "SIGKILL",
				timeout: pythonSpawnTimeout,
			},
		);

		expect(result.error).toBeUndefined();
		expect(result.status).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toMatch(message);
		expect(result.stderr).not.toContain("\u001b");
	});

	test("Python package re-exports generated renderer wrappers", () => {
		const result = spawnSync(
			"python3",
			[
				"-c",
				[
					"from adapters.python.cli_style import chip, compact_data_table",
					"kwargs = {'binary': './bin/cli-style.js', 'plain': True}",
					"print(chip('Build', **kwargs))",
					"print(compact_data_table([{'key': 'name', 'label': 'Name'}], [{'name': 'Build'}], **kwargs))",
				].join("\n"),
			],
			{
				encoding: "utf8",
				timeout: pythonSpawnTimeout,
			},
		);

		expect(result.status).toBe(0);
		expect(result.stdout).toContain("[Build]");
		expect(result.stdout).toContain("Data");
		expect(result.stderr).toBe("");
	}, 30000);

	test("Python help matches JavaScript help at wide and narrow widths with and without colour", () => {
		for (const width of [80, 32]) {
			for (const colour of [true, false]) {
				// Control the child terminal settings so the comparison is independent of the test runner.
				const env = { ...process.env, CI: "0", FORCE_COLOR: colour ? "1" : "0", TERM: "xterm" };

				delete env.NO_COLOR;

				// Match the adapter's theme and width when producing the JavaScript screen.
				const ui = createCliStyle({ argv: ["--dark"], env, width });

				// Write the adapter's return value directly so the comparison includes both blank lines.
				const result = spawnSync(
					"python3",
					[
						"-c",
						[
							"import json",
							"import sys",
							"from adapters.python.cli_style import help",
							`sys.stdout.write(help(**json.load(sys.stdin), binary='./bin/cli-style.js', width=${width}, extra_args=['--dark']))`,
						].join("\n"),
					],
					{
						encoding: "utf8",
						env,
						input: JSON.stringify(helpContent),
						timeout: pythonSpawnTimeout,
					},
				);

				expect(result.status).toBe(0);
				expect(result.stderr).toBe("");
				expect(result.stdout).toBe(ui.help(helpContent));
				expect(result.stdout !== stripAnsi(result.stdout)).toBe(colour);
			}
		}
	}, 45000);

	test("Python adapter preserves colour for a TTY caller", () => {
		const result = runPythonStatus({
			isTty: true,
		});

		expect(result.status).toBe(0);
		expect(result.stdout).toContain("\u001b[");
		expect(stripAnsi(result.stdout).trim()).toContain("Build passed 184 tests");
		expect(result.stderr).toBe("");
	}, 30000);

	test("Python adapter keeps explicit colour controls authoritative", () => {
		const cases = [
			{
				environment: {
					FORCE_COLOR: "1",
					NO_COLOR: "1",
				},
				isTty: true,
			},
			{
				environment: {
					FORCE_COLOR: "1",
				},
				isTty: true,
				renderOptions: "plain=True",
			},
			{
				environment: {
					FORCE_COLOR: "1",
				},
				isTty: true,
				renderOptions: "no_colour=True",
			},
			{
				environment: {
					FORCE_COLOR: "1",
				},
				isTty: true,
				renderOptions: "extra_args=['--no-color']",
			},
			{
				environment: {
					FORCE_COLOR: "1",
					TERM: "dumb",
				},
				isTty: true,
			},
		];

		for (const testCase of cases) {
			const result = runPythonStatus(testCase);

			expect(result.status).toBe(0);
			expect(result.stdout).not.toContain("\u001b[");
			expect(stripAnsi(result.stdout).trim()).toContain("Build passed 184 tests");
			expect(result.stderr).toBe("");
		}
	}, 30000);

	test("Python adapter keeps non-TTY output plain unless explicitly forced", () => {
		const plainResult = runPythonStatus();

		const forcedResult = runPythonStatus({
			environment: {
				FORCE_COLOR: "1",
			},
		});

		expect(plainResult.status).toBe(0);
		expect(plainResult.stdout).not.toContain("\u001b[");
		expect(forcedResult.status).toBe(0);
		expect(forcedResult.stdout).toContain("\u001b[");
	}, 30000);

	test("Python package can be imported from cli-style adapter-path", () => {
		const result = spawnSync(
			"bash",
			[
				"-c",
				[
					"PYTHONPATH=\"$(bin/cli-style.js adapter-path python)\" exec python3 - <<'PY'",
					"from cli_style import render",
					"output = render('status', {'type': 'success', 'label': 'Build passed', 'detail': '184 tests'}, binary='./bin/cli-style.js', plain=True)",
					"print(output)",
					"PY",
				].join("\n"),
			],
			{
				encoding: "utf8",
				timeout: pythonSpawnTimeout,
			},
		);

		expect(result.status).toBe(0);
		expect(result.stdout.trim()).toBe("OK Build passed 184 tests");
		expect(result.stderr).toBe("");
	}, 30000);

	test("Python adapter-path returns the package directory", () => {
		const result = spawnSync("bun", ["./bin/cli-style.js", "adapter-path", "python"], {
			encoding: "utf8",
		});

		expect(result.status).toBe(0);
		expect(result.stdout.trim()).toContain("adapters/python");
		expect(result.stdout.trim()).not.toContain("cli_style.py");
		expect(result.stderr).toBe("");
	}, 30000);

	test("Python adapter convenience functions handle dynamic strings", () => {
		const environment = {
			...process.env,
			FORCE_COLOR: "1",
			TERM: "xterm-256color",
		};

		delete environment.NO_COLOR;

		const result = spawnSync(
			"python3",
			[
				"-c",
				[
					"from adapters.python.cli_style import status, row, span, hint, divider",
					"kwargs = {'binary': './bin/cli-style.js', 'plain': True}",
					"print(status('success', 'Saved \"config\"', 'C:\\\\repo\\\\setup.json', **kwargs))",
					"print(row('Config', 'C:\\\\repo\\\\setup.json', **kwargs))",
					"print(row('Bundle', 'over budget', 'failed', **kwargs))",
					"command = span('npm run docs:readme', 'info', **kwargs)",
					"print(hint('Run ' + command + ' before release', **kwargs))",
					"print(divider('Saved \"config\"', **kwargs))",
					"print(row('Config', 'C:\\\\repo\\\\setup.json', label_width=10, separator=' => ', **kwargs))",
					"print(span('Weighted', 'info', 'dim', binary='./bin/cli-style.js'))",
					"print(row('Source', 'value', binary='./bin/cli-style.js'))",
					"print(divider('Saved', divider_width=8, **kwargs))",
				].join("\n"),
			],
			{
				encoding: "utf8",
				env: environment,
				timeout: pythonSpawnTimeout,
			},
		);

		const lines = result.stdout.trim().split("\n");

		expect(result.status).toBe(0);
		expect(lines[0]).toBe('OK Saved "config" C:\\repo\\setup.json');
		expect(lines[1]).toBe("Config  C:\\repo\\setup.json");
		expect(lines[2]).toBe("x Bundle  over budget");
		expect(lines[3]).toBe("i Hint: Run npm run docs:readme before release");
		expect(lines[4].startsWith('Saved "config" ')).toBe(true);
		expect(lines[5]).toBe("Config     => C:\\repo\\setup.json");
		expect(lines[6]).toContain("\u001b[2m");
		expect(stripAnsi(lines[6])).toBe("Weighted");
		expect(lines[7]).toBe("\u001b[2mSource\u001b[0m  value");
		expect(lines[8]).toBe("Saved --");
		expect(result.stderr).toBe("");
	}, 30000);

	test("Python adapter table and row group functions render data", () => {
		const result = spawnSync(
			"python3",
			[
				"-c",
				[
					"from adapters.python.cli_style import row_group, table",
					"kwargs = {'binary': './bin/cli-style.js', 'plain': True}",
					"print(table([{'key': 'name', 'label': 'Name'}], [{'name': 'Build'}], unicode=False, width=80, **kwargs))",
					"print(row_group([{'label': 'Name', 'value': 'cli-style'}, {'label': 'Version', 'value': '0.12.1'}], label_width=10, **kwargs))",
				].join("\n"),
			],
			{
				encoding: "utf8",
				timeout: pythonSpawnTimeout,
			},
		);

		expect(result.status).toBe(0);
		expect(result.stdout.trim()).toBe(
			["Name", "-----", "Build", "Name        cli-style", "Version     0.12.1"].join("\n"),
		);
		expect(result.stderr).toBe("");
	}, 30000);

	test("Python rows keep long values on one line and accept per-row Python options", () => {
		const environment = {
			...process.env,
			FORCE_COLOR: "1",
			TERM: "xterm-256color",
		};

		delete environment.NO_COLOR;

		const result = spawnSync(
			"python3",
			[
				"-c",
				[
					"from adapters.python.cli_style import row, row_group",
					"kwargs = {'binary': './bin/cli-style.js'}",
					"print(row('Single', 'a long value that stays together', wrap=False, wrap_width=8, **kwargs))",
					"print(row_group([{'label': 'Group', 'value': 'another long value that stays together'}], wrap=False, wrap_width=8, label_colour='info', separator=' => ', **kwargs))",
					"print(row_group([{'label': 'Python', 'value': 'a third long value that stays together', 'wrap': False, 'label_colour': 'muted'}, {'label': 'JavaScript', 'value': 'short', 'labelColour': 'muted'}], wrap=True, wrap_width=8, label_colour='info', **kwargs))",
				].join("\n"),
			],
			{
				encoding: "utf8",
				env: environment,
				timeout: pythonSpawnTimeout,
			},
		);

		expect(result.status).toBe(0);
		expect(stripAnsi(result.stdout.trim())).toBe(
			[
				"Single  a long value that stays together",
				"Group => another long value that stays together",
				"Python      a third long value that stays together",
				"JavaScript  short",
			].join("\n"),
		);
		expect(result.stdout.trim().split("\n")).toEqual([
			"\u001b[2mSingle\u001b[0m  a long value that stays together",
			"\u001b[38;5;117mGroup\u001b[0m => another long value that stays together",
			"\u001b[2mPython    \u001b[0m  a third long value that stays together",
			"\u001b[2mJavaScript\u001b[0m  short",
		]);
		expect(result.stderr).toBe("");
	}, 30000);

	test("Python adapter bullet list function renders flat and nested items", () => {
		const result = spawnSync(
			"python3",
			[
				"-c",
				[
					"from adapters.python.cli_style import bullet_list",
					"kwargs = {'binary': './bin/cli-style.js', 'plain': True}",
					"print(bullet_list(['Install dependencies'], **kwargs))",
					"print(bullet_list([{'text': 'Run checks', 'items': ['Review failures']}], **kwargs))",
				].join("\n"),
			],
			{
				encoding: "utf8",
				timeout: pythonSpawnTimeout,
			},
		);

		expect(result.status).toBe(0);
		expect(result.stdout.trim()).toBe(
			["* Install dependencies", "* Run checks", "  * Review failures"].join("\n"),
		);
		expect(result.stderr).toBe("");
	}, 30000);

	test("Python adapter pattern convenience functions handle dynamic strings", () => {
		const result = spawnSync(
			"python3",
			[
				"-c",
				[
					"from adapters.python.cli_style import command_result, audit_finding, task_summary, confirmation_result, next_step_block",
					"kwargs = {'binary': './bin/cli-style.js', 'plain': True}",
					"print(command_result('success', 'Unit tests passed', command='bun run \"test:unit\"', exit_code=0, duration='1.2s', detail='See C:\\\\repo\\\\logs\\\\unit.txt', **kwargs))",
					"print(audit_finding('warning', 'Button label is vague', 'src/App.vue:42', 'Use a specific action label', 'Found \"Continue\"', reference='WCAG 2.4.6', **kwargs))",
					"print(task_summary('partial', 'Adopt cli-style', 'Bash wrappers added', 'Updated adapter', 'Update downstream scripts', **kwargs))",
					"print(confirmation_result('confirmed', 'Publish release', 'v0.6.0', 'Tag push starts npm publish', **kwargs))",
					"print(next_step_block('Update helpers scripts', 'Wrappers are now available', 'scripts/setup.sh --check', 'Keep literal JSON for aggregate reports', **kwargs))",
				].join("\n"),
			],
			{
				encoding: "utf8",
				timeout: pythonSpawnTimeout,
			},
		);

		const output = result.stdout;

		expect(result.status).toBe(0);
		expect(output).toContain("Command result");
		expect(output).toContain('Command    bun run "test:unit"');
		expect(output).toContain("See C:\\repo\\logs\\unit.txt");
		expect(output).toContain("Audit finding");
		expect(output).toContain('Found "Continue"');
		expect(output).toContain("Task summary");
		expect(output).toContain("* Updated adapter");
		expect(output).toContain("Confirmation result");
		expect(output).toContain("Tag push starts npm publish");
		expect(output).toContain("Next step");
		expect(output).toContain("$ scripts/setup.sh --check");
		expect(result.stderr).toBe("");
	}, 30000);

	test("Python adapter shows plain errors, help, hints and status when cli-style is missing", () => {
		const result = spawnSync(
			"python3",
			[
				"-c",
				[
					"from adapters.python.cli_style import CliStyleNotFoundError, error_block, help, hint, render, status",
					"missing_binary = '/missing/cli-style'",
					"print(error_block('Unknown command', ['No command named build.', 'Run project-tool --help.'], binary=missing_binary))",
					"print(render('error-block', {}, binary=missing_binary))",
					"print(render('error-block', {'title': 'Build failed', 'lines': ('Missing input.', 'Check the path.')}, binary=missing_binary))",
					"print(help(",
					"    title='project-tool',",
					"    tagline='Manage projects.',",
					"    usage=['project-tool <command>'],",
					"    sections=[",
					"        {'heading': 'commands', 'rows': [",
					"            {'term': 'list', 'description': 'List projects.'},",
					"            {'term': 'create', 'description': 'Create a project.\\nChoose a name.', 'annotation': '(interactive)'},",
					"            {'term': '運', 'description': 'Show routes.'},",
					"            {'term': 'info'},",
					"        ]},",
					"        {'heading': 'options', 'rows': []},",
					"    ],",
					"    examples=['project-tool list', 'project-tool create'],",
					"    hint='Run project-tool <command> --help for details.\\nStart with list.',",
					"    binary=missing_binary, width=20,",
					"))",
					"print(render('help', {'usage': 'project-tool', 'examples': 'project-tool list'}, binary=missing_binary))",
					"print(help(title='project-tool', tagline='', hint='', binary=missing_binary))",
					"print(hint('Try project-tool --help.\\nSee all commands.', binary=missing_binary))",
					"print(render('hint', {'message': 'Check the path.', 'icon': '>'}, binary=missing_binary))",
					"print(render('hint', {'message': 'Check the path.', 'icon': ''}, binary=missing_binary))",
					"print(render('hint', {'message': 'Check the path.\\nTry again.', 'icon': '運'}, binary=missing_binary))",
					"print(status('success', 'Build passed', '184 tests', binary=missing_binary))",
					"for kind in ['failed', 'info', 'partial', 'skipped', 'success', 'unchanged', 'unknown', 'warning', 'passed']:",
					"    print(render('status', {'type': kind}, binary=missing_binary))",
					"try:",
					"\trender('status', {}, binary=missing_binary, raise_on_missing=True)",
					"except CliStyleNotFoundError as error:",
					"\tprint(error)",
					"else:",
					"\traise SystemExit(1)",
					"try:",
					"\thelp(title='project-tool', binary=missing_binary, raise_on_missing=True)",
					"except CliStyleNotFoundError as error:",
					"\tprint(error)",
					"else:",
					"\traise SystemExit(1)",
				].join("\n"),
			],
			{
				encoding: "utf8",
				timeout: pythonSpawnTimeout,
			},
		);

		expect(result.status).toBe(0);

		expect(result.stdout.split("\n")).toEqual([
			"x Error: Unknown command",
			"No command named build.",
			"Run project-tool --help.",
			"x Error: Failed",
			"x Error: Build failed",
			"Missing input.",
			"Check the path.",
			"",
			"project-tool",
			"Manage projects.",
			"",
			"Usage",
			"  % project-tool <command>",
			"",
			"Commands",
			"  list    List projects.",
			"  create  Create a project.",
			"          Choose a name. (interactive)",
			"  運      Show routes.",
			"  info",
			"",
			"Examples",
			"  % project-tool list",
			"  % project-tool create",
			"",
			"  Run project-tool <command> --help for details.",
			"  Start with list.",
			"",
			"",
			"",
			"Usage",
			"  % project-tool",
			"",
			"Examples",
			"  % project-tool list",
			"",
			"",
			"project-tool",
			"",
			"i Hint: Try project-tool --help.",
			"        See all commands.",
			"> Hint: Check the path.",
			"Hint: Check the path.",
			"運 Hint: Check the path.",
			"         Try again.",
			"OK Build passed 184 tests",
			"x Failed",
			"> Info",
			"! Partial",
			"- Skipped",
			"OK Success",
			"- Unchanged",
			"? Unknown",
			"! Warning",
			"? Unknown",
			"cli-style binary not found: /missing/cli-style",
			"cli-style binary not found: /missing/cli-style",
			"",
		]);

		expect(result.stderr).toBe("");
	}, 30000);

	test("Python adapter lays out rows, tables, lists and short labels when cli-style is missing", () => {
		// Force the missing-command path through the public Python functions.
		const result = spawnSync(
			"python3",
			[
				"-c",
				[
					"from adapters.python import cli_style",
					"options = {'binary': '/missing/cli-style', 'width': 20}",
					"print(cli_style.row('Python', '3.12', **options))",
					"print(cli_style.row('Build', 'Ready', result='success', label_width=10, separator=': ', **options))",
					"print(cli_style.row('Check', 'one\\titem\\nnext', wrap=False, **options))",
					"print(cli_style.row_group([",
					"    {'label': '運', 'value': '3.12', 'result': 'success'},",
					"    {'label': 'JavaScript', 'value': 'Bun', 'separator': ': '},",
					"], label_width=12, separator=' | ', **options))",
					"print(cli_style.row_group([{'label': 'Python', 'value': '3.12'}, {'label': 'JavaScript', 'value': 'Bun'}], **options))",
					"columns = [",
					"    {'key': 'name', 'label': 'Name'},",
					"    {'key': 'state', 'label': 'State', 'maxWidth': 6, 'overflow': 'truncate'},",
					"    {'key': 'owners', 'label': 'Owners'},",
					"]",
					"rows = [",
					"    {'name': '運', 'state': 'awaiting approval', 'owners': ['a', 'b']},",
					"    {'name': 'worker', 'state': None, 'owners': 'ops\\ndev'},",
					"    {'name': 'api', 'owners': {'team': 'ops'}},",
					"]",
					"print(cli_style.table(columns, rows, **options))",
					"print(cli_style.compact_data_table(columns[:1], rows[:1], 'One service', **options))",
					"print(cli_style.bullet_list(['One', {'text': 'Two', 'items': [{'text': 'Nested', 'items': ['Deeper']}]}], **options))",
					"print(cli_style.panel(['First', 'Second'], title='Notes', **options))",
					"print(cli_style.quote_block(['Quoted text', 'Next line'], title='Source', **options))",
					"print(cli_style.labelled_line('Path', '/tmp/x\\n/tmp/y', icon='>', wrap=False, **options))",
					"print(cli_style.empty_state('No tasks', 'Try later.', **options))",
					"print(cli_style.confirmation_result('confirmed', 'Delete', 'branch', 'Removed.', **options))",
					"print(cli_style.chip('New', **options))",
					"print(cli_style.span('hello', **options))",
					"print(cli_style.render('divider', {'character': '=', 'dividerWidth': 12, 'label': 'Results'}, **options))",
					"print(cli_style.step('Install', **options))",
					"print(cli_style.step('Install', 'current', **options))",
					"print(cli_style.step('Install', 'complete', **options))",
					"print(cli_style.step('Install', 'unsupported', **options))",
				].join("\n"),
			],
			{
				encoding: "utf8",
				killSignal: "SIGKILL",
				timeout: pythonSpawnTimeout,
			},
		);

		expect(result.error).toBeUndefined();
		expect(result.status).toBe(0);
		expect(result.stderr).toBe("");

		expect(result.stdout.split("\n")).toEqual([
			"Python  3.12",
			"OK Build  : Ready",
			"Check  one item",
			"       next",
			"OK 運        | 3.12",
			"JavaScript  : Bun",
			"Python      3.12",
			"JavaScript  Bun",
			"Name    State              Owners",
			"------  -----------------  --------------",
			"運      awaiting approval  a,b",
			"worker                     ops",
			"                           dev",
			'api                        {"team":"ops"}',
			"Data",
			"One service",
			"",
			"Name",
			"----",
			"運",
			"* One",
			"* Two",
			"  * Nested",
			"    * Deeper",
			"Notes",
			"First",
			"Second",
			"Source",
			"| Quoted text",
			"| Next line",
			"> Path: /tmp/x",
			"        /tmp/y",
			"- No tasks Try later.",
			"Confirmation result",
			"",
			"OK Confirmed Delete - branch",
			"",
			"Detail",
			"Removed.",
			"[New]",
			"hello",
			"Results ====",
			"- Install",
			"... Install",
			"OK Install",
			"? Install",
			"",
		]);
	}, 30000);

	test("Python adapter strips terminal codes and aligns plain text when cli-style is missing", () => {
		// Include styled keys, nested values and both hyperlink terminators.
		const output = runPythonFallback([
			"red = '\\x1b[31m'",
			"reset = '\\x1b[0m'",
			"state = red + 'state' + reset",
			"columns = [{'key': 'tool', 'label': 'Tool'}, {'key': state, 'label': 'State'}]",
			"rows = [{'tool': 'Bun', 'state': red + 'ok' + reset}, {'tool': 'Node', state: red + 'bad' + reset}]",
			"link = '\\x1b]8;;https://example.com\\x07Guide\\x1b]8;;\\x1b\\\\'",
			"output = [",
			"    cli_style.table(columns, rows, **missing),",
			"    cli_style.row_group([{'label': red + 'Bun' + reset, 'value': 'ok'}, {'label': 'Node', 'value': 'bad'}], **missing),",
			"    cli_style.quote_block([red + 'Read the ' + reset + link], **missing),",
			"    cli_style.render('unlisted-renderer', {'details': ([{state: red + 'ok' + reset}],)}, **missing),",
			"]",
			"print(json.dumps(output))",
		]);

		expect(output).toEqual([
			"Tool  State\n----  -----\nBun   ok\nNode  bad",
			"Bun   ok\nNode  bad",
			"| Read the Guide",
			'details: {"state":"ok"}',
		]);
	}, 30000);

	test("Python adapter lays out reports, diffs, progress and charts when cli-style is missing", () => {
		// Include a numbered diff and half increments in both kinds of bar.
		const output = runPythonFallback([
			"output = [",
			"    cli_style.agent_transcript([{'role': 'user', 'name': 'Sam', 'content': 'Run checks'}, {'role': 'tool', 'content': ['Started', 'Finished']}], **missing),",
			"    cli_style.audit_finding('warning', 'Button label is vague', 'src/App.vue:42', 'Name the action', 'Found Continue', 'WCAG 2.4.6', **missing),",
			"    cli_style.command_result('success', 'Tests passed', 'bun test', 0, '1.2s', '184 tests', **missing),",
			"    cli_style.diagnostic_report(checks=[{'name': 'Bun', 'result': 'success', 'detail': 'Found'}], findings=[{'result': 'warning', 'message': 'Check labels'}], skipped_checks=[{'name': 'Browser', 'reason': 'Unavailable'}], next_actions=['Run the checks', 'Review the results'], **missing),",
			"    cli_style.next_step_block('Run checks', 'The build changed', 'bun test', 'Review logs', **missing),",
			"    cli_style.task_summary('partial', 'Adopt cli-style', 'Bash wrappers added', 'Updated adapter', 'Update scripts', **missing),",
			"    cli_style.diff_block([{'type': 'header', 'text': 'Changes'}, {'type': 'context', 'text': 'same', 'oldLineNumber': 9, 'newLineNumber': 9}, {'type': 'removed', 'text': 'old', 'oldLineNumber': 10}, {'type': 'added', 'text': 'new', 'newLineNumber': 10}], 'src/app.js', 'Update', **missing),",
			"    cli_style.diff_block([{'type': 'removed', 'text': 'old', 'oldLineNumber': 10}, {'type': 'added', 'text': 'new'}], 'src/app.js', **missing),",
			"    cli_style.progress_bar(8, 1, 4, **missing),",
			"    cli_style.step_progress(1, ['Read', '', 'Write', 'Review'], **missing),",
			"    cli_style.bar_chart([{'label': 'Wide', 'value': 8}, {'label': 'N', 'value': -1}, {'label': 'None', 'value': 0}], 4, **missing),",
			"    cli_style.sparkline([3, 9, 4], label='Builds', width=1, **missing),",
			"    cli_style.sparkline([1.5, 4.0], **missing),",
			"    cli_style.sparkline([], **missing),",
			"    cli_style.sparkline([1, True], **missing),",
			"]",
			"print(json.dumps(output))",
		]);

		expect(output).toEqual([
			[
				"Agent transcript",
				"",
				"[User: Sam] Run checks",
				"",
				"[Tool]",
				"  Started",
				"  Finished",
			].join("\n"),
			[
				"Audit finding",
				"",
				"! Warning Button label is vague",
				"",
				"Location  src/App.vue:42",
				"",
				"Evidence",
				"* Found Continue",
				"",
				"Recommendation",
				"Name the action",
				"",
				"References",
				"* WCAG 2.4.6",
			].join("\n"),
			[
				"Command result",
				"",
				"OK Success Tests passed",
				"",
				"Command    bun test",
				"Exit code  0",
				"Duration   1.2s",
				"",
				"Details",
				"* 184 tests",
			].join("\n"),
			[
				"Diagnostic report",
				"",
				"Checks",
				"OK Success Bun - Found",
				"",
				"Findings",
				"! Warning Check labels",
				"",
				"Skipped checks",
				"- Skipped Browser - Unavailable",
				"",
				"Next actions",
				"1. Run the checks",
				"2. Review the results",
			].join("\n"),
			[
				"Next step",
				"",
				"Next  Run checks",
				"",
				"Why",
				"The build changed",
				"",
				"Commands",
				"$ bun test",
				"",
				"Alternatives",
				"* Review logs",
			].join("\n"),
			[
				"Task summary",
				"",
				"! Partial Adopt cli-style - Bash wrappers added",
				"",
				"Completed",
				"* Updated adapter",
				"",
				"Remaining",
				"* Update scripts",
			].join("\n"),
			[
				"Update (+1 -1)",
				"",
				"Path: src/app.js",
				"",
				"      @@ Changes",
				" 9      same",
				"10    - old",
				"   10 + new",
			].join("\n"),
			["Path: src/app.js", "", "- old", "+ new"].join("\n"),
			"[#---] 13% (1/8)",
			["1/3 OK Read", "2/3 ... Write", "3/3 - Review"].join("\n"),
			["Wide  #### 8", "N     #    -1", "None       0"].join("\n"),
			"Builds: latest=4 min=3 max=9",
			"latest=4 min=1.5 max=4",
			"",
			"",
		]);
	}, 30000);

	test("Every exported Python renderer uses a plain layout when cli-style is missing", () => {
		// Derive the renderer names from the public package so an added export needs a fixture.
		const output = runPythonFallback([
			"from adapters.python.cli_style._plain_text import _LAYOUTS",
			"fixtures = {",
			"    'agent_transcript': ([{'role': 'user', 'content': 'Run checks'}],),",
			"    'audit_finding': ('warning', 'Check labels'),",
			"    'bar_chart': ([{'label': 'Builds', 'value': 4}],),",
			"    'bullet_list': ([{'text': 'Build'}],),",
			"    'chip': ('Ready',),",
			"    'command_result': ('success', 'Tests passed'),",
			"    'compact_data_table': ([{'key': 'tool', 'label': 'Tool'}], [{'tool': 'Bun'}]),",
			"    'confirmation_result': ('confirmed', 'Publish release'),",
			"    'diagnostic_report': (),",
			"    'diff_block': ([{'type': 'added', 'text': 'new'}],),",
			"    'divider': (),",
			"    'empty_state': (),",
			"    'error_block': ('Failed', ['Check logs']),",
			"    'help': ('project-tool',),",
			"    'hint': ('Check logs',),",
			"    'labelled_line': ('Build', 'Ready'),",
			"    'next_step_block': ('Run checks',),",
			"    'panel': (['Ready'],),",
			"    'progress_bar': (),",
			"    'quote_block': (['Ready'],),",
			"    'row': ('Tool', 'Bun'),",
			"    'row_group': ([{'label': 'Tool', 'value': 'Bun'}],),",
			"    'sparkline': ([3, 9, 4],),",
			"    'span': ('Ready',),",
			"    'status': ('warning',),",
			"    'step': ('Build',),",
			"    'step_progress': (0, ['Build']),",
			"    'table': ([{'key': 'tool', 'label': 'Tool'}], [{'tool': 'Bun'}]),",
			"    'task_summary': ('partial', 'Run checks'),",
			"}",
			"excluded = {'CliStyleError', 'CliStyleNotFoundError', 'CliStyleRenderError', 'render', 'resolve_binary'}",
			"renderers = set(cli_style.__all__) - excluded",
			"assert renderers == fixtures.keys(), sorted(renderers ^ fixtures.keys())",
			"output = {}",
			"for name in sorted(renderers):",
			"    assert name.replace('_', '-') in _LAYOUTS, name",
			"    output[name] = getattr(cli_style, name)(*fixtures[name], **missing)",
			"print(json.dumps(output))",
		]);

		// Python repr uses single quotes in these list and dictionary fixtures.
		const pythonCollection = /\[(?:'|\{)|\{'/u;

		for (const [renderer, rendered] of Object.entries(output)) {
			expect(typeof rendered, renderer).toBe("string");
			expect(rendered.trim(), renderer).not.toBe("");
			expect(rendered, renderer).not.toMatch(pythonCollection);
			expect(rendered, renderer).toBe(stripAnsi(rendered));
		}
	}, 30000);

	test("Python fallback shares markers, labels and report sections with cli-style --plain", () => {
		// Supply content for each report section so its heading appears in both outputs.
		const output = runPythonFallback([
			"command = {'binary': './bin/cli-style.js', 'plain': True}",
			"statuses = 'failed info partial skipped success unchanged unknown warning'.split()",
			"confirmations = 'cancelled confirmed declined failed unknown'.split()",
			"steps = 'complete current pending'.split()",
			"cases = [(cli_style.status, (state,)) for state in statuses]",
			"cases.extend((cli_style.confirmation_result, (state, '')) for state in confirmations)",
			"cases.extend((cli_style.step, ('Build', state)) for state in steps)",
			"cases.extend([",
			"    (cli_style.agent_transcript, ([",
			"        {'role': role, 'content': 'Run checks'}",
			"        for role in ('agent', 'system', 'tool', 'user', 'observer')",
			"    ],)),",
			"    (cli_style.audit_finding, ('warning', 'Button label is vague', 'src/App.vue:42', 'Name the action', 'Found Continue', 'WCAG 2.4.6')),",
			"    (cli_style.command_result, ('success', 'Tests passed', 'bun test', 0, '1.2s', '184 tests')),",
			"    (cli_style.compact_data_table, ([{'key': 'tool', 'label': 'Tool'}], [{'tool': 'Bun'}])),",
			"    (cli_style.diagnostic_report, (",
			"        None,",
			"        [{'name': 'Bun', 'result': 'success', 'detail': 'Found'}],",
			"        [{'result': 'warning', 'message': 'Check labels'}],",
			"        [{'name': 'Browser', 'reason': 'Unavailable'}],",
			"        ['Run the checks'],",
			"    )),",
			"    (cli_style.diff_block, ([",
			"        {'type': 'header', 'text': 'Changes'},",
			"        {'type': 'context', 'text': 'same'},",
			"        {'type': 'removed', 'text': 'old'},",
			"        {'type': 'added', 'text': 'new'},",
			"    ], 'src/app.js')),",
			"    (cli_style.empty_state, ()),",
			"    (cli_style.hint, ('Check logs',)),",
			"    (cli_style.next_step_block, ('Run checks', 'The build changed', 'bun test', 'Review logs')),",
			"    (cli_style.task_summary, ('partial', 'Adopt cli-style', 'Bash wrappers added', 'Updated adapter', 'Update scripts')),",
			"])",
			"print(json.dumps([[render.__name__, args, render(*args, **missing), render(*args, **command)] for render, args in cases]))",
		]);

		for (const [renderer, args, fallback, command] of output) {
			expect(fallback, `${renderer} ${JSON.stringify(args)}`).toBe(command);
		}
	}, 30000);

	test("Python render shows sorted readable fields for names without a plain layout", () => {
		// Use an unsupported renderer with both an array and a record.
		const output = runPythonFallback([
			"data = {'zeta': ['Read', 'Write'], 'middle': {'ready': True}, 'alpha': 'Build'}",
			"print(json.dumps(cli_style.render('unlisted-renderer', data, **missing)))",
		]);

		expect(output).toBe(["alpha: Build", 'middle: {"ready":true}', "zeta: Read,Write"].join("\n"));
	}, 30000);

	// An absent interpreter fails through either env or the operating system. A launcher can also exit 126.
	test.each([
		{
			failure: "missing interpreter via env",
			script: "#!/usr/bin/env no-such-interpreter-xyz\n",
			reason: "no-such-interpreter-xyz",
		},
		{
			failure: "missing direct interpreter",
			script: "#!/no-such-interpreter-xyz\n",
			reason: "No such file or directory",
		},
		{
			failure: "exit code 126",
			script: "#!/bin/sh\nprintf 'Interpreter is not executable.\\n' >&2\nexit 126\n",
			reason: "Interpreter is not executable.",
		},
	])(
		"Python adapter returns plain text or raises CliStyleNotFoundError ($failure)",
		({ script, reason }) => {
			// Exercise the public adapter with an executable fixture on an isolated search path.
			const result = spawnSync(
				"python3",
				[
					"-c",
					[
						'"""Check plain text and strict errors for a command that cannot start."""',
						"import os",
						"import sys",
						"from pathlib import Path",
						"from tempfile import TemporaryDirectory",
						"from adapters.python.cli_style import CliStyleNotFoundError, row, status",
						"with TemporaryDirectory() as directory:",
						"    # Use the default command name so PATH lookup finds the fixture.",
						"    binary = Path(directory) / 'cli-style'",
						"    binary.write_text(sys.argv[1], encoding='utf-8')",
						"    binary.chmod(0o700)",
						"    os.environ['PATH'] = directory",
						"    print(status('success', 'Build passed', '184 tests'))",
						"    print(row('Build', 'Ready'))",
						"    try:",
						"        status('success', 'Build passed', '184 tests', raise_on_missing=True)",
						"    except CliStyleNotFoundError as error:",
						"        print(error)",
					].join("\n"),
					script,
				],
				{
					encoding: "utf8",
					killSignal: "SIGKILL",
					timeout: pythonSpawnTimeout,
				},
			);

			expect(result.error).toBeUndefined();
			expect(result.status).toBe(0);
			expect(result.stderr).toBe("");
			expect(result.stdout).toStartWith(
				"OK Build passed 184 tests\nBuild  Ready\ncli-style could not start. ",
			);
			expect(result.stdout).toContain(reason);
		},
	);

	test("Swift adapter falls back when cli-style cannot start and reports rejected input", () => {
		// Each launcher is executable but either cannot start or rejects the input.
		const cases = [
			{
				failure: "missing interpreter via env",
				script: "#!/usr/bin/env no-such-interpreter-xyz\n",
				reason: "no-such-interpreter-xyz",
			},
			{
				failure: "missing direct interpreter",
				script: "#!/no-such-interpreter-xyz\n",
			},
			{
				failure: "exit code 126",
				script: "#!/bin/sh\nprintf 'Interpreter is not executable.\\n' >&2\nexit 126\n",
				reason: "Interpreter is not executable.",
				inputSizes: [0, 1_000_000],
			},
			{
				failure: "exit code 127",
				script: "#!/bin/sh\nexit 127\n",
				reason: "cli-style render failed with exit code 127",
			},
			{
				failure: "rejected input",
				script: "#!/bin/sh\nprintf 'Invalid renderer input.\\n' >&2\nexit 1\n",
				reason: "Invalid renderer input.",
				inputSizes: [0, 1_000_000],
				isRejected: true,
			},
		];

		// Compile once so each case can run in its own process without paying for another build.
		const temporaryDirectory = mkdtempSync(join(tmpdir(), "cli-style-swift-"));
		const swiftSourcePath = join(temporaryDirectory, "runner.swift");
		const swiftBinaryPath = join(temporaryDirectory, "runner");
		const commandPath = join(temporaryDirectory, "cli-style");

		try {
			writeFileSync(
				swiftSourcePath,
				[
					"@main",
					"struct Runner {",
					"  static func main() throws {",
					"    let arguments = CommandLine.arguments",
					'    let options = CliStyleOptions(binary: arguments[1], throwsWhenMissing: arguments[3] == "true")',
					'    let padding = String(repeating: "x", count: Int(arguments[2]) ?? 0)',
					"    do {",
					'      print(try CliStyle.render("status", data: ["type": "success", "label": "Build passed", "padding": padding], options: options))',
					"    } catch CliStyleError.notFound(let message) {",
					'      print("notFound: \\(message)")',
					"    } catch CliStyleError.renderFailed(let message) {",
					'      print("renderFailed: \\(message)")',
					"    }",
					"  }",
					"}",
				].join("\n"),
			);

			// Compile the same sources that Swift adapter users import.
			const compilation = spawnSync(
				"swiftc",
				["-o", swiftBinaryPath, ...swiftAdapterSources, swiftSourcePath],
				{ encoding: "utf8", timeout: 60_000 },
			);

			expect(compilation.error).toBeUndefined();
			expectSwiftCommandSuccess(compilation, "Swift early-exit runner compilation");

			for (const { failure, inputSizes = [0], isRejected = false, reason, script } of cases) {
				writeFileSync(commandPath, script, { mode: 0o700 });

				for (const inputSize of inputSizes) {
					for (const throwsWhenMissing of [false, true]) {
						// Capture the runner separately so a fatal signal fails this case.
						const result = spawnSync(
							swiftBinaryPath,
							[commandPath, String(inputSize), String(throwsWhenMissing)],
							{ encoding: "utf8", timeout: 10_000 },
						);

						expect(result.error).toBeUndefined();
						expectSwiftCommandSuccess(
							result,
							`Swift ${failure} with ${inputSize} bytes of padding and throwsWhenMissing=${throwsWhenMissing}`,
						);
						expect(result.stderr).toBe("");

						if (isRejected) {
							expect(result.stdout).toBe(`renderFailed: ${reason}\n`);
						} else if (throwsWhenMissing) {
							// Foundation's launch diagnostic varies by platform.
							expect(result.stdout).toMatch(/^notFound: cli-style could not start\. .+\n$/u);

							if (reason) {
								expect(result.stdout).toContain(reason);
							}
						} else {
							expect(result.stdout).toBe("OK Build passed\n");
						}
					}
				}
			}
		} finally {
			rmSync(temporaryDirectory, { force: true, recursive: true });
		}
	}, 90000);

	// A million bytes exceeds the capacity of the command's output pipe.
	const swiftOutputSize = 1_000_000;
	// The JSON has no trailing newline, so Bash reads it up to EOF.
	const readSwiftInput = "IFS= read -r input || [[ $input == *'}' ]]";

	test.each([
		{
			situation: "fills stdout before reading a large input",
			inputSize: 1_000_000,
			diagnosticPrefix: "",
			scriptLines: [
				`printf '%0${swiftOutputSize}d\\n' 0`,
				readSwiftInput,
				"[[ ${#input} -gt 1000000 ]]",
			],
		},
		{
			situation: "fills stderr before failing",
			inputSize: 0,
			diagnosticPrefix: "renderFailed: ",
			scriptLines: [readSwiftInput, `printf '%0${swiftOutputSize}d\\n' 0 >&2`, "exit 1"],
		},
	])(
		"Swift adapter returns all output when the command $situation",
		({ diagnosticPrefix, inputSize, scriptLines }) => {
			// Keep the runner and fake command isolated for each case.
			const temporaryDirectory = mkdtempSync(join(tmpdir(), "cli-style-swift-"));
			// The runner exposes the full return value or error message on stdout.
			const swiftSourcePath = join(temporaryDirectory, "runner.swift");
			// Run the compiled probe directly so the timeout stops the process holding the pipes.
			const swiftBinaryPath = join(temporaryDirectory, "runner");
			// Use only Bash builtins so a broken pipe or EOF ends the fixture after a timeout.
			const commandPath = join(temporaryDirectory, "cli-style");

			try {
				writeFileSync(commandPath, ["#!/bin/bash", "set -e", ...scriptLines, ""].join("\n"), {
					mode: 0o700,
				});

				writeFileSync(
					swiftSourcePath,
					[
						"/// Exposes the adapter's full output for comparison.",
						"@main",
						"struct Runner {",
						"  /// Runs the executable fixture through the public adapter.",
						"  static func main() throws {",
						"    // Point the adapter at the command for this case.",
						"    let options = CliStyleOptions(binary: CommandLine.arguments[1])",
						"    // The stdout fixture reads this payload only after it writes its output.",
						'    let padding = String(repeating: "x", count: Int(CommandLine.arguments[2]) ?? 0)',
						"    do {",
						'      print(try CliStyle.render("status", data: ["padding": padding], options: options))',
						"    } catch CliStyleError.renderFailed(let message) {",
						'      print("renderFailed: \\(message)")',
						"    }",
						"  }",
						"}",
					].join("\n"),
				);

				// Build the probe separately so build errors fail before the pipe test starts.
				const compilation = spawnSync(
					"swiftc",
					["-o", swiftBinaryPath, ...swiftAdapterSources, swiftSourcePath],
					{ encoding: "utf8", killSignal: "SIGKILL", timeout: 60_000 },
				);

				expect(compilation.error).toBeUndefined();
				expectSwiftCommandSuccess(compilation, "Swift long-output runner compilation");

				// A deadlock fails within ten seconds. Killing the runner closes the fixture's pipes.
				const result = spawnSync(swiftBinaryPath, [commandPath, String(inputSize)], {
					encoding: "utf8",
					killSignal: "SIGKILL",
					maxBuffer: 2 * swiftOutputSize,
					timeout: 10_000,
				});

				expect(result.error).toBeUndefined();
				expectSwiftCommandSuccess(result, "Swift long-output runner");
				expect(result.stderr).toBe("");
				expect(result.stdout).toBe(`${diagnosticPrefix}${"0".repeat(swiftOutputSize)}\n`);
			} finally {
				rmSync(temporaryDirectory, { force: true, recursive: true });
			}
		},
		90_000,
	);

	test("Swift adapter renders through cli-style render", () => {
		const temporaryDirectory = mkdtempSync(join(tmpdir(), "cli-style-swift-"));
		const swiftSourcePath = join(temporaryDirectory, "runner.swift");
		const swiftBinaryPath = join(temporaryDirectory, "runner");

		try {
			const result = spawnSync(
				"bash",
				[
					"-c",
					[
						`cat > "${swiftSourcePath}" <<'SWIFT'`,
						"@main",
						"struct Runner {",
						"  static func main() throws {",
						'    let output = try CliStyle.render("status", data: ["type": "success", "label": "Build passed", "detail": "184 tests"], options: CliStyleOptions(binary: "./bin/cli-style.js", isPlain: true))',
						"    print(output)",
						"  }",
						"}",
						"SWIFT",
						`swiftc -o "${swiftBinaryPath}" ${swiftAdapterShellSources} "${swiftSourcePath}" && "${swiftBinaryPath}"`,
					].join("\n"),
				],
				{
					encoding: "utf8",
				},
			);

			expectSwiftCommandSuccess(result, "Swift adapter render command");
			expect(result.stdout.trim()).toBe("OK Build passed 184 tests");
			expect(result.stderr).toBe("");
		} finally {
			rmSync(temporaryDirectory, { force: true, recursive: true });
		}
	}, 90000);

	test("Swift adapter reports plain diagnostics for a rejected option and a throwing renderer", () => {
		// Swift can encode a JSON object only, but the public width option can still be rejected.
		const directory = mkdtempSync(join(tmpdir(), "cli-style-swift-errors-"));
		const sourcePath = join(directory, "runner.swift");
		const binaryPath = join(directory, "runner");

		try {
			const result = spawnSync(
				"bash",
				[
					"-c",
					[
						`cat > "${sourcePath}" <<'SWIFT'`,
						"import Foundation",
						"",
						"/// Print the diagnostics returned by the Swift render API.",
						"@main",
						"struct Runner {",
						"  /// Exercise the CLI's usage and runtime failures through the same API.",
						"  static func main() throws {",
						'    try reportFailure(label: "Ready", width: 0)',
						"    try reportFailure(label: 4)",
						"  }",
						"",
						"  /// Write the failure message the adapter supplies to its caller.",
						"  static func reportFailure(label: Any, width: Int? = nil) throws {",
						'    let options = CliStyleOptions(binary: "./bin/cli-style.js", width: width)',
						"",
						"    do {",
						'      _ = try CliStyle.render("chip", data: ["label": label], options: options)',
						"    } catch CliStyleError.renderFailed(let message) {",
						'      FileHandle.standardError.write(Data((message + "\\n").utf8))',
						"    }",
						"  }",
						"}",
						"SWIFT",
						`swiftc -o "${binaryPath}" ${swiftAdapterShellSources} "${sourcePath}" && exec "${binaryPath}"`,
					].join("\n"),
				],
				{
					encoding: "utf8",
					env: forcedColourEnv,
					timeout: 30_000,
				},
			);

			expect(result.error).toBeUndefined();
			expectSwiftCommandSuccess(result, "Swift adapter failure diagnostics");
			expect(result.stdout).toBe("");
			expect(result.stderr).toContain('"0" is not a valid --width.');
			expect(result.stderr).toMatch(/\bTypeError:[\s\S]*\bat [^\r\n]*chip\.js:\d+:\d+/u);
			expect(result.stderr).not.toContain("\u001b");
		} finally {
			rmSync(directory, { force: true, recursive: true });
		}
	}, 90_000);

	test("Swift help matches JavaScript help including both blank lines", () => {
		// The temporary folder holds the Swift runner's source and compiled executable.
		const temporaryDirectory = mkdtempSync(join(tmpdir(), "cli-style-swift-"));
		// The test executable reads help content from stdin.
		const swiftBinaryPath = join(temporaryDirectory, "help-runner");
		// The source file holds the entry point for the test executable.
		const swiftSourcePath = join(temporaryDirectory, "help-runner.swift");
		// A narrow width exercises the stacked option layout.
		const width = 32;

		try {
			// Print exactly what the wrapper returns, including its surrounding blank lines.
			const result = spawnSync(
				"bash",
				[
					"-c",
					[
						`cat > "${swiftSourcePath}" <<'SWIFT'`,
						"import Foundation",
						"@main",
						"struct Runner {",
						"  static func main() throws {",
						"    let input = FileHandle.standardInput.readDataToEndOfFile()",
						"    let content = try JSONSerialization.jsonObject(with: input) as? [String: Any]",
						`    let options = CliStyleOptions(binary: "./bin/cli-style.js", profile: "plain", width: ${width})`,
						"    let output = try CliStyle.help(",
						'      title: content?["title"] as? String,',
						'      tagline: content?["tagline"] as? String,',
						'      usage: content?["usage"] as? [String],',
						'      sections: content?["sections"] as? [[String: Any]],',
						'      examples: content?["examples"] as? [String],',
						'      hint: content?["hint"] as? String,',
						"      options: options",
						"    )",
						'    print(output, terminator: "")',
						"  }",
						"}",
						"SWIFT",
						`swiftc -o "${swiftBinaryPath}" ${swiftAdapterShellSources} "${swiftSourcePath}" && exec "${swiftBinaryPath}"`,
					].join("\n"),
				],
				{ encoding: "utf8", input: JSON.stringify(helpContent), timeout: 30000 },
			);

			// Compare against the same fixture rendered directly by JavaScript.
			const ui = createCliStyle({ profile: "plain", width });

			expectSwiftCommandSuccess(result, "Swift help command");
			expect(result.stderr).toBe("");
			expect(result.stdout).toBe(ui.help(helpContent));
		} finally {
			rmSync(temporaryDirectory, { force: true, recursive: true });
		}
	}, 35000);

	test("Swift package exposes a public module", () => {
		const temporaryDirectory = mkdtempSync(join(tmpdir(), "cli-style-swift-module-"));
		const swiftSourcePath = join(temporaryDirectory, "module-runner.swift");
		const swiftBinaryPath = join(temporaryDirectory, "module-runner");
		const libraryExtension = process.platform === "darwin" ? "dylib" : "so";
		const libraryPath = join(temporaryDirectory, `libCliStyle.${libraryExtension}`);
		const modulePath = join(temporaryDirectory, "CliStyle.swiftmodule");

		try {
			const result = spawnSync(
				"bash",
				[
					"-c",
					[
						`swiftc -emit-library -emit-module -module-name CliStyle -emit-module-path "${modulePath}" -o "${libraryPath}" ${swiftAdapterShellSources}`,
						`cat > "${swiftSourcePath}" <<'SWIFT'`,
						"import CliStyle",
						"@main",
						"struct Runner {",
						"  static func main() throws {",
						'    let output = try CliStyle.status(type: "success", label: "Build passed", options: CliStyleOptions(binary: "./bin/cli-style.js", isPlain: true))',
						"    print(output)",
						"  }",
						"}",
						"SWIFT",
						`swiftc -parse-as-library -I "${temporaryDirectory}" -L "${temporaryDirectory}" -lCliStyle -o "${swiftBinaryPath}" "${swiftSourcePath}"`,
						`DYLD_LIBRARY_PATH="${temporaryDirectory}" LD_LIBRARY_PATH="${temporaryDirectory}" "${swiftBinaryPath}"`,
					].join("\n"),
				],
				{
					encoding: "utf8",
				},
			);

			expectSwiftCommandSuccess(result, "Swift package module command");
			expect(result.stdout.trim()).toBe("OK Build passed");
			expect(result.stderr).toBe("");
		} finally {
			rmSync(temporaryDirectory, { force: true, recursive: true });
		}
	}, 90000);

	test("Swift adapter preserves TTY colour and explicit controls", () => {
		const temporaryDirectory = mkdtempSync(join(tmpdir(), "cli-style-swift-"));
		const swiftSourcePath = join(temporaryDirectory, "colour-runner.swift");
		const swiftBinaryPath = join(temporaryDirectory, "colour-bin");

		try {
			const compileResult = spawnSync(
				"bash",
				[
					"-c",
					[
						`cat > "${swiftSourcePath}" <<'SWIFT'`,
						"import Foundation",
						"@main",
						"struct Runner {",
						"  static func main() throws {",
						'    var options = CliStyleOptions(binary: "./bin/cli-style.js")',
						'    switch ProcessInfo.processInfo.environment["CLI_STYLE_TEST_MODE"] {',
						'    case "plain":',
						"      options.isPlain = true",
						'    case "no-colour":',
						"      options.isNoColour = true",
						'    case "no-color":',
						'      options.extraArgs = ["--no-color"]',
						"    default:",
						"      break",
						"    }",
						'    let output = try CliStyle.render("status", data: ["type": "success", "label": "Build passed", "detail": "184 tests"], options: options)',
						"    print(output)",
						"  }",
						"}",
						"SWIFT",
						`swiftc -o "${swiftBinaryPath}" ${swiftAdapterShellSources} "${swiftSourcePath}"`,
					].join("\n"),
				],
				{
					encoding: "utf8",
				},
			);

			expectSwiftCommandSuccess(compileResult, "Swift colour compile command");

			const cases = [
				{
					expectColour: true,
					mode: "default",
				},
				{
					environment: {
						FORCE_COLOR: "1",
						NO_COLOR: "1",
					},
					expectColour: false,
					mode: "default",
				},
				{
					environment: {
						FORCE_COLOR: "1",
					},
					expectColour: false,
					mode: "plain",
				},
				{
					environment: {
						FORCE_COLOR: "1",
					},
					expectColour: false,
					mode: "no-colour",
				},
				{
					environment: {
						FORCE_COLOR: "1",
					},
					expectColour: false,
					mode: "no-color",
				},
				{
					environment: {
						FORCE_COLOR: "1",
						TERM: "dumb",
					},
					expectColour: false,
					mode: "default",
				},
				{
					environment: {
						FORCE_COLOR: "0",
					},
					expectColour: false,
					mode: "default",
				},
			];

			for (const testCase of cases) {
				const innerCommand = [
					"env",
					"-u",
					"FORCE_COLOR",
					"-u",
					"NO_COLOR",
					`TERM=${testCase.environment?.TERM ?? "xterm-256color"}`,
					...(testCase.environment?.FORCE_COLOR === undefined
						? []
						: [`FORCE_COLOR=${testCase.environment.FORCE_COLOR}`]),
					...(testCase.environment?.NO_COLOR === undefined
						? []
						: [`NO_COLOR=${testCase.environment.NO_COLOR}`]),
					`CLI_STYLE_TEST_MODE=${testCase.mode}`,
					`"${swiftBinaryPath}"`,
				].join(" ");

				const pseudoTerminalCommand =
					process.platform === "darwin"
						? `script -q /dev/null ${innerCommand}`
						: `script -qc '${innerCommand}' /dev/null`;

				const result = spawnSync("bash", ["-c", pseudoTerminalCommand], {
					encoding: "utf8",
				});

				const output = normalisePseudoTerminalOutput(result.stdout);

				expectSwiftCommandSuccess(result, `Swift colour ${testCase.mode} command`);
				expect(output.includes("\u001b[")).toBe(testCase.expectColour);
				expect(stripAnsi(output).trim()).toContain("Build passed 184 tests");
				expect(result.stderr).toBe("");
			}
		} finally {
			rmSync(temporaryDirectory, { force: true, recursive: true });
		}
	}, 60000);

	test("Swift adapter keeps non-TTY output plain unless explicitly forced", () => {
		const temporaryDirectory = mkdtempSync(join(tmpdir(), "cli-style-swift-"));
		const swiftSourcePath = join(temporaryDirectory, "non-tty-runner.swift");
		const swiftBinaryPath = join(temporaryDirectory, "non-tty-bin");

		try {
			const compileResult = spawnSync(
				"bash",
				[
					"-c",
					[
						`cat > "${swiftSourcePath}" <<'SWIFT'`,
						"import Foundation",
						"@main",
						"struct Runner {",
						"  static func main() throws {",
						'    let output = try CliStyle.render("status", data: ["type": "success", "label": "Build passed", "detail": "184 tests"], options: CliStyleOptions(binary: "./bin/cli-style.js"))',
						"    print(output)",
						"  }",
						"}",
						"SWIFT",
						`swiftc -o "${swiftBinaryPath}" ${swiftAdapterShellSources} "${swiftSourcePath}"`,
					].join("\n"),
				],
				{
					encoding: "utf8",
				},
			);

			const plainResult = spawnSync(
				"bash",
				["-c", `env -u FORCE_COLOR -u NO_COLOR TERM=xterm-256color "${swiftBinaryPath}"`],
				{
					encoding: "utf8",
				},
			);

			const forcedResult = spawnSync(
				"bash",
				["-c", `env -u NO_COLOR TERM=xterm-256color FORCE_COLOR=1 "${swiftBinaryPath}"`],
				{
					encoding: "utf8",
				},
			);

			expectSwiftCommandSuccess(compileResult, "Swift non-TTY compile command");
			expectSwiftCommandSuccess(plainResult, "Swift non-TTY plain command");
			expect(plainResult.stdout).not.toContain("\u001b[");
			expect(stripAnsi(plainResult.stdout).trim()).toContain("Build passed 184 tests");
			expectSwiftCommandSuccess(forcedResult, "Swift non-TTY forced-colour command");
			expect(forcedResult.stdout).toContain("\u001b[");
			expect(stripAnsi(forcedResult.stdout).trim()).toContain("Build passed 184 tests");
		} finally {
			rmSync(temporaryDirectory, { force: true, recursive: true });
		}
	}, 60000);

	test("Swift adapter path is returned by cli-style adapter-path", () => {
		const result = spawnSync("bash", ["-c", "bin/cli-style.js adapter-path swift"], {
			encoding: "utf8",
		});

		expect(result.status).toBe(0);
		expect(result.stdout.trim()).toContain("adapters/swift");
		expect(result.stderr).toBe("");
	});

	test("Swift adapter convenience functions handle dynamic strings", () => {
		const temporaryDirectory = mkdtempSync(join(tmpdir(), "cli-style-swift-"));
		const swiftSourcePath = join(temporaryDirectory, "convenience-runner.swift");
		const swiftBinaryPath = join(temporaryDirectory, "convenience-bin");

		try {
			const result = spawnSync(
				"bash",
				[
					"-c",
					[
						`cat > "${swiftSourcePath}" <<'SWIFT'`,
						"@main",
						"struct Runner {",
						"  static func main() throws {",
						'    let options = CliStyleOptions(binary: "./bin/cli-style.js", isPlain: true)',
						'    let colourOptions = CliStyleOptions(binary: "./bin/cli-style.js")',
						'    print(try CliStyle.status(type: "success", label: #"Saved "config""#, detail: #"C:\\repo\\setup.json"#, options: options))',
						'    print(try CliStyle.row(label: "Config", value: #"C:\\repo\\setup.json"#, options: options))',
						'    print(try CliStyle.row(label: "Bundle", value: "over budget", result: "failed", options: options))',
						'    let command = try CliStyle.span(value: "npm run docs:readme", tone: "info", options: options)',
						'    print(try CliStyle.hint(message: "Run " + command + " before release", options: options))',
						'    print(try CliStyle.divider(label: #"Saved "config""#, options: options))',
						'    print(try CliStyle.row(label: "Config", value: #"C:\\repo\\setup.json"#, labelWidth: 10, separator: " => ", options: options))',
						'    print(try CliStyle.span(value: "Weighted", tone: "info", weight: "dim", options: colourOptions))',
						'    print(try CliStyle.divider(label: "Saved", dividerWidth: 8, options: options))',
						"  }",
						"}",
						"SWIFT",
						`swiftc -o "${swiftBinaryPath}" ${swiftAdapterShellSources} "${swiftSourcePath}" && env -u NO_COLOR TERM=xterm-256color FORCE_COLOR=1 "${swiftBinaryPath}"`,
					].join("\n"),
				],
				{
					encoding: "utf8",
				},
			);

			const lines = result.stdout.trim().split("\n");

			expectSwiftCommandSuccess(result, "Swift convenience command");
			expect(lines[0]).toBe('OK Saved "config" C:\\repo\\setup.json');
			expect(lines[1]).toBe("Config  C:\\repo\\setup.json");
			expect(lines[2]).toBe("x Bundle  over budget");
			expect(lines[3]).toBe("i Hint: Run npm run docs:readme before release");
			expect(lines[4].startsWith('Saved "config" ')).toBe(true);
			expect(lines[5]).toBe("Config     => C:\\repo\\setup.json");
			expect(lines[6]).toContain("\u001b[2m");
			expect(stripAnsi(lines[6])).toBe("Weighted");
			expect(lines[7]).toBe("Saved --");
			expect(result.stderr).toBe("");
		} finally {
			rmSync(temporaryDirectory, { force: true, recursive: true });
		}
	}, 30000);

	test("Swift adapter pattern convenience functions handle dynamic strings", () => {
		const temporaryDirectory = mkdtempSync(join(tmpdir(), "cli-style-swift-"));
		const swiftSourcePath = join(temporaryDirectory, "pattern-runner.swift");
		const swiftBinaryPath = join(temporaryDirectory, "pattern-bin");

		try {
			const result = spawnSync(
				"bash",
				[
					"-c",
					[
						`cat > "${swiftSourcePath}" <<'SWIFT'`,
						"@main",
						"struct Runner {",
						"  static func main() throws {",
						'    let options = CliStyleOptions(binary: "./bin/cli-style.js", isPlain: true)',
						'    print(try CliStyle.commandResult(result: "success", summary: "Unit tests passed", command: #"bun run "test:unit""#, exitCode: 0, duration: "1.2s", detail: #"See C:\\repo\\logs\\unit.txt"#, options: options))',
						'    print(try CliStyle.auditFinding(result: "warning", finding: "Button label is vague", location: "src/App.vue:42", recommendation: "Use a specific action label", evidence: #"Found "Continue""#, reference: "WCAG 2.4.6", options: options))',
						'    print(try CliStyle.taskSummary(result: "partial", task: "Adopt cli-style", summary: "Bash wrappers added", completed: "Updated adapter", remaining: "Update downstream scripts", options: options))',
						'    print(try CliStyle.confirmationResult(state: "confirmed", action: "Publish release", item: "v0.6.0", detail: "Tag push starts npm publish", options: options))',
						'    print(try CliStyle.nextStepBlock(nextStep: "Update helpers scripts", reason: "Wrappers are now available", command: "scripts/setup.sh --check", alternative: "Keep literal JSON for aggregate reports", options: options))',
						"  }",
						"}",
						"SWIFT",
						`swiftc -o "${swiftBinaryPath}" ${swiftAdapterShellSources} "${swiftSourcePath}" && "${swiftBinaryPath}"`,
					].join("\n"),
				],
				{
					encoding: "utf8",
				},
			);

			const output = result.stdout;

			expectSwiftCommandSuccess(result, "Swift pattern convenience command");
			expect(output).toContain("Command result");
			expect(output).toContain('Command    bun run "test:unit"');
			expect(output).toContain("See C:\\repo\\logs\\unit.txt");
			expect(output).toContain("Audit finding");
			expect(output).toContain('Found "Continue"');
			expect(output).toContain("Task summary");
			expect(output).toContain("* Updated adapter");
			expect(output).toContain("Confirmation result");
			expect(output).toContain("Tag push starts npm publish");
			expect(output).toContain("Next step");
			expect(output).toContain("$ scripts/setup.sh --check");
			expect(result.stderr).toBe("");
		} finally {
			rmSync(temporaryDirectory, { force: true, recursive: true });
		}
	}, 30000);

	test("Swift adapter returns readable plain text when cli-style is missing", () => {
		const temporaryDirectory = mkdtempSync(join(tmpdir(), "cli-style-swift-"));
		const swiftSourcePath = join(temporaryDirectory, "unavailable-runner.swift");
		const swiftBinaryPath = join(temporaryDirectory, "unavailable-bin");

		try {
			const result = spawnSync(
				"bash",
				[
					"-c",
					[
						`cat > "${swiftSourcePath}" <<'SWIFT'`,
						"import Foundation",
						"",
						"@main",
						"struct Runner {",
						"  static func main() throws {",
						'    let options = CliStyleOptions(binary: "/missing/cli-style")',
						'    print(try CliStyle.errorBlock(lines: ["Run --help", "Check the input"], options: options))',
						'    print(try CliStyle.render("error-block", data: ["title": 404, "lines": ["Missing book", 17] as [Any]], options: options))',
						'    print(try CliStyle.render("error-block", data: ["title": NSNull()], options: options))',
						"    print(try CliStyle.help(",
						'      title: "Shelf", tagline: "Manage books", usage: ["shelf [command]"],',
						'      sections: [["heading": "commands", "rows": [',
						'        ["term": "表", "description": "Show books\\nOne per line", "annotation": "[default]"],',
						'        ["term": "add", "description": "Save a book"],',
						'        ["term": "find"]',
						"      ]]],",
						'      examples: ["shelf add"], hint: "Try add\\nSee help", options: options',
						"    ))",
						'    let command = try CliStyle.span(value: "shelf add", tone: "info", options: options)',
						"    print(command)",
						'    print(try CliStyle.hint(message: "Run \\(command) first\\nThen check the list", options: options))',
						'    print(try CliStyle.status(type: "success", detail: "1 book saved", options: options))',
						'    print(try CliStyle.status(type: "custom", label: "Waiting", options: options))',
						'    print(try CliStyle.render("status", data: ["type": "success", "detail": 184], options: options))',
						'    let invalidSpan = try CliStyle.render("span", data: ["value": ["number": Double.nan]], options: options)',
						'    print("[\\(invalidSpan)]")',
						"    let row: [String: Any] = [",
						'      "name": "README", "count": NSNumber(value: 1), "visible": NSNumber(value: true),',
						'      "note": "First line\\nSecond line", "alias": Optional<String>.none as Any,',
						'      "metadata": NSNull(), "tags": [String](), "options": [String: String](),',
						'      "title": "", "nativeCount": 1, "nativeVisible": false, "groups": [[2, 3]], "remarks": [""]',
						"    ]",
						"    let table: [String: Any] = [",
						'      "rows": [row],',
						'      "columns": [["label": "Name", "key": "name"]],',
						'      "empty": [String: Any](), "missing": NSNull()',
						"    ]",
						'    print(try CliStyle.render("unlisted-renderer", data: table, options: options))',
						'    print(try CliStyle.commandResult(result: "success", summary: "Book saved", options: options))',
						"    do {",
						'      _ = try CliStyle.status(type: "success", options: CliStyleOptions(binary: "/missing/cli-style", throwsWhenMissing: true))',
						'      throw CliStyleError.invalidInput("expected notFound but render succeeded")',
						"    } catch CliStyleError.notFound(let message) {",
						"      print(message)",
						"    }",
						"  }",
						"}",
						"SWIFT",
						`swiftc -o "${swiftBinaryPath}" ${swiftAdapterShellSources} "${swiftSourcePath}" && "${swiftBinaryPath}"`,
					].join("\n"),
				],
				{
					encoding: "utf8",
				},
			);

			expectSwiftCommandSuccess(result, "Swift unavailable-binary command");

			expect(result.stdout.split("\n")).toEqual([
				"x Error: Failed",
				"Run --help",
				"Check the input",
				"x Error: 404",
				"Missing book",
				"17",
				"x Error: Failed",
				"",
				"Shelf",
				"Manage books",
				"",
				"Usage",
				"  % shelf [command]",
				"",
				"Commands",
				"  表    Show books",
				"        One per line [default]",
				"  add   Save a book",
				"  find",
				"",
				"Examples",
				"  % shelf add",
				"",
				"  Try add",
				"  See help",
				"",
				"shelf add",
				"i Hint: Run shelf add first",
				"        Then check the list",
				"OK Success 1 book saved",
				"? Waiting",
				"OK Success 184",
				"[]",
				"columns:",
				"  - key: name",
				"    label: Name",
				"rows:",
				"  - alias: null",
				"    count: 1",
				"    groups:",
				"      - - 2",
				"        - 3",
				"    metadata: null",
				"    name: README",
				"    nativeCount: 1",
				"    nativeVisible: false",
				"    note: First line",
				"      Second line",
				"    options: {}",
				"    remarks:",
				"      -",
				"    tags: []",
				"    title:",
				"    visible: true",
				"Command result",
				"",
				"OK Success Book saved",
				"cli-style binary not found: /missing/cli-style",
				"",
			]);

			expect(result.stderr).toBe("");
		} finally {
			rmSync(temporaryDirectory, { force: true, recursive: true });
		}
	}, 30000);

	test("Every exported Swift renderer returns readable text when cli-style is missing", () => {
		// Compile one runner for wrapper coverage, exact text and Python parity.
		const directory = mkdtempSync(join(tmpdir(), "cli-style-swift-layouts-"));
		const sourcePath = join(directory, "runner.swift");
		const binaryPath = join(directory, "runner");
		// Both adapters read these same payloads.
		const casesPath = join(directory, "cases.json");

		// Keep a group per renderer so individual cases can be compared by index.
		const plainLayoutCases = {
			"progress-bar": [
				{ value: 25, max: 100, barWidth: 8 },
				{ value: 8, max: 1, barWidth: 4 },
				{ value: -1.5, max: 2.5, barWidth: -2 },
				{ value: 0.5, max: 2, barWidth: 2.75 },
				{ value: 0.49999999999999994, max: 1, barWidth: 1 },
				{ value: 0.5, max: 100, barWidth: 3 },
				{ value: 5, max: 0 },
				{ value: 2, max: -10 },
				{ value: true, max: false, barWidth: true },
				{ value: "25", max: "100", barWidth: "8" },
				{},
			],
			"step-progress": [
				{ steps: ["Read", "", true, "Write", "Review"], current: 1.75 },
				{ steps: ["Read", "Write"], current: -8 },
				{ steps: ["Read", "Write"], current: 1e30 },
				{ steps: ["Read", "Write"], current: true },
				{ steps: ["Read", "Write"], current: "1" },
				{ steps: ["", null, 3], current: 2 },
				{},
			],
			"bar-chart": [
				{
					barWidth: 4.75,
					rows: [
						{ label: "運\tA", value: -4 },
						{ label: "B", value: 1.5 },
						{ label: "Zero", value: 0 },
						{ label: "Skip boolean", value: true },
						{ label: "Skip text", value: "4" },
						{ label: true, value: 1 },
						{ label: "", value: 1 },
						null,
					],
				},
				{ rows: [{ label: "Half", value: 0.5 }], barWidth: 1 },
				{ rows: [{ label: "Default width", value: -3 }], barWidth: false },
				{ rows: [{ label: "Missing value" }] },
				{},
			],
			sparkline: [
				{ values: [3, -9.5, 4.25], label: "Builds" },
				{ values: [2, 1], label: true },
				{ values: [1, true, 2] },
				{ values: [1, null, 2] },
				{ values: [] },
				{ values: "1,2" },
			],
			"diff-block": [
				{
					title: "Update catalogue",
					path: "src/catalogue.js",
					lines: [
						{ type: "header", text: "Changes", oldLineNumber: 1234, newLineNumber: 5678 },
						{ type: "context", text: "  open()", oldLineNumber: 9, newLineNumber: 9 },
						{ type: "removed", text: "  close()", oldLineNumber: 10, newLineNumber: 12345 },
						{ type: "added", text: "  save()", oldLineNumber: 67890, newLineNumber: 10 },
						{ type: "added", text: "", newLineNumber: 11 },
						{ type: "context", text: "  finish()", oldLineNumber: 11, newLineNumber: 12 },
					],
				},
				{
					title: "Partial diff",
					lines: [
						{ type: "removed", text: "old", oldLineNumber: 10 },
						{ type: "added", text: "new" },
					],
				},
				{ title: "Add entry", lines: [{ type: "added", text: "new", newLineNumber: 1 }] },
				{ path: "src/catalogue.js", lines: [{ type: "removed", text: "old", oldLineNumber: 1 }] },
				{ lines: [{ type: "added", text: "new", newLineNumber: 1 }] },
				{ title: "Empty", path: "src/catalogue.js", lines: [] },
				{ title: "Missing", path: "src/catalogue.js" },
				{
					lines: [
						null,
						"not a record",
						{ type: "unknown", text: "skip" },
						{ type: "removed", text: 5 },
						{ type: "added", text: "keep", newLineNumber: 1 },
					],
				},
				{ title: "Invalid entries", lines: [false, { type: "context", text: null }] },
				...[0, -1, 1.5, true, "1"].map((newLineNumber) => ({
					lines: [
						{ type: "removed", text: "old", oldLineNumber: 1 },
						{ type: "added", text: "new", newLineNumber },
					],
				})),
				{ lines: [{ type: "context", text: "", oldLineNumber: 2, newLineNumber: 2 }] },
				{ lines: [{ type: "header", text: "", oldLineNumber: 20, newLineNumber: 30 }] },
			],
			"command-result": [
				{
					title: "Save a book",
					result: "success",
					summary: "Book saved",
					command: "shelf add",
					exitCode: 0,
					duration: "12 ms",
					details: ["Catalogue updated\nLocal copy saved", "", 12, { text: "Ignored" }],
				},
				{},
				{ title: "", summary: "", details: [], command: "", duration: "" },
				{ title: true, result: [], summary: 1, command: {}, duration: false, details: "text" },
				{ exitCode: 1e30 },
				{ exitCode: false },
				{ exitCode: true },
				{ exitCode: 1.5 },
				{ exitCode: "0" },
			],
			"task-summary": [
				{
					title: "Release",
					result: "partial",
					task: "Run checks",
					summary: "One remaining",
					completed: ["Build", false, ""],
					remaining: ["Publish", { text: "Ignored" }],
				},
				{},
				{ title: "", task: "", summary: "", completed: [], remaining: [] },
				{ title: 3, result: true, task: ["Ignored"], summary: "Still waiting", completed: {} },
			],
			"audit-finding": [
				{
					title: "Labels audit",
					result: "warning",
					finding: "Check labels",
					location: "books.js:3\nbooks.js:4",
					evidence: ["Missing name", 1],
					recommendation: "Add a name",
					references: ["Labelling guide", ""],
				},
				{},
				{ title: "", finding: "", location: "", evidence: [], recommendation: "", references: [] },
				{ title: {}, result: 2, finding: true, location: [], recommendation: 3, references: false },
			],
			"diagnostic-report": [
				{
					title: "Tool checks",
					checks: [
						{ name: "Bun", result: "success", detail: "Found" },
						{ name: "Node", result: {}, detail: false },
						{ name: "" },
						2,
					],
					findings: [{ message: "Check dependencies", result: "warning" }, { message: 3 }, null],
					skippedChecks: [{ name: "Release", reason: "No tag" }, { name: false }],
					nextActions: ["", "Check logs", false, "Run again"],
				},
				{},
				{ title: "", checks: [], findings: [], skippedChecks: [], nextActions: [] },
				{ title: false, checks: {}, findings: 1, skippedChecks: "Release", nextActions: true },
			],
			"next-step-block": [
				{
					title: "Continue",
					next: "Run checks\nReview results",
					reason: "The release is ready",
					commands: ["bun test", "", 8, "git status"],
					alternatives: ["Check locally", {}, ""],
				},
				{},
				{ title: "", next: "", reason: "", commands: [], alternatives: [] },
				{ title: 3, next: true, reason: {}, commands: "bun test", alternatives: 1 },
			],
			"agent-transcript": [
				{
					title: "Release transcript",
					entries: [
						{ role: "user", name: "Lewis", content: "\nRun the checks\n" },
						{ role: "tool", content: "Build\n\nTests" },
						{ role: "agent", content: ["Done", "", "Ready", 2] },
						{ role: "system", content: "Finished" },
						{ role: "observer", name: false, content: "Ready" },
						{ role: "agent", content: ["", null, 9] },
						{ role: "tool", content: false },
						"Skip this entry",
					],
				},
				{},
				{ title: "", entries: [] },
				{ title: true, entries: { role: "agent", content: "Ignored" } },
			],
		};

		try {
			writeFileSync(casesPath, JSON.stringify(plainLayoutCases));
			writeFileSync(
				sourcePath,
				String.raw`
import Foundation

/// Exercise the public adapter when the command cannot be found.
@main
struct Runner {
	/// Emit the wrapper results and plain layout cases as JSON to preserve whitespace.
	static func main() throws {
		// A missing absolute path makes the fallback independent of the search path.
		let options = CliStyleOptions(binary: "/missing/cli-style", width: 12)
		// Include a column with a width limit and one with no usable field key.
		let columns: [[String: Any]] = [
			["key": "name", "label": "Name"],
			["key": "state", "label": "State", "maxWidth": 6, "overflow": "truncate"],
			["key": "owners", "label": "Owners"],
			["key": NSNull(), "label": "Ignored"],
		]
		let rows: [[String: Any]] = [
			["name": "運", "state": Optional.some("awaiting approval") as Any, "owners": ["a", "b"]],
			["name": "worker", "state": NSNull(), "owners": "ops\ndev"],
			["name": "api", "owners": ["team": "ops"]],
		]
		// The last sibling follows all three levels of the preceding item.
		let items: [[String: Any]] = [
			["text": "One"],
			["text": "Two\nMore", "items": [["text": "Nested", "items": ["Deeper"]]]],
			["text": "Three"],
		]
		// Supply representative values for each public wrapper.
		let wrappers = try [
			"agentTranscript": CliStyle.agentTranscript(entries: [["role": "tool", "content": ["Started", "Finished"]]], options: options),
			"auditFinding": CliStyle.auditFinding(result: "warning", finding: "Check labels", options: options),
			"barChart": CliStyle.barChart(rows: [["label": "Builds", "value": 4]], options: options),
			"bulletList": CliStyle.bulletList(items: items, options: options),
			"chip": CliStyle.chip(label: "New", options: options),
			"commandResult": CliStyle.commandResult(result: "success", summary: "Book saved", options: options),
			"compactDataTable": CliStyle.compactDataTable(columns: [columns[0]], rows: [rows[0]], summary: "One service", options: options),
			"confirmationResult": CliStyle.confirmationResult(state: "confirmed", action: "Delete", item: "branch", detail: "Removed.", options: options),
			"diagnosticReport": CliStyle.diagnosticReport(checks: [["name": "Bun", "context": ["found": true]]], options: options),
			"diffBlock": CliStyle.diffBlock(lines: [["type": "added", "text": "new"]], options: options),
			"divider": CliStyle.divider(label: "Results", dividerWidth: 7, options: options),
			"emptyState": CliStyle.emptyState(detail: "Try later.", options: options),
			"errorBlock": CliStyle.errorBlock(lines: ["Check logs"], options: options),
			"help": CliStyle.help(title: "Shelf", options: options),
			"hint": CliStyle.hint(message: "Check logs", options: options),
			"labelledLine": CliStyle.labelledLine(label: "Path", message: "/tmp/x\n/tmp/y", icon: ">", options: options),
			"nextStepBlock": CliStyle.nextStepBlock(nextStep: "Run checks", options: options),
			"panel": CliStyle.panel(lines: ["First", "Second"], title: "Notes", options: options),
			"progressBar": CliStyle.progressBar(value: 4, options: options),
			"quoteBlock": CliStyle.quoteBlock(lines: ["Quoted text\nNext line"], title: "Source", options: options),
			"row": CliStyle.row(label: "Check", value: "one\titem\nnext", options: options),
			"rowGroup": CliStyle.rowGroup(rows: [
				["label": "運\t", "value": "one\titem\nnext", "result": "success"],
				["label": "Node", "value": "24", "separator": ": "],
				["label": "Bun", "value": "1", "separator": ""],
				["label": "Z", "value": "0", "separator": NSNull()],
				["label": "", "value": "hidden"],
			], separator: " | ", options: options),
			"sparkline": CliStyle.sparkline(values: [3, 9, 4], options: options),
			"span": CliStyle.span(value: "Ready", options: options),
			"status": CliStyle.status(type: "warning", options: options),
			"step": CliStyle.step(label: "Install", state: "current", options: options),
			"stepProgress": CliStyle.stepProgress(steps: ["Build", "Publish"], options: options),
			"table": CliStyle.table(columns: columns, rows: rows, options: options),
			"taskSummary": CliStyle.taskSummary(result: "partial", task: "Run checks", options: options),
		]
		// Generic payloads also accept Foundation values and mixed collections.
		let values: [Any] = [NSNumber(value: 1), NSNumber(value: true), NSNull(), Optional<Int>.none as Any]
		let generic = try [
			"typedRow": CliStyle.render("row", data: ["label": "Build", "value": values, "result": "success", "labelWidth": NSNumber(value: 10), "separator": ": "], options: options),
			"emptyColumns": CliStyle.render("table", data: ["columns": [["key": "", "label": "Name"]], "rows": rows], options: options),
			"emptyRows": CliStyle.render("compact-data-table", data: ["columns": columns, "rows": [NSNull()], "title": "Empty"], options: options),
			"tabbedTable": CliStyle.table(columns: [["key": "item", "label": "A\tB"], ["key": "flag", "label": "Flag"]], rows: [["item": "e\u{301}\tX\nLong", "flag": "yes"]], options: options),
			"customDivider": CliStyle.render("divider", data: ["character": "=", "dividerWidth": 12, "label": "Results"], options: options),
			"fractionalDivider": CliStyle.render("divider", data: ["dividerWidth": NSNumber(value: 3.75)], options: options),
			"pendingStep": CliStyle.step(label: "Install", options: options),
			"completeStep": CliStyle.step(label: "Install", state: "complete", options: options),
			"resultStep": CliStyle.step(label: "Install", state: "warning", options: options),
			"unknownStep": CliStyle.step(label: "Install", state: "unsupported", options: options),
			"zeroExitCode": CliStyle.render("command-result", data: ["result": "success", "exitCode": NSNumber(value: 0.0)], options: options),
			"nonFiniteExitCode": CliStyle.render("command-result", data: ["result": "failed", "exitCode": Double.infinity], options: options),
			"oversizedBarWidth": CliStyle.render("progress-bar", data: ["value": 50, "barWidth": 1e30], options: options),
			"nonFiniteProgress": CliStyle.render("progress-bar", data: ["value": Double.nan, "max": Double.infinity, "barWidth": Double.infinity], options: options),
			"nonFiniteStepPosition": CliStyle.render("step-progress", data: ["steps": ["Read", "Write"], "current": Double.infinity], options: options),
			"nonFiniteSparkline": CliStyle.sparkline(values: [1, .nan, 2], options: options),
			"wholeDoubleSparkline": CliStyle.sparkline(values: [9_999_999_999_999_998.0, -9_999_999_999_999_998.0], options: options),
			"largeProgressCount": CliStyle.progressBar(max: 9_007_199_254_740_993, value: 9_007_199_254_740_992, barWidth: 1, options: options),
		]

		// Read the same JSON records as the Python fallback.
		let input = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))
		guard let cases = try JSONSerialization.jsonObject(with: input) as? [String: [[String: Any]]] else {
			throw CocoaError(.fileReadCorruptFile)
		}

		var parity: [String: [String]] = [:]
		for (renderer, entries) in cases {
			parity[renderer] = try entries.map { try CliStyle.render(renderer, data: $0, options: options) }
		}

		// Keep the exact padding and empty lines when passing text back to the test.
		let output: [String: Any] = ["wrappers": wrappers, "generic": generic, "parity": parity]
		let json = try JSONSerialization.data(withJSONObject: output)
		print(String(decoding: json, as: UTF8.self))
	}
}
`,
			);

			// Use the same adapter sources as the public Swift package.
			const compilation = spawnSync(
				"swiftc",
				["-o", binaryPath, ...swiftAdapterSources, sourcePath],
				{ encoding: "utf8", killSignal: "SIGKILL", timeout: 20_000 },
			);

			expectSwiftCommandSuccess(compilation, "Swift fallback layout runner compilation");

			// Force colour to check that the fallback adds no terminal codes.
			const result = spawnSync(binaryPath, [casesPath], {
				encoding: "utf8",
				env: forcedColourEnv,
				killSignal: "SIGKILL",
				timeout: 5_000,
			});

			expectSwiftCommandSuccess(result, "Swift fallback layout runner");
			expect(result.stderr).toBe("");

			// Every new generated wrapper needs a call in this runner.
			const wrapperSource = readFileSync(swiftWrappersPath, "utf8");

			const exportedNames = Array.from(
				wrapperSource.matchAll(/\bpublic static func (\w+)\(/gu),
				([, name]) => name,
			);

			const { wrappers, generic, parity } = JSON.parse(result.stdout);

			expect(Object.keys(wrappers).sort()).toEqual(exportedNames.sort());

			// These fixtures use Swift arrays of strings, records or numbers and non-empty dictionaries.
			const swiftCollection = /\[(?:"|\{|\[|\s*-?\d[^\]\n]*,)/u;

			for (const [renderer, rendered] of Object.entries(wrappers)) {
				expect(typeof rendered, renderer).toBe("string");
				expect(rendered.trim(), renderer).not.toBe("");
				expect(rendered, renderer).not.toMatch(swiftCollection);
				expect(rendered, renderer).toBe(stripAnsi(rendered));
			}

			expect(wrappers.rowGroup.split("\n")).toEqual([
				"OK 運     | one item",
				"            next",
				"Node     : 24",
				"Bun      1",
				"Z          0",
			]);

			expect(wrappers.table.split("\n")).toEqual([
				"Name    State              Owners",
				"------  -----------------  --------------",
				"運      awaiting approval  a,b",
				"worker                     ops",
				"                           dev",
				'api                        {"team":"ops"}',
			]);

			expect(wrappers.bulletList.split("\n")).toEqual([
				"* One",
				"* Two",
				"  More",
				"  * Nested",
				"    * Deeper",
				"* Three",
			]);

			expect(wrappers.row).toBe("Check  one item\n       next");
			expect(wrappers.compactDataTable).toBe("Data\nOne service\n\nName\n----\n運");
			expect(wrappers.confirmationResult).toBe(
				"Confirmation result\n\nOK Confirmed Delete - branch\n\nDetail\nRemoved.",
			);
			expect(wrappers.panel).toBe("Notes\nFirst\nSecond");
			expect(wrappers.quoteBlock).toBe("Source\n| Quoted text\n| Next line");
			expect(wrappers.labelledLine).toBe("> Path: /tmp/x\n        /tmp/y");
			expect(wrappers.emptyState).toBe("- No results Try later.");
			expect(wrappers.chip).toBe("[New]");
			expect(wrappers.divider).toBe("Results ");
			expect(wrappers.step).toBe("... Install");
			expect(wrappers.progressBar).toBe("[#-------------------] 4% (4/100)");
			expect(wrappers.stepProgress).toBe("1/2 ... Build\n2/2 - Publish");
			expect(wrappers.barChart).toBe("Builds  #################### 4");
			expect(wrappers.sparkline).toBe("latest=4 min=3 max=9");

			expect(parity["command-result"][0]).toBe(
				[
					"Save a book",
					"",
					"OK Success Book saved",
					"",
					"Command    shelf add",
					"Exit code  0",
					"Duration   12 ms",
					"",
					"Details",
					"* Catalogue updated",
					"  Local copy saved",
				].join("\n"),
			);

			// Ask Python to render the same file through its public fallback.
			const python = runPythonFallback([
				`with open(${JSON.stringify(casesPath)}, encoding='utf-8') as source:`,
				"    cases = json.load(source)",
				"print(json.dumps({name: [cli_style.render(name, data, **missing) for data in entries] for name, entries in cases.items()}))",
			]);

			expect(parity).toEqual(python);

			expect(generic).toEqual({
				typedRow: "OK Build  : 1,true,,",
				emptyColumns: "",
				emptyRows: "",
				tabbedTable: ["A   B  Flag", "-----  ----", "e\u0301  X   yes", "Long   "].join("\n"),
				customDivider: "Results ====",
				fractionalDivider: "---",
				pendingStep: "- Install",
				completeStep: "OK Install",
				resultStep: "! Install",
				unknownStep: "? Install",
				zeroExitCode: "Command result\n\nOK Success\n\nExit code  0",
				nonFiniteExitCode: "Command result\n\nx Failed",
				oversizedBarWidth: "[##########----------] 50% (50/100)",
				nonFiniteProgress: "[--------------------] 0% (0/100)",
				nonFiniteStepPosition: "1/2 ... Read\n2/2 - Write",
				nonFiniteSparkline: "",
				wholeDoubleSparkline: "latest=-9999999999999998 min=-9999999999999998 max=9999999999999998",
				largeProgressCount: "[#] 100% (9007199254740992/9007199254740993)",
			});
		} finally {
			rmSync(directory, { force: true, recursive: true });
		}
	}, 40_000);
});
