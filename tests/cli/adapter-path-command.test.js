import { existsSync } from "node:fs";

import { describe, expect, test } from "bun:test";

import {
	adapterNames,
	parseAdapterPathRequest,
	renderAdapterPath,
} from "../../src/cli/adapter-path-command.js";

describe("parseAdapterPathRequest", () => {
	test("Parses supported adapter names", () => {
		expect(parseAdapterPathRequest(["bash"])).toEqual({
			adapter: "bash",
		});
		expect(parseAdapterPathRequest(["python"])).toEqual({
			adapter: "python",
		});
	});

	test.each([
		{ args: [], code: "MISSING_ADAPTER", message: "Choose bash, python or swift." },
		{
			args: ["ruby"],
			code: "UNKNOWN_ADAPTER",
			message: '"ruby" is not an adapter. Choose bash, python or swift.',
		},
		{
			args: ["bash", "extra"],
			code: "UNEXPECTED_ARGUMENT",
			message: 'Remove "extra" from this command.',
		},
	])("Reports $code for an invalid adapter request", ({ args, code, message }) => {
		try {
			parseAdapterPathRequest(args);
			throw new Error("Expected the adapter request to fail");
		} catch (error) {
			expect(error).toMatchObject({ code, message });
		}
	});
});

describe("renderAdapterPath", () => {
	test("Returns existing adapter paths", () => {
		for (const adapter of adapterNames) {
			const request = parseAdapterPathRequest([adapter]);

			expect(existsSync(renderAdapterPath(request))).toBe(true);
		}
	});

	test("Returns the adapter name and its text path in a JSON success result", () => {
		const request = parseAdapterPathRequest(["bash", "--json"]);
		const output = renderAdapterPath(request, true);

		expect(JSON.parse(output)).toEqual({
			ok: true,
			data: { adapter: "bash", path: renderAdapterPath(request), warnings: [] },
		});
	});
});
