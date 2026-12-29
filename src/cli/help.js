import { profiles } from "../profiles/profiles.js";
import { renderJsonResult } from "./json-result.js";

// The command names and descriptions shown to newcomers.
const commandRows = [
	{ term: "list", description: "List the available renderers." },
	{ term: "describe", description: "Show the input fields for one renderer." },
	{ term: "render", description: "Render JSON from standard input as styled text." },
	{ term: "gallery", description: "Preview every style in this terminal." },
	{ term: "adapter-path", description: "Print the path to the Bash, Python or Swift adapter." },
];

// Suggest only commands that root help lists.
export const commandNames = commandRows.map(({ term }) => term);

// Format accepted values as alternatives in British English.
export const choiceFormatter = new Intl.ListFormat("en-GB", { type: "disjunction" });

// The option that opens the current command's help screen.
export const helpOption = { term: "-h, --help", description: "Show this help." };

// Appearance options available wherever the command renders text.
const appearanceOptions = [
	{ term: "--plain", description: "Turn off colour and Unicode symbols." },
	{ term: "--no-colour", description: "Turn off colour." },
	{ term: "--no-unicode", description: "Use ASCII symbols." },
	{
		term: "--light, --dark",
		description: "Set the terminal theme.",
		annotation: "default: detected",
	},
];

// The documented appearance flags are suggested in help order.
const appearanceOptionNames = appearanceOptions.flatMap(({ term }) => term.split(", "));

// The American spelling is accepted alongside the documented appearance flags.
export const appearanceFlags = new Set([...appearanceOptionNames, "--no-color"]);

// Both the root and the commands accept these help flags.
export const helpFlags = helpOption.term.split(", ");

// Shared options to suggest when one is mistyped, in help order.
export const sharedOptionNames = ["--json", ...appearanceOptionNames, ...helpFlags];

// List the profiles that render text in their declared order.
export const textProfiles = Object.values(profiles).filter((profile) => profile !== profiles.JSON);

// Render and gallery accept the same presentation options.
export const textOutputHelpOptions = [
	{
		term: "--profile <name>",
		description: `Choose the output style: ${choiceFormatter.format(textProfiles)}.`,
		annotation: "default: human, or ci when CI is set",
	},
	{
		term: "--width <columns>",
		description: "Set the output width.",
		annotation: "default: terminal width, or 80",
	},
	{ term: "--json", description: "Print help and errors as JSON." },
	...appearanceOptions,
	helpOption,
];

// Text and JSON help share the same wording and order.
const rootHelp = {
	title: "cli-style",
	tagline: "Shared terminal output styles for local tools and package commands.",
	usage: "cli-style <command> [options]",
	sections: [
		{ heading: "Commands", rows: commandRows },
		{
			heading: "Options",
			rows: [
				{
					term: "--json",
					description: "Print renderers, adapter paths, help and errors as JSON.",
				},
				...appearanceOptions,
				helpOption,
			],
		},
	],
	examples: ["cli-style list", "cli-style describe status", "cli-style gallery --section patterns"],
	hint: "Run cli-style <command> --help to see a command's arguments and options.",
};

/**
 * Build help in the format selected for standard output.
 *
 * @param  {import("../create-cli-style.js").CliStyle}  ui
 *     The renderer configured for standard output.
 * @param  {import("../patterns/help.js").HelpContent}  helpContent
 *     The selected command's help, or root help when omitted.
 * @returns  {string}
 *     Help text or a JSON success result, before the final newline.
 */
export function renderHelp(ui, helpContent = rootHelp) {
	if (ui.options.profile === "json") {
		return renderJsonResult(helpContent);
	}

	return /** @type {string} */ (ui.help(helpContent));
}
