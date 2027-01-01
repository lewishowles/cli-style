import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { rendererCatalogue } from "../src/catalogue/renderer-catalogue.js";

const scriptsDirectoryPath = dirname(fileURLToPath(import.meta.url));
const repositoryRootPath = join(scriptsDirectoryPath, "..");

// The generated Python wrappers live beside the hand-written adapter.
const pythonOutputPath = join(repositoryRootPath, "adapters/python/cli_style/_wrappers.py");

// Package metadata and licence files checked alongside the generated wrappers.
const packageJsonPath = join(repositoryRootPath, "package.json");
const pythonProjectPath = join(repositoryRootPath, "adapters/python/pyproject.toml");
const repositoryLicensePath = join(repositoryRootPath, "LICENSE");
const pythonLicensePath = join(repositoryRootPath, "adapters/python/LICENSE");

// Map catalogue types to the closest useful Python annotations.
const pythonTypes = {
	boolean: "bool",
	number: "int | float",
	object: "dict[str, Any]",
	"object[]": "list[dict[str, Any]]",
	"number[]": "list[int | float]",
	string: "str",
	"string[]": "list[str]",
};

/**
 * Convert a JavaScript API name to the snake-case name used by Python.
 *
 * @param  {string}  value
 *     JavaScript identifier or renderer name.
 * @returns  {string}
 *     Python identifier.
 */
function toSnakeCase(value) {
	return value
		.replaceAll(/([a-z0-9])([A-Z])/g, "$1_$2")
		.replaceAll("-", "_")
		.toLowerCase();
}

/**
 * Return whether an adapter caller must pass the parameter, either because the
 * renderer needs it or because the existing Python signature always required it.
 *
 * @param  {object}  parameter
 *     Catalogue parameter metadata.
 * @returns  {boolean}
 *     Whether the parameter is required by the adapter contract.
 */
function isRequiredParameter(parameter) {
	return parameter.adapterRequired || parameter.required;
}

/**
 * Return the annotation for one catalogue parameter in Python.
 *
 * @param  {object}  parameter
 *     Catalogue parameter metadata.
 * @returns  {string}
 *     Python type annotation.
 */
function getType(parameter) {
	const type = pythonTypes[parameter.type];

	if (type === undefined) {
		throw new Error(`Unsupported catalogue type: ${parameter.type}`);
	}

	if (parameter.singular) {
		const singularType = pythonTypes[parameter.type.replace("[]", "")];

		if (singularType === undefined) {
			throw new Error(
				`Unsupported scalar type for singular parameter "${parameter.name}": ${parameter.type}`,
			);
		}

		return singularType;
	}

	if (
		!isRequiredParameter(parameter) &&
		(parameter.default === null || Array.isArray(parameter.default))
	) {
		return `${type} | None`;
	}

	return type;
}

/**
 * Return the default for one optional parameter in Python.
 *
 * @param  {object}  parameter
 *     Catalogue parameter metadata.
 * @returns  {string}
 *     Python default expression.
 */
function getDefault(parameter) {
	if (parameter.singular) {
		return '""';
	}

	if (parameter.default === null || Array.isArray(parameter.default)) {
		return "None";
	}

	if (typeof parameter.default === "boolean") {
		return parameter.default ? "True" : "False";
	}

	return JSON.stringify(parameter.default);
}

/**
 * Return the parameter declaration in Python.
 *
 * @param  {object}  parameter
 *     Catalogue parameter metadata.
 * @returns  {string}
 *     Python parameter declaration.
 */
function renderParameter(parameter) {
	const name = pythonParameterName(parameter);
	const declaration = `${name}: ${getType(parameter)}`;

	if (isRequiredParameter(parameter)) {
		return declaration;
	}

	return `${declaration} = ${getDefault(parameter)}`;
}

/**
 * Return the expression that maps a parameter into renderer data.
 *
 * @param  {object}  parameter
 *     Catalogue parameter metadata.
 * @returns  {string}
 *     Python expression for the renderer payload.
 */
function renderPayloadValue(parameter) {
	const name = pythonParameterName(parameter);

	if (isRequiredParameter(parameter)) {
		return name;
	}

	if (parameter.singular) {
		return `[${name}] if ${name} else []`;
	}

	if (Array.isArray(parameter.default)) {
		return `[] if ${name} is None else ${name}`;
	}

	return name;
}

/**
 * Use the Python wrapper's explicit argument name when the catalogue supplies one.
 *
 * @param  {object}  parameter
 *     Catalogue parameter metadata.
 * @returns  {string}
 *     The Python parameter name used in the signature and body.
 */
function pythonParameterName(parameter) {
	return parameter.singular ?? parameter.languageNames?.python ?? toSnakeCase(parameter.name);
}

/**
 * Render one generated Python wrapper from catalogue metadata.
 *
 * @param  {object}  renderer
 *     Renderer catalogue entry.
 * @returns  {string}
 *     Python wrapper source.
 */
