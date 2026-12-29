import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
	missingName,
	suggestArgument,
	unexpectedArgument,
	unknownName,
	unknownOption,
} from "./error-codes.js";
import { choiceFormatter, helpFlags, helpOption } from "./help.js";

/**
 * The adapter the command was asked for, after its arguments are checked.
 *
 * @typedef {{adapter: string}} AdapterPathRequest
 */

// Adapter paths returned for consumer setup.
/** @type {Record<string, {releasePath: string, sourceUrl: URL}>} */
const adapterPaths = {
	bash: {
		releasePath: "adapters/bash/cli-style.sh",
		sourceUrl: new URL("../../adapters/bash/cli-style.sh", import.meta.url),
	},
	python: {
		releasePath: "adapters/python",
		sourceUrl: new URL("../../adapters/python", import.meta.url),
	},
	swift: {
		releasePath: "adapters/swift",
		sourceUrl: new URL("../../adapters/swift", import.meta.url),
	},
};

// Adapter names accepted by the adapter-path command.
export const adapterNames = Object.keys(adapterPaths);

// Adapter help lists the installed integrations by the names the command accepts.
export const adapterPathHelp = {
	title: "cli-style adapter-path",
	tagline: "Print the path to the Bash, Python or Swift adapter.",
	usage: "cli-style adapter-path <adapter> [options]",
	sections: [
		{
			heading: "Arguments",
			rows: [
				{
					term: "<adapter>",
					description: `The adapter to find: ${choiceFormatter.format(adapterNames)}.`,
					annotation: "required",
				},
			],
		},
		{ heading: "Options", rows: [helpOption] },
	],
	examples: ['source "$(cli-style adapter-path bash)"', "cli-style adapter-path swift"],
};

/**
 * Parse adapter-path command arguments.
 *
 * @param  {string[]}  args
 *     Arguments after the adapter-path command.
 * @param  {boolean}  [jsonMode]
 *     Whether the entry point selected JSON for this invocation.
 * @returns  {AdapterPathRequest}
 *     Adapter path request.
 */
export function parseAdapterPathRequest(args = [], jsonMode = false) {
	// Reject an invalid or missing adapter even when JSON is requested to report the mistake.
	let adapter;

	for (const [index, argument] of args.entries()) {
		if (argument === "--json") {
			continue;
		}

		if (argument === "--") {
			throw unexpectedArgument("adapter-path", argument);
		}

		if (argument.startsWith("-")) {
			throw unknownOption("adapter-path", argument, index, argument.includes("=") ? [] : helpFlags);
		}

		if (adapter !== undefined) {
			throw unexpectedArgument("adapter-path", argument);
		}

		if (!Object.hasOwn(adapterPaths, argument)) {
			const correction = suggestArgument(argument, index, adapterNames);

			throw unknownName("adapter-path", "adapter", argument, correction, adapterNames, "an");
		}

		adapter = argument;
	}

	if (adapter === undefined) {
		throw missingName("adapter-path", "adapter", adapterNames);
	}

	// adapter-path has no JSON result yet, so refuse --json once the other arguments are valid.
	if (jsonMode) {
		throw unknownOption("adapter-path", "--json");
	}

	return { adapter };
}

/**
 * Render the filesystem path for an adapter.
 *
 * @param  {AdapterPathRequest}  request
 *     Parsed adapter path request.
 * @returns  {string}
 *     Adapter file or directory path.
 */
export function renderAdapterPath(request) {
	const adapterPath = adapterPaths[request.adapter];
	const sourcePath = fileURLToPath(adapterPath.sourceUrl);

	if (existsSync(sourcePath)) {
		return sourcePath;
	}

	return join(dirname(process.execPath), "..", adapterPath.releasePath);
}
