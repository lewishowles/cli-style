"""Render plain text when the cli-style command is missing or cannot start."""

from __future__ import annotations

from itertools import zip_longest
from json import dumps
from typing import Any
from unicodedata import category, east_asian_width

# These markers and labels mirror the ASCII result tokens in src/theme/results.js.
_STATUS_TOKENS = {
	"failed": ("x", "Failed"),
	"info": (">", "Info"),
	"partial": ("!", "Partial"),
	"skipped": ("-", "Skipped"),
	"success": ("OK", "Success"),
	"unchanged": ("-", "Unchanged"),
	"unknown": ("?", "Unknown"),
	"warning": ("!", "Warning"),
}

# Confirmation wording mirrors the state labels and shared result markers.
_CONFIRMATION_TOKENS = {
	"cancelled": ("-", "Cancelled"),
	"confirmed": ("OK", "Confirmed"),
	"declined": ("!", "Declined"),
	"failed": ("x", "Failed"),
}

# Steps can name a position or fall through to an ordinary result.
_STEP_MARKERS = {"complete": "OK", "current": "...", "pending": "-"}


def render_plain_text(renderer: str, data: dict[str, Any]) -> str:
	"""Return the plain layout for a command that is missing or cannot start.

	Args:
		renderer: The requested renderer name.
		data: The fields supplied to the renderer.

	Returns:
		The renderer's plain text, or sorted key and value lines if it has no layout.
	"""
	# Renderers without a plain layout still use sorted field lines.
	layout = _LAYOUTS.get(renderer)
	if layout is not None:
		return layout(data)

	return "\n".join(
		f"{key}: {value}" for key, value in sorted(data.items(), key=lambda item: str(item[0]))
	)


def _error_block(data: dict[str, Any]) -> str:
	"""Put the error title and each detail on separate lines.

	Args:
		data: The error title and optional detail lines.

	Returns:
		The error text without a panel border or padding.
	"""
	# The command supplies a title when the caller omits it.
	title = data.get("title", "Failed")
	# Lists and tuples both reach the command as JSON arrays.
	details = data.get("lines")

	if not isinstance(details, (list, tuple)):
		details = []

	return "\n".join([f"x Error: {title}", *details])


def _help(data: dict[str, Any]) -> str:
	"""Lay out a help screen with a blank line at each end.

	Args:
		data: The optional title, tagline, usage, sections, examples and hint.

	Returns:
		The help text with a prompt before each command and aligned descriptions.
	"""
	# The first empty line leaves room above the title.
	lines = [""]

	lines.extend(data[field] for field in ("title", "tagline") if data.get(field))
	_append_commands(lines, "Usage", data.get("usage"))

	for section in data.get("sections") or []:
		_append_section(lines, section)

	_append_commands(lines, "Examples", data.get("examples"))

	# The closing hint sits below the examples even when it spans multiple lines.
	hint = data.get("hint")

	if hint:
		lines.extend(["", *(f"  {part}" for part in hint.split("\n"))])

	lines.append("")

	return "\n".join(lines)


def _hint(data: dict[str, Any]) -> str:
	"""Prefix a message with the command's hint label.

	Args:
		data: The message and optional icon.

	Returns:
		The hint text without terminal styling.
	"""
	# An explicit empty icon leaves the label on its own.
	icon = data.get("icon", "i")
	# Every hint uses the same label, with or without an icon.
	prefix = f"{icon} Hint: " if isinstance(icon, str) and icon else "Hint: "
	# Keep line breaks supplied by the caller and align each line under the message.
	message = (data.get("message") or "").replace("\n", "\n" + " " * _display_width(prefix))

	return prefix + message


