import { spawnSync } from "node:child_process";

import {
	galleryFixtures,
	gallerySections,
	galleryVariants,
	renderGallery,
} from "../gallery/render-gallery.js";
import { confirmationResult } from "../patterns/confirmation-result.js";
import {
	commandInterrupted,
	jsonOutputUnsupported,
	suggestArgument,
	unexpectedArgument,
	unknownGalleryFixture,
	unknownName,
	unknownOption,
} from "./error-codes.js";
import {
	appearanceFlags,
	choiceFormatter,
	sharedOptionNames,
	textOutputHelpOptions,
} from "./help.js";
import { readOptionValue, readWidth, validateProfile } from "./option-values.js";

// Gallery help lists the same variants, sections and fixtures the parser accepts.
export const galleryHelp = {
	title: "cli-style gallery",
	tagline: "Preview every style in this terminal.",
	usage: "cli-style gallery [variant] [options]",
	sections: [
		{
			heading: "Arguments",
			rows: [
				{
					term: "[variant]",
					description: `Preview one kind of terminal: ${choiceFormatter.format(galleryVariants)}.`,
					annotation: "default: current",
				},
			],
		},
		{
			heading: "Options",
			rows: [
				{
					term: "--section <name>",
					description: `Show only ${choiceFormatter.format(gallerySections)}.`,
					annotation: "default: both",
				},
				{
					term: "--fixture <name>",
					description: `Show one example: ${galleryFixtures.join(", ")}.`,
				},
				{
					term: "--interactive",
					description:
						"Pick a section or example with fzf. Shows the gallery without the picker if fzf is missing or standard input or standard error is not a terminal.",
				},
				{ term: "--variants", description: "Show the gallery once for each variant." },
				...textOutputHelpOptions,
			],
		},
	],
	examples: ["cli-style gallery --section patterns", "cli-style gallery --fixture help --width 64"],
};

/**
 * A gallery selection and its optional terminal presentation settings.
 *
 * @typedef {import("../gallery/render-gallery.js").GalleryRequest & {interactive: boolean, variant: string}} GalleryCommandRequest
 * @property {boolean} interactive Whether to pick the section or fixture through fzf.
 * @property {string} variant The capability variant to show; the parser always sets it.
 */

// These options accept a separate value or an inline value after an equals sign.
const valueOptions = ["--section", "--fixture", "--profile", "--width"];

// The legacy --matrix alias is accepted but does not appear in corrections.
const optionNames = ["--interactive", "--variants", ...valueOptions, ...sharedOptionNames];

/**
 * Parse gallery command arguments.
 *
 * @param  {string[]}  args
 *     Arguments after the gallery command.
 * @param  {boolean}  [jsonMode]
 *     Whether the entry point selected JSON for this invocation.
 * @returns  {GalleryCommandRequest}
 *     Gallery rendering request.
 */
export function parseGalleryRequest(args = [], jsonMode = false) {
	// The gallery accepts at most one positional variant.
	let hasVariant = false;

	// A gallery with no selection previews the current terminal.
	/** @type {GalleryCommandRequest} */
	const request = {
		fixture: undefined,
		interactive: false,
		section: undefined,
		variant: "current",
		variants: false,
		width: undefined,
	};

	for (let index = 0; index < args.length; index += 1) {
		// Compare only the option name, so --name=value matches too. Errors still quote the whole argument.
		const argument = args[index];
		const option = argument.split("=", 1)[0];

		if (argument === "--variants" || argument === "--matrix") {
			request.variants = true;
		} else if (argument === "--interactive") {
			request.interactive = true;
		} else if (option === "--section") {
			const section = readOptionValue(
				"gallery",
				args,
				index,
				option,
				`Choose ${choiceFormatter.format(gallerySections)}.`,
			);

			if (!gallerySections.includes(section.value)) {
				const correction = suggestArgument(
					section.value,
					section.index,
					gallerySections,
					section.prefix,
				);

				throw unknownName("gallery", "gallery section", section.value, correction, gallerySections);
			}

			request.section = section.value;
			index = section.index;
		} else if (option === "--fixture") {
			const fixture = readOptionValue("gallery", args, index, option);

			if (!galleryFixtures.includes(fixture.value)) {
				const correction = suggestArgument(
					fixture.value,
					fixture.index,
					galleryFixtures,
					fixture.prefix,
				);

				throw unknownGalleryFixture(fixture.value, correction);
			}

			request.fixture = fixture.value;
			index = fixture.index;
		} else if (option === "--profile") {
			index = validateProfile("gallery", args, index);
		} else if (option === "--width") {
			const widthOption = readWidth("gallery", args, index);

			request.width = widthOption.width;
			index = widthOption.index;
		} else if (appearanceFlags.has(argument) || argument === "--json") {
			// The entry point resolves appearance and output mode before loading the command.
		} else if (argument === "--" || (!argument.startsWith("-") && hasVariant)) {
			throw unexpectedArgument("gallery", argument);
		} else if (argument.startsWith("-")) {
			throw unknownOption(
				"gallery",
				argument,
				index,
				option === argument ? optionNames : valueOptions,
			);
		} else if (!galleryVariants.includes(argument)) {
			const correction = suggestArgument(argument, index, galleryVariants);

			throw unknownName("gallery", "gallery variant", argument, correction, galleryVariants);
		} else {
			request.variant = argument;
			hasVariant = true;
		}
	}

	if (jsonMode) {
		throw jsonOutputUnsupported("gallery");
	}

	return request;
}

