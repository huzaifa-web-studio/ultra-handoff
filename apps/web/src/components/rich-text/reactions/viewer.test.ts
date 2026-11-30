/**
 * Viewer reaction reconciliation tests.
 *
 * A realtime reaction list is shared by every viewer, so its `reactedByMe`
 * belongs to the actor. These cases pin that each viewer derives its own
 * pressed state from `reactorIds`.
 */

import { describe, expect, it } from "bun:test";

import type { ReactionSummary } from "./types";
import { withViewerReactionState } from "./viewer";

function reaction(overrides: Partial<ReactionSummary> = {}): ReactionSummary {
	return {
		emoji: "👍",
		count: 2,
		reactedByMe: true,
		reactorIds: ["actor", "other"],
		users: [
			{ id: "actor", name: "Actor", image: null },
			{ id: "other", name: "Other", image: null },
		],
		...overrides,
	};
}

describe("withViewerReactionState", () => {
	it("unpresses a chip the actor pressed but this viewer did not", () => {
		const next = withViewerReactionState([reaction()], "viewer");

		expect(next[0]?.reactedByMe).toBe(false);
	});

	it("presses a chip the viewer is in, even when the payload says otherwise", () => {
		const next = withViewerReactionState(
			[reaction({ reactedByMe: false })],
			"actor",
		);

		expect(next[0]?.reactedByMe).toBe(true);
	});

	it("returns the same list when every flag is already correct", () => {
		const current = reaction({ reactedByMe: false });
		const next = withViewerReactionState([current], "viewer");

		expect(next[0]).toBe(current);
	});
});
