export { createCliStyle, profiles } from "./create-cli-style.js";

export { background, foreground, stripAnsi, style } from "./formatters/ansi.js";
export { spinner } from "./interactive/spinner.js";
export { agentTranscript } from "./patterns/agent-transcript.js";
export { auditFinding } from "./patterns/audit-finding.js";
export { commandResult } from "./patterns/command-result.js";
export { compactDataTable } from "./patterns/compact-data-table.js";
export { confirmationResult } from "./patterns/confirmation-result.js";
export { diagnosticReport } from "./patterns/diagnostic-report.js";
export { diffBlock } from "./patterns/diff-block.js";
export { help } from "./patterns/help.js";
export { nextStepBlock } from "./patterns/next-step-block.js";
export { quoteBlock } from "./patterns/quote-block.js";
export { taskSummary } from "./patterns/task-summary.js";
export { barChart } from "./primitives/bar-chart.js";
export { bulletList } from "./primitives/bullet-list.js";
export { chip } from "./primitives/chip.js";
export { divider } from "./primitives/divider.js";
export { emptyState, errorBlock, hint } from "./primitives/feedback.js";
export { labelledLine } from "./primitives/labelled-line.js";
export { panel } from "./primitives/panel.js";
export { progressBar } from "./primitives/progress-bar.js";
export { row } from "./primitives/row.js";
export { rowGroup } from "./primitives/row-group.js";
export { sparkline } from "./primitives/sparkline.js";
export { span } from "./primitives/span.js";
export { status } from "./primitives/status.js";
export { step, stepProgress, stepStates } from "./primitives/step-progress.js";
export { table } from "./primitives/table.js";

export { createReporter } from "./reporters/create-reporter.js";
export { themes } from "./theme/colours.js";
export { resultTypes } from "./theme/results.js";

// Types that users can import from the package name. Each one is documented where it is defined,
// next to the function that takes or returns it. CLI, gallery and helper types stay internal.
/** @typedef {import("./create-cli-style.js").CliStyleEnvironment} CliStyleEnvironment */
/** @typedef {import("./create-cli-style.js").CliStyleOutput} CliStyleOutput */
/** @typedef {import("./create-cli-style.js").CliStyleOptions} CliStyleOptions */
/** @typedef {import("./create-cli-style.js").ResolvedCliStyleOptions} ResolvedCliStyleOptions */
/** @typedef {import("./create-cli-style.js").CliSpinnerOptions} CliSpinnerOptions */
/** @typedef {import("./create-cli-style.js").CliSpinnerHandle} CliSpinnerHandle */
/** @typedef {import("./create-cli-style.js").CliStyleSpinner} CliStyleSpinner */
/** @typedef {import("./create-cli-style.js").CliStyle} CliStyle */

/** @typedef {import("./formatters/ansi.js").AnsiColourOptions} AnsiColourOptions */
/** @typedef {import("./formatters/ansi.js").AnsiStyleOptions} AnsiStyleOptions */

/** @typedef {import("./interactive/spinner.js").SpinnerOptions} SpinnerOptions */

/** @typedef {import("./patterns/agent-transcript.js").TranscriptEntry} TranscriptEntry */
/** @typedef {import("./patterns/agent-transcript.js").AgentTranscriptContent} AgentTranscriptContent */

/** @typedef {import("./patterns/audit-finding.js").AuditFindingContent} AuditFindingContent */

/** @typedef {import("./patterns/command-result.js").CommandResultContent} CommandResultContent */

/** @typedef {import("./patterns/compact-data-table.js").CompactDataTableContent} CompactDataTableContent */

/** @typedef {import("./patterns/confirmation-result.js").ConfirmationResultContent} ConfirmationResultContent */

/** @typedef {import("./patterns/diagnostic-report.js").DiagnosticCheck} DiagnosticCheck */
/** @typedef {import("./patterns/diagnostic-report.js").DiagnosticFinding} DiagnosticFinding */
/** @typedef {import("./patterns/diagnostic-report.js").DiagnosticSkippedCheck} DiagnosticSkippedCheck */
/** @typedef {import("./patterns/diagnostic-report.js").DiagnosticReportContent} DiagnosticReportContent */

/** @typedef {import("./patterns/diff-block.js").DiffLine} DiffLine */
/** @typedef {import("./patterns/diff-block.js").DiffBlockContent} DiffBlockContent */

