/**
 * Format a successful command result for scripts that read one JSON line.
 *
 * @param  {object}  data
 *     The command's result fields.
 * @returns  {string}
 *     The JSON result before the final newline.
 */
export function renderJsonResult(data) {
	return JSON.stringify({ ok: true, data: { ...data, warnings: [] } });
}
