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

// Help at the root has no command module to load.
const helpOptions = ["-h", "--help"];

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

	let renderCommand;

	try {
		renderCommand = await loadCommand(command);
	} catch (error) {
		return showError(commandLoadError(command), styleArgs, error);
	}

	// The existing command parsers and renderers report their own errors as plain text.
	try {
		console.log(await renderCommand(commandArgs, ui));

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
 * @returns  {Promise<(args: string[], ui: import("../src/create-cli-style.js").CliStyle) => string|Promise<string>>}
 *     The command to call once its imports have loaded.
 */
async function loadCommand(command) {
	switch (command) {
		case "adapter-path": {
			const { parseAdapterPathRequest, renderAdapterPath } =
				await import("../src/cli/adapter-path-command.js");

			return (args) => renderAdapterPath(parseAdapterPathRequest(args));
		}
		case "gallery": {
			const { parseGalleryRequest, renderGalleryHelp, selectInteractiveGalleryRequest } =
				await import("../src/cli/gallery-command.js");

			const { renderGallery } = await import("../src/gallery/render-gallery.js");

			return (args, ui) => {
				const request = parseGalleryRequest(args);

				if (request.help) {
					return renderGalleryHelp(ui);
				}

				return renderGallery(ui.options, selectInteractiveGalleryRequest(request));
			};
		}
		case "list":
		case "describe": {
			const { parseCatalogueRequest, renderCatalogue } =
				await import("../src/cli/catalogue-command.js");

			return (args, ui) => renderCatalogue(parseCatalogueRequest(command, args), ui.options);
		}
		case "render": {
			const { parseRenderRequest, renderJsonInput } = await import("../src/cli/render-command.js");

			return async (args, ui) => {
				const request = parseRenderRequest(args);
				const input = await readStdin();

				return renderJsonInput(input, request, ui.options);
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
