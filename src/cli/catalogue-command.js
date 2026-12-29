import { getRendererMetadata, rendererCatalogue } from "../catalogue/renderer-catalogue.js";
import { helpOption } from "./help.js";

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

// Rendering flags are resolved before catalogue command parsing.
const globalRenderingFlags = new Set([
	"--dark",
	"--json",
	"--light",
	"--no-color",
	"--no-colour",
	"--no-unicode",
	"--plain",
]);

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
	const commandArgs = args.filter((argument) => !globalRenderingFlags.has(argument));

	if (command === "list" && commandArgs.length === 0) {
		return {
			command,
		};
	}

	if (
		command === "describe" &&
		commandArgs.length === 1 &&
		getRendererMetadata(commandArgs[0]) !== undefined
	) {
		return {
			command,
			renderer: commandArgs[0],
		};
	}

	if (command === "describe" && commandArgs.length === 1) {
		throw new Error(`Unknown renderer: ${commandArgs[0]}`);
	}

	throw new Error(
		command === "describe" ? "Usage: cli-style describe <renderer>" : "Usage: cli-style list",
	);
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
