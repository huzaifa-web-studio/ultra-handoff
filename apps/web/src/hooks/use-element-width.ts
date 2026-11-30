"use client";

/**
 * Track the rendered width of one element.
 *
 * Why this exists: the comment thread panel has to choose between sitting beside
 * the timeline and covering it. The decision belongs to the pane the panel lives
 * in, not the viewport, because the milestone detail pane can be resized by the
 * reader. A media query would answer the wrong question.
 *
 * The first measurement happens in a layout effect, before paint, so the panel
 * does not flash in the wrong layout.
 *
 * Used by: milestones/comments/comment-tab.tsx.
 */

import { useLayoutEffect, useRef, useState } from "react";

export function useElementWidth<T extends HTMLElement>() {
	const ref = useRef<T>(null);
	const [width, setWidth] = useState(0);

	useLayoutEffect(() => {
		const element = ref.current;

		if (!element) return;

		// Measure once before paint, then follow every resize.
		setWidth(element.getBoundingClientRect().width);

		const observer = new ResizeObserver((entries) => {
			const entry = entries[0];

			if (entry) setWidth(entry.contentRect.width);
		});

		observer.observe(element);

		return () => observer.disconnect();
	}, []);

	return { ref, width };
}
