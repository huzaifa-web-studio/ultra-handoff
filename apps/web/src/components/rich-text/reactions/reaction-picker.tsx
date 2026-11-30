"use client";

/**
 * A lazy emoji picker attached to any trigger.
 *
 * Why lazy: the picker pulls in the emoji data and the GIF grid. A conversation
 * that never opens it should not download either. React Aria only mounts the
 * popover content while it is open, so the dynamic import starts on the first
 * press.
 *
 * Used by: `reaction-chips.tsx`, `reaction-quick-bar.tsx` and the two feature
 * reaction wrappers.
 */

import { Popover, PopoverTrigger } from "@org/ui/components/popover";
import { Loader2Icon } from "lucide-react";
import { lazy, type ReactNode, Suspense, useState } from "react";

import type { Placement } from "react-aria-components";

const LazyEmojiPicker = lazy(() =>
	import("../emoji-gif/emoji-gif-picker").then((module) => ({
		default: module.EmojiGifPicker,
	})),
);

export function ReactionPicker({
	orgSlug,
	onSelect,
	placement = "bottom end",
	children,
}: {
	orgSlug: string;
	onSelect: (emoji: string) => void;
	placement?: Placement;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(false);

	return (
		<PopoverTrigger isOpen={open} onOpenChange={setOpen}>
			{children}

			<Popover
				placement={placement}
				offset={6}
				className="w-[22rem] max-w-[calc(100vw-1rem)] gap-0 overflow-hidden p-0"
			>
				<Suspense
					fallback={
						<div className="flex h-80 items-center justify-center">
							<Loader2Icon
								aria-hidden
								className="size-5 animate-spin text-app-text-muted"
							/>
							<span className="sr-only">Loading emoji</span>
						</div>
					}
				>
					<LazyEmojiPicker
						orgSlug={orgSlug}
						mode="react"
						onSelectEmoji={(emoji) => {
							onSelect(emoji);
							setOpen(false);
						}}
					/>
				</Suspense>
			</Popover>
		</PopoverTrigger>
	);
}
