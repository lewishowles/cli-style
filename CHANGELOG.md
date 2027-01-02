# Changelog

## Unreleased

## 0.22.0 - 2027-01-02

### Breaking changes

- BREAKING: Starting the installed `cli-style` command directly now requires Node.js 20 or newer. Without Node.js, use the standalone binary, `bunx --bun @lewishowles/cli-style`, or `bun run --bun <script>` for package scripts that use the command. A leading `--` before the command name is now reported as an unexpected argument.
- BREAKING: The Swift adapter now has one general call. Create a `CliStyle` value, then call `try ui.render("status", ["type": "success", "label": "Build passed"])` with any renderer name. This replaces `CliStyleOptions`, the static `CliStyle.render(_:data:options:)` and every named function, such as `CliStyle.status()`. Pass command flags as strings, for example `CliStyle(options: ["--width", "80", "--plain"])`, and pass `binary:` and `throwsWhenMissing:` when creating the value.
- BREAKING: When the `cli-style` command is missing or cannot start, the Python and Swift adapters now return the data as indented JSON and write a warning to standard error once per process. Previously, a missing command gave sorted `key: value` lines without a warning, and a command that could not start raised an error. To get an error in both cases, use `raise_on_missing=True` in Python or `throwsWhenMissing: true` in Swift.
- BREAKING: When the `cli-style` command is missing or cannot start, the Bash adapter now writes a warning to standard error, prints the data as JSON and returns success. Previously, it printed an error and returned a non-zero exit code. Scripts that relied on that exit code should check for the command themselves. This also applies to the named helpers, such as `cli_style_status`.

### Added

- `cli_style_render` in Bash and zsh now accepts fields as arguments, so you can use any renderer without writing JSON: `name=value` for text, `name:=value` for numbers and other JSON values, and `name+=value` to add to a list. Piped JSON still works.
- Added a `CliStyle` class to the Python adapter. `CliStyle(options=["--width", "80"]).render("status", {...})` accepts any renderer name and any command flag, including ones added in later versions.

### Changed

- When you pass `--profile` more than once, the last value wins. You can mix `--profile value` and `--profile=value`.

### Deprecated

- The named Python functions, such as `status()`, the module-level Python `render()`, and the named Bash helpers, such as `cli_style_status`, will be removed in a later release. Use `CliStyle(...).render()` in Python and `cli_style_render` in Bash instead.

### Fixed

- The Swift adapter no longer freezes when a renderer returns a large amount of output.
- On Linux, Swift tools keep running when `cli-style` exits before reading all their input.

## 0.21.0 - 2026-12-29

### Breaking changes

- BREAKING: `cli-style list --json` and `cli-style describe --json` now return one JSON line with results in `data.renderers` and `data.renderer`, respectively. The renderer records omit `purpose` and the adapter wrapper notes (`adapterRequired`, `adapterOmit`, `languageNames`, `singular`). Fields that `cli-style render` needs now have `required: true` and `default: null` in both commands.
- BREAKING: `cli-style render` now refuses JSON input that lacks a field the renderer needs. It exits with code 65 and names every missing field. Previously, it could print blank or partial output and exit with code 0. The `diff-block` renderer now refuses input without `lines`, including calls from Python's `diff_block()` and Swift's `CliStyle.diffBlock()` that omit `lines`.
- BREAKING: `cli-style` now exits with code 64 for mistakes in the command's arguments and 65 for unusable piped input. Both previously exited with code 1. Update scripts that check for exit code 1.

### Added

- Added `cli-style render help`, which shows a help screen from JSON content, with `cli_style.help(...)` in Python and `CliStyle.help(...)` in Swift. Both helpers need a `cli-style` command newer than 0.20.0. `ui.text` and `accent` remain JavaScript only.
- Added `cli-style adapter-path --json`, which returns the adapter name and filesystem path in `data.adapter` and `data.path`.
- Every command now has its own `--help` screen, listing its arguments, options and examples.
- With `--json`, help and errors are now printed to standard output as JSON. Each error has a stable `error.code` that scripts can check.

