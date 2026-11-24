// @ts-check

/**
 * Option types that several renderers share, described once so each renderer's options
 * type can reuse them.
 *
 * @typedef {string | { light: string, dark: string }} AccentOption
 *     The colour used for headings and titles: one colour, or a light and dark pair.
 * @typedef {boolean} ColourOption
 *     Whether ANSI colour is applied.
 * @typedef {keyof typeof import("./theme/colours.js").toneColours} ResultToneOption
 *     A result tone, such as "success" or "danger". Chips have extra tones, such as
 *     "agent", so this type does not cover chip tones.
 * @typedef {boolean} UnicodeOption
 *     Whether Unicode symbols are used.
 * @typedef {number} WidthOption
 *     The output width in terminal columns.
 * @typedef {(typeof import("./profiles/profiles.js").profiles)[keyof typeof import("./profiles/profiles.js").profiles]} ProfileOption
 *     A profile name, such as "human" or "json".
 * @typedef {(typeof import("./theme/colours.js").themes)[keyof typeof import("./theme/colours.js").themes]} ThemeOption
 *     A terminal theme name: "auto", "dark", or "light".
 */

// The empty export makes this file a module, so renderers can import its types.
export {};
