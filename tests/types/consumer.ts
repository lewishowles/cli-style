// This file is type-checked, never run. It imports the package by name, so
// `bun run check:types` checks the declarations in types/ and
// `bun run check:packed-types` checks it against the packed package, as a
// TypeScript user would install it.
import {
	agentTranscript,
	auditFinding,
	barChart,
	bulletList,
	chip,
	commandResult,
	compactDataTable,
	confirmationResult,
	createCliStyle,
	createReporter,
	diagnosticReport,
	diffBlock,
	divider,
	emptyState,
	errorBlock,
	help as renderHelp,
	hint,
	labelledLine,
	nextStepBlock,
	panel,
	progressBar,
	quoteBlock,
	row,
	rowGroup,
	sparkline,
	span,
	status,
	step,
	stepProgress,
	table,
	taskSummary,
} from "@lewishowles/cli-style";
import type {
	AccentOption,
	AgentTranscriptContent,
	AnsiColourOptions,
	AnsiStyleOptions,
	AuditFindingContent,
	BarChartOptions,
	BarChartRow,
	BulletItem,
	BulletListOptions,
	ChipOptions,
	CliSpinnerHandle,
	CliSpinnerOptions,
	CliStyle,
	CliStyleEnvironment,
	CliStyleOptions,
	CliStyleOutput,
	CliStyleSpinner,
	ColourOption,
	CommandResultContent,
	CompactDataTableContent,
	ConfirmationResultContent,
	DiagnosticCheck,
	DiagnosticFinding,
	DiagnosticReportContent,
	DiagnosticSkippedCheck,
	DiffBlockContent,
	DiffLine,
	DividerOptions,
	EmptyStateOptions,
	ErrorBlockOptions,
	HelpContent,
	HelpRow,
	HelpSection,
	HintOptions,
	LabelledLineOptions,
	NextStepBlockContent,
	PanelOptions,
	PanelToneOption,
	PatternOptions,
	ProfileOption,
	ProgressBarOptions,
	QuoteBlockContent,
	Reporter,
	ReporterDividerOptions,
	ReporterGroupItem,
	ReporterGroupOptions,
	ReporterGroupSummary,
	ReporterOptions,
	ReporterStatusOptions,
	ResolvedCliStyleOptions,
	ResultToneOption,
	ResultType,
	RowGroupEntry,
	RowGroupOptions,
	RowOptions,
	SpanOptions,
	SparklineOptions,
	SpinnerOptions,
	StatusOptions,
	StepOptions,
	StepProgressOptions,
	StepSequence,
	TableColumn,
	TableOptions,
	TableRow,
	TaskSummaryContent,
	ThemeOption,
	TranscriptEntry,
	UnicodeOption,
	WidthOption,
} from "@lewishowles/cli-style";

// Uses every imported type once so the linter does not flag the imports as unused. The import
// itself fails if a type goes missing from the entry point.
type PublicTypes = [
	AccentOption,
	AgentTranscriptContent,
	AnsiColourOptions,
	AnsiStyleOptions,
	AuditFindingContent,
	BarChartOptions,
	BarChartRow,
	BulletItem,
	BulletListOptions,
	ChipOptions,
	CliSpinnerHandle,
	CliSpinnerOptions,
	CliStyle,
	CliStyleEnvironment,
	CliStyleOptions,
	CliStyleOutput,
	CliStyleSpinner,
	ColourOption,
	CommandResultContent,
	CompactDataTableContent,
	ConfirmationResultContent,
	DiagnosticCheck,
	DiagnosticFinding,
	DiagnosticReportContent,
	DiagnosticSkippedCheck,
	DiffBlockContent,
	DiffLine,
	DividerOptions,
	EmptyStateOptions,
	ErrorBlockOptions,
	HelpContent,
	HelpRow,
	HelpSection,
	HintOptions,
	LabelledLineOptions,
	NextStepBlockContent,
	PanelOptions,
	PanelToneOption,
	PatternOptions,
	ProfileOption,
	ProgressBarOptions,
	QuoteBlockContent,
	Reporter,
	ReporterDividerOptions,
	ReporterGroupItem,
	ReporterGroupOptions,
	ReporterGroupSummary,
	ReporterOptions,
	ReporterStatusOptions,
	ResolvedCliStyleOptions,
	ResultToneOption,
	ResultType,
	RowGroupEntry,
	RowGroupOptions,
	RowOptions,
	SpanOptions,
	SparklineOptions,
	SpinnerOptions,
	StatusOptions,
	StepOptions,
	StepProgressOptions,
	StepSequence,
	TableColumn,
	TableOptions,
	TableRow,
	TaskSummaryContent,
	ThemeOption,
	TranscriptEntry,
	UnicodeOption,
	WidthOption,
];

