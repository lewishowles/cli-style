import {
	getRendererMetadata,
	rendererCatalogue,
	rendererNames,
} from "../catalogue/renderer-catalogue.js";
import { missingName, unexpectedArgument, unknownOption, unknownRenderer } from "./error-codes.js";
import { appearanceFlags, helpOption, sharedOptionNames } from "./help.js";

// Discovery help shows how to find a renderer name and inspect its fields.
export const catalogueHelp = {
	list: {
		title: "cli-style list",
		tagline: "List the available renderers.",
		usage: "cli-style list [options]",
		sections: [
			{
				heading: "Options",
				rows: [{ term: "--json", description: "Print the list as JSON." }, helpOption],
			},
		],
		examples: ["cli-style list", "cli-style list --json"],
		hint: "Run cli-style describe <renderer> to see the fields a renderer accepts.",
	},
	describe: {
		title: "cli-style describe",
		tagline: "Show the input fields for one renderer.",
		usage: "cli-style describe <renderer> [options]",
		sections: [
			{
				heading: "Arguments",
				rows: [
					{
						term: "<renderer>",
						description: "A name from cli-style list.",
						annotation: "required",
					},
				],
			},
			{
				heading: "Options",
				rows: [{ term: "--json", description: "Print the details as JSON." }, helpOption],
			},
		],
		examples: ["cli-style describe status", "cli-style describe progress-bar --json"],
		hint: "Run cli-style list to see every renderer name.",
	},
};

/**
 * A list request, or a description request with its validated renderer name.
 *
 * @typedef {{command: "list"} | {command: "describe", renderer: string}} CatalogueRequest
 */

/**
 * Parse a catalogue discovery request.
 *
 * @param  {string}  command
 *     Catalogue command name.
 * @param  {string[]}  args
 *     Arguments after the command.
 * @returns  {CatalogueRequest}
 *     Parsed catalogue request.
 */
export function parseCatalogueRequest(command, args = []) {
	// A description needs one renderer. A list takes no positional arguments.
	let renderer;

	for (const [index, argument] of args.entries()) {
		if (appearanceFlags.has(argument) || argument === "--json") {
			continue;
		}

		if (argument === "--") {
			throw unexpectedArgument(command, argument);
		}

		if (argument.startsWith("-")) {
			throw unknownOption(
				command,
				argument,
				index,
				argument.includes("=") ? [] : sharedOptionNames,
			);
		}

		if (command === "list" || renderer !== undefined) {
			throw unexpectedArgument(command, argument);
		}

		if (getRendererMetadata(argument) === undefined) {
			throw unknownRenderer(argument, index, rendererNames);
		}

		renderer = argument;
	}

	if (command === "list") {
		return { command };
	}

	if (renderer === undefined) {
		throw missingName(command, "renderer");
	}

	return { command: "describe", renderer };
}

/**
 * Render catalogue data for the requested output profile.
 *
 * @param  {CatalogueRequest}  request
 *     Parsed catalogue request.
 * @param  {Partial<import("../create-cli-style.js").ResolvedCliStyleOptions>}  options
 *     Resolved rendering options.
 * @returns  {string}
 *     Text or JSON catalogue output.
 */
export function renderCatalogue(request, options = {}) {
	const data =
		request.command === "list" ? rendererCatalogue : getRendererMetadata(request.renderer);

	if (options.profile === "json") {
		return JSON.stringify(data, null, 2);
	}

	if (request.command === "describe") {
		// The parser checks that a description names an existing renderer.
		return renderDescription(/** @type {(typeof rendererCatalogue)[number]} */ (data));
	}

	return ["primitive", "pattern"]
		.flatMap((category) => [
			category,
			...rendererCatalogue
				.filter((renderer) => renderer.category === category)
				.map((renderer) => `  ${renderer.name}  ${renderer.api}`),
			"",
		])
		.slice(0, -1)
		.join("\n");
}

/**
 * Render one renderer's discovery details.
 *
 * @param  {(typeof rendererCatalogue)[number]}  renderer
 *     Renderer metadata.
 * @returns  {string}
 *     Human-readable renderer description.
 */
function renderDescription(renderer) {
	const gallery =
		renderer.fixture === undefined
			? "No focused fixture."
			: `cli-style gallery --fixture ${renderer.fixture}`;

	return [
		renderer.name,
		`Category: ${renderer.category}`,
		`JavaScript: ${renderer.api}`,
		`Fields: ${renderer.fields.join(", ")}`,
		`Gallery: ${gallery}`,
	].join("\n");
}