### Changed

- `cli-style describe` lists required fields on a `Required:` line directly after `Fields:` when the renderer needs input fields.
- Pressing Escape in the gallery picker, or Enter when nothing matches, now shows a cancellation message and exits successfully instead of printing the gallery. Ctrl+C exits with code 130 and prints nothing. The picker is skipped when standard input or standard error is redirected.
- The Python and Swift adapters now remove only the newline the command adds. Both keep trailing newlines in rendered text, and Swift also keeps leading newlines.
- Error messages now explain what was wrong and suggest a corrected command when a name or option is mistyped.
- Running `cli-style` on its own now shows a shorter help screen that points to each command's `--help`.

### Fixed

- Help screens now wrap long taglines and hints in narrow terminals.

## 0.20.0 - 2026-11-30

### Breaking changes

- BREAKING: The package entry no longer exports CLI and gallery helpers (`renderHelp`, `parseCatalogueRequest`, `renderCatalogue`, `parseAdapterPathRequest`, `renderAdapterPath`, `adapterNames`, `parseRenderRequest`, `renderJsonInput`, `renderGallery`, `galleryFixtures`, `gallerySections`, `galleryVariants`), catalogue data (`rendererCatalogue`, `rendererNames`, `getRendererMetadata`), capability and width helpers (`resolveProfile`, `resolveTerminalCapabilities`, `resolveTheme`, `isProfile`, `defaultWidth`, `minimumWidth`, `normaliseWidth`), spinner and reporter internals (`renderSpinnerFrame`, `runSpinner`, `renderGroup`, `renderReporterDivider`, `renderReporterStatus`, `renderSection`), or theme and result token helpers (`bulletTokens`, `getBulletSymbol`, `chartColours`, `chipColours`, `colourTokens`, `diffColours`, `getColourToken`, `getToneColour`, `panelColours`, `promptColours`, `resolveColourValue`, `tableColours`, `terminalColours`, `toneColours`, `getHighestSeverityResult`, `getResultSymbol`, `getResultToken`, `resultTokens`, `severityOrder`). Import the public renderers and patterns from the package entry. To read the detected terminal settings, such as width and `backgroundKnown`, use `createCliStyle().options` instead of `resolveTerminalCapabilities()`.

### Changed

- Renderers, patterns, createCliStyle and createReporter describe their options and content with precise types, so editors list option names and flag misspelt ones. The exported profiles and themes constants now declare their exact values as read-only literal types.
- Quiet text, including row labels, status details, progress bar tracks, pending step markers, quote markers, chart labels, and diff prefixes, uses the muted palette grey on a dark or light theme unless the terminal background was guessed, when it is dim instead. Gallery terminal frame titles follow the same rule. Muted result statuses now follow it too.
- Muted status, labelled-line and empty-state prefixes no longer use bold. Muted spans use normal weight by default, while an explicit weight still applies.
- Neutral chips use higher-contrast grey text on their dark and light fills. Auto-theme chips stay plain.

### Added

- `createCliStyle().options` now exposes `backgroundKnown` so callers can see whether the background was reported or guessed.

## 0.19.0 - 2026-10-28

### Added

- Added `ui.text` to style text by role: `title`, `heading`, `command`, `placeholder`, `secondary`, `annotation`, `prompt`, `hint`, and `text`.
- Added the `accent` option to `createCliStyle()`. Set one colour or a `{ light, dark }` pair; the default is teal.
- Added `ui.help` to build help screens from plain data. It is also exported as `help`.
- Added `cli-style gallery --help`.

`ui.text`, `ui.help`, and `accent` are JavaScript only; the Python and Swift adapters have no equivalents yet.

### Changed

- Panels, section headings, tables, rows, statuses, feedback, and hints now share the same text roles, so existing output looks different:
  - Panel titles, pattern titles such as command results and diagnostic reports, section headings, and table headers use the accent colour. In CI output, all of these except table headers stay plain.
  - Hints are dim italic.
  - Row labels, status details, feedback titles, the table rule, and table columns after the first are dim instead of grey.
  - Success, warning, and error text keep their colours.
