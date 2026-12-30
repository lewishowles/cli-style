"""Render plain text when the cli-style command is missing or cannot start."""

from __future__ import annotations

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


def render_plain_text(renderer: str, data: dict[str, Any]) -> str:
	"""Return the plain layout for a command that is missing or cannot start.

	Args:
		renderer: The requested renderer name.
		data: The fields supplied to the renderer.

	Returns:
		The renderer's plain text, or sorted key and value lines if it has no layout.
	"""
	if renderer == "error-block":
		return _error_block(data)
	if renderer == "help":
		return _help(data)
	if renderer == "hint":
		return _hint(data)
	if renderer == "status":
		return _status(data)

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
