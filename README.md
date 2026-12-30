# CLI style

Shared terminal output styles for local tools, diagnostics, agent-facing reports, and package CLIs.

```js
import { createCliStyle, hint, status } from "@lewishowles/cli-style";

const ui = createCliStyle();

ui.print(status("success", "Ready to build", ui.options));
ui.print(hint("The build will take a moment.", ui.options));

await ui.spinner.run("Building", async () => {
	await new Promise((resolve) => setTimeout(resolve, 1000));
});
```

The package includes TypeScript declarations, so editors show typed signatures for `createCliStyle` and its methods with nothing extra to install.

Use it directly from JavaScript, or call the same renderers from Bash, Python, and Swift through the `cli-style` binary.

## Requirements

- The JavaScript library runs on Node.js 20 or newer, or on Bun.
- The installed `cli-style` command requires Node.js 20 or newer for direct use. With only Bun, use `bunx --bun @lewishowles/cli-style`, or run a package script that uses the command with `bun run --bun <script>`.
- The standalone `cli-style` binary runs without Node.js or Bun installed.
- Building the standalone binary requires Bun.

## Install

For Node.js projects, install with npm:

```bash
npm install @lewishowles/cli-style
```

For Bun projects, install with Bun:

```bash
bun add @lewishowles/cli-style
```

Python projects can install the published package from PyPI:

```bash
pip install lewishowles-cli-style
```

They can also install the adapter from a local path with `uv`:

```bash
uv add --editable ../cli-style/adapters/python
```

Or install it straight from this repository:

```bash
uv add "lewishowles-cli-style @ git+https://github.com/lewishowles/cli-style.git#subdirectory=adapters/python"
```

Swift projects can add `adapters/swift` as a local package dependency and use its `CliStyle` product.

The Bash, Python, and Swift adapters look for `cli-style` on `PATH`. The command from the JavaScript package also needs Node.js 20 or newer on `PATH`. To select a command installed inside your project, set `CLI_STYLE_BIN` in Bash, pass `binary=` in Python, or pass `binary:` in Swift's `CliStyleOptions`.

To use the standalone binary, add its directory to `PATH`.

```bash
export PATH="/path/to/cli-style/bin:$PATH"
```

Use Bun to build and check a standalone binary:

```bash
bun run build:binary
bun run smoke:binary
```

Create a binary install tarball:

```bash
bun run package:binary
tar -tzf dist/release/cli-style-*.tar.gz
```

The package contains `bin/cli-style` and `adapters/`.

## Choose an integration

All renderers return text. JavaScript imports functions directly. CLI, Bash, Python, and Swift integrations pass JSON-compatible data to a named renderer.

The help screen starts and ends with a blank line. Other renderers return strings without a trailing newline, and callers add any blank lines they need around those blocks. The CLI adds one newline to the rendered text.

### JavaScript

Create the `ui` instance at the CLI entrypoint, then pass `ui.options` to renderers. That keeps flag, environment, stream, colour, Unicode, and width detection in one place.

```js
import { createCliStyle, status } from "@lewishowles/cli-style";

const ui = createCliStyle({
	argv: process.argv.slice(2),
	env: process.env,
	stdout: process.stdout,
});

const output = status("success", "184 tests", {
	...ui.options,
	label: "Build passed",
});

ui.print(output);
```

Renderer methods return strings. `ui.print()`, `ui.write()`, and CLI commands handle stdout and stderr.

Use `ui.text(role, value)` to style a piece of text by its purpose. For example, `ui.text("heading", "Options")` uses the accent colour. The available roles are:

| Role          | Use for                                  |
| ------------- | ---------------------------------------- |
| `title`       | The main title, in bold accent colour.   |
| `heading`     | A section heading, in accent colour.     |
| `command`     | A command name, in bold.                 |
| `placeholder` | A replaceable value in a command, muted. |
| `secondary`   | Supporting text, muted.                  |
| `annotation`  | A short note beside a value, muted.      |
| `prompt`      | A prompt marker before a command, muted. |
| `hint`        | A closing suggestion, muted and italic.  |
| `text`        | Ordinary text without added styling.     |

Set the title and heading accent with `createCliStyle({ accent })`. Each colour can be a theme colour name, an `ansi-256:N` value (N from 0 to 255), or a six-digit hex value. Pass one colour for both themes, such as `accent: "ansi-256:25"`, or a pair such as `accent: { light: "ansi-256:30", dark: "ansi-256:116" }`. An invalid colour or an incomplete pair throws a `TypeError`. Hex colours such as `#123456` need a truecolour terminal to display as intended.

Use `ui.help()` to render command help from data:

```js
ui.print(
	ui.help({
		title: "project-tool",
		tagline: "Inspect project files and checks.",
		usage: "project-tool check <path> [options]",
		sections: [
			{
				heading: "commands",
				rows: [
					{ term: "check <path>", description: "Inspect a project path." },
					{ term: "list", description: "List available project checks." },
				],
			},
		],
		examples: ["project-tool check src/"],
		hint: "Run project-tool --help for more commands.",
	}),
);
```

