"use client";

/**
 * The shared emoji and GIF picker.
 *
 * Why one component for the composer and the reaction bar: both need the same
 * emoji list, search and keyboard behavior. A second picker would drift, and
 * the reaction mode is only the composer picker with the GIF tab hidden and one
 * select action.
 *
 * The emoji data and the GIF tab are only mounted when the picker opens. The
 * parent lazy loads this module, so a conversation that never opens a picker
 * pays nothing for it.
 *
 * Used by: `compact-toolbar.tsx` and `reactions/reaction-picker.tsx`.
 */

import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@org/ui/components/tabs";
import { cn } from "cn";
import { EmojiPicker } from "frimousse";
import { useId, useState } from "react";

import type { GifResult } from "./gif-api";
import { GifPicker } from "./gif-picker";

export type EmojiGifPickerProps = {
	orgSlug: string;
	/** `react` hides the GIF tab and the tab strip. */
	mode: "insert" | "react";
	/** The tab shown first. The GIF button opens straight to GIF. */
	initialTab?: "emoji" | "gif";
	onSelectEmoji: (emoji: string) => void;
	/** Only used by the composer. */
	onSelectGif?: (gif: GifResult) => void;
	/** Override the default height, for a compact host such as a popover. */
	className?: string;
};

/** The emoji list, styled with the app tokens. */
function EmojiTab({ onSelect }: { onSelect: (emoji: string) => void }) {
	const searchId = `emoji-search-${useId().replace(/:/g, "")}`;

	return (
		<EmojiPicker.Root
			className="flex h-full min-h-0 w-full flex-col"
			columns={8}
			locale="en"
			onEmojiSelect={({ emoji }) => onSelect(emoji)}
		>
			<EmojiPicker.Search
				id={searchId}
				name={searchId}
				placeholder="Search emoji"
				aria-label="Search emoji"
				onKeyDown={(event) => {
					// The picker can sit inside the project form. Enter in the
					// emoji search must not submit the form.
					if (event.key === "Enter") event.preventDefault();
				}}
				className="mx-2 mt-2 h-8 shrink-0 border border-app-border bg-app-panel px-2 text-xs text-app-text placeholder:text-app-text-muted focus-visible:border-app-focus focus-visible:outline-none"
			/>

			<EmojiPicker.Viewport className="relative mt-1 min-h-0 flex-1">
				<EmojiPicker.Loading className="absolute inset-0 flex items-center justify-center text-xs text-app-text-muted">
					Loading emoji...
				</EmojiPicker.Loading>
				<EmojiPicker.Empty className="absolute inset-0 flex items-center justify-center text-xs text-app-text-muted">
					No emoji found.
				</EmojiPicker.Empty>
				<EmojiPicker.List
					className="select-none pb-2"
					components={{
						CategoryHeader: ({ category, ...props }) => (
							<div
								className="bg-app-panel px-3 pt-2 pb-1 text-[0.6rem] font-semibold tracking-wide text-app-text-muted uppercase"
								{...props}
							>
								{category.label}
							</div>
						),
						Row: ({ children, ...props }) => (
							<div
								className="scroll-my-1 flex w-full gap-0.5 px-1.5"
								{...props}
							>
								{children}
							</div>
						),
						Emoji: ({ emoji, ...props }) => (
							<button
								type="button"
								aria-label={emoji.label}
								className="flex aspect-square flex-1 items-center justify-center text-lg hover:bg-app-panel-subtle data-[active]:bg-app-selected focus-visible:outline focus-visible:outline-app-focus"
								{...props}
							>
								{emoji.emoji}
							</button>
						),
					}}
				/>
			</EmojiPicker.Viewport>
		</EmojiPicker.Root>
	);
}

export function EmojiGifPicker({
	orgSlug,
	mode,
	initialTab = "emoji",
	onSelectEmoji,
	onSelectGif,
	className,
}: EmojiGifPickerProps) {
	const [tab, setTab] = useState<"emoji" | "gif">(initialTab);
	const showGifs = mode === "insert" && Boolean(onSelectGif);

	if (!showGifs || !onSelectGif) {
		return (
			<div className={cn("flex h-80 w-full flex-col", className)}>
				<EmojiTab onSelect={onSelectEmoji} />
			</div>
		);
	}

	return (
		<div className={cn("flex h-80 w-full flex-col", className)}>
			<Tabs
				selectedKey={tab}
				onSelectionChange={(key) => setTab(key === "gif" ? "gif" : "emoji")}
				className="h-full min-h-0 gap-0"
			>
				<TabsList variant="line" className="mx-2 mt-1 shrink-0">
					<TabsTrigger id="emoji">Emoji</TabsTrigger>
					<TabsTrigger id="gif">GIF</TabsTrigger>
				</TabsList>

				<TabsContent
					id="emoji"
					className="flex min-h-0 flex-1 flex-col overflow-hidden"
				>
					<EmojiTab onSelect={onSelectEmoji} />
				</TabsContent>

				<TabsContent
					id="gif"
					className="flex min-h-0 flex-1 flex-col overflow-hidden"
				>
					<GifPicker orgSlug={orgSlug} onSelect={onSelectGif} />
				</TabsContent>
			</Tabs>
		</div>
	);
}
