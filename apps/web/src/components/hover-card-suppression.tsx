"use client";

/**
 * Shared "hover cards are disabled here" context.
 *
 * Why: a covered or inert surface cannot be focused, so a React Aria
 * `Focusable` trigger inside it would warn and open a popover the reader cannot
 * reach. Every preview trigger (person, project, milestone) reads this flag, so
 * one suppression point switches them all off.
 *
 * Used by: member-hover-card.tsx, the project and milestone mention cards, the
 * milestone list and the comment timeline.
 */

import { createContext, type ReactNode, useContext } from "react";

const HoverCardSuppressedContext = createContext(false);

/** Disable preview cards for a subtree the reader cannot interact with. */
export function HoverCardSuppressor({ children }: { children: ReactNode }) {
	return (
		<HoverCardSuppressedContext.Provider value={true}>
			{children}
		</HoverCardSuppressedContext.Provider>
	);
}

/** True inside a subtree that is covered or inert. */
export function useHoverCardSuppressed(): boolean {
	return useContext(HoverCardSuppressedContext);
}