The renderer capitalises section headings, starts every description in a section at the same column, and wraps the tagline, descriptions and hint to the terminal width. When that column would be narrower than 20 characters, each description moves onto its own line under its term. A row can also take an `annotation`, shown dimmed after its description. Usage and example lines start with a `%` prompt, dim their `<value>` and `[optional]` parts, and never wrap, so they can be copied whole. The `json` profile returns the input data unchanged. `cli-style --help` and every command's `--help` use the same layout. Run `cli-style gallery --fixture help --variants` to see it under each gallery variant.

Pass the same content to `cli-style render help` as JSON on stdin, or use `cli_style.help(...)` in Python and `CliStyle.help(...)` in Swift. The `render help` command and both help functions need a `cli-style` command newer than 0.20.0. `ui.text` and the `accent` option are available only in JavaScript.

For renderers that accept a `width` field, the width in the JSON payload takes priority. Otherwise, `cli-style render` uses the first available value from `--width`, `stdout.columns`, a positive `COLUMNS`, and the default of `80`, in that order.

### CLI render

Use `cli-style render <renderer>` when a script needs rendered text from JSON input:

```bash
cli-style render status --profile diagnostic <<'JSON'
{
  "type": "success",
  "label": "Build passed",
  "detail": "184 tests"
}
JSON
```

Use renderer names from the tables below, for example `status`, `row`, `diagnostic-report`, or `task-summary`.

### Bash

Source the Bash adapter, then use convenience helpers for common primitive and per-script pattern renderers:

```bash
source "$(cli-style adapter-path bash)"

label='Build "passed"'
detail="/path/to/project"

cli_style_status success "$label" "$detail" --profile diagnostic
cli_style_row "Workspace" "$detail" --plain
cli_style_row "Bundle" "is 22.3 KB, above the 12.0 KB budget" failed --plain
command="$(cli_style_span "npm run docs:readme" info --plain)"
cli_style_hint "Run $command before release" --plain
cli_style_divider "Project setup" --plain

cli_style_command_result success "Build passed" "bun run test:unit" 0 "1.2s" "184 tests" --plain
cli_style_task_summary partial "Adopt cli-style" "Bash wrappers added" "Updated adapter" "Update scripts" --plain
cli_style_confirmation_result confirmed "Publish release" "v0.6.0" "Tag push starts npm publish" --plain
cli_style_next_step_block "Update helpers scripts" "Wrappers are now available" "scripts/setup.sh --check" "" --plain
```

The convenience functions build JSON internally, so callers do not need to escape quotes, backslashes, or paths by hand.

Direct Bash calls use `cli-style`'s native stdout detection. When a helper's output is captured, the adapter cannot know where the captured text will be written, so set `FORCE_COLOR=1` explicitly when the destination is an interactive terminal:

```bash
command="$(FORCE_COLOR=1 cli_style_span "npm run docs:readme" info)"
```

Python and Swift automatically set `FORCE_COLOR=1` for the child render process when their caller's stdout is an interactive terminal. An existing `FORCE_COLOR` or `NO_COLOR` value is preserved. `FORCE_COLOR=0` does not enable colour, while `NO_COLOR`, `TERM=dumb`, and explicit no-colour flags remain authoritative.

Set `CLI_STYLE_BIN` when `cli-style` is not on `PATH`:

```bash
CLI_STYLE_BIN="/path/to/cli-style" cli_style_status success "Build passed" "" --plain
```

Use `cli_style_render` for literal or prebuilt JSON, especially for aggregate patterns or multi-item pattern fields:

```bash
cli_style_render diagnostic-report --profile diagnostic <<'JSON'
{
  "title": "Release checks",
  "checks": [
    {
      "name": "README",
      "result": "success"
    }
  ]
}
JSON
```

### Python

