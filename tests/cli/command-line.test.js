import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";

// Resolve the command and fixture files independently of the test runner's working directory.
const projectRoot = join(import.meta.dir, "../..");
// Use a stable terminal width and profile when asserting redirected output.
const terminalEnv = { ...process.env, CI: "0", COLUMNS: "100", FORCE_COLOR: "0", NO_COLOR: "1" };

describe("Root command help", () => {
	test.each([{ args: [] }, { args: ["--help"] }, { args: ["-h"] }, { args: ["--plain", "--"] }])(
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
			expect(result.stdout).toContain("Run cli-style gallery --help to see the gallery options.");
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
						{ heading: "Options", rows: expect.any(Array) },
					],
					examples: [
						"cli-style list",
						"cli-style describe status",
						"cli-style gallery --section patterns",
					],
					hint: "Run cli-style gallery --help to see the gallery options.",
					warnings: [],
				},
			});
		},
	);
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
			"\n\ni Hint: Run cli-style --no-colour list, or cli-style --help to see every option.\n",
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
		expect(result.stderr).toEndWith("\n\ni Hint: Run cli-style --help to see every option.\n");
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

test("Accepts the no-color alias before a command", () => {
	expect(runCli(["--no-color", "describe", "status"])).toEqual({
		exitCode: 0,
		stderr: "",
		stdout: expect.stringContaining("JavaScript: status"),
	});
});

test("Runs a command after the end-of-options separator", () => {
	expect(runCli(["--plain", "--", "describe", "status"])).toEqual({
		exitCode: 0,
		stderr: "",
		stdout: expect.stringContaining("JavaScript: status"),
	});
});

test.each([
	["list", "--oops", "--json", "Usage: cli-style list"],
	["describe", "invented", "--json", "Unknown renderer: invented"],
	["render", "status", "--json", "Render does not support json output"],
	["gallery", "--json", "Gallery does not support json output"],
	["adapter-path", "invented", "--json", "Unknown adapter: invented"],
])("Keeps plain-text errors from %s in JSON mode", (...argsAndMessage) => {
	// The last table cell is the expected error message.
	const message = argsAndMessage.pop();

	expect(runCli(argsAndMessage)).toEqual({ exitCode: 1, stdout: "", stderr: `${message}\n` });
});

test("Reports a broken command import while root help remains available", () => {
	// Replace a command module in isolation, so the real checkout stays runnable.
	const fixture = mkdtempSync(join(tmpdir(), "cli-style-command-line-"));

	// Match Bun's diagnostic and the frame for the module we broke.
	const loadFailure =
		/^error: Test command module failed to load\r?\n[ \t]+at [^\r\n]*[/\\]src[/\\]cli[/\\]render-command\.js:\d+:\d+/mu;

	try {
		cpSync(join(projectRoot, "bin"), join(fixture, "bin"), { recursive: true });
		cpSync(join(projectRoot, "src"), join(fixture, "src"), { recursive: true });
		symlinkSync(join(projectRoot, "node_modules"), join(fixture, "node_modules"), "junction");
		writeFileSync(
			join(fixture, "src/cli/render-command.js"),
			'throw new Error("Test command module failed to load");\n',
		);

		expect(runCli(["--help"], fixture)).toEqual({
			exitCode: 0,
			stderr: "",
			stdout: expect.stringContaining("% cli-style <command> [options]"),
		});

		expect(runCli(["render", "status"], fixture)).toEqual({
			exitCode: 1,
			stderr: expect.stringMatching(loadFailure),
			stdout: "",
		});

		const result = runCli(["--json", "render", "status"], fixture);

		expect(result).toEqual({
			exitCode: 1,
			stderr: expect.stringMatching(loadFailure),
			stdout: expect.any(String),
		});
		expect(readJsonLine(result.stdout)).toEqual({
			ok: false,
			error: { code: "COMMAND_LOAD_FAILED", message: 'Could not load the "render" command.' },
		});
	} finally {
		rmSync(fixture, { recursive: true, force: true });
	}
});

/**
 * Run the real entry point with redirected output and closed input.
 *
 * @param  {string[]}  args
 *     Arguments to pass after the binary.
 * @param  {string}  root
 *     The package directory or an isolated copy of it.
 * @returns  {{exitCode: number|null, stderr: string, stdout: string}}
 *     The process exit code and both output streams. A signal leaves the exit code null.
 */
function runCli(args, root = projectRoot) {
	// A hung process fails the test instead of waiting for terminal input.
	const result = spawnSync(process.execPath, [join(root, "bin/cli-style.js"), ...args], {
		cwd: root,
		encoding: "utf8",
		env: terminalEnv,
		killSignal: "SIGKILL",
		stdio: ["ignore", "pipe", "pipe"],
		timeout: 2_000,
	});

	expect(result.error).toBeUndefined();

	return { exitCode: result.status, stderr: result.stderr, stdout: result.stdout };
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
