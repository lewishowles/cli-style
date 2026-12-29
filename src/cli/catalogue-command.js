import {
	getRenderRequiredFields,
	getRendererMetadata,
	rendererCatalogue,
	rendererNames,
} from "../catalogue/renderer-catalogue.js";
import { missingName, unexpectedArgument, unknownOption, unknownRenderer } from "./error-codes.js";
import { appearanceFlags, helpOption, sharedOptionNames } from "./help.js";
import { renderJsonResult } from "./json-result.js";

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
	if (request.command === "describe") {
		// The parser checks that a description names an existing renderer.
		const renderer = /** @type {(typeof rendererCatalogue)[number]} */ (
			getRendererMetadata(request.renderer)
		);

		return options.profile === "json"
			? renderJsonResult({ renderer: publicRendererMetadata(renderer) })
			: renderDescription(renderer);
	}

	if (options.profile === "json") {
		return renderJsonResult({ renderers: rendererCatalogue.map(publicRendererMetadata) });
	}

	// Keep a blank line before the first category and between categories.
	const lines = ["primitive", "pattern"]
		.flatMap((category) => [
			category,
			...rendererCatalogue
				.filter((renderer) => renderer.category === category)
				.map((renderer) => `  ${renderer.name}  ${renderer.api}`),
			"",
		])
		.slice(0, -1);

	return ["", ...lines].join("\n");
}

/**
 * Select the renderer fields published for scripts and set `required` and `default`
 * to reflect the fields that `cli-style render` requires.
 *
 * @param  {(typeof rendererCatalogue)[number]}  renderer
 *     Metadata for one renderer.
 * @returns  {object}
 *     The published renderer record with its input fields, parameter details and any gallery fixture.
 */
function publicRendererMetadata(renderer) {
	// The published metadata describes which fields a render request must supply.
	const requiredFields = getRenderRequiredFields(renderer.name);

	return {
		name: renderer.name,
		category: renderer.category,
		api: renderer.api,
		fields: renderer.fields,
		fixture: renderer.fixture,
		params: renderer.params.map(({ default: defaultValue, name, type }) => {
			// Publish null for a field that render needs, because a default would suggest the field can be left out.
			const mustSupply = requiredFields.includes(name);

			return {
				name,
				type,
				required: mustSupply,
				default: mustSupply ? null : defaultValue,
			};
		}),
	};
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
	// These are the fields named on the Required line.
	const requiredFields = getRenderRequiredFields(renderer.name);

	const gallery =
		renderer.fixture === undefined
			? "No focused fixture."
			: `cli-style gallery --fixture ${renderer.fixture}`;

	// These lines appear for every renderer. The Required line appears only when render needs a field.
	const lines = [
		"",
		renderer.name,
		`Category: ${renderer.category}`,
		`JavaScript: ${renderer.api}`,
		`Fields: ${renderer.fields.join(", ")}`,
	];

	if (requiredFields.length > 0) {
		lines.push(`Required: ${requiredFields.join(", ")}`);
	}

	lines.push(`Gallery: ${gallery}`);

	return lines.join("\n");
}