- The package's own `--help` output now uses the help renderer.

### Deprecated

- `tableColours` no longer matches how tables render and will be removed in a later release. Use the `ui.text` roles instead.

## 0.18.1 - 2026-10-22

### Fixed

- Text with tab characters now lines up in panels, rows, row groups, tables, labelled lines, dividers and bar charts. Each tab becomes spaces up to the next four-column stop before the text is measured or wrapped, so widths match what the terminal shows.

## 0.18.0 - 2026-10-20

### Breaking changes

- BREAKING: Panels without a `width` are now 80 columns wide instead of 40. Pass `width: 40` to keep the narrower panel.

### Fixed

- Panels, chips, statuses, spans, feedback and labelled lines now keep their background, text colour and bold or dim text after text coloured by chalk, picocolors or `util.styleText`, which switches off one style at a time instead of resetting everything.

## 0.17.1 - 2026-10-20

### Changed

- The package now depends on `get-east-asian-width` to measure wide characters.

### Fixed

- Spans, chips, status lines and empty states now keep their own colour, weight and chip background after caller-coloured text.
- Labelled lines now keep their bold prefix and tone colour after a caller-coloured icon or label.
- Panels now keep their background, text colour and bold title to the end of a line that holds coloured text.
- Panels now fill every line to the panel width when it holds coloured text or wide characters.
- Text wrapping now measures coloured text, wide characters, and joined emoji by the columns they fill. It keeps joined emoji and accented letters whole, and wraps before a wide character would pass the limit.
- `stripAnsi()` now removes terminal hyperlinks and other terminal control sequences as well as colours.
- Tables now line up columns when values contain coloured or wide text.
- Tables now cut overflowing cells by visible columns while keeping colours and terminal links.
- Rows, row groups and labelled lines now line up when labels contain coloured or wide text.
- Dividers and bar charts now line up when labels contain coloured or wide text.

## 0.17.0 - 2026-10-03

### Added

- Added `quoteBlock()` (`quote-block` for `cli-style render`, `quote_block()` in Python, and `CliStyle.quoteBlock` in Swift) to show another program's output with a visible marker and optional heading.
- Python `row()` and `row_group()`, and Swift `CliStyle.row` and `CliStyle.rowGroup`, can now wrap long values with the `wrap` and `wrap_width` options (`wrapWidth` in Swift). The row group functions also accept colour and separator defaults, which each row can override.

## 0.16.0 - 2026-09-21

### Breaking changes

- BREAKING: Removed the `panelWidth` option from `panel()` and the `panel` renderer. Use `width` instead.
- BREAKING: Panels now honour the requested total `width`, raise widths below 6 to the minimum usable width, and wrap long lines to fit.

### Fixed

- An explicit JSON `width` now takes precedence over the terminal width for width-aware renderers, so piped output stays within the caller's requested bounds.

## 0.15.0 - 2026-09-20

### Added

- The Python adapter is published to PyPI as `lewishowles-cli-style`, so Python projects can install it with `pip install lewishowles-cli-style` instead of from a local path or this repository. The name it is imported under is unchanged: `import cli_style`.
- `bun run check:adapters` now fails when `package.json` and the Python package declare different versions, or when the Python package's copy of the licence differs from the one at the repository root.
- Releasing a tag whose version does not match `package.json` now fails before anything is published.

## 0.14.0 - 2026-09-20

### Added

- Added a `bulletList()` renderer (`bullet-list` for `cli-style render`) for simple bulleted lists. Section lists in the patterns layer now render through it, with unchanged output.
- Added a `bullet_list` wrapper to the Python adapter.
- The renderer catalogue now describes each renderer's parameters with their types, and the full input contract each renderer accepts, so adapters and agents can work out how to call a renderer without reading the source.
- The Python adapter's wrappers are now generated from the renderer catalogue, so they stay in step with the renderers they wrap.
- The Swift adapter now ships as a Swift package with generated wrappers, exposing a `CliStyle` product.
- The Bash, Python, and Swift adapters now fall back to plain text when the `cli-style` binary is not on `PATH`, instead of failing.
- `bun run check:adapters` now fails when the generated adapter wrappers are out of date with the renderer catalogue.

