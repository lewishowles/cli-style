// This file is type-checked, never run. It imports the package by name, so
// `bun run check:types` checks the declarations in types/ and
// `bun run check:packed-types` checks it against the packed package, as a
// TypeScript user would install it.
import {
	chip,
	createCliStyle,
	emptyState,
	errorBlock,
	hint,
	span,
	status,
} from "@lewishowles/cli-style";

// A plain, non-colour instance, set up with the same stream and environment
// options a user would pass.
const ui = createCliStyle({
	argv: ["--plain"],
	env: { TERM: "dumb" },
	stdout: { isTTY: false },
});

// The resolved terminal width, which must be typed as a number.
const width: number = ui.options.width;

// Help output, which is a string in text profiles and data in the json profile.
const help: string | object = ui.help({});

ui.print(help);

// A reporter bound to this instance's options.
const reporter = ui.reporter();

// A spinner handle, which must offer update and stop.
const spinner = ui.spinner("Working");

spinner.update("Still working");
spinner.stop();

// Styled text, which write accepts as a string.
const styled: string = ui.text("muted", "Done");

ui.write(styled);

// Chip and span accept their documented options, so editors can list and check them.
chip("Ready", "success", { colour: true, theme: "dark" });
span("Ready", "info", { colour: true, weight: "bold" });
span("Ready", "info", { colour: true, theme: "light" });
status("passed", "Ready", { colour: true, label: "Done", theme: "dark", unicode: false });
hint("Check the result", { icon: "?", wrapWidth: 40 });
emptyState("No results", "Try again", { profile: "plain", unicode: false });
errorBlock("Failed", ["Try again"], { accent: "warning", width: 40 });

// @ts-expect-error A misspelt theme name is rejected.
chip("Ready", "success", { colour: true, theme: "ligth" });

// @ts-expect-error A misspelt chip option is rejected.
chip("Ready", "success", { colur: true });

// @ts-expect-error A misspelt span option is rejected.
span("Ready", "info", { colur: true });

// @ts-expect-error A misspelt status option is rejected.
status("passed", "Ready", { colur: true });

// @ts-expect-error A misspelt hint option is rejected.
hint("Check the result", { wrapWidht: 40 });

// @ts-expect-error A misspelt empty-state option is rejected.
emptyState("No results", "Try again", { uncode: false });

// @ts-expect-error A misspelt error-block option is rejected.
errorBlock("Failed", ["Try again"], { widht: 40 });

// The task's own result, which spinner.run must pass through with its type.
const result: Promise<number> = ui.spinner.run("Working", async () => width);

// @ts-expect-error The environment option must be an object.
const invalidOptions = createCliStyle({ env: "dumb" });

// @ts-expect-error Styled text is typed as a string, not any, so it cannot be assigned to a number.
const invalidTextResult: number = ui.text("muted", "Done");

// The linter rejects unused variables, and these bindings exist only to be type-checked.
void reporter;
void result;
void invalidOptions;
void invalidTextResult;
