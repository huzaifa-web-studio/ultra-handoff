/**
 * Initials for a mention chip and a mention picker row.
 *
 * Why a module of its own: the fallback runs inside a React component, but the
 * edge cases are pure string work. Keeping it here means an emoji name, a CJK
 * name and a numeric name can be tested without rendering.
 *
 * Used by: mention-avatar.tsx.
 */

/** A letter or a number, in any script. */
const LETTER_OR_NUMBER = /[\p{L}\p{N}]/u;

/** A word that is only digits is an id, not a name, and is ignored. */
const NUMERIC_WORD = /^\d+$/;

/**
 * The first two letters or numbers of one word.
 *
 * Iterating the string as code points, not UTF-16 code units, is what keeps an
 * emoji from becoming half a surrogate pair. Emoji and punctuation are skipped,
 * so "👨‍👩‍👧 Family" contributes "FA", not a broken glyph.
 */
function lettersOf(word: string): string[] {
	const letters: string[] = [];

	for (const character of Array.from(word)) {
		if (LETTER_OR_NUMBER.test(character)) letters.push(character);
		if (letters.length === 2) break;
	}

	return letters;
}

/**
 * Up to two initials from a display name.
 *
 * A single word uses its first two letters. Multiple words use the first letter
 * of the first and last word. A name with no usable letters falls back to "#".
 */
export function mentionInitials(name: string): string {
	const words = name
		.trim()
		.split(/\s+/)
		.filter((word) => word.length > 0 && !NUMERIC_WORD.test(word))
		.map(lettersOf)
		.filter((letters) => letters.length > 0);

	if (words.length === 0) return "#";

	if (words.length === 1) {
		const initials = words[0]?.join("").slice(0, 2) ?? "";

		return initials.length > 0 ? initials.toUpperCase() : "#";
	}

	return `${words[0]?.[0] ?? ""}${words.at(-1)?.[0] ?? ""}`.toUpperCase();
}