function renderWrapper(renderer) {
	const parameters = renderer.params.filter((parameter) => !parameter.adapterOmit);

	const parameterLines = parameters.map((parameter) => `\t${renderParameter(parameter)},`);

	const payloadParameters = parameters.filter(
		(parameter) => isRequiredParameter(parameter) || parameter.default !== null,
	);

	const nullableParameters = parameters.filter(
		(parameter) => !isRequiredParameter(parameter) && parameter.default === null,
	);

	const payloadLines = payloadParameters.map((parameter) => {
		const isRowGroupRows = renderer.name === "row-group" && parameter.name === "rows";

		const payloadValue = isRowGroupRows
			? "[_camel_case_row(row) for row in rows]"
			: renderPayloadValue(parameter);

		return `\t\t${JSON.stringify(parameter.name)}: ${payloadValue},`;
	});

	const nullablePayloadLines = nullableParameters.flatMap((parameter) => {
		const name = pythonParameterName(parameter);

		return [`\tif ${name} is not None:`, `\t\tdata[${JSON.stringify(parameter.name)}] = ${name}`];
	});

	return [
		`def ${toSnakeCase(renderer.api)}(`,
		...parameterLines,
		"\t**kwargs: Any,",
		") -> str:",
		`\t"""Return ${renderer.name} output; extra keyword arguments go to render()."""`,
		"\tdata = {",
		...payloadLines,
		"\t}",
		...(nullablePayloadLines.length > 0 ? ["", ...nullablePayloadLines] : []),
		"",
		`\treturn render(${JSON.stringify(renderer.name)}, data, **kwargs)`,
	].join("\n");
}

/**
 * Render the complete generated Python wrapper module.
 *
 * @returns  {string}
 *     Generated Python module source.
 */
function renderWrappers() {
	const wrappers = rendererCatalogue.map(renderWrapper).join("\n\n\n");

	return [
		"# Generated by scripts/generate-adapters.js. Do not edit directly.",
		"",
		"from __future__ import annotations",
		"",
		"from typing import Any",
		"",
		"from .core import render",
		"",
		"",
		"def _camel_case_row(row: Any) -> Any:",
		'\t"""Return a copy of a row with Python option names, such as label_colour, renamed to the camelCase names the renderer reads. Keys already in camelCase are kept, and a value that is not a dictionary is returned unchanged for the renderer to filter."""',
		"\tif not isinstance(row, dict):",
		"\t\treturn row",
		"",
		"\tconverted_row = {}",
		"",
		"\tfor key, value in row.items():",
		'\t\tparts = key.split("_")',
		'\t\tcamel_case_key = parts[0] + "".join(part.capitalize() for part in parts[1:])',
		"\t\tconverted_row[camel_case_key] = value",
		"",
		"\treturn converted_row",
		"",
		"",
		wrappers,
		"",
	].join("\n");
}

// Build the whole module before writing so a catalogue error leaves the old file intact.
const generatedPythonSource = renderWrappers();

/**
 * Read a file that may be missing during a check.
 *
 * @param  {string}  path
 *     The path to the file.
 * @returns  {Buffer|null}
 *     The file contents, or null when the file is not there.
 */
function readOptionalFile(path) {
	try {
		return readFileSync(path);
	} catch (error) {
		if (error.code === "ENOENT") {
			return null;
		}

		throw error;
	}
}

// `--check` reports committed wrappers that differ from the generated source and writes nothing.
const checkOnly = process.argv.includes("--check");

if (checkOnly) {
	// Both packages are released from one tag, so a version edited in one file and
	// forgotten in the other would publish a Python package claiming a version that
	// was never released.
	const packageManifest = JSON.parse(readFileSync(packageJsonPath, "utf8"));
	const packageVersion = packageManifest.version;

	// The version is the only field read out of pyproject.toml, and the file is ours, so
	// a pattern match avoids taking on a TOML parser for one line.
	const pythonVersionMatch = readFileSync(pythonProjectPath, "utf8").match(
		/^version\s*=\s*"([^"]+)"/m,
	);

	const pythonVersion = pythonVersionMatch?.[1];
	const versionsMatch = packageVersion === pythonVersion;

	// The Python package carries its own copy of the licence, because a wheel built from
	// the published source archive cannot reach the one at the repository root.
	const repositoryLicense = readOptionalFile(repositoryLicensePath);
	const pythonLicense = readOptionalFile(pythonLicensePath);

	const missingLicensePaths = [
		["LICENSE", repositoryLicense],
		["adapters/python/LICENSE", pythonLicense],
	]
		.filter(([, contents]) => contents === null)
		.map(([path]) => path);

	const licensesMatch = missingLicensePaths.length === 0 && repositoryLicense.equals(pythonLicense);

	// A missing wrapper file counts as stale, just like a difference in its contents.
	const committedPythonSource = readOptionalFile(pythonOutputPath);
	const wrappersAreStale = committedPythonSource?.toString("utf8") !== generatedPythonSource;

	if (!versionsMatch) {
		console.error("Package versions do not match:");
		console.error(`- package.json: ${packageVersion ?? "missing"}`);
		console.error(`- adapters/python/pyproject.toml: ${pythonVersion ?? "missing"}`);
	}

	if (missingLicensePaths.length > 0) {
		console.error("Licence files are missing:");

		for (const path of missingLicensePaths) {
			console.error(`- ${path}`);
		}
	} else if (!licensesMatch) {
		console.error("Licence files do not match:");
		console.error("- LICENSE");
		console.error("- adapters/python/LICENSE");
	}

	if (wrappersAreStale) {
		console.error("Generated adapters are stale:");
		console.error(`- ${pythonOutputPath}`);
	}

	if (wrappersAreStale || !versionsMatch || !licensesMatch) {
		process.exitCode = 1;
	}
} else {
	mkdirSync(dirname(pythonOutputPath), { recursive: true });
	writeFileSync(pythonOutputPath, generatedPythonSource);
}
