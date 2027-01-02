import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { which } from "bun";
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

// Compile the same adapter source that Swift users import.
const swiftAdapterSource = "adapters/swift/Sources/CliStyle/CliStyle.swift";

// Compare the whole stderr stream, including the warning's final newline.
const missingCommandWarning =
	"Warning: the cli-style command is not available, so this output is unstyled.\n";

// Exercise the system Bash separately even when PATH points to a newer version.
const adapterShells = ["bash"];

if (existsSync("/bin/bash")) {
	adapterShells.push("/bin/bash");
}
if (which("zsh")) {
	adapterShells.push("zsh");
}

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
 * Run a fresh Python process so the warning state starts empty for each test.
 *
 * @param  {string[]}  source
 *     Python source lines to execute.
 * @param  {string[]}  args
 *     Arguments supplied to the Python fixture via sys.argv.
 * @returns  {object}
 *     The exit status and captured streams.
 */
function runPython(source, args = []) {
	return spawnSync("python3", ["-c", source.join("\n"), ...args], {
		encoding: "utf8",
		env: forcedColourEnv,
		killSignal: "SIGKILL",
		timeout: pythonSpawnTimeout,
	});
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
 *     Nothing when the command succeeded; throws with the signal or exit code and stderr when it
 *     failed, so a failing Swift run can be diagnosed from the test log alone.
 */
function expectSwiftCommandSuccess(result, description) {
	if (result.status !== 0) {
		// A process killed by a signal has no exit code.
		const termination = result.signal ? `signal ${result.signal}` : `exit code ${result.status}`;
		// Show whether the process printed any diagnostics before stopping.
		const stderr = result.stderr.trim() || "(no stderr output)";

		throw new Error(`${description} failed with ${termination}: ${stderr}`);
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

	describe.each(adapterShells)("Bash adapter in %s", (shell) => {
		/**
		 * Source the adapter in a shell with strict error handling and run a script.
		 *
		 * @param  {string}  script
		 *     Commands to run after sourcing the adapter.
		 * @param  {object}  [options]
		 *     Extra options for the subprocess.
		 * @returns  {object}
		 *     The subprocess exit code and output streams.
		 */
		function runAdapter(script, options = {}) {
			return spawnSync(
				shell,
				["-c", `set -euo pipefail\nsource adapters/bash/cli-style.sh\n${script}`],
				{
					encoding: "utf8",
					killSignal: "SIGKILL",
					timeout: 2_000,
					...options,
				},
			);
		}

		test("passes fields and ordered options to any renderer without reading stdin", () => {
			const result = runAdapter(
				[
					"show_input() { printf '%s\\n' \"$@\"; cat; }",
					'CLI_STYLE_BIN=show_input cli_style_render future-renderer --width 80 lines+="First line" label="a := b" lines+= --width=80 count:=3 lines+="Last line" value=x=y',
					"IFS= read -r remaining",
					"printf '%s\\n' \"$remaining\"",
				].join("\n"),
				{ input: "stdin is still available\n" },
			);

			expect(result.error).toBeUndefined();
			expect(result.status).toBe(0);
			expect(result.stderr).toBe("");

			const [command, renderer, width, widthValue, widthOption, json, remaining] = result.stdout
				.trimEnd()
				.split("\n");

			expect([command, renderer, width, widthValue, widthOption]).toEqual([
				"render",
				"future-renderer",
				"--width",
				"80",
				"--width=80",
			]);

			expect(JSON.parse(json)).toEqual({
				lines: ["First line", "", "Last line"],
				label: "a := b",
				count: 3,
				value: "x=y",
			});

			expect(remaining).toBe("stdin is still available");
		});

		test("renders fields through the installed command entry point", () => {
			const result = runAdapter(
				'CLI_STYLE_BIN="$PWD/bin/cli-style.js" cli_style_render status type=success label="Build passed" --plain',
			);

			expect(result.error).toBeUndefined();
			expect(result.status).toBe(0);
			expect(result.stdout).toBe("OK Build passed\n");
			expect(result.stderr).toBe("");
		});

		test("preserves the command's diagnostic and exit code for invalid raw JSON", () => {
			const result = runAdapter(
				'CLI_STYLE_BIN="$PWD/bin/cli-style.js" cli_style_render status type=success label:=nope',
				{ env: forcedColourEnv },
			);

			expect(result.error).toBeUndefined();
			expect(result.status).toBe(65);
			expect(result.stdout).toBe("");
			expect(result.stderr).toContain("Render input must be valid JSON.");
			expect(result.stderr).not.toContain("\u001b");
		});

		test("escapes control characters in a named renderer's text", () => {
			const text = Array.from({ length: 31 }, (_, index) => String.fromCharCode(index + 1)).join(
				"",
			);

			const result = runAdapter('CLI_STYLE_BIN=/missing/cli-style cli_style_hint "$MESSAGE"', {
				env: { ...process.env, MESSAGE: text },
			});

			expect(result.error).toBeUndefined();
			expect(result.status).toBe(0);
			expect(result.stderr).toBe(missingCommandWarning);
			expect(JSON.parse(result.stdout)).toEqual({ message: text });
		});

		test("prints piped JSON unchanged when the command is missing", () => {
			const input = '  {\n  "label": "Build passed"\n}\n\n';

			const result = runAdapter("CLI_STYLE_BIN=/missing/cli-style cli_style_render status", {
				input,
			});

			expect(result.error).toBeUndefined();
			expect(result.status).toBe(0);
			expect(result.stdout).toBe(input);
			expect(result.stderr).toBe(missingCommandWarning);
		});

		test("passes prebuilt JSON and flag values containing an equals sign", () => {
			const result = runAdapter(
				[
					"show_input() { printf '%s\\n' \"$@\"; cat; }",
					'CLI_STYLE_BIN=show_input cli_style_render_json future-renderer "{}" --option x=y',
				].join("\n"),
			);

			expect(result.error).toBeUndefined();
			expect(result.status).toBe(0);
			expect(result.stdout).toBe("render\nfuture-renderer\n--option\nx=y\n{}\n");
			expect(result.stderr).toBe("");
		});

		test.each([126, 127])("prints one line of JSON when the command exits %i", (exitCode) => {
			const result = runAdapter(
				[
					`unavailable() { printf '%s\\n' 'Cannot start' >&2; return ${exitCode}; }`,
					"CLI_STYLE_BIN=unavailable cli_style_render status 'label=Build passed' count:=3",
				].join("\n"),
			);

			expect(result.error).toBeUndefined();
			expect(result.status).toBe(0);
			expect(result.stdout).toBe('{"label":"Build passed","count":3}\n');
			expect(result.stderr).toBe(`Cannot start\n${missingCommandWarning}`);
		});

		test.skipIf(!which("script") || !["darwin", "linux"].includes(process.platform))(
			"reports missing input without waiting for terminal input",
			() => {
				const commands = [
					"set -euo pipefail",
					"source adapters/bash/cli-style.sh",
					"[[ -t 0 ]]",
					'exit_code=0; CLI_STYLE_BIN="$PWD/bin/cli-style.js" cli_style_render status --plain || exit_code=$?',
					'[[ "$exit_code" == 64 ]]',
					"exit_code=0; CLI_STYLE_BIN=/missing/cli-style cli_style_render status || exit_code=$?",
					'[[ "$exit_code" == 127 ]]',
					'printf "%s\\n" "Both exit codes matched"',
				].join("\n");

				const terminalArgs =
					process.platform === "darwin"
						? ["-q", "/dev/null", shell, "-c", commands]
						: ["-qc", `${shell} -c '${commands}'`, "/dev/null"];

				const result = spawnSync("script", terminalArgs, {
					encoding: "utf8",
					input: "",
					killSignal: "SIGKILL",
					timeout: 2_000,
				});

				expect(result.error).toBeUndefined();
				expect(result.status).toBe(0);
				expect(result.stdout).toContain("Pipe a JSON object into cli-style render.");
				expect(result.stdout).toContain("cli-style binary not found: /missing/cli-style");
				expect(result.stdout).toContain("Both exit codes matched");
				expect(result.stdout).not.toContain(missingCommandWarning.trimEnd());
				expect(result.stderr).toBe("");
			},
		);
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

	test("Python adapter raises the command's render diagnostic without colour", () => {
		// The chip renderer rejects a numeric label after the command reads valid JSON.
		const result = runPython([
			"import sys",
			"from adapters.python.cli_style import CliStyle, CliStyleRenderError",
			"ui = CliStyle(binary='./bin/cli-style.js')",
			"try:",
			"    ui.render('chip', {'label': 4})",
			"except CliStyleRenderError as error:",
			"    sys.exit(str(error))",
		]);

		expect(result.error).toBeUndefined();
		expect(result.status).toBe(1);
		expect(result.stdout).toBe("");
		expect(result.stderr).toMatch(/\bTypeError:[\s\S]*\bat [^\r\n]*chip\.js:\d+:\d+/u);
		expect(result.stderr).not.toContain("\u001b");
		expect(result.stderr).not.toContain(missingCommandWarning);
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

	test("Python forwards an unfamiliar renderer and preserves argument order", () => {
		// The fixture echoes the arguments and payload, then leaves a newline in the render.
		const script = "#!/bin/sh\nprintf '%s\\n' \"$@\"\n/bin/cat\nprintf '\\n\\n'\n";

		// Exercise the class and both compatibility entry points against the same command.
		const result = runPython(
			[
				"import json",
				"import sys",
				"from pathlib import Path",
				"from tempfile import TemporaryDirectory",
				"from adapters.python.cli_style import CliStyle, render, status",
				"with TemporaryDirectory() as directory:",
				"    binary = Path(directory) / 'cli-style'",
				"    binary.write_text(sys.argv[1], encoding='utf-8')",
				"    binary.chmod(0o700)",
				"    ui = CliStyle(['--width', '80', '--profile', 'ci'], str(binary))",
				"    direct = ui.render('future-renderer', {'label': 'Build'}, ['--future-mode', 'with spaces', '--profile=human', '--width', '120'])",
				"    legacy = dict(binary=str(binary), profile='ci', width=80, plain=True, no_colour=True, no_unicode=True, extra_args=['--profile=human'], raise_on_missing=True)",
				"    generic = render('status', {'type': 'success', 'label': 'Build', 'detail': ''}, **legacy)",
				"    named = status('success', 'Build', **legacy)",
				"    print(json.dumps([direct.split('\\n'), generic.split('\\n'), named.split('\\n')]))",
			],
			[script],
		);

		expect(result.error).toBeUndefined();
		expect(result.status).toBe(0);
		expect(result.stderr).toBe("");

		// Both legacy calls supply identical fields and flags in the original order.
		const legacyOutput = [
			"render",
			"status",
			"--profile",
			"ci",
			"--width",
			"80",
			"--plain",
			"--no-colour",
			"--no-unicode",
			"--profile=human",
			'{"type": "success", "label": "Build", "detail": ""}',
			"",
		];

		expect(JSON.parse(result.stdout)).toEqual([
			[
				"render",
				"future-renderer",
				"--width",
				"80",
				"--profile",
				"ci",
				"--future-mode",
				"with spaces",
				"--profile=human",
				"--width",
				"120",
				'{"label": "Build"}',
				"",
			],
			legacyOutput,
			legacyOutput,
		]);
	});

	test("Python returns indented JSON and warns once across threads and instances", () => {
		// Use ordered, nested fields and Unicode so the test checks the returned text exactly.
		const result = runPython([
			"import json",
			"from concurrent.futures import ThreadPoolExecutor",
			"from adapters.python.cli_style import CliStyle, render",
			"binary = '/missing/cli-style'",
			"data = {'zeta': ['Café'], 'alpha': {'ready': True}}",
			"with ThreadPoolExecutor(max_workers=4) as executor:",
			"    instances = [CliStyle(binary=binary) for _ in range(8)]",
			"    results = list(executor.map(lambda ui: ui.render('future-renderer', data), instances))",
			"print(json.dumps(results + [render('future-renderer', data, binary=binary)]))",
		]);

		expect(result.error).toBeUndefined();
		expect(result.status).toBe(0);
		expect(result.stderr).toBe(missingCommandWarning);

		// The fallback preserves the input order and returns text without a final newline.
		const expected = [
			"{",
			'  "zeta": [',
			'    "Café"',
			"  ],",
			'  "alpha": {',
			'    "ready": true',
			"  }",
			"}",
		].join("\n");

		expect(JSON.parse(result.stdout)).toEqual(Array(9).fill(expected));
	});

	test("Python strict calls raise without writing the missing-command warning", () => {
		// Cover strict handling on the class and through a named function.
		const result = runPython([
			"from adapters.python.cli_style import CliStyle, CliStyleNotFoundError, status",
			"binary = '/missing/cli-style'",
			"ui = CliStyle(binary=binary, raise_on_missing=True)",
			"for call in (lambda: ui.render('status', {}), lambda: status('success', binary=binary, raise_on_missing=True)):",
			"    try:",
			"        call()",
			"    except CliStyleNotFoundError as error:",
			"        print(error)",
			"    else:",
			"        raise SystemExit(1)",
		]);

		expect(result.error).toBeUndefined();
		expect(result.status).toBe(0);
		expect(result.stdout).toBe("cli-style binary not found: /missing/cli-style\n".repeat(2));
		expect(result.stderr).toBe("");
	});

	test("Python rejects invalid JSON input whether or not the command exists", () => {
		const result = runPython([
			"from adapters.python.cli_style import CliStyle",
			"for binary in ('./bin/cli-style.js', '/missing/cli-style'):",
			"    ui = CliStyle(binary=binary, raise_on_missing=True)",
			"    for value, expected in ((object(), TypeError), (float('nan'), ValueError)):",
			"        try:",
			"            ui.render('chip', {'label': value})",
			"        except expected as error:",
			"            print(error)",
			"        else:",
			"            raise SystemExit(1)",
		]);

		expect(result.error).toBeUndefined();
		expect(result.status).toBe(0);
		expect(result.stderr).toBe("");
		// The same encoding errors must reach callers on both paths.
		const [unsupported, nonFinite, ...missing] = result.stdout.trimEnd().split("\n");

		expect(unsupported).toContain("Object of type object is not JSON serializable");
		expect(nonFinite).toContain("Out of range float values are not JSON compliant");
		expect(missing).toEqual([unsupported, nonFinite]);
	});

	// A missing interpreter can be reported by the operating system or a launcher.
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
		"Python returns JSON or raises when cli-style cannot start ($failure)",
		({ script, reason }) => {
			// Put the executable on an isolated search path to exercise default command lookup.
			const result = runPython(
				[
					"import os",
					"import sys",
					"from pathlib import Path",
					"from tempfile import TemporaryDirectory",
					"from adapters.python.cli_style import CliStyle, CliStyleNotFoundError, row, status",
					"with TemporaryDirectory() as directory:",
					"    binary = Path(directory) / 'cli-style'",
					"    binary.write_text(sys.argv[1], encoding='utf-8')",
					"    binary.chmod(0o700)",
					"    os.environ['PATH'] = directory",
					"    print(status('success', 'Build passed', '184 tests'))",
					"    print(row('Build', 'Ready'))",
					"    try:",
					"        CliStyle(raise_on_missing=True).render('status', {})",
					"    except CliStyleNotFoundError as error:",
					"        print(error)",
					"    else:",
					"        raise SystemExit(1)",
				],
				[script],
			);

			expect(result.error).toBeUndefined();
			expect(result.status).toBe(0);
			expect(result.stderr).toBe(missingCommandWarning);
			expect(result.stdout).toStartWith(
				[
					"{",
					'  "type": "success",',
					'  "label": "Build passed",',
					'  "detail": "184 tests"',
					"}",
					"{",
					'  "label": "Build",',
					'  "value": "Ready",',
					'  "result": "",',
					'  "wrap": true',
					"}",
					"cli-style could not start. ",
				].join("\n"),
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
				failure: "a two-line error and exit code 127",
				script:
					"#!/bin/sh\nprintf 'Interpreter was not found.\\nCheck the first line of the script.\\n' >&2\nexit 127\n",
				reason: "Interpreter was not found.\nCheck the first line of the script.",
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
					'    let throwsWhenMissing = arguments[3] == "true"',
					"    let ui = CliStyle(binary: arguments[1], throwsWhenMissing: throwsWhenMissing)",
					'    let padding = String(repeating: "x", count: Int(arguments[2]) ?? 0)',
					"    do {",
					'      print(try ui.render("status", ["type": "success", "label": "Build passed", "padding": padding]))',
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
				["-o", swiftBinaryPath, swiftAdapterSource, swiftSourcePath],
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
						expect(result.stderr).toBe(
							isRejected || throwsWhenMissing ? "" : missingCommandWarning,
						);

						if (isRejected) {
							expect(result.stdout).toBe(`renderFailed: ${reason}\n`);
						} else if (throwsWhenMissing) {
							// The system's error message varies by platform and can span several lines.
							expect(result.stdout).toMatch(/^notFound: cli-style could not start\. .+\n$/su);

							if (reason) {
								expect(result.stdout).toContain(reason);
							}
						} else {
							expect(JSON.parse(result.stdout)).toEqual({
								label: "Build passed",
								padding: "x".repeat(inputSize),
								type: "success",
							});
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
						"    // The stdout fixture reads this payload only after it writes its output.",
						'    let padding = String(repeating: "x", count: Int(CommandLine.arguments[2]) ?? 0)',
						"    let ui = CliStyle(binary: CommandLine.arguments[1])",
						"    do {",
						'      print(try ui.render("status", ["padding": padding]))',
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
					["-o", swiftBinaryPath, swiftAdapterSource, swiftSourcePath],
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
						'    let ui = CliStyle(options: ["--plain"], binary: "./bin/cli-style.js")',
						'    let output = try ui.render("status", ["type": "success", "label": "Build passed", "detail": "184 tests"])',
						"    print(output)",
						"  }",
						"}",
						"SWIFT",
						`swiftc -o "${swiftBinaryPath}" ${swiftAdapterSource} "${swiftSourcePath}" && "${swiftBinaryPath}"`,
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
						'    let options = width.map { ["--width", String($0)] } ?? []',
						'    let ui = CliStyle(binary: "./bin/cli-style.js")',
						"",
						"    do {",
						'      _ = try ui.render("chip", ["label": label], options: options)',
						"    } catch CliStyleError.renderFailed(let message) {",
						'      FileHandle.standardError.write(Data((message + "\\n").utf8))',
						"    }",
						"  }",
						"}",
						"SWIFT",
						`swiftc -o "${binaryPath}" ${swiftAdapterSource} "${sourcePath}" && exec "${binaryPath}"`,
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

	test("Swift help uses the width from the call and preserves both blank lines", () => {
		// The temporary folder holds the Swift runner's source and compiled executable.
		const temporaryDirectory = mkdtempSync(join(tmpdir(), "cli-style-swift-"));
		// The test executable reads help content from stdin.
		const swiftBinaryPath = join(temporaryDirectory, "help-runner");
		// The source file holds the entry point for the test executable.
		const swiftSourcePath = join(temporaryDirectory, "help-runner.swift");
		// A narrow width exercises the stacked option layout.
		const width = 32;
		// The default width leaves enough room to show options side by side.
		const defaultWidth = 120;

		try {
			// Print exactly what the adapter returns, including its surrounding blank lines.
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
						"    let content = try JSONSerialization.jsonObject(with: input) as? [String: Any] ?? [:]",
						`    let ui = CliStyle(options: ["--profile", "plain", "--width", "${defaultWidth}"], binary: "./bin/cli-style.js")`,
						`    let output = try ui.render("help", content, options: ["--width", "${width}"])`,
						'    print(output, terminator: "")',
						"  }",
						"}",
						"SWIFT",
						`swiftc -o "${swiftBinaryPath}" ${swiftAdapterSource} "${swiftSourcePath}" && exec "${swiftBinaryPath}"`,
					].join("\n"),
				],
				{ encoding: "utf8", input: JSON.stringify(helpContent), timeout: 30000 },
			);

			// Compare against the same fixture rendered directly by JavaScript.
			const ui = createCliStyle({ profile: "plain", width });
			// A wider layout makes this comparison sensitive to which width wins.
			const defaultUi = createCliStyle({ profile: "plain", width: defaultWidth });

			expectSwiftCommandSuccess(result, "Swift help command");
			expect(result.stderr).toBe("");
			expect(result.stdout).not.toBe(defaultUi.help(helpContent));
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
						`swiftc -emit-library -emit-module -module-name CliStyle -emit-module-path "${modulePath}" -o "${libraryPath}" ${swiftAdapterSource}`,
						`cat > "${swiftSourcePath}" <<'SWIFT'`,
						"import CliStyle",
						"@main",
						"struct Runner {",
						"  /// Reuse the adapter from a static constant in a separate module.",
						'  static let ui = CliStyle(options: ["--plain"], binary: "./bin/cli-style.js")',
						"  static func main() throws {",
						'    let output = try ui.render("status", ["type": "success", "label": "Build passed"])',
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
						"    var options: [String] = []",
						'    switch ProcessInfo.processInfo.environment["CLI_STYLE_TEST_MODE"] {',
						'    case "plain":',
						'      options = ["--plain"]',
						'    case "no-colour":',
						'      options = ["--no-colour"]',
						'    case "no-color":',
						'      options = ["--no-color"]',
						"    default:",
						"      break",
						"    }",
						'    let ui = CliStyle(options: options, binary: "./bin/cli-style.js")',
						'    let output = try ui.render("status", ["type": "success", "label": "Build passed", "detail": "184 tests"])',
						"    print(output)",
						"  }",
						"}",
						"SWIFT",
						`swiftc -o "${swiftBinaryPath}" ${swiftAdapterSource} "${swiftSourcePath}"`,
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
						'    let ui = CliStyle(binary: "./bin/cli-style.js")',
						'    let output = try ui.render("status", ["type": "success", "label": "Build passed", "detail": "184 tests"])',
						"    print(output)",
						"  }",
						"}",
						"SWIFT",
						`swiftc -o "${swiftBinaryPath}" ${swiftAdapterSource} "${swiftSourcePath}"`,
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

	test("Swift adapter forwards default arguments before call arguments unchanged", () => {
		// The fake executable reports each argument so the test can see its order and boundaries.
		const directory = mkdtempSync(join(tmpdir(), "cli-style-swift-arguments-"));
		const sourcePath = join(directory, "runner.swift");
		const binaryPath = join(directory, "runner");
		const commandPath = join(directory, "cli-style");

		try {
			writeFileSync(commandPath, ["#!/bin/sh", "printf '%s\\n' \"$@\"", "cat", ""].join("\n"), {
				mode: 0o700,
			});

			writeFileSync(
				sourcePath,
				[
					"@main",
					"struct Runner {",
					"  static func main() throws {",
					'    let defaults = ["--width", "80", "--no-colour"]',
					"    let ui: CliStyle",
					"    if CommandLine.arguments.count > 1 {",
					"      ui = CliStyle(options: defaults, binary: CommandLine.arguments[1], throwsWhenMissing: true)",
					"    } else {",
					"      ui = CliStyle(options: defaults, throwsWhenMissing: true)",
					"    }",
					'    let options = ["--future-mode", "with spaces", "--width", "120"]',
					'    let output = try ui.render("future-renderer", ["label": "Build"], options: options)',
					"    print(output)",
					"  }",
					"}",
				].join("\n"),
			);

			// Build once, then put a separate limit on the subprocess that uses the fake command.
			const compilation = spawnSync("swiftc", ["-o", binaryPath, swiftAdapterSource, sourcePath], {
				encoding: "utf8",
				timeout: 60_000,
			});

			expectSwiftCommandSuccess(compilation, "Swift option forwarding runner compilation");

			const result = spawnSync(binaryPath, [commandPath], { encoding: "utf8", timeout: 10_000 });

			expectSwiftCommandSuccess(result, "Swift option forwarding runner");
			expect(result.stderr).toBe("");
			expect(result.stdout.split("\n")).toEqual([
				"render",
				"future-renderer",
				"--width",
				"80",
				"--no-colour",
				"--future-mode",
				"with spaces",
				"--width",
				"120",
				'{"label":"Build"}',
				"",
			]);

			// Find the fixture by name and keep the system directories for its call to cat.
			const defaultCommand = spawnSync(binaryPath, [], {
				encoding: "utf8",
				env: { ...process.env, PATH: `${directory}:/usr/bin:/bin` },
				timeout: 10_000,
			});

			expectSwiftCommandSuccess(defaultCommand, "Swift option forwarding with cli-style on PATH");
			expect(defaultCommand.stderr).toBe("");
			expect(defaultCommand.stdout).toBe(result.stdout);
		} finally {
			rmSync(directory, { force: true, recursive: true });
		}
	}, 90_000);

	test("Swift adapter returns sorted JSON and warns once across two values when cli-style is missing", () => {
		// The executable inside this directory is deliberately absent.
		const directory = mkdtempSync(join(tmpdir(), "cli-style-swift-missing-"));
		const sourcePath = join(directory, "runner.swift");
		const binaryPath = join(directory, "runner");
		const missingPath = join(directory, "missing-cli-style");

		try {
			writeFileSync(
				sourcePath,
				[
					"import Dispatch",
					"import Foundation",
					"",
					"@main",
					"struct Runner {",
					"  static func main() throws {",
					"    let binary = CommandLine.arguments[1]",
					'    let data = ["value": "/path/to/project", "label": "Build"]',
					"    switch CommandLine.arguments[2] {",
					'    case "invalid":',
					"      try reportInvalidInput(binary: binary)",
					"      return",
					'    case "strict":',
					"      try reportMissingCommand(data, binary: binary)",
					"      return",
					"    default:",
					"      break",
					"    }",
					"",
					"    // Let several threads encounter the missing command before checking the JSON.",
					"    let ui = CliStyle(binary: binary)",
					"    DispatchQueue.concurrentPerform(iterations: 16) { _ in",
					"      do {",
					'        _ = try ui.render("row", data)',
					"      } catch {",
					'        fatalError("Expected JSON, got \\(error)")',
					"      }",
					"    }",
					'    let plainUi = CliStyle(options: ["--plain"], binary: binary)',
					'    print(try plainUi.render("row", data))',
					"  }",
					"",
					"  /// Print the diagnostic from a missing executable with JSON fallback disabled.",
					"  static func reportMissingCommand(_ data: [String: Any], binary: String) throws {",
					"    let ui = CliStyle(binary: binary, throwsWhenMissing: true)",
					"    do {",
					'      _ = try ui.render("row", data)',
					'      fatalError("Expected notFound")',
					"    } catch CliStyleError.notFound(let message) {",
					'      print("notFound: \\(message)")',
					"    }",
					"  }",
					"",
					"  /// Exercise invalid input before the adapter tries to resolve the command.",
					"  static func reportInvalidInput(binary: String) throws {",
					"    let ui = CliStyle(binary: binary)",
					"    do {",
					'      _ = try ui.render("row", ["label": Date()])',
					'      fatalError("Expected invalidInput")',
					"    } catch CliStyleError.invalidInput(let message) {",
					'      print("invalidInput: \\(message)")',
					"    }",
					"  }",
					"}",
				].join("\n"),
			);

			// The same runner exercises invalid input with either command path.
			const compilation = spawnSync("swiftc", ["-o", binaryPath, swiftAdapterSource, sourcePath], {
				encoding: "utf8",
				timeout: 60_000,
			});

			expectSwiftCommandSuccess(compilation, "Swift missing command runner compilation");

			for (const binary of [missingPath, "./bin/cli-style.js"]) {
				const invalid = spawnSync(binaryPath, [binary, "invalid"], {
					encoding: "utf8",
					timeout: 10_000,
				});

				expectSwiftCommandSuccess(invalid, `Swift invalid input with ${binary}`);
				expect(invalid.stdout).toBe("invalidInput: data is not JSON-serialisable\n");
				expect(invalid.stderr).toBe("");
			}

			const strict = spawnSync(binaryPath, [missingPath, "strict"], {
				encoding: "utf8",
				timeout: 10_000,
			});

			expectSwiftCommandSuccess(strict, "Swift missing command runner with throwsWhenMissing");
			expect(strict.stdout).toBe("notFound: cli-style binary not found: " + missingPath + "\n");
			expect(strict.stderr).toBe("");

			const result = spawnSync(binaryPath, [missingPath, "fallback"], {
				encoding: "utf8",
				timeout: 10_000,
			});

			expectSwiftCommandSuccess(result, "Swift missing command runner");
			expect(result.stdout).toBe(
				["{", '  "label" : "Build",', '  "value" : "/path/to/project"', "}", ""].join("\n"),
			);
			expect(result.stderr).toBe(missingCommandWarning);
		} finally {
			rmSync(directory, { force: true, recursive: true });
		}
	}, 90_000);
});