/**
 * Show the gallery or report how the picker was closed.
 *
 * @param  {GalleryCommandRequest}  request
 *     Parsed gallery request.
 * @param  {import("../gallery/render-gallery.js").GalleryOptions}  options
 *     The appearance of the gallery and cancellation message.
 * @returns  {string}
 *     The gallery or the picker cancellation message.
 */
export function renderGalleryCommand(request, options) {
	// The picker needs terminal input and draws on standard error.
	const galleryRequest =
		request.interactive && process.stdin.isTTY && process.stderr.isTTY
			? pickGalleryRequest(request)
			: request;

	if (galleryRequest === undefined) {
		return renderPickerCancellation(options);
	}

	return renderGallery(options, galleryRequest);
}

/**
 * Run the gallery picker and resolve the request to render.
 *
 * @param  {GalleryCommandRequest}  request
 *     The gallery request before the picker opens.
 * @returns  {GalleryCommandRequest|undefined}
 *     The request to render, or undefined when the picker is cancelled.
 * @throws {typeof commandInterrupted}
 *     The picker was interrupted with Ctrl+C.
 */
function pickGalleryRequest(request) {
	// Each choice names the gallery section or fixture it opens.
	const choices = [
		...gallerySections.map((section) => `section:${section}`),
		...galleryFixtures.map((fixture) => `fixture:${fixture}`),
	];

	// Let fzf draw on the terminal while capturing the key and selected item.
	const selection = spawnSync(
		"fzf",
		["--height=60%", "--layout=reverse", "--prompt=Gallery > ", "--expect=esc"],
		{
			encoding: "utf8",
			input: choices.join("\n"),
			stdio: ["pipe", "pipe", "inherit"],
		},
	);

	if (selection.status === 130 || selection.signal === "SIGINT") {
		throw commandInterrupted;
	}

	// fzf exits 1 when Enter accepts a search with no matches.
	if (selection.status === 1) {
		return undefined;
	}

	// Show the gallery without the picker if fzf is missing or fails.
	if (selection.status !== 0) {
		return request;
	}

	// With --expect, fzf prints the key on the first line, which is empty for Enter.
	const [key, choice] = selection.stdout.split("\n");

	if (key === "esc") {
		return undefined;
	}

	// A custom fzf key binding can close the picker successfully without a choice.
	if (!choice) {
		return request;
	}

	// A picker choice replaces any section or fixture passed on the command line.
	const [type, name] = choice.split(":");

	return {
		...request,
		fixture: type === "fixture" ? name : undefined,
		section: type === "section" ? name : undefined,
	};
}

/**
 * Show that the picker closed without a choice.
 *
 * @param  {import("../gallery/render-gallery.js").GalleryOptions}  options
 *     The appearance chosen for the command.
 * @returns  {string}
 *     A cancellation message with the CLI's leading blank line.
 */
function renderPickerCancellation(options) {
	return `\n${confirmationResult({ state: "cancelled", title: "Gallery picker" }, options)}`;
}