// Uses the list once so the linter does not report it as unused. This file is type-checked, never run.
declare const publicTypes: PublicTypes;

void publicTypes;

// Every public result name is accepted.
const resultNames: ResultType[] = [
	"failed",
	"info",
	"partial",
	"skipped",
	"success",
	"unchanged",
	"unknown",
	"warning",
];

void resultNames;

// @ts-expect-error A result must use one of the known names.
const unsupportedResult: ResultType = "succes";

void unsupportedResult;

// Every shared result tone name is accepted.
const resultTones: ResultToneOption[] = ["danger", "info", "muted", "success", "warning"];

// Every shared profile name is accepted.
const profileNames: ProfileOption[] = ["agent", "ci", "diagnostic", "human", "json", "plain"];

// Every shared theme name is accepted.
const themeNames: ThemeOption[] = ["auto", "dark", "light"];

void resultTones;
void profileNames;
void themeNames;

// @ts-expect-error A result tone must use a supported name.
const unsupportedResultTone: ResultToneOption = "passed";

// @ts-expect-error A profile must use a supported name.
const unsupportedProfile: ProfileOption = "humn";

// @ts-expect-error A theme must use a supported name.
const unsupportedTheme: ThemeOption = "blue";

void unsupportedResultTone;
void unsupportedProfile;
void unsupportedTheme;

// A plain, non-colour instance, set up with the same stream and environment
// options a user would pass.
const ui = createCliStyle({
	argv: ["--plain"],
	env: { TERM: "dumb" },
	stdout: { isTTY: false },
});

// A misspelt profile name is rejected.
// @ts-expect-error The profile must be one of the shared profile names.
createCliStyle({ profile: "humn" });

// An unsupported theme is rejected.
// @ts-expect-error The theme must be a supported theme name.
createCliStyle({ theme: "blue" });

// The resolved terminal width, which must be typed as a number.
const width: number = ui.options.width;

// Help output in the json profile, which gives back the help content so its rows can be read without a cast.
const help = renderHelp(
	{ sections: [{ heading: "Options", rows: [{ term: "--help" }] }] },
	{ profile: "json" },
);

if (typeof help !== "string") {
	// The first option name on the help screen, read straight from the returned content.
	const firstHelpTerm: string | undefined = help.sections?.[0]?.rows?.[0]?.term;

	void firstHelpTerm;
}

ui.print(help);

// Help content is checked against its named shape.
ui.help({ title: "Example", sections: [{ heading: "Options", rows: [{ term: "--help" }] }] });

// @ts-expect-error A help section needs a heading.
ui.help({ sections: [{ rows: [{ term: "--help" }] }] });

// A reporter bound to this instance's options.
const reporter = ui.reporter();

// A standalone reporter accepts omitted or empty options.
createReporter();
createReporter({});

// A standalone reporter accepts shared rendering settings and a group default.
const directReporter = createReporter({
	colour: true,
	profile: "human",
	theme: "dark",
	unicode: false,
	verbose: true,
});

// Each reporter method returns the text it added.
const dividerLine: string = directReporter.divider("Checks", "Ready", {
	character: "=",
	dividerWidth: 40,
});

const groupLine: string = directReporter.group(
	"Checks",
	[{ result: "success", label: "Types", detail: "Ready" }],
	{ result: "success", summary: "1 success", verbose: true },
);

const sectionLine: string = directReporter.section("Checks", "Ready", { colour: true });
const statusLine: string = directReporter.status("success", "Types", "Ready", { unicode: false });
const renderedReport: string = directReporter.render();
const reportLines: string[] = directReporter.lines;
const boundLine: string = reporter.status("success", "Types", "Ready", { theme: "light" });

ui.print(
	[dividerLine, groupLine, sectionLine, statusLine, renderedReport, ...reportLines, boundLine].join(
		"\n",
	),
);

reporter.group("Checks", [{ result: "success" }], { verbose: true });

// @ts-expect-error A reporter status needs a known result name.
directReporter.status("succes", "Types");

// @ts-expect-error A reporter group row needs a known result name.
directReporter.group("Checks", [{ result: "succes" }]);

// @ts-expect-error A reporter group summary needs a known result name.
directReporter.group("Checks", [], { result: "succes" });

// A bound reporter rejects a misspelt method option.
// @ts-expect-error The status option is named unicode.
reporter.status("success", "Types", "Ready", { uncode: false });

// @ts-expect-error A misspelt reporter option is rejected.
createReporter({ verbsoe: true });

// @ts-expect-error A misspelt reporter divider option is rejected.
directReporter.divider("Checks", "Ready", { dividerWidht: 40 });

// @ts-expect-error A reporter divider sets its label from the first argument.
directReporter.divider("Checks", "Ready", { label: "Other" });

// @ts-expect-error A misspelt reporter group option is rejected.
directReporter.group("Checks", [], { sumamry: "Ready" });