### Fixed

- The published package now includes the Python and Swift adapter packages, which were missing from the build.

## 0.13.0 - 2026-09-05

### Added

- Added Python `table()` and `row_group()` wrapper functions to the Python adapter, matching the existing shell/JS renderers.
- `table()` columns can now set `maxWidth` and `overflow` (`'truncate'`, the default, or `'wrap'`) to cap a column's width and control how long values render within it.

## 0.12.1 - 2026-08-20

### Fixed

- Fixed `row()` (and `rowGroup()`) wrapping long values one character per line when a long label left very little room for the value. Values now print unwrapped when the available width is too small to wrap usefully; an explicit `wrapWidth` still overrides the fallback.

## 0.12.0 - 2026-08-20

### Added

- Added `labelledLine(label, message, options)`, a general icon/label/message renderer with a configurable tone. `hint()` now delegates to it instead of duplicating its own rendering, with unchanged output for existing callers.
- `row()` now wraps long values within the available row width (64 columns by default), instead of overflowing the line. Override with `wrapWidth`, or disable with `wrap: false`.

## 0.11.0 - 2026-07-24

### Added

- Added a spinner/loading indicator for long-running JavaScript tasks: `ui.spinner.run(text, fn)` wraps a single async call, and `ui.spinner(text)` returns a handle (`update`, `succeed`, `fail`, `stop`) for cases that don't fit one call. Output always goes to stderr, animates only on an interactive terminal, and falls back to a static start/result line under CI, plain, JSON, or agent profiles. JavaScript-only; not available through the Bash, Python, or Swift adapters.

## 0.10.0 - 2026-07-20

### Added

- Added light and dark ANSI-256 colour palettes with automatic theme detection (explicit flag/option, `COLORFGBG`, then a `COLORTERM`/`TERM_PROGRAM` best-effort signal, falling back to dark).
- Added `cli-style list` and `cli-style describe` for static renderer catalogue discovery.
- Added a `sparkline()` renderer (`sparkline` for `cli-style render`) for compact trend display with latest, minimum, and maximum values.
- Added a `diffBlock()` renderer (`diff-block` for `cli-style render`) for structured added/removed/context/header diff presentation.

### Fixed

- Fixed panel body text losing legibility against its background fill in some theme/terminal combinations by giving panels their own explicit theme-matched text colour instead of relying on the terminal-inherited default.

## 0.9.0 - 2026-07-16

### Added

- Added a `rowGroup` primitive (`rowGroup()` in JS, the `row-group` renderer for `cli-style render`, and the same generic `render()`/`cli_style_render`/`CliStyle.render` entry points in Python, Bash, and Swift) that aligns a group of related rows automatically, without the caller computing `labelWidth` by hand.

### Fixed

- Fixed the Python, Bash, and Swift adapters silently dropping `row()`, `span()`, and `divider()` options beyond their two or three main fields. `row()` now forwards `labelWidth`, `labelColour`, `valueColour`, and `separator`; `span()` forwards `weight`; `divider()` forwards `dividerWidth`, `dividerColour`, and `labelColour`.

## 0.8.1 - 2026-07-15

### Fixed

- Fixed the Python and Swift adapters losing ANSI colour: they now set `FORCE_COLOR=1` for the child process when the caller's own stdout is a TTY, unless the caller has already set `FORCE_COLOR` or `NO_COLOR`.
- Documented that captured Bash output (command substitution) cannot auto-detect its eventual destination and requires an explicit `FORCE_COLOR=1` to opt into colour.

## 0.8.0 - 2026-07-05

### Added

