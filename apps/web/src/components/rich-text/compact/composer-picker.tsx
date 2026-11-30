"use client";

/**
 * The composer's emoji and GIF popover.
 *
 * Why a separate wrapper from the reaction picker: the composer inserts at a
 * captured caret and can also insert a GIF, while a reaction only needs one
 * emoji. The shared picker stays the same, only the surface around it differs.
 *
 * `onBeforeOpen` is called when the popover opens, before the picker steals
 * focus, so the toolbar can capture the selection the insert should use.
 *
 * Used by: `compact-toolbar.tsx`.
 */

import { Popover, PopoverTrigger } from "@org/ui/components/popover";
import { Loader2Icon } from "lucide-react";
import { lazy, type ReactNode, Suspense, useState } from "react";
import type { Placement } from "react-aria-components";

import type { GifResult } from "../emoji-gif/gif-api";

const LazyPicker = lazy(() =>
	import("../emoji-gif/emoji-gif-picker").then((module) => ({
		default: module.EmojiGifPicker,
	})),
);

export function ComposerPicker({
	orgSlug,
	initialTab,
	placement = "top start",
	onBeforeOpen,
	onSelectEmoji,
	onSelectGif,
	children,
}: {
	orgSlug: string;
	initialTab: "emoji" | "gif";
	placement?: Placement;
	onBeforeOpen: () => void;
	onSelectEmoji: (emoji: string) => void;
	onSelectGif: (gif: GifResult) => void;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(false);

	return (
		<PopoverTrigger
			isOpen={open}
			onOpenChange={(next) => {
				if (next) onBeforeOpen();
				setOpen(next);
			}}
		>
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
					<LazyPicker
						orgSlug={orgSlug}
						mode="insert"
						initialTab={initialTab}
						onSelectEmoji={(emoji) => {
							onSelectEmoji(emoji);
							setOpen(false);
						}}
						onSelectGif={(gif) => {
							onSelectGif(gif);
							setOpen(false);
						}}
					/>
				</Suspense>
			</Popover>
		</PopoverTrigger>
	);
}