Install the package as described in [Install](#install), then import the generic `render()` helper or convenience functions:

```python
from cli_style import status, row, span, hint, divider

kwargs = {"binary": "./bin/cli-style.js", "plain": True}

print(status("success", "Build passed", "184 tests", **kwargs))
print(row("Workspace", "/path/to/project", **kwargs))
print(row("Bundle", "over budget", "failed", **kwargs))
command = span("npm run docs:readme", "info", **kwargs)
print(hint(f"Run {command} before release", **kwargs))
print(divider("Project setup", **kwargs))
```

Convenience functions build the renderer payload internally, so callers pass plain Python strings without hand-building JSON.

Use `help()` to build a command's help screen. Add an `annotation` to an option row to show its default value after the description.

```python
from cli_style import help

print(help(
	title="project-tool",
	usage=["project-tool check <path> [options]"],
	sections=[
		{
			"heading": "options",
			"rows": [
				{
					"term": "--format <name>",
					"description": "Choose the report format.",
					"annotation": "(default: text)",
				},
			],
		},
	],
))
```

Pass `binary=` when `cli-style` is not on `PATH`. The generic `render()` helper remains for aggregate patterns or multi-item fields:

```python
from cli_style import render

output = render(
	"diagnostic-report",
	{
		"title": "Release checks",
		"checks": [{"name": "README", "result": "success"}],
	},
	profile="diagnostic",
)

print(output)
```

### Swift

Add `adapters/swift` as a local Swift package dependency, then add its `CliStyle` product to your target. Use the `CliStyle` enum for convenience functions or the generic `render` method:

```bash
cli-style adapter-path swift
# Returns the path to the adapters/swift package directory
```

```swift
dependencies: [
    .package(path: "../cli-style/adapters/swift"),
],
targets: [
    .target(
        name: "YourTarget",
        dependencies: [.product(name: "CliStyle", package: "CliStyle")]
    ),
]
```

```swift
let options = CliStyleOptions(binary: "./bin/cli-style.js", isPlain: true)

print(try CliStyle.status(type: "success", label: "Build passed", detail: "184 tests", options: options))
print(try CliStyle.row(label: "Workspace", value: "/path/to/project", options: options))
print(try CliStyle.row(label: "Bundle", value: "over budget", result: "failed", options: options))
let command = try CliStyle.span(value: "npm run docs:readme", tone: "info", options: options)
print(try CliStyle.hint(message: "Run " + command + " before release", options: options))
print(try CliStyle.divider(label: "Project setup", options: options))

print(try CliStyle.commandResult(result: "success", summary: "Build passed", command: "bun run test:unit", exitCode: 0, duration: "1.2s", detail: "184 tests", options: options))
print(try CliStyle.taskSummary(result: "partial", task: "Adopt cli-style", summary: "Wrappers added", completed: "Updated adapter", remaining: "Update scripts", options: options))
print(try CliStyle.confirmationResult(state: "confirmed", action: "Publish release", item: "v0.6.0", detail: "Tag push starts npm publish", options: options))
print(try CliStyle.nextStepBlock(nextStep: "Update helpers scripts", reason: "Wrappers are now available", command: "scripts/setup.sh --check", alternative: "", options: options))
```

Convenience functions build the renderer payload internally, so callers pass plain Swift strings without hand-building JSON.

Pass `binary:` in `CliStyleOptions` to specify the path to the `cli-style` command. If the command is missing or cannot start, you still get readable plain text. Reports, diffs, progress and charts appear as sorted fields, with nested values on indented lines. Set `throwsWhenMissing: true` to throw `CliStyleError.notFound` instead.

Use `CliStyle.render(_:data:options:)` for aggregate patterns or multi-item fields:

```swift
let output = try CliStyle.render(
    "diagnostic-report",
    data: [
        "title": "Release checks",
        "checks": [["name": "README", "result": "success"]],
    ],
    options: CliStyleOptions(profile: "diagnostic")
)

print(output)
```

## Available renderers

Renderer names are stable for `cli-style render`, `cli_style_render`, and Python `render()`. JavaScript uses camel-case function names.

| Renderer              | JavaScript                            | Bash helper                          | Python helper                      | Swift helper                           | Purpose                                                         |
| --------------------- | ------------------------------------- | ------------------------------------ | ---------------------------------- | -------------------------------------- | --------------------------------------------------------------- |
| `status`              | `status(resultType, detail, options)` | `cli_style_status type label detail` | `status(type, label, detail)`      | `CliStyle.status(type, label, detail)` | Result line with symbol, label, and detail.                     |
| `row`                 | `row(label, value, options)`          | `cli_style_row label value [result]` | `row(label, value, result)`        | `CliStyle.row(label, value, result)`   | Aligned label/value row, optionally marked with a result state. |
| `row-group`           | `rowGroup(options)`                   | Use `cli_style_render`               | `row_group(rows)`                  | Use `CliStyle.render`                  | Auto-aligned group of labelled value rows.                      |
| `bullet-list`         | `bulletList(items, options)`          | Use `cli_style_render`               | `bullet_list(items)`               | Use `CliStyle.render`                  | Wrapped flat or nested bullet items.                            |
| `span`                | `span(value, tone, options)`          | `cli_style_span value [tone]`        | `span(value, tone)`                | `CliStyle.span(value, tone)`           | Inline colour or weight for a word, command, file, or value.    |
| `hint`                | `hint(message, options)`              | `cli_style_hint message`             | `hint(message)`                    | `CliStyle.hint(message)`               | Informational hint line.                                        |
| `help`                | `help(data, options)`                 | Use `cli_style_render`               | `help(...)`                        | `CliStyle.help(...)`                   | Command help with usage, options and examples.                  |
| `divider`             | `divider(options)`                    | `cli_style_divider label`            | `divider(label)`                   | `CliStyle.divider(label)`              | Section divider with an optional label.                         |
| `command-result`      | `commandResult(options)`              | `cli_style_command_result ...`       | `command_result(...)`              | `CliStyle.commandResult(...)`          | Command execution outcome with exit code and duration.          |
| `audit-finding`       | `auditFinding(options)`               | `cli_style_audit_finding ...`        | `audit_finding(...)`               | `CliStyle.auditFinding(...)`           | Structured audit finding with evidence and recommendation.      |
| `task-summary`        | `taskSummary(options)`                | `cli_style_task_summary ...`         | `task_summary(...)`                | `CliStyle.taskSummary(...)`            | Task progress with completed and remaining items.               |
| `confirmation-result` | `confirmationResult(options)`         | `cli_style_confirmation_result ...`  | `confirmation_result(...)`         | `CliStyle.confirmationResult(...)`     | Confirmation outcome with action and item.                      |
| `next-step-block`     | `nextStepBlock(options)`              | `cli_style_next_step_block ...`      | `next_step_block(...)`             | `CliStyle.nextStepBlock(...)`          | Next-step guidance with command and alternative.                |
| `chip`                | `chip(label, tone, options)`          | Use `cli_style_render`               | Use `render("chip", ...)`          | Use `CliStyle.render`                  | Compact labelled state.                                         |
| `panel`               | `panel(options)`                      | Use `cli_style_render`               | Use `render("panel", ...)`         | Use `CliStyle.render`                  | Framed content block for grouped output.                        |
| `table`               | `table(options)`                      | Use `cli_style_render`               | `table(columns, rows)`             | Use `CliStyle.render`                  | Tabular records with narrow-width fallback.                     |
| `progress-bar`        | `progressBar(options)`                | Use `cli_style_render`               | Use `render("progress-bar", ...)`  | Use `CliStyle.render`                  | Single progress value with numeric text.                        |
| `bar-chart`           | `barChart(options)`                   | Use `cli_style_render`               | Use `render("bar-chart", ...)`     | Use `CliStyle.render`                  | Multi-row bar chart.                                            |
| `sparkline`           | `sparkline(options)`                  | Use `cli_style_render`               | Use `render("sparkline", ...)`     | Use `CliStyle.render`                  | Compact trend with latest, minimum, and maximum values.         |
| `step`                | `step(label, state, options)`         | Use `cli_style_render`               | Use `render("step", ...)`          | Use `CliStyle.render`                  | One workflow step.                                              |
| `step-progress`       | `stepProgress(options)`               | Use `cli_style_render`               | Use `render("step-progress", ...)` | Use `CliStyle.render`                  | Numbered workflow steps.                                        |
| `empty-state`         | `emptyState(title, detail, options)`  | Use `cli_style_render`               | Use `render("empty-state", ...)`   | Use `CliStyle.render`                  | Empty result message.                                           |
| `error-block`         | `errorBlock(title, lines, options)`   | Use `cli_style_render`               | Use `render("error-block", ...)`   | Use `CliStyle.render`                  | Structured error block.                                         |
| `diff-block`          | `diffBlock(diff, options)`            | Use `cli_style_render`               | Use `render("diff-block", ...)`    | Use `CliStyle.render`                  | Structured added, removed, context, and header lines.           |
| `quote-block`         | `quoteBlock(quote, options)`          | Use `cli_style_render`               | `quote_block(lines, title, width)` | `CliStyle.quoteBlock(...)`             | Output lines with a left marker and optional heading.           |

Use `render("<renderer>", data, ...)` (Python) or `CliStyle.render(_:data:options:)` (Swift) for aggregate patterns (`diagnostic-report`, `agent-transcript`, `compact-data-table`) or any renderer with multi-item fields.

## Primitive data shapes

Use these shapes with `cli-style render`, `cli_style_render`, or Python `render()`. JavaScript callers pass the listed function arguments directly.

### `status`

```json
{
	"type": "success",
	"label": "Build passed",
	"detail": "184 tests"
}
```

- `type`: one of the result types listed below
- `label`: optional label override
- `detail`: optional text after the label

### `row`

```json
{
	"label": "Bundle",
	"value": "is 22.3 KB, above the 12.0 KB budget",
	"result": "failed",
	"labelWidth": 8
}
```

- `label`: left-hand label
- `value`: right-hand value
- `result`: optional result type for a symbol and tone
- `labelWidth`: optional minimum label width
- `labelColour`, `valueColour`, `separator`: optional presentation overrides
- `wrap`: set to `false` to keep the value on one line
- `wrapWidth`: optional value width when wrapping is enabled

### `row-group`

```json
{
	"rows": [
		{
			"label": "Package",
			"value": "@lewishowles/components"
		},
		{
			"label": "Version",
			"value": "minor: 2.7.4 -> 2.8.0"
		}
	]
}
```

- `rows`: labelled values to align and render
- `labelWidth`: optional minimum width for every label
- `labelColour`, `valueColour`, `separator`: optional defaults for every row
- `wrap`: set to `false` to keep every value on one line
- `wrapWidth`: optional value width when wrapping is enabled
- Each row takes the same fields as `row`. Row options other than `labelWidth` override the group defaults

### `bullet-list`

Pass strings for flat lists, or objects with `text` and an optional nested `items` array. Text wraps to the available width and continuation lines align with the item text:

```js
bulletList(
	[
		"Install dependencies",
		{
			text: "Run checks",
			items: ["Review failures", "Repeat the focused check"],
		},
	],
	{ width: 48 },
);
// • Install dependencies
// • Run checks
//   ◦ Review failures
//   ◦ Repeat the focused check
```

Use `profile: "agent"` for Markdown-compatible `-` bullets, or `unicode: false` for `*` bullets.

### `span`

```json
{
	"value": "npm run docs:readme",
	"tone": "info"
}
```

- `value`: inline text to emphasise
- `tone`: optional tone, defaulting to `info`
- `weight`: optional ANSI style, defaulting to `bold`, or normal weight for the `muted` tone

### `hint`

```json
{
	"message": "Run npm run docs:readme before release"
}
```

Pre-render a `span` when only part of the hint needs emphasis.

### Structured primitives

| Renderer        | Main fields                          |
| --------------- | ------------------------------------ |
| `divider`       | `label`, `dividerWidth`, `character` |
| `chip`          | `label`, `tone`                      |
| `panel`         | `title`, `lines`, `tone`, `width`    |
| `table`         | `columns`, `rows`, `width`           |
| `progress-bar`  | `value`, `max`, `barWidth`, `tone`   |
| `bar-chart`     | `rows`, `barWidth`                   |
| `sparkline`     | `values`, `label`, `tone`, `width`   |
| `step`          | `label`, `state`                     |
| `step-progress` | `steps`, `current`                   |
| `empty-state`   | `title`, `detail`                    |
| `error-block`   | `title`, `lines`                     |

For visual examples, run `cli-style gallery --section primitives`.

### `sparkline`

Pass finite numbers in time order. The rendered trend always includes `latest`, `min`, and `max` context. Set `width` to limit plotted samples, `tone` to choose an optional semantic colour, `colour: false` to disable ANSI output, or `unicode: false` for an ASCII-only ramp.

```js
sparkline({ label: "Deploys", values: [1, 2, 3, 5, 8] });
// Deploys: ▁▂▃▅█ latest=8 min=1 max=8

sparkline({ label: "Rollback rate", values: [8, 6, 4, 2], tone: "warning" });
// Rollback rate: █▆▃▁ latest=2 min=2 max=8

sparkline({ label: "Flat", values: [4, 4, 4, 4] });
// Flat: ▄▄▄▄ latest=4 min=4 max=4

sparkline({ label: "Negative", values: [-6, -4, -2], colour: false });
// Negative: ▁▅█ latest=-2 min=-6 max=-2

sparkline({ label: "Narrow", values: [0, 10, -5, 5, 2, 8], width: 4 });
// Narrow: ▃█▁▇ latest=8 min=-5 max=10

sparkline({ label: "No colour", values: [1, 3, 2], colour: false });
// No colour: ▁█▅ latest=2 min=1 max=3

sparkline({ label: "No Unicode", values: [1, 3, 2], unicode: false });
// No Unicode: .#= latest=2 min=1 max=3
```

Empty or unusable `values` return `""`.

## Patterns

Patterns are built-in composite renderers for common report shapes. They use the same lower-level primitives internally, but accept structured objects so callers do not need to assemble panels, statuses, tables, and rows by hand.

| Renderer              | JavaScript                                  | Purpose                               | Main fields                                                                          |
| --------------------- | ------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------ |
| `diagnostic-report`   | `diagnosticReport(report, options)`         | Aggregate check report.               | `title`, `checks`, `findings`, `skippedChecks`, `nextActions`                        |
| `command-result`      | `commandResult(result, options)`            | Single command outcome with metadata. | `title`, `result`, `summary`, `command`, `exitCode`, `duration`, `details`           |
| `audit-finding`       | `auditFinding(finding, options)`            | Single audit finding.                 | `title`, `result`, `finding`, `location`, `evidence`, `recommendation`, `references` |
| `task-summary`        | `taskSummary(summary, options)`             | Completed and remaining task summary. | `title`, `task`, `result`, `summary`, `completed`, `remaining`                       |
| `agent-transcript`    | `agentTranscript(transcript, options)`      | User, agent, and tool transcript.     | `title`, `entries`                                                                   |
| `confirmation-result` | `confirmationResult(confirmation, options)` | Confirmation outcome with detail.     | `title`, `state`, `action`, `item`, `detail`                                         |
| `next-step-block`     | `nextStepBlock(nextStep, options)`          | Next-step guidance.                   | `title`, `next`, `reason`, `commands`, `alternatives`                                |
| `compact-data-table`  | `compactDataTable(data, options)`           | Titled compact data table.            | `title`, `summary`, `columns`, `rows`                                                |
| `diff-block`          | `diffBlock(diff, options)`                  | Structured diff presentation.         | `title`, `path`, `lines`                                                             |
| `quote-block`         | `quoteBlock(quote, options)`                | Quoted output with a visible marker.  | `lines`, `title`, `width`                                                            |

### `quote-block`

Pass output lines with an optional title and total width. Long lines wrap with a marker beside every continuation line, and empty lines are kept. The marker is `│`, or `|` when Unicode is off, and it is muted when colour is enabled. Plain and CI output always use an uncoloured `|`. ANSI colour codes in the title and lines are removed. The `json` profile returns the input unchanged.

```js
quoteBlock({
	lines: ["The command returned this explanation.", "A second output line."],
	title: "Command output",
	width: 48,
});
```

### `diff-block`

Pass structured lines with one of four types. The renderer adds stable textual prefixes, so colour is optional and never carries meaning alone.

```json
{
	"title": "Renderer change",
	"path": "src/render.js",
	"lines": [
		{ "type": "header", "text": "render()" },
		{ "type": "added", "newLineNumber": 102, "text": "return nextStep;" },
		{ "type": "removed", "oldLineNumber": 101, "text": "return currentStep;" },
		{
			"type": "context",
			"oldLineNumber": 100,
			"newLineNumber": 100,
			"text": "const currentStep = getStep();"
		}
	]
}
```

`oldLineNumber` and `newLineNumber` are optional caller-supplied fields. Added lines use the new number, removed lines use the old number, and context lines use both. Numbered blocks show a stable gutter and computed `(+added -removed)` summary. Missing numbers fall back to the unnumbered output.

`diff-block` presents structured data only. It does not parse unified-diff strings, calculate patches or line numbers, or apply changes. Invalid line entries are ignored safely.

For visual examples, run `cli-style gallery --section patterns`.

The Bash adapter also exposes scalar convenience wrappers for per-script usage:

| Bash helper                     | Renderer              | Arguments before render flags                                              |
| ------------------------------- | --------------------- | -------------------------------------------------------------------------- |
| `cli_style_command_result`      | `command-result`      | `result`, `summary`, `command`, `exit_code`, `duration`, `detail`          |
| `cli_style_audit_finding`       | `audit-finding`       | `result`, `finding`, `location`, `recommendation`, `evidence`, `reference` |
| `cli_style_task_summary`        | `task-summary`        | `result`, `task`, `summary`, `completed`, `remaining`                      |
| `cli_style_confirmation_result` | `confirmation-result` | `state`, `action`, `item`, `detail`                                        |
| `cli_style_next_step_block`     | `next-step-block`     | `next`, `reason`, `command`, `alternative`                                 |

Pass an empty string for optional positional fields you want to skip. Use `cli_style_render` or `cli_style_render_json` for aggregate reports, tables, transcripts, and multi-item arrays.

Swift equivalents are available as `CliStyle.commandResult(...)`, `CliStyle.auditFinding(...)`, `CliStyle.taskSummary(...)`, `CliStyle.confirmationResult(...)`, and `CliStyle.nextStepBlock(...)`. Use `CliStyle.render` for aggregate reports, tables, transcripts, and multi-item arrays.

### Pattern example

JavaScript:

```js
import { createCliStyle, diagnosticReport } from "@lewishowles/cli-style";

const ui = createCliStyle({
	argv: process.argv.slice(2),
	env: process.env,
	stdout: process.stdout,
});

const output = diagnosticReport(
	{
		title: "Release checks",
		checks: [
			{
				name: "README",
				result: "success",
			},
			{
				detail: "object-BmsQavd_.js over budget",
				name: "Package size",
				result: "failed",
			},
		],
		findings: [
			{
				message: "dist/object-BmsQavd_.js is 22.3 KB, above the 12.0 KB budget",
				result: "failed",
			},
		],
		nextActions: ["Reduce package size, or raise the budget with a release-note-worthy reason."],
	},
	ui.options,
);

ui.print(output);
```

CLI:

```bash
cli-style render diagnostic-report --profile diagnostic <<'JSON'
{
  "title": "Release checks",
  "checks": [
    {
      "name": "README",
      "result": "success"
    },
    {
      "name": "Package size",
      "result": "failed",
      "detail": "object-BmsQavd_.js over budget"
    }
  ],
  "findings": [
    {
      "result": "failed",
      "message": "dist/object-BmsQavd_.js is 22.3 KB, above the 12.0 KB budget"
    }
  ],
  "nextActions": [
    "Reduce package size, or raise the budget with a release-note-worthy reason."
  ]
}
JSON
```

Python:

```python
from cli_style import render

output = render(
	"diagnostic-report",
	{
		"title": "Release checks",
		"checks": [
			{
				"name": "README",
				"result": "success",
			},
			{
				"name": "Package size",
				"result": "failed",
				"detail": "object-BmsQavd_.js over budget",
			},
		],
		"findings": [
			{
				"result": "failed",
				"message": "dist/object-BmsQavd_.js is 22.3 KB, above the 12.0 KB budget",
			},
		],
		"nextActions": [
			"Reduce package size, or raise the budget with a release-note-worthy reason.",
		],
	},
	profile="diagnostic",
)
```

## Reporter

Use a reporter when a JavaScript script needs grouped output built over time.

```js
import { createReporter } from "@lewishowles/cli-style";

const reporter = createReporter({
	colour: false,
});

reporter.divider("Project setup", "Claude + Codex");
reporter.group(
	"Agent scripts",
	[
		{
			label: "project-diagnostics.py",
			result: "unchanged",
		},
		{
			label: "repo-context.py",
			result: "unchanged",
		},
	],
	{
		summary: "2 already linked",
	},
);
reporter.status("success", "Done.");

console.log(reporter.render());
```

Use `reporter.divider()` for major phases. Use `reporter.section()` for a normal `info` status row inside a phase. Panels are for framed content blocks, not headings.

Groups can include verbose detail rows when a caller opts in:

```js
const reporter = createReporter({
	verbose: process.env.AGENTS_VERBOSE === "1",
});
```

## Spinner

Use a spinner when a JavaScript script runs a long task and needs progress feedback. Spinner output always goes to stderr, so piped or JSON stdout stays clean. On a non-interactive target (CI, plain, JSON, agent profiles, or non-TTY stdout) it prints a static start line and result line instead of animating.

```js
import { createCliStyle } from "@lewishowles/cli-style";

const ui = createCliStyle();

await ui.spinner.run("Building", async () => {
	await runBuild();
});
```

For cases that don't fit one awaited call, use the manual handle:

```js
const spinner = ui.spinner("Building");

spinner.update("Building (2/3)");
spinner.succeed("Build complete");
```

Only one spinner can be active at a time; starting a second while one is running throws.

## Options and flags

### JavaScript options

Most renderers accept the same output options:

| Option            | Purpose                                                                                      |
| ----------------- | -------------------------------------------------------------------------------------------- |
| `profile`         | Output profile: `human`, `agent`, `diagnostic`, `ci`, `plain`, or `json`.                    |
| `colour`          | Whether ANSI colour should be applied.                                                       |
| `theme`           | `auto`, `light`, or `dark` semantic colour palette.                                          |
| `unicode`         | Whether Unicode symbols should be used.                                                      |
| `width`           | Available output width for renderers that adapt layout.                                      |
| `backgroundKnown` | Whether a theme flag, explicit theme, or recognised `COLORFGBG` slot reports the background. |

Use `createCliStyle()` to resolve these options from `argv`, `env`, `stdout`, CI, TTY, `NO_COLOR`, `FORCE_COLOR`, and terminal capability. `theme: "auto"` resolves in this order: explicit `--light`/`--dark` flags or `theme: "light"`/`"dark"`, recognised `COLORFGBG` background slot, `COLORTERM` or `TERM_PROGRAM`, then a dark fallback. The additional environment signals are best-effort terminal identifiers, so they select the conservative dark palette rather than claiming a light or dark preference. `NO_COLOR`, `TERM=dumb`, `--plain`, and explicit no-colour flags still disable colour.

`backgroundKnown` is true only when a theme flag, an explicit light or dark theme, or a recognised `COLORFGBG` slot supplies the background. Quiet text uses the theme's muted grey on a dark or light theme unless `backgroundKnown` is false. `createCliStyle()` sets that flag from the terminal. A direct renderer call with a dark or light theme uses grey unless you pass `backgroundKnown: false`; an auto theme uses the terminal's dim attribute.

### CLI and Bash flags

Run `cli-style render --help` for the options shared by the Bash rendering functions. Three functions also accept their own options.

| Function            | Option             | Purpose                                   |
| ------------------- | ------------------ | ----------------------------------------- |
| `cli_style_row`     | `--label-width`    | Set the label column width.               |
| `cli_style_row`     | `--label-colour`   | Set the label colour.                     |
| `cli_style_row`     | `--value-colour`   | Set the value colour.                     |
| `cli_style_row`     | `--separator`      | Set the text between the label and value. |
| `cli_style_span`    | `--weight`         | Set the weight of the span text.          |
| `cli_style_divider` | `--divider-width`  | Set the divider width in columns.         |
| `cli_style_divider` | `--divider-colour` | Set the divider line colour.              |
| `cli_style_divider` | `--label-colour`   | Set the divider label colour.             |

### Python options

| Argument     | Purpose                                          |
| ------------ | ------------------------------------------------ |
| `profile`    | Render with a named profile.                     |
| `width`      | Override detected output width.                  |
| `plain`      | Disable colour and Unicode decoration.           |
| `no_colour`  | Disable ANSI colour.                             |
| `no_unicode` | Use ASCII symbols.                               |
| `binary`     | Path or command name for the `cli-style` binary. |
| `extra_args` | Extra CLI arguments to pass through.             |

### Swift options

Swift options are passed via the `CliStyleOptions` struct:

| Property            | Purpose                                                                   |
| ------------------- | ------------------------------------------------------------------------- |
| `binary`            | Path or command name for the `cli-style` binary.                          |
| `profile`           | Render with a named profile.                                              |
| `width`             | Override detected output width.                                           |
| `isPlain`           | Disable colour and Unicode decoration.                                    |
| `isNoColour`        | Disable ANSI colour.                                                      |
| `isNoUnicode`       | Use ASCII symbols.                                                        |
| `extraArgs`         | Extra CLI arguments to pass through.                                      |
| `throwsWhenMissing` | Throw `CliStyleError.notFound` if the command is missing or cannot start. |

## Profiles

| Profile      | Behaviour                                                                         |
| ------------ | --------------------------------------------------------------------------------- |
| `human`      | Colour and Unicode when supported; compact but visually pleasant.                 |
| `agent`      | Markdown-like, structured, easy to quote or parse.                                |
| `diagnostic` | Optimised for check summaries, findings, skipped checks, and next actions.        |
| `ci`         | Stable, grep-friendly, no decorative panels; colour off unless explicitly forced. |
| `plain`      | No ANSI, no Unicode dependency, simple text layout.                               |
| `json`       | Machine-readable only; library calls return structured data unchanged.            |

## Result types and tones

Result types drive symbols, labels, priority, and semantic colour:

| Result      | Label     | Unicode | ASCII | Tone      |
| ----------- | --------- | ------- | ----- | --------- |
| `success`   | Success   | `✓`     | `OK`  | `success` |
| `info`      | Info      | `→`     | `>`   | `info`    |
| `warning`   | Warning   | `⚠`     | `!`   | `warning` |
| `partial`   | Partial   | `◐`     | `!`   | `warning` |
| `unchanged` | Unchanged | `↪`     | `-`   | `muted`   |
| `skipped`   | Skipped   | `–`     | `-`   | `muted`   |
| `unknown`   | Unknown   | `?`     | `?`   | `muted`   |
| `failed`    | Failed    | `×`     | `x`   | `danger`  |

Tone values used by public APIs include `info`, `success`, `warning`, `danger`, and `muted`.

`foreground()` and `background()` accept these semantic colour names: `accent`, `background`, `border`, `danger`, `diffAddedBackground`, `diffAddedText`, `diffRemovedBackground`, `diffRemovedText`, `info`, `muted`, `panelText`, `success`, `surface`, `surfaceRaised`, `text`, and `warning`.

The `muted` tone uses the same quiet style as the `ui.text` roles, including row labels and status details: grey on a dark or light theme unless `backgroundKnown` is false, and dim when the background is guessed or the theme is auto.

Muted status, labelled-line and empty-state prefixes use normal weight. Muted spans also use normal weight unless you pass an explicit `weight`. Neutral chips use grey text 248 on fill 236 in the dark theme and text 240 on fill 254 in the light theme. Auto-theme chips remain plain `[label]` text.

## Command help

Run `cli-style --help` to see the available commands, and `cli-style <command> --help` to see a command's arguments, options and examples.

### JSON results

With `--json`, the CLI writes one JSON line to standard output. For `render` and `gallery`, `--json` applies only to help and errors. Successful runs of those commands produce styled text.

A JSON success has `ok: true` and a `data` object with `warnings` (an empty array) and the requested result.

- `list` returns `data.renderers`, an array of renderer records.
- `describe` returns `data.renderer`, one renderer record.
- `adapter-path` returns `data.adapter` for the adapter name and `data.path` for its filesystem path.
- Help returns `title`, `tagline`, `usage`, `sections`, `examples` and `hint` in `data` when present.

Each renderer record has a `name`, a `category` of `primitive` or `pattern`, and an `api` giving the JavaScript method. `fixture` is the name to pass to `cli-style gallery --fixture` to show that renderer's example on its own. It is omitted when the renderer has no such example.

`fields` lists the accepted input names in the same order as `params`. Each entry in `params` adds `type`, `required` and `default` to the field's `name`. Use `type` as a description of the expected input and validate input separately. When `required` is `true`, `cli-style render` refuses input without that field and the published `default` is `null`. A `null` default means the parameter has no fixed default for CLI input, whether it is required or optional.

A failure has `ok: false` and an `error` object. Branch on the stable `error.code` and use `error.message` as a human-readable explanation whose wording may change. Unexpected failures also write a stack trace to standard error.

The response structure is stable as the catalogue grows. Scripts should tolerate extra properties, new renderers and unfamiliar error codes.

| Exit code | Meaning                                                                 |
| --------- | ----------------------------------------------------------------------- |
| `0`       | Success.                                                                |
| `1`       | Unexpected failure.                                                     |
| `64`      | Invalid or incomplete command arguments, or input required from a pipe. |
| `65`      | Unusable piped input.                                                   |
| `130`     | Stopped with Ctrl+C.                                                    |

| Error code                                                                      | Exit code | Meaning                                                                                    |
| ------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------ |
| `UNKNOWN_COMMAND`                                                               | `64`      | The command name is unrecognised.                                                          |
| `UNKNOWN_OPTION`                                                                | `64`      | The option is not accepted.                                                                |
| `UNEXPECTED_ARGUMENT`                                                           | `64`      | The command received an extra argument.                                                    |
| `MISSING_OPTION_VALUE`                                                          | `64`      | An option requires a value.                                                                |
| `INVALID_OPTION_VALUE`                                                          | `64`      | An option received an unusable value.                                                      |
| `MISSING_ADAPTER`, `MISSING_RENDERER`                                           | `64`      | The command requires an adapter or renderer name.                                          |
| `UNKNOWN_ADAPTER`, `UNKNOWN_RENDERER`                                           | `64`      | The adapter or renderer name is unrecognised.                                              |
| `UNKNOWN_GALLERY_SECTION`, `UNKNOWN_GALLERY_VARIANT`, `UNKNOWN_GALLERY_FIXTURE` | `64`      | The gallery name is unrecognised.                                                          |
| `JSON_OUTPUT_UNSUPPORTED`                                                       | `64`      | The command produces styled text on success and supports JSON for help and errors.         |
| `RENDER_INPUT_REQUIRED`                                                         | `64`      | The command needs a JSON object piped into standard input.                                 |
| `RENDER_INPUT_INVALID`                                                          | `65`      | The JSON input is empty, is invalid, is not an object or lacks a field the renderer needs. |
| `COMMAND_LOAD_FAILED`                                                           | `1`       | The CLI could not load the selected command.                                               |
| `COMMAND_FAILED`                                                                | `1`       | The command failed unexpectedly while running.                                             |

## Generated adapter wrappers

Named wrapper functions in the Python and Swift adapters are generated from `src/catalogue/renderer-catalogue.js` by `bun run generate:adapters`. Do not edit `adapters/python/cli_style/_wrappers.py` or `adapters/swift/Sources/CliStyle/Wrappers.swift` by hand. After changing the catalogue, run:

```bash
bun run generate:adapters
```

`bun run check` runs `check:adapters`, which fails when the committed wrappers are stale.