// @ts-expect-error A misspelt reporter group item is rejected.
directReporter.group("Checks", [{ reslut: "success" }]);

// @ts-expect-error A misspelt reporter section option is rejected.
directReporter.section("Checks", "Ready", { colur: true });

// @ts-expect-error A misspelt reporter status option is rejected.
directReporter.status("success", "Types", "Ready", { uncode: false });

// @ts-expect-error A misspelt bound reporter option is rejected.
ui.reporter({ verbsoe: true });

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
status("success", "Ready", { colour: true, label: "Done", theme: "dark", unicode: false });

// @ts-expect-error A status line needs a known result name.
status("succes", "Ready");
hint("Check the result", { icon: "?", wrapWidth: 40 });
emptyState("No results", "Try again", { profile: "plain", unicode: false });
errorBlock("Failed", ["Try again"], { accent: "warning", width: 40 });
labelledLine("Note", "Check the result", {
	colour: true,
	theme: "dark",
	tone: "info",
	wrapWidth: 40,
});
row("State", "Ready", { profile: "human", result: "success", unicode: false, wrapWidth: 40 });

// @ts-expect-error A row needs a known result name.
row("State", "Ready", { result: "succes" });
panel({ lines: ["Ready"], title: "Status", tone: "info", accent: "warning", width: 40 });
table({
	columns: [{ key: "state", label: "State", maxWidth: 12, overflow: "wrap" }],
	rows: [{ state: "Ready" }],
	width: 40,
});
rowGroup({
	colour: true,
	labelWidth: 8,
	rows: [{ label: "State", result: "success", value: "Ready", wrap: false }],
});
bulletList(["First", { text: "Second", items: ["Nested"] }], {
	profile: "plain",
	unicode: false,
	width: 40,
});
divider({ colour: true, dividerWidth: 40, label: "Details", theme: "light" });
progressBar({ barWidth: 20, colour: true, max: 100, theme: "dark", tone: "success", value: 50 });
barChart({ rows: [{ label: "Warnings", value: 2, tone: "warning" }], theme: "light" });
sparkline({ values: [1, 3, 2], width: 20, tone: "info", theme: "dark" });
step("Review", "current", { colour: true, theme: "light", unicode: false });
stepProgress({ steps: ["Plan", "Review"], current: 1, colour: true, theme: "dark" });
commandResult({ command: "bun test", exitCode: 0, details: ["All checks passed"] }, { width: 80 });
confirmationResult({ action: "Delete", item: "draft", state: "confirmed" }, { unicode: false });
taskSummary({ task: "Review", completed: ["Checked types"] }, { width: 80 });
auditFinding({ finding: "Missing label", evidence: ["Input has no label"] }, { width: 80 });
diagnosticReport(
	{ checks: [{ name: "Types", result: "success" }], nextActions: ["Review"] },
	{
		width: 80,
	},
);

// @ts-expect-error An audit finding needs a known result name.
auditFinding({ finding: "Missing label", result: "succes" });

// @ts-expect-error A command result needs a known result name.
commandResult({ command: "bun test", result: "succes" });

// @ts-expect-error A diagnostic check needs a known result name.
diagnosticReport({ checks: [{ name: "Types", result: "succes" }] });

// @ts-expect-error A diagnostic finding needs a known result name.
diagnosticReport({ findings: [{ message: "Missing label", result: "succes" }] });

// @ts-expect-error A task summary needs a known result name.
taskSummary({ task: "Review", result: "succes" });
agentTranscript(
	{ entries: [{ role: "tool", name: "Types", content: ["Passed"] }] },
	{ colour: true },
);
compactDataTable(
	{ columns: [{ key: "state", label: "State" }], rows: [{ state: "Ready" }] },
	{ width: 40 },
);
diffBlock({ lines: [{ type: "added", text: "Ready", newLineNumber: 1 }] }, { colour: true });
renderHelp(
	{
		title: "Example",
		usage: "example --help",
		sections: [{ heading: "Options", rows: [{ term: "--help" }] }],
	},
	{ width: 80 },
);
nextStepBlock({ next: "Review", commands: ["bun test"] }, { unicode: false });
quoteBlock({ lines: ["Ready"], width: 40 }, { width: 80 });

// @ts-expect-error A misspelt theme name is rejected.
chip("Ready", "success", { colour: true, theme: "ligth" });

// @ts-expect-error A misspelt chip option is rejected.
chip("Ready", "success", { colur: true });

// @ts-expect-error A misspelt span option is rejected.
span("Ready", "info", { colur: true });

// @ts-expect-error A misspelt status option is rejected.
status("success", "Ready", { colur: true });

// @ts-expect-error A misspelt hint option is rejected.
hint("Check the result", { wrapWidht: 40 });

// @ts-expect-error A misspelt empty-state option is rejected.
emptyState("No results", "Try again", { uncode: false });