def _status(data: dict[str, Any]) -> str:
	"""Show the ASCII marker, label and optional detail for a result.

	Args:
		data: The result type and optional label and detail.

	Returns:
		The result line, using the unknown marker for unsupported types.
	"""
	# Only result names can select a token.
	result_type = data.get("type")
	if not isinstance(result_type, str):
		result_type = "unknown"

	# The token supplies a label when the caller leaves it empty.
	marker, default_label = _STATUS_TOKENS.get(result_type, _STATUS_TOKENS["unknown"])
	# A non-empty label replaces the token's label.
	label = data.get("label")
	# The detail follows the label when the caller supplies one.
	detail = data.get("detail")

	if not isinstance(label, str) or not label:
		label = default_label

	return f"{marker} {label} {detail}" if detail else f"{marker} {label}"


def _append_commands(lines: list[str], heading: str, commands: str | list[str] | None) -> None:
	"""Add a help heading followed by prompted commands when there are any.

	Args:
		lines: The help lines to extend.
		heading: The heading for the commands.
		commands: One or more commands, without their prompt prefix.
	"""
	# A single command uses the same layout as a list.
	entries = [commands] if isinstance(commands, str) else commands or []
	# Empty commands should not produce a prompt or a heading.
	command_lines = [f"  % {command}" for command in entries if command]

	if command_lines:
		lines.extend(["", heading, *command_lines])


def _append_section(lines: list[str], section: dict[str, Any]) -> None:
	"""Add a help section with descriptions aligned within it.

	Args:
		lines: The help lines to extend.
		section: The heading and its command or option rows.
	"""
	# Without rows there is nothing to show under the heading.
	rows = section.get("rows")
	if not rows:
		return

	# Every description starts two columns after the widest term.
	term_width = max(_display_width(row["term"]) for row in rows)
	# Keep the heading's original case after its first letter.
	heading = section.get("heading") or ""

	lines.append("")
	if heading:
		lines.append(heading[:1].upper() + heading[1:])

	for row in rows:
		# The term names the command or option.
		term = row["term"]
		# An annotation follows the description, or stands on its own.
		description = " ".join(
			part for part in (row.get("description"), row.get("annotation")) if part
		)
		# Align explicit line breaks with the first line of the description.
		description = description.replace("\n", "\n" + " " * (term_width + 4))
		# Use terminal columns so wide characters take up their displayed space.
		gap = " " * (term_width - _display_width(term) + 2)

		lines.append(f"  {term}{gap}{description}" if description else f"  {term}")


def _display_width(text: str) -> int:
	"""Count the terminal columns used by text, including wide characters.

	Args:
		text: The text to measure.

	Returns:
		The column count, ignoring marks and format characters.
	"""
	return sum(
		2 if east_asian_width(character) in {"F", "W"} else 1
		for character in text
		if category(character) not in {"Cf", "Me", "Mn"}
	)


def _row(data: dict[str, Any]) -> str:
	"""Put a label and optional result marker beside its value.

	Args:
		data: The label, value and optional result, separator and minimum label width.

	Returns:
		The row with its value after the padded label.
	"""
	# Measure the label after adding its result marker.
	label = _row_label(data)
	# The minimum label width lets separate rows share a value column.
	label_width = int(data.get("labelWidth") or 0)

	return _format_row(label, label_width, data.get("value"), data.get("separator"))


def _row_group(data: dict[str, Any]) -> str:
	"""Align the values of related rows at a shared label width.

	Args:
		data: The rows and optional shared separator and minimum label width.

	Returns:
		The labelled rows on separate lines.
	"""
	# Only entries with a usable label contribute to the shared width.
	rows = [
		row
		for row in data.get("rows") or []
		if isinstance(row, dict) and isinstance(row.get("label"), str) and row["label"]
	]
	# Include each row's result marker in the measurement.
	labels = [_row_label(row) for row in rows]
	# Individual rows can override the group separator.
	separator = data.get("separator")
	# The group minimum also applies when every label is shorter.
	label_width = max([int(data.get("labelWidth") or 0), *map(_display_width, labels)])

	return "\n".join(
		_format_row(label, label_width, row.get("value"), row.get("separator", separator))
		for label, row in zip(labels, rows)
	)


