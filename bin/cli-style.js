#!/usr/bin/env bun

import { Buffer } from "node:buffer";
import { closestName } from "../src/cli/closest-name.js";
import { commandLoadError, unknownCommand, unknownOption } from "../src/cli/error-codes.js";
import { commandNames, renderHelp } from "../src/cli/help.js";
import { showError } from "../src/cli/show-error.js";
import { createCliStyle } from "../src/create-cli-style.js";

// Rendering options in root help order, which breaks ties between equally close suggestions.
const documentedOptions = ["--json", "--plain", "--no-colour", "--no-unicode", "--light", "--dark"];

// The American spelling is also accepted before the command.
const sharedOptions = [...documentedOptions, "--no-color"];

// Both the root and the commands accept these help flags.
const helpOptions = ["-h", "--help"];

/**
 * A command's help and its normal entry point.
 *
 * @typedef {object} CliCommand
 * @property {import("../src/patterns/help.js").HelpContent} help
 *     The command's usage, options and examples.
 * @property {(args: string[], ui: import("../src/create-cli-style.js").CliStyle) => string|Promise<string>} run
 *     The command to call when the user has asked it to do work.
 */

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
	// Arguments after "--" must not change the root output mode.
	const separator = args.indexOf("--");
	const styleArgs = separator === -1 ? args : args.slice(0, separator);

	// Shared rendering options may appear before the command name.
	let commandIndex = 0;

	while (sharedOptions.includes(args[commandIndex])) {
		commandIndex += 1;
	}

	// After "--", a name beginning with "-" is treated as a command.
	const isLiteral = args[commandIndex] === "--";

	if (isLiteral) {
		commandIndex += 1;
	}

	const command = args[commandIndex];
	const ui = createCliStyle({ argv: styleArgs, env: process.env, stdout: process.stdout });

	if (command === undefined || (!isLiteral && helpOptions.includes(command))) {
		console.log(renderHelp(ui));

		return 0;
	}

	if (!commandNames.includes(command)) {
		return showUnknownArgument(args, commandIndex, styleArgs, isLiteral);
	}

	// Forward JSON mode to the command's own parser, which can accept or reject it.
	const commandArgs = args.slice(commandIndex + 1);

	if (args.slice(0, commandIndex).includes("--json")) {
		commandArgs.push("--json");
	}

	// Only arguments before the command's separator can open its help.
	const commandSeparator = commandArgs.indexOf("--");

	const commandOptions =
		commandSeparator === -1 ? commandArgs : commandArgs.slice(0, commandSeparator);

	// Load the selected command so its help and normal output share the same import error handling.
	let selectedCommand;

	try {
		selectedCommand = await loadCommand(command);
	} catch (error) {
		return showError(commandLoadError(command), styleArgs, error);
	}

	if (commandOptions.some((argument) => helpOptions.includes(argument))) {
		console.log(renderHelp(ui, selectedCommand.help));

		return 0;
	}

	// The existing command parsers and renderers report their own errors as plain text.
	try {
		console.log(await selectedCommand.run(commandArgs, ui));

		return 0;
	} catch (error) {
		console.error(error.message);

		return 1;
	}
}

/**
 * Suggest a correction to the original invocation and show the root usage error.
 *
 * @param  {string[]}  args
 *     The original arguments, including any prefix options or literal arguments.
 * @param  {number}  argumentIndex
 *     The index of the rejected name.
 * @param  {string[]}  styleArgs
 *     The arguments that can affect the output format.
 * @param  {boolean}  isLiteral
 *     Whether the rejected name follows the end-of-options separator.
 * @returns  {number}
 *     The exit code for a root usage error.
 */
function showUnknownArgument(args, argumentIndex, styleArgs, isLiteral) {
	const name = args[argumentIndex];
	const isOption = !isLiteral && name.startsWith("-");
	const names = isOption ? [...documentedOptions, ...helpOptions] : commandNames;
	const match = closestName(name, names);
	const correction = match === undefined ? undefined : args.with(argumentIndex, match);
	const error = isOption ? unknownOption(name, correction) : unknownCommand(name, correction);

	return showError(error, styleArgs);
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
				run: (args) => renderAdapterPath(parseAdapterPathRequest(args)),
			};
		}
		case "gallery": {
			const { galleryHelp, parseGalleryRequest, selectInteractiveGalleryRequest } =
				await import("../src/cli/gallery-command.js");

			const { renderGallery } = await import("../src/gallery/render-gallery.js");

			return {
				help: galleryHelp,
				run: (args, ui) =>
					renderGallery(ui.options, selectInteractiveGalleryRequest(parseGalleryRequest(args))),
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
			const { parseRenderRequest, renderCommandHelp, renderJsonInput } =
				await import("../src/cli/render-command.js");

			return {
				help: renderCommandHelp,
				async run(args, ui) {
					const request = parseRenderRequest(args);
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
