"use client";

/**
 * The emoji option inside the identity editor.
 *
 * Why reuse the composer picker: it already carries the emoji data, search and
 * keyboard behaviour, and it is lazily loaded so a dialog that never opens the
 * emoji tab downloads nothing extra.
 *
 * Used by: `identity-editor.tsx`.
 */

import { Button } from "@org/ui/components/button";
import { Loader2Icon } from "lucide-react";
import { lazy, memo, Suspense } from "react";

const LazyEmojiPicker = lazy(() =>
	import("../rich-text/emoji-gif/emoji-gif-picker").then((module) => ({
		default: module.EmojiGifPicker,
	})),
);

export const EmojiTab = memo(function EmojiTab({
	orgSlug,
	value,
	onSelect,
	disabled = false,
	active = false,
}: {
	orgSlug: string;
	value: string | null;
	onSelect: (emoji: string | null) => void;
	disabled?: boolean;
	/** True when the emoji is the identity currently shown on the tile. */
	active?: boolean;
}) {
	return (
		<div className="flex flex-col gap-2">
			<div className="flex items-center justify-between gap-2">
				<span className="text-xs text-app-text-muted">
					{value
						? active
							? `Selected: ${value}`
							: `Stored emoji: ${value}. Picking one shows it again.`
						: "Pick one emoji for the tile."}
				</span>
				{value && (
					<Button
						type="button"
						size="sm"
						variant="ghost"
						onPress={() => onSelect(null)}
						isDisabled={disabled}
					>
						Clear emoji
					</Button>
				)}
			</div>

			<div className="h-56 border border-app-border">
				<Suspense
					fallback={
						<div className="flex h-full items-center justify-center">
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
						className="h-full"
						onSelectEmoji={(emoji) => onSelect(emoji)}
					/>
				</Suspense>
			</div>
		</div>
	);
});
