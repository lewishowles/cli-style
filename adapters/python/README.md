# lewishowles-cli-style

`lewishowles-cli-style` is a Python adapter for the shared `cli-style` command-line renderer. It lets Python programs use the same terminal output styles as the JavaScript package.

## Install

```sh
python -m pip install lewishowles-cli-style
```

The package supports Python 3.9 and later. The installed distribution is named `lewishowles-cli-style`, and you import it as `cli_style`.

The separate `cli-style` command produces styled output. The [main README](https://github.com/lewishowles/cli-style#install) covers how to install it.

## Usage

Create a `CliStyle` instance and pass a renderer name and a dictionary of JSON-compatible fields to `render()`.

```python
from cli_style import CliStyle

ui = CliStyle(options=["--width", "80", "--no-colour"])
print(ui.render("status", {"type": "success", "label": "Build passed"}))
```

Pass CLI flags and values as separate strings. The command receives the default options first, followed by any `options=` passed to `render()`. For example, `ui.render("table", data, options=["--width", "120"])` uses a width of 120 columns.

The adapter looks for `cli-style` on `PATH`. Set `binary=` on `CliStyle` to use a different command name or path. If the command is missing or cannot start, `render()` returns indented JSON in the original field order and warns on standard error once per process. Set `raise_on_missing=True` to raise `CliStyleNotFoundError` without a warning. If the command rejects a render request, the adapter raises `CliStyleRenderError`.

### Named functions

The module-level `render()` and named functions still accept their keyword settings.

Use `row()` for one labelled value or `row_group()` to align several values. Both accept `wrap=False` to keep values on one line and `wrap_width` to set the width used when wrapping. `row_group()` also accepts `label_colour`, `value_colour`, and `separator` as defaults for its rows:

```python
from cli_style import row_group

print(row_group(
    [{"label": "Command", "value": "python -m pip install lewishowles-cli-style"}],
    wrap=False,
    label_colour="muted",
))
```

Each row has `label`, `value`, and an optional `result`. It can override the group defaults with `label_colour`, `value_colour`, `separator`, `wrap`, or `wrap_width`. The JavaScript spellings, such as `labelColour` and `wrapWidth`, also work in row dictionaries.

Use `help()` to show a command's help screen, with its usage, options and examples. It needs a `cli-style` command newer than 0.20.0. The help screen already has a blank line above and below it. Add any blank lines you need around other rendered blocks.

## More information

- [Repository](https://github.com/lewishowles/cli-style)
- [Issue tracker](https://github.com/lewishowles/cli-style/issues)
- [MIT licence](https://github.com/lewishowles/cli-style/blob/main/LICENSE)
