/**
 * Message reaction reducer.
 *
 * The rule is shared with comment reactions, so this module only re-exports the
 * common implementation. Keeping the feature-local name avoids touching the
 * message imports and tests while leaving one source of truth.
 *
 * Used by: `use-toggle-reaction.ts` and `optimistic.test.ts`.
 */

export { toggleReactionLocal } from "#/components/rich-text/reactions/optimistic";
export type { ReactionViewer } from "#/components/rich-text/reactions/types";
