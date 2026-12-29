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

// Text and JSON help share the same wording and order.
const helpData = {
	title: "cli-style",
	tagline: "Shared terminal output styles for local tools and package commands.",
	usage: "cli-style <command> [options]",
	sections: [
		{ heading: "Commands", rows: commandRows },
		{
			heading: "Options",
			rows: [
				{ term: "--json", description: "Print help, lists and errors as JSON." },
				{ term: "--plain", description: "Turn off colour and Unicode symbols." },
				{ term: "--no-colour", description: "Turn off colour." },
				{ term: "--no-unicode", description: "Use ASCII symbols." },
				{
					term: "--light, --dark",
					description: "Set the terminal theme.",
					annotation: "default: detected",
				},
				{ term: "-h, --help", description: "Show this help." },
			],
		},
	],
	examples: ["cli-style list", "cli-style describe status", "cli-style gallery --section patterns"],
	hint: "Run cli-style gallery --help to see the gallery options.",
};

/**
 * Build root help in the format selected by the caller.
 *
 * @param  {import("../create-cli-style.js").CliStyle}  ui
 *     The renderer configured for standard output.
 * @returns  {string}
 *     Help text or a JSON success result, before the final newline.
 */
export function renderHelp(ui) {
	if (ui.options.profile === "json") {
		return JSON.stringify({ ok: true, data: { ...helpData, warnings: [] } });
	}

	return /** @type {string} */ (ui.help(helpData));
}