/** @typedef {import("./patterns/help.js").HelpRow} HelpRow */
/** @typedef {import("./patterns/help.js").HelpSection} HelpSection */
/** @typedef {import("./patterns/help.js").HelpContent} HelpContent */

/** @typedef {import("./patterns/helpers.js").PatternOptions} PatternOptions */

/** @typedef {import("./patterns/next-step-block.js").NextStepBlockContent} NextStepBlockContent */

/** @typedef {import("./patterns/quote-block.js").QuoteBlockContent} QuoteBlockContent */

/** @typedef {import("./patterns/task-summary.js").TaskSummaryContent} TaskSummaryContent */

/** @typedef {import("./primitives/bar-chart.js").BarChartRow} BarChartRow */
/** @typedef {import("./primitives/bar-chart.js").BarChartOptions} BarChartOptions */

/** @typedef {import("./primitives/bullet-list.js").BulletItem} BulletItem */
/** @typedef {import("./primitives/bullet-list.js").BulletListOptions} BulletListOptions */

/** @typedef {import("./primitives/chip.js").ChipOptions} ChipOptions */

/** @typedef {import("./primitives/divider.js").DividerOptions} DividerOptions */

/** @typedef {import("./primitives/feedback.js").HintOptions} HintOptions */
/** @typedef {import("./primitives/feedback.js").EmptyStateOptions} EmptyStateOptions */
/** @typedef {import("./primitives/feedback.js").ErrorBlockOptions} ErrorBlockOptions */

/** @typedef {import("./primitives/labelled-line.js").LabelledLineOptions} LabelledLineOptions */

/** @typedef {import("./primitives/panel.js").PanelToneOption} PanelToneOption */
/** @typedef {import("./primitives/panel.js").PanelOptions} PanelOptions */

/** @typedef {import("./primitives/progress-bar.js").ProgressBarOptions} ProgressBarOptions */

/** @typedef {import("./primitives/row.js").RowOptions} RowOptions */

/** @typedef {import("./primitives/row-group.js").RowGroupEntry} RowGroupEntry */
/** @typedef {import("./primitives/row-group.js").RowGroupOptions} RowGroupOptions */

/** @typedef {import("./primitives/span.js").SpanOptions} SpanOptions */

/** @typedef {import("./primitives/sparkline.js").SparklineOptions} SparklineOptions */

/** @typedef {import("./primitives/status.js").StatusOptions} StatusOptions */

/** @typedef {import("./primitives/step-progress.js").StepOptions} StepOptions */
/** @typedef {import("./primitives/step-progress.js").StepSequence} StepSequence */
/** @typedef {import("./primitives/step-progress.js").StepProgressOptions} StepProgressOptions */

/** @typedef {import("./primitives/table.js").TableColumn} TableColumn */
/** @typedef {import("./primitives/table.js").TableRow} TableRow */
/** @typedef {import("./primitives/table.js").TableOptions} TableOptions */

/** @typedef {import("./reporters/create-reporter.js").ReporterOptions} ReporterOptions */
/** @typedef {import("./reporters/create-reporter.js").ReporterDividerOptions} ReporterDividerOptions */
/** @typedef {import("./reporters/create-reporter.js").ReporterStatusOptions} ReporterStatusOptions */
/** @typedef {import("./reporters/create-reporter.js").ReporterGroupItem} ReporterGroupItem */
/** @typedef {import("./reporters/create-reporter.js").ReporterGroupSummary} ReporterGroupSummary */
/** @typedef {import("./reporters/create-reporter.js").ReporterGroupOptions} ReporterGroupOptions */
/** @typedef {import("./reporters/create-reporter.js").Reporter} Reporter */

/** @typedef {import("./shared-options.js").AccentOption} AccentOption */
/** @typedef {import("./shared-options.js").ColourOption} ColourOption */
/** @typedef {import("./shared-options.js").ResultToneOption} ResultToneOption */
/** @typedef {import("./shared-options.js").UnicodeOption} UnicodeOption */
/** @typedef {import("./shared-options.js").WidthOption} WidthOption */
/** @typedef {import("./shared-options.js").ProfileOption} ProfileOption */
/** @typedef {import("./shared-options.js").ThemeOption} ThemeOption */

/** @typedef {import("./theme/results.js").ResultType} ResultType */
