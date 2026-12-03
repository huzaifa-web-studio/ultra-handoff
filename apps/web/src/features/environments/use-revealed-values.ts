/**
 * Reveal lifetime for secret values in the browser.
 *
 * Why a hook: a revealed value must disappear on a timer, when the tab is
 * hidden, and when the route unmounts. Centralising that means no row can
 * forget to hide, and a browser back/forward restore from bfcache clears the
 * values too.
 *
 * Used by: features/environments/environment-page.tsx.
 */

import { useCallback, useEffect, useRef, useState } from "react";

/** How long a revealed value stays on screen. */
export const REVEAL_TTL_MS = 30_000;

export function useRevealedValues() {
	const [values, setValues] = useState<Record<string, string>>({});
	const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

	const hide = useCallback((id: string) => {
		const timer = timers.current.get(id);

		if (timer) {
			clearTimeout(timer);
			timers.current.delete(id);
		}

		setValues((previous) => {
			if (!(id in previous)) return previous;

			const next = { ...previous };
			delete next[id];

			return next;
		});
	}, []);

	const hideAll = useCallback(() => {
		for (const timer of timers.current.values()) clearTimeout(timer);
		timers.current.clear();
		setValues({});
	}, []);

	const reveal = useCallback((id: string, value: string) => {
		const existing = timers.current.get(id);

		if (existing) clearTimeout(existing);

		setValues((previous) => ({ ...previous, [id]: value }));

		timers.current.set(
			id,
			setTimeout(() => {
				timers.current.delete(id);
				setValues((previous) => {
					const next = { ...previous };
					delete next[id];

					return next;
				});
			}, REVEAL_TTL_MS),
		);
	}, []);

	useEffect(() => {
		/*
		 * A hidden tab keeps the DOM alive, so a revealed value would still be
		 * there when the person comes back. Clearing on hide is the cheapest
		 * protection against a shoulder surf or a screen share.
		 */
		function handleVisibility() {
			if (document.visibilityState === "hidden") hideAll();
		}

		function handlePageShow(event: PageTransitionEvent) {
			// `persisted` means the page came from the back/forward cache.
			if (event.persisted) hideAll();
		}

		document.addEventListener("visibilitychange", handleVisibility);
		window.addEventListener("pageshow", handlePageShow);

		return () => {
			document.removeEventListener("visibilitychange", handleVisibility);
			window.removeEventListener("pageshow", handlePageShow);

			for (const timer of timers.current.values()) clearTimeout(timer);
			timers.current.clear();
		};
	}, [hideAll]);

	return {
		values,
		reveal,
		hide,
		hideAll,
		isRevealed: useCallback((id: string) => id in values, [values]),
	};
}
