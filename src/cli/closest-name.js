/**
 * Suggest a nearby command or option. Keep the first name in help order when
 * several candidates are equally close.
 *
 * @param  {string}  typed
 *     The rejected name.
 * @param  {string[]}  names
 *     The accepted spellings in suggestion order.
 * @returns  {string|undefined}
 *     The closest name within the typo limit, if any.
 */
export function closestName(typed, names) {
	// A one- or two-character name has too little in common with a possible correction.
	if (typed.length <= 2) {
		return undefined;
	}

	// Short names need a stronger match to avoid unrelated suggestions.
	let bestDistance = typed.length > 4 ? 3 : 2;
	// The accepted spelling to put in the corrected command.
	let bestName;

	for (const name of names) {
		if (Math.abs(typed.length - name.length) >= bestDistance) {
			continue;
		}

		// Case can be the only mistake, but the correction needs the accepted spelling.
		const distance = typoDistance(typed.toLowerCase(), name);

		if (distance < bestDistance) {
			bestDistance = distance;
			bestName = name;
		}
	}

	return bestName;
}

/**
 * Count insertions, deletions, replacements and swaps of neighbouring characters.
 *
 * @param  {string}  typed
 *     The spelling the user entered.
 * @param  {string}  name
 *     The spelling the command accepts.
 * @returns  {number}
 *     The fewest edits needed to get from one spelling to the other.
 */
function typoDistance(typed, name) {
	// The first row counts insertions into an empty spelling.
	const distances = [Array.from({ length: name.length + 1 }, (_, column) => column)];

	for (let row = 1; row <= typed.length; row += 1) {
		// The first cell counts deletions needed to reach an empty name.
		const edits = [row];

		for (let column = 1; column <= name.length; column += 1) {
			// Matching characters carry forward the previous cost without an edit.
			const replacement = typed[row - 1] === name[column - 1] ? 0 : 1;

			edits[column] = Math.min(
				distances[row - 1][column] + 1,
				edits[column - 1] + 1,
				distances[row - 1][column - 1] + replacement,
			);

			// Count an adjacent swap, such as "lsit", as one typo.
			if (
				row > 1 &&
				column > 1 &&
				typed[row - 1] === name[column - 2] &&
				typed[row - 2] === name[column - 1]
			) {
				edits[column] = Math.min(edits[column], distances[row - 2][column - 2] + 1);
			}
		}

		distances.push(edits);
	}

	return distances[typed.length][name.length];
}