def _row_label(data: dict[str, Any]) -> str:
	"""Add the result marker to a row's label before it is measured.

	Args:
		data: The label and optional result state for one row.

	Returns:
		The display label before padding.
	"""
	# A marker only appears when the row names a result.
	result = data.get("result")
	# The unpadded label is shared by standalone and grouped rows.
	label = _plain_value(data.get("label"))

	if isinstance(result, str) and result:
		label = f"{_result_marker(result)} {label}"

	return label.expandtabs(4)


def _format_row(label: str, label_width: int, value: Any, separator: Any) -> str:
	"""Place a row's value after its padded label.

	Args:
		label: The displayed label, including any result marker.
		label_width: The minimum number of columns for the label.
		value: The content shown beside the label.
		separator: The gap between the label and value, or None for two spaces.

	Returns:
		The padded label alone when there is no value, or the complete row.
	"""
	# The label may already be wider than the requested minimum.
	padded_label = _pad(label, label_width)
	# A missing or empty value leaves the label on its own.
	value_text = _plain_value(value).expandtabs(4)
	if not value_text:
		return padded_label

	# An explicit empty separator keeps the label and value adjacent.
	if separator is None:
		separator = "  "

	# Keep explicitly supplied line breaks under the first value.
	prefix = padded_label + _plain_value(separator).expandtabs(4)

	return prefix + value_text.replace("\n", "\n" + " " * _display_width(prefix))


def _pad(text: str, width: int) -> str:
	"""Pad text to a minimum number of terminal columns.

	Args:
		text: The text to pad.
		width: The minimum display width.

	Returns:
		The text followed by any spaces required for alignment.
	"""
	return text + " " * (width - _display_width(text))


def _table(data: dict[str, Any]) -> str:
	"""Render a header, rule and aligned cells using each value's full width.

	Args:
		data: The column definitions and row records.

	Returns:
		The table, or empty text when there are no columns or rows.
	"""
	# Only columns with a field key and a visible heading can be displayed.
	columns = [
		column
		for column in data.get("columns") or []
		if isinstance(column, dict)
		and isinstance(column.get("key"), str)
		and column["key"]
		and isinstance(column.get("label"), str)
		and column["label"]
	]
	# Ignore entries that cannot supply cells by column key.
	rows = [row for row in data.get("rows") or [] if isinstance(row, dict)]
	if not columns or not rows:
		return ""

	# Treat the header as another row when measuring columns.
	header = [column["label"].expandtabs(4).split("\n") for column in columns]
	# Keep each cell's explicit line breaks, including empty lines.
	body = [
		[_plain_value(row.get(column["key"])).expandtabs(4).split("\n") for column in columns]
		for row in rows
	]
	# Measure every line so no column width limit can hide part of a value.
	widths = [
		max(_display_width(line) for cell in cells for line in cell) for cells in zip(header, *body)
	]
	# Each column has its own rule, with the same gap as the cells.
	rule = "  ".join("-" * width for width in widths)
	# A row with line breaks can occupy more than one output line.
	body_lines = [line for cells in body for line in _table_lines(cells, widths)]

	return "\n".join([*_table_lines(header, widths), rule, *body_lines])


def _table_lines(cells: list[list[str]], widths: list[int]) -> list[str]:
	"""Keep adjacent cells aligned across explicit line breaks.

	Args:
		cells: The contents of each cell in a row, already split into lines.
		widths: The display width of each column.

	Returns:
		The aligned lines for the row.
	"""
	return [
		"  ".join([*(_pad(cell, width) for cell, width in zip(line[:-1], widths)), line[-1]])
		for line in zip_longest(*cells, fillvalue="")
	]


def _compact_data_table(data: dict[str, Any]) -> str:
	"""Introduce a table with a title and an optional summary.

	Args:
		data: The table fields and optional title and summary.

	Returns:
		The heading and table separated by a blank line, or empty text without a table.
	"""
	# A heading only accompanies a table with rows to show.
	table = _table(data)
	if not table:
		return ""

	# Use the command's heading when the caller leaves it empty.
	title = _plain_value(data.get("title")) or "Data"
	# A summary stays with the title above the blank line.
	summary = _plain_value(data.get("summary"))

	return "\n".join([title, summary, "", table] if summary else [title, "", table])


