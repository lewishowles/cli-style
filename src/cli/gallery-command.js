import { spawnSync } from "node:child_process";

import { galleryFixtures, gallerySections, galleryVariants } from "../gallery/render-gallery.js";
import {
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
						"Pick a section or example with fzf. Shows the whole gallery if fzf is not installed.",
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
 * Select a gallery section or fixture through fzf when available.
 *
 * @param  {GalleryCommandRequest}  request
 *     Parsed gallery request.
 * @returns  {GalleryCommandRequest}
 *     Selected or unchanged request.
 */
export function selectInteractiveGalleryRequest(request) {
	if (request.interactive !== true || !hasFzf()) {
		return {
			...request,
			interactive: false,
		};
	}

	const choices = [
		...gallerySections.map((section) => `section:${section}`),
		...galleryFixtures.map((fixture) => `fixture:${fixture}`),
	];

	const selection = spawnSync("fzf", ["--height=60%", "--layout=reverse", "--prompt=Gallery > "], {
		encoding: "utf8",
		input: choices.join("\n"),
		stdio: ["pipe", "pipe", "inherit"],
	});

	const value = selection.status === 0 ? selection.stdout.trim() : "";

	if (value === "") {
		return {
			...request,
			interactive: false,
		};
	}

	const [type, name] = value.split(":");

	return {
		...request,
		fixture: type === "fixture" ? name : undefined,
		interactive: false,
		section: type === "section" ? name : undefined,
	};
}

/**
 * Check whether the optional fzf binary is available.
 *
 * @returns  {boolean}
 *     Whether fzf can be invoked.
 */
function hasFzf() {
	const result = spawnSync("fzf", ["--version"], {
		encoding: "utf8",
		stdio: "ignore",
	});

	return result.status === 0;
}
