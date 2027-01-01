"""Run the shared cli-style binary from Python."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path
from threading import Lock
from typing import Any, Sequence

# Serialise the first warning across adapter instances and threads.
_missing_command_warning_lock = Lock()
# Later fallbacks return JSON without repeating the warning.
_missing_command_warning_written = False


class CliStyleError(RuntimeError):
	"""Base error for cli-style adapter failures."""


class CliStyleNotFoundError(CliStyleError):
	"""Raised when the cli-style command is missing or cannot start."""


class CliStyleRenderError(CliStyleError):
	"""Raised when cli-style rejects a render request."""


class CliStyle:
	"""Render terminal output through cli-style, with JSON when the command is unavailable."""

	def __init__(
		self,
		options: Sequence[str] = (),
		binary: str = "cli-style",
		raise_on_missing: bool = False,
	) -> None:
		"""Set the default arguments and choose how to handle an unavailable command.

		Args:
			options: CLI arguments sent before the arguments supplied to each render.
			binary: The executable path or command name to look up on PATH.
			raise_on_missing: Raise CliStyleNotFoundError if the command is unavailable.
		"""
		# Keep the original defaults if the caller edits its options list.
		self._options = tuple(options)
		# Look up this command on each render so changes to PATH still apply.
		self._binary = binary
		# Strict callers need an error they can handle when rendering is unavailable.
		self._raise_on_missing = raise_on_missing

	def render(
		self,
		renderer: str,
		data: dict[str, Any],
		options: Sequence[str] = (),
	) -> str:
		"""Render a dictionary through cli-style.

		Args:
			renderer: The renderer name accepted by cli-style render.
			data: JSON-serialisable fields for the renderer.
			options: CLI arguments sent unchanged after the default arguments.

		Returns:
			The rendered text, or indented JSON when the command is unavailable.

		Raises:
			TypeError: The data is not a dictionary or contains an unsupported type.
			ValueError: The renderer name is invalid or the data cannot be encoded as JSON.
			CliStyleNotFoundError: The command is unavailable and strict handling is enabled.
			CliStyleRenderError: The command reports a render failure.
		"""
		if not isinstance(renderer, str) or renderer == "":
			raise ValueError("renderer must be a non-empty string")

		if not isinstance(data, dict):
			raise TypeError("data must be a dict")

		# Validate the JSON input before choosing between the command and fallback.
		payload = json.dumps(data, allow_nan=False)

		try:
			# Allow callers to select a command by name or executable path.
			resolved_binary = resolve_binary(self._binary)
		except CliStyleNotFoundError:
			if self._raise_on_missing:
				raise

			return _render_json_fallback(data)

		# Preserve argument order so call options can override defaults.
		command = [resolved_binary, "render", renderer, *self._options, *options]
		# Pass through terminal settings and any explicit colour controls.
		environment = resolve_subprocess_environment()

		try:
			# Capture the rendered text and any diagnostic for the caller.
			result = subprocess.run(
				command,
				capture_output=True,
				check=False,
				env=environment,
				input=payload,
				text=True,
			)
		except OSError as error:
			if self._raise_on_missing:
				raise CliStyleNotFoundError(
					f"cli-style could not start. {error}"
				) from error

			return _render_json_fallback(data)

		if result.returncode != 0:
			# Include the exit code when the command provides no diagnostic.
			message = (
				result.stderr.strip()
				or f"cli-style render failed with exit code {result.returncode}"
			)

			# Shells and launchers use these exit codes when they cannot invoke a command.
			if result.returncode in (126, 127):
				if self._raise_on_missing:
					raise CliStyleNotFoundError(f"cli-style could not start. {message}")

				return _render_json_fallback(data)

			raise CliStyleRenderError(message)

		# Remove the command's newline and preserve any newlines from the renderer.
		return result.stdout.removesuffix("\n")


def render(
	renderer: str,
	data: dict[str, Any],
	*,
	binary: str = "cli-style",
	profile: str | None = None,
	width: int | None = None,
	plain: bool = False,
	no_colour: bool = False,
	no_unicode: bool = False,
	extra_args: Sequence[str] | None = None,
	raise_on_missing: bool = False,
) -> str:
	"""Render through cli-style with the keyword options used by the named functions.

	Args:
		renderer: The renderer name accepted by cli-style render.
		data: JSON-serialisable fields for the renderer.
		binary: The executable path or command name to look up on PATH.
		profile: The output profile.
		width: The terminal width in columns.
		plain: Disable colour and Unicode output.
		no_colour: Disable colour output.
		no_unicode: Use ASCII symbols.
		extra_args: CLI arguments sent after the other options.
		raise_on_missing: Raise CliStyleNotFoundError if the command is unavailable.

	Returns:
		The rendered text, or indented JSON when the command is unavailable.

	Raises:
		TypeError: The data is not a dictionary or contains an unsupported type.
		ValueError: The renderer name is invalid or the data cannot be encoded as JSON.
		CliStyleNotFoundError: The command is unavailable and strict handling is enabled.
		CliStyleRenderError: The command reports a render failure.
	"""
	# Keep these flags in the original order so extra arguments can override them.
	options: list[str] = []

	if profile is not None:
		options.extend(["--profile", profile])

	if width is not None:
		options.extend(["--width", str(width)])

	if plain:
		options.append("--plain")

	if no_colour:
		options.append("--no-colour")

	if no_unicode:
		options.append("--no-unicode")

	if extra_args is not None:
		options.extend(extra_args)

	return CliStyle(options, binary, raise_on_missing).render(renderer, data)


def _render_json_fallback(data: dict[str, Any]) -> str:
	"""Return the input as readable JSON and warn on the first fallback.

	Args:
		data: The renderer input that has already been checked for JSON compatibility.

	Returns:
		Indented JSON in the original field order.
	"""
	global _missing_command_warning_written

	# Leave non-ASCII text readable when the caller prints the returned JSON.
	payload = json.dumps(data, allow_nan=False, ensure_ascii=False, indent=2)

	with _missing_command_warning_lock:
		if not _missing_command_warning_written:
			sys.stderr.write(
				"Warning: the cli-style command is not available, so this output is unstyled.\n"
			)
			_missing_command_warning_written = True

	return payload


def resolve_subprocess_environment() -> dict[str, str]:
	"""Resolve the child environment while preserving caller controls."""
	environment = os.environ.copy()

	if (
		sys.stdout.isatty()
		and "FORCE_COLOR" not in environment
		and "NO_COLOR" not in environment
	):
		environment["FORCE_COLOR"] = "1"

	return environment


def resolve_binary(binary: str) -> str:
	"""Resolve a cli-style command name or executable path."""
	if "/" in binary:
		path = Path(binary)

		if path.is_file() and os.access(path, os.X_OK):
			return str(path)

		raise CliStyleNotFoundError(f"cli-style binary not found: {binary}")

	resolved = shutil.which(binary)

	if resolved is None:
		raise CliStyleNotFoundError(f"cli-style binary not found: {binary}")

	return resolved
