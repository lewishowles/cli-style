#!/usr/bin/env bun

import { Buffer } from "node:buffer";
import {
	commandFailed,
	commandLoadError,
	isCliError,
	unexpectedArgument,
	unknownCommand,
	unknownOption,
} from "../src/cli/error-codes.js";
import {
	appearanceFlags,
	commandNames,
	helpFlags,
	renderHelp,
	sharedOptionNames,
} from "../src/cli/help.js";
import { requestsJson } from "../src/cli/option-values.js";
import { showExpectedError, showUnexpectedError } from "../src/cli/show-error.js";
import { createCliStyle } from "../src/create-cli-style.js";

/**
 * A command's help and its normal entry point.
 *
 * @typedef {object} CliCommand
 * @property {import("../src/patterns/help.js").HelpContent} help
 *     The command's usage, options and examples.
 * @property {(args: string[], ui: import("../src/create-cli-style.js").CliStyle, jsonMode: boolean) => string|Promise<string>} run
 *     The command to call when the user has asked it to do work.
 */

// Let the process exit after pending writes to redirected streams have finished.
process.exitCode = await run(process.argv.slice(2));

/**
 * Choose the command and return its exit code after writing any results.
 *
 * @param  {string[]}  args
 *     Arguments from the shell, in their original order.
 * @returns  {Promise<number>}
 *     The exit code for the invocation.
 */
async function run(args) {
	// Arguments after "--" cannot choose an output mode or ask for help.
	const separator = args.indexOf("--");
	const styleArgs = separator === -1 ? args : args.slice(0, separator);
	const jsonMode = requestsJson(styleArgs);
	const errorContext = { args, styleArgs, jsonMode, offset: 0 };

	// Shared rendering options may appear before the command name.
	let commandIndex = 0;

	while (appearanceFlags.has(args[commandIndex]) || args[commandIndex] === "--json") {
		commandIndex += 1;
	}

	// The first remaining argument is a command name or a root help flag.
	const command = args[commandIndex];

	if (command === "--") {
		return showExpectedError(unexpectedArgument("", command), errorContext);
	}

	// An explicit JSON request takes precedence over text appearance options.
	const argv = jsonMode ? [...styleArgs, "--json"] : styleArgs;
	const ui = createCliStyle({ argv, env: process.env, stdout: process.stdout });

	if (command === undefined || helpFlags.includes(command)) {
		console.log(renderHelp(ui));

		return 0;
	}

	if (!commandNames.includes(command)) {
		const error = command.startsWith("-")
			? unknownOption("", command, commandIndex, command.includes("=") ? [] : sharedOptionNames)
			: unknownCommand(command, commandIndex, commandNames);

		return showExpectedError(error, errorContext);
	}

	// Command parsers report argument positions relative to the first word after the command name.
	const commandArgs = args.slice(commandIndex + 1);
	const commandContext = { ...errorContext, offset: commandIndex + 1 };

	// Load the selected command so help and results share the same import error handling.
	let selectedCommand;

	try {
		selectedCommand = await loadCommand(command);
	} catch (error) {
		return showUnexpectedError(commandLoadError(command), error, commandContext);
	}

	try {
		if (styleArgs.slice(commandIndex + 1).some((argument) => helpFlags.includes(argument))) {
			console.log(renderHelp(ui, selectedCommand.help));
		} else {
			console.log(await selectedCommand.run(commandArgs, ui, jsonMode));
		}

		return 0;
	} catch (error) {
		if (isCliError(error)) {
			return showExpectedError(error, commandContext);
		}

		return showUnexpectedError(commandFailed(command), error, commandContext);
	}
}

/**
 * Import only the selected command, with paths the binary compiler can follow.
 *
 * @param  {string}  command
 *     A command name listed in root help.
 * @returns  {Promise<CliCommand>}
 *     The selected command's help and normal entry point.
 */
async function loadCommand(command) {
	switch (command) {
		case "adapter-path": {
			const { adapterPathHelp, parseAdapterPathRequest, renderAdapterPath } =
				await import("../src/cli/adapter-path-command.js");

			return {
				help: adapterPathHelp,
				run: (args, _ui, jsonMode) => renderAdapterPath(parseAdapterPathRequest(args), jsonMode),
			};
		}
		case "gallery": {
			const { galleryHelp, parseGalleryRequest, selectInteractiveGalleryRequest } =
				await import("../src/cli/gallery-command.js");

			const { renderGallery } = await import("../src/gallery/render-gallery.js");

			return {
				help: galleryHelp,
				run: (args, ui, jsonMode) =>
					renderGallery(
						ui.options,
						selectInteractiveGalleryRequest(parseGalleryRequest(args, jsonMode)),
					),
			};
		}
		case "list":
		case "describe": {
			const { catalogueHelp, parseCatalogueRequest, renderCatalogue } =
				await import("../src/cli/catalogue-command.js");

			return {
				help: catalogueHelp[command],
				run: (args, ui) => renderCatalogue(parseCatalogueRequest(command, args), ui.options),
			};
		}
		case "render": {
			const { parseRenderRequest, renderCommandHelp, renderJsonInput, requirePipedInput } =
				await import("../src/cli/render-command.js");

			return {
				help: renderCommandHelp,
				async run(args, ui, jsonMode) {
					const request = parseRenderRequest(args, jsonMode);

					requirePipedInput(request, process.stdin.isTTY);

					// Read only after the options and source of input have been checked.
					const input = await readStdin();

					return renderJsonInput(input, request, ui.options);
				},
			};
		}
	}
}

/**
 * Read all standard input for the render command.
 *
 * @returns  {Promise<string>}
 *     The text supplied to the renderer.
 */
async function readStdin() {
	// Buffer the bytes so UTF-8 characters can span input chunks.
	const chunks = [];

	for await (const chunk of process.stdin) {
		chunks.push(Buffer.from(chunk));
	}

	return Buffer.concat(chunks).toString("utf8");
}