// @ts-expect-error A misspelt error-block option is rejected.
errorBlock("Failed", ["Try again"], { widht: 40 });

// @ts-expect-error A misspelt labelled-line option is rejected.
labelledLine("Note", "Check the result", { wrapWidht: 40 });

// @ts-expect-error A misspelt row option is rejected.
row("State", "Ready", { uncode: false });

// @ts-expect-error A misspelt panel option is rejected.
panel({ lines: ["Ready"], widht: 40 });

// @ts-expect-error A panel body colour is not a panel tone.
panel({ tone: "body" });

// @ts-expect-error A misspelt table option is rejected.
table({ columns: [{ key: "state", label: "State" }], rows: [{ state: "Ready" }], widht: 40 });

// @ts-expect-error A misspelt row-group entry option is rejected.
rowGroup({ rows: [{ label: "State", value: "Ready", seprator: ": " }] });

// @ts-expect-error A row group's shared width replaces each entry's labelWidth.
rowGroup({ rows: [{ label: "State", labelWidth: 8, value: "Ready" }] });

// @ts-expect-error A row group's result is set per row.
rowGroup({ result: "success", rows: [{ label: "State", value: "Ready" }] });

// @ts-expect-error A misspelt bullet-list option is rejected.
bulletList(["First"], { wrapWidht: 40 });

// @ts-expect-error A misspelt divider option is rejected.
divider({ dividerWidht: 40 });

// @ts-expect-error A misspelt progress-bar option is rejected.
progressBar({ barWidht: 20 });

// @ts-expect-error A misspelt bar-chart option is rejected.
barChart({ rows: [{ label: "Warnings", value: 2 }], barWidht: 20 });

// @ts-expect-error A bar chart only reads the warning tone.
barChart({ rows: [{ label: "Warnings", value: 2, tone: "danger" }] });

// @ts-expect-error A misspelt sparkline option is rejected.
sparkline({ values: [1, 3, 2], widht: 20 });

// @ts-expect-error A misspelt step option is rejected.
step("Review", "current", { uncode: false });

// @ts-expect-error A misspelt step-progress option is rejected.
stepProgress({ steps: ["Plan", "Review"], currnet: 1 });

// @ts-expect-error A misspelt command-result option is rejected.
commandResult({ command: "bun test" }, { widht: 80 });

// @ts-expect-error A misspelt command-result content field is rejected.
commandResult({ exitcode: 0 });

// @ts-expect-error A misspelt confirmation-result option is rejected.
confirmationResult({ state: "confirmed" }, { uncode: false });

// @ts-expect-error An unknown confirmation state is rejected.
confirmationResult({ state: "confirmd" });

// @ts-expect-error Confirmation results do not forward terminal width.
confirmationResult({ state: "confirmed" }, { width: 80 });

// @ts-expect-error A misspelt task-summary option is rejected.
taskSummary({ task: "Review" }, { widht: 80 });

// @ts-expect-error A misspelt task-summary content field is rejected.
taskSummary({ completedd: ["Checked types"] });

// @ts-expect-error A misspelt audit-finding option is rejected.
auditFinding({ finding: "Missing label" }, { widht: 80 });

// @ts-expect-error A misspelt audit-finding content field is rejected.
auditFinding({ evidnce: ["Input has no label"] });

// @ts-expect-error A misspelt diagnostic-report option is rejected.
diagnosticReport({ checks: [{ name: "Types" }] }, { widht: 80 });

// @ts-expect-error A diagnostic check must have a name.
diagnosticReport({ checks: [{ result: "success" }] });

// @ts-expect-error A misspelt agent-transcript option is rejected.
agentTranscript({ entries: [{ role: "user", content: "Ready" }] }, { colur: true });

// @ts-expect-error An unknown transcript role is rejected.
agentTranscript({ entries: [{ role: "operator", content: "Ready" }] });

// @ts-expect-error A misspelt compact-data-table option is rejected.
compactDataTable({}, { widht: 40 });

// @ts-expect-error A misspelt diff-block option is rejected.
diffBlock({ lines: [{ type: "added", text: "Ready" }] }, { colur: true });

// @ts-expect-error An unknown diff line type is rejected.
diffBlock({ lines: [{ type: "changed", text: "Ready" }] });

// @ts-expect-error A misspelt help option is rejected.
renderHelp({ title: "Example" }, { widht: 80 });

// @ts-expect-error A help section needs a heading.
renderHelp({ sections: [{ rows: [{ term: "--help" }] }] });

// @ts-expect-error A misspelt next-step-block option is rejected.
nextStepBlock({ next: "Review" }, { uncode: false });

// @ts-expect-error A misspelt quote-block option is rejected.
quoteBlock({ lines: ["Ready"] }, { widht: 80 });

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