def _bullet_list(data: dict[str, Any]) -> str:
	"""Show each list item with its nesting visible.

	Args:
		data: The items to show, including entries with their own children.

	Returns:
		The list as lines with ASCII bullets.
	"""
	return "\n".join(_bullet_lines(data.get("items"), 0))


def _bullet_lines(items: Any, depth: int) -> list[str]:
	"""Render a list level and indent each child level by two spaces.

	Args:
		items: The list of text items or records with text and optional children.
		depth: The number of enclosing list items.

	Returns:
		The lines for usable entries at this level and below.
	"""
	if not isinstance(items, (list, tuple)):
		return []

	# Continuations line up with the item text under this prefix.
	prefix = "  " * depth + "* "
	# Keep children immediately after their parent.
	lines: list[str] = []

	for item in items:
		# A record can supply child items as well as the displayed text.
		text = item.get("text") if isinstance(item, dict) else item
		if not isinstance(text, str) or not text.strip():
			continue

		lines.append(prefix + text.replace("\n", "\n" + " " * len(prefix)))

		if isinstance(item, dict):
			lines.extend(_bullet_lines(item.get("items"), depth + 1))

	return lines


def _panel(data: dict[str, Any]) -> str:
	"""Show the panel title and body without borders or padding.

	Args:
		data: The optional title and body lines.

	Returns:
		The panel contents on separate lines.
	"""
	# Omit the title line only when no title was supplied.
	heading = [_plain_value(data["title"])] if data.get("title") is not None else []

	return "\n".join([*heading, *map(_plain_value, data.get("lines") or [])])


def _quote_block(data: dict[str, Any]) -> str:
	"""Mark each quote line with a vertical bar.

	Args:
		data: The optional quote title and text lines.

	Returns:
		The marked lines with the title above if supplied.
	"""
	# Preserve explicit line breaks while keeping every part visibly quoted.
	lines = [
		f"| {part}"
		for line in data.get("lines") or []
		if isinstance(line, str)
		for part in line.split("\n")
	]
	if not lines:
		return ""

	# The source title stays outside the quote markers.
	title = _plain_value(data.get("title"))

	return "\n".join([title, *lines] if title else lines)


def _labelled_line(data: dict[str, Any]) -> str:
	"""Introduce a message with an icon and a colon-terminated label.

	Args:
		data: The optional icon, label and message.

	Returns:
		The message with whichever prefix parts were supplied.
	"""
	# The colon belongs to the label, so an icon alone has no colon.
	label = _plain_value(data.get("label"))
	# An icon can introduce either a labelled or an unlabelled message.
	icon = _plain_value(data.get("icon"))
	# Preserve the text even if there is no prefix.
	message = _plain_value(data.get("message"))
	# The prefix only takes as much space as its supplied parts.
	prefix = " ".join(part for part in (icon, f"{label}:" if label else "") if part)
	if not prefix:
		return message

	# Align each explicit continuation with the first line of the message.
	indented_message = message.replace("\n", "\n" + " " * (_display_width(prefix) + 1))

	return f"{prefix} {indented_message}"


def _empty_state(data: dict[str, Any]) -> str:
	"""Show an empty result with the skipped marker and supporting text.

	Args:
		data: The optional title and detail.

	Returns:
		The empty result on one line.
	"""
	# Use the default title only when the caller omits it.
	title = _plain_value(data.get("title", "No results"))
	# A detail follows the title when supplied.
	detail = _plain_value(data.get("detail"))
	# An empty detail needs no separating space.
	suffix = f" {detail}" if detail else ""

	return f"- {title}{suffix}"