- Added Swift adapter with convenience functions for scalar primitives and per-script patterns: `CliStyle.status`, `CliStyle.row`, `CliStyle.span`, `CliStyle.hint`, `CliStyle.divider`, `CliStyle.commandResult`, `CliStyle.auditFinding`, `CliStyle.taskSummary`, `CliStyle.confirmationResult`, and `CliStyle.nextStepBlock`.
- Added `cli-style adapter-path swift` support for discovering the Swift adapter file path.

### Changed

- Extended the README renderer table with a Swift helper column covering all 20 renderers.

## 0.7.0 - 2026-07-05

### Added

- Added Python adapter convenience functions for scalar pattern usage: `command_result`, `audit_finding`, `task_summary`, `confirmation_result`, and `next_step_block`.
- Added Python adapter convenience functions for common primitives: `status`, `row`, `span`, `hint`, and `divider`.
- Added Bash adapter convenience functions for scalar pattern usage: `cli_style_command_result`, `cli_style_audit_finding`, `cli_style_task_summary`, `cli_style_confirmation_result`, and `cli_style_next_step_block`.
- Added Bash adapter helpers for JSON string arrays and integer/null fields, so pattern wrappers can safely pass single-item list fields and exit codes.

### Changed

- Extended the README renderer table with a Python helper column covering all 20 renderers, including convenience functions and `render()` fallbacks for aggregate patterns.

## 0.6.0 - 2026-07-03

### Added

- Added result-state support to `row()` and `cli_style_row`, so label/value rows can render failed, warning, success, or other status cues while keeping column alignment.
- Added the `span()` inline emphasis primitive and `cli_style_span` Bash helper for highlighting commands, files, or values inside existing line renderers such as `hint()`.
- Added `span` support to `cli-style render` and the public JavaScript export.

### Changed

- Reworked the README around integration paths, available renderers, primitive data shapes, patterns, options, profiles, result types, and gallery commands.

## 0.5.0 - 2026-07-02

### Added

- Added Bash adapter convenience functions for common renderers: `cli_style_status`, `cli_style_row`, `cli_style_divider`, and `cli_style_hint`.
- Added Bash adapter escaping for dynamic string values, so scripts can pass quotes, backslashes, paths, and messages without hand-building JSON.
- Added README examples for JS CLI entrypoint wiring with `createCliStyle({ argv, env, stdout })` and helper-first Bash adapter usage.

### Changed

- Lightened the muted colour token so secondary text stays readable on dark surfaces.

## 0.4.1 - 2026-07-01

### Fixed

- Updated grouped reporter summaries so skipped rows outrank success rows while warnings and failures still take precedence.
- Added the project-local vite-plus pre-commit hook setup so commits run the existing staged checks.

## 0.4.0 - 2026-06-30

### Added

- Added `reporter.divider()` for compact phase headings in grouped CLI output.
- Added `renderReporterDivider()` for rendering reporter phase dividers without a reporter instance.

### Changed

- Updated reporter docs and gallery examples to use dividers for major phases and reserve panels for framed content blocks.

## 0.3.0 - 2026-06-29

### Added

- Added `createReporter()` for grouped setup and diagnostics output.
- Added `severityOrder` and `getHighestSeverityResult()` for group result summaries.
- Added shared `normaliseWidth()` helpers for width-aware renderers.
- Added reporter output to the style gallery.

### Changed

- Darkened the muted colour token so unchanged rows are easier to distinguish from normal foreground text.

## 0.2.2 - 2026-06-29

### Added

- Added an `unchanged` status result type for muted no-op rows.

## 0.2.1 - 2026-06-29

### Added

- Added an `info` status result type for neutral progress rows.

## 0.2.0 - 2026-06-27

### Added

- Added standalone binary packaging with `bun run package:binary`.
- Added release tarballs containing `bin/cli-style` and Bash/Python adapters.
- Added tagged GitHub release workflow for npm trusted publishing and binary assets.
- Added `cli-style adapter-path bash|python` for adapter discovery.

### Changed

- Configured package publishing for public npm.
- Documented binary install flow for non-JS projects.
