/**
 * Reaction emoji validation.
 *
 * Why a dedicated rule: a reaction is a small piece of expression, not a text
 * field. Storing arbitrary text in `conversation_message_reaction.emoji` would
 * let a crafted request turn a chip into a paragraph and would make the chip
 * width unpredictable.
 *
 * The rule is one grapheme cluster that contains an emoji pictograph. A
 * grapheme cluster is what a person sees as one symbol, so a family sequence,
 * a flag, a skin tone variant and a keycap all pass as one emoji, while `ab`
 * and two separate emoji do not.
 *
 * Used by: `services/conversation/reactions.ts`.
 */

/**
 * The segments a person sees as one character.
 *
 * A module level segmenter is deliberate: constructing one per request is
 * measurable in a hot reaction path, while the segmenter itself is stateless.
 */
const GRAPHEME_SEGMENTER = new Intl.Segmenter("en", {
	granularity: "grapheme",
});

/**
 * Characters that may appear inside one emoji sequence.
 *
 * Covers the pictograph itself, skin tone modifiers, regional indicators for
 * flags, keycap combining marks, the variation selectors and the zero width
 * joiner. Whitespace, letters and punctuation are intentionally absent.
 */
const EMOJI_CHARACTERS =
	/^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\p{Emoji}|\u200d|\ufe0e|\ufe0f|\u20e3)+$/u;

/**
 * A sequence must contain something that actually renders as a picture.
 *
 * `\p{Emoji}` alone also matches digits, `#` and `*`, so a lone "1" would pass
 * the character check. Requiring a pictograph, a regional indicator or a keycap
 * mark closes that hole. Keycap sequences are the only case where the pictograph
 * is a separate combining mark rather than the base character.
 */
const HAS_PICTOGRAPH =
	/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u;

/** The longest stored value, matching the database check. */
export const REACTION_EMOJI_MAX_LENGTH = 64;

/**
 * True when the value is exactly one emoji and nothing else.
 *
 * Named for the shared rule rather than reactions, because a channel or project
 * avatar stores the same shape. `isReactionEmoji` stays as the reaction alias so
 * the reaction callers read naturally.
 */
export function isSingleEmoji(value: unknown): value is string {
	if (typeof value !== "string") return false;
	if (value.length === 0 || value.length > REACTION_EMOJI_MAX_LENGTH) {
		return false;
	}

	if (!EMOJI_CHARACTERS.test(value)) return false;
	if (!HAS_PICTOGRAPH.test(value)) return false;

	/*
	 * A joiner only links two pictographs. A leading, trailing or doubled
	 * joiner is not a real sequence, yet the segmenter still treats it as one
	 * cluster. Left unchecked, `👍‍` and `👍` would be separate database rows
	 * that render identically, which lets a crafted client create duplicate
	 * looking chips and slip past the per person reaction cap.
	 */
	if (
		value.startsWith("\u200d") ||
		value.endsWith("\u200d") ||
		value.includes("\u200d\u200d")
	) {
		return false;
	}

	// A grapheme cluster count of one rejects two adjacent emoji, or an emoji
	// followed by a stray joiner, without having to enumerate sequences.
	return [...GRAPHEME_SEGMENTER.segment(value)].length === 1;
}

/** True when the value is exactly one emoji and nothing else. */
export function isReactionEmoji(value: unknown): value is string {
	return isSingleEmoji(value);
}