def _confirmation_result(data: dict[str, Any]) -> str:
	"""Show the confirmation outcome and any detail about it.

	Args:
		data: The state, optional title, action, item and detail.

	Returns:
		The title and outcome, followed by a detail section when supplied.
	"""
	# The heading identifies the outcome when no custom title is supplied.
	title = _plain_value(data.get("title")) or "Confirmation result"
	# The item follows the action using the command's ASCII separator.
	action = _plain_value(data.get("action"))
	# The item can stand on its own when no action is supplied.
	item = _plain_value(data.get("item"))
	# The summary goes after the state label.
	summary = " - ".join(part for part in (action, item) if part)
	# Use the unknown marker when the caller supplies an unsupported state.
	marker, label = _CONFIRMATION_TOKENS.get(_plain_value(data.get("state")), ("?", "Unknown"))
	# Keep the outcome text with its marker.
	outcome = " ".join(part for part in (marker, label, summary) if part)
	# A detail section only appears when there is supporting text.
	detail = _plain_value(data.get("detail"))

	return "\n\n".join([title, outcome, f"Detail\n{detail}"] if detail else [title, outcome])


def _chip(data: dict[str, Any]) -> str:
	"""Keep a short badge distinct by enclosing its label in brackets.

	Args:
		data: The chip label.

	Returns:
		The bracketed label.
	"""
	return f"[{_plain_value(data.get('label'))}]"


def _span(data: dict[str, Any]) -> str:
	"""Return the span's content when terminal styling is unavailable.

	Args:
		data: The span value.

	Returns:
		The content as text.
	"""
	return _plain_value(data.get("value"))


def _divider(data: dict[str, Any]) -> str:
	"""Fill a section break to its requested width.

	Args:
		data: The optional label, dividerWidth and repeated character.

	Returns:
		The rule, with a label before it if supplied.
	"""
	# A space separates a non-empty label from the rule.
	label = _plain_value(data.get("label"))
	# The requested width includes the label and the rule.
	width = data.get("dividerWidth")
	# The caller can supply a different rule character.
	character = data.get("character")
	# Include the label space when working out how much of the rule to draw.
	prefix = f"{label} " if label else ""
	# The command uses 40 columns when no dividerWidth is supplied.
	rule_width = int(width) if width is not None else 40
	# Hyphens are the default for plain output.
	rule_character = "-" if character is None else _plain_value(character)

	# Repetition contributes nothing if the label already fills the requested width.
	return prefix + rule_character * (rule_width - _display_width(prefix))


def _step(data: dict[str, Any]) -> str:
	"""Mark a step with its position or result in the workflow.

	Args:
		data: The optional label and state.

	Returns:
		The ASCII marker and label for the step.
	"""
	# The command accepts both step states and shared result types.
	state = _plain_value(data.get("state", "pending"))
	# Step-specific markers take precedence over shared result markers.
	marker = _STEP_MARKERS.get(state, _result_marker(state))

	return f"{marker} {_plain_value(data.get('label'))}"


def _result_marker(state: str) -> str:
	"""Look up the shared ASCII result marker for a state.

	Args:
		state: The requested result type.

	Returns:
		The marker, or the unknown marker for unsupported types.
	"""
	return _STATUS_TOKENS.get(state, _STATUS_TOKENS["unknown"])[0]


def _plain_value(value: Any) -> str:
	"""Convert a field to display text without Python collection representations.

	Args:
		value: A scalar or collection the caller supplied.

	Returns:
		Plain text with blank nulls, comma-separated arrays and objects shown as JSON.
	"""
	if value is None:
		return ""
	if isinstance(value, (list, tuple)):
		return ",".join(map(_plain_value, value))
	if isinstance(value, (bool, dict)):
		return dumps(value, ensure_ascii=False, separators=(",", ":"))

	return str(value)


# Each renderer with a plain layout has one entry, after its function is defined.
_LAYOUTS = {
	"bullet-list": _bullet_list,
	"chip": _chip,
	"compact-data-table": _compact_data_table,
	"confirmation-result": _confirmation_result,
	"divider": _divider,
	"empty-state": _empty_state,
	"error-block": _error_block,
	"help": _help,
	"hint": _hint,
	"labelled-line": _labelled_line,
	"panel": _panel,
	"quote-block": _quote_block,
	"row": _row,
	"row-group": _row_group,
	"span": _span,
	"status": _status,
	"step": _step,
	"table": _table,
}
