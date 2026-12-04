"use client";

/**
 * The discussion search row and its result list.
 *
 * Why its own component: the search header replaces the comment count, and the
 * results sit between the header and the timeline. Keeping the whole search
 * surface together means the tab component stays about layout and threads.
 *
 * A hit points at its thread root, so selecting one opens the thread panel on
 * that root and scrolls to the exact message.
 *
 * Used by: comment-tab.tsx.
 */

import { Button } from "@org/ui/components/button";
import { Input } from "@org/ui/components/input";
import { SearchIcon, XIcon } from "lucide-react";
import { formatDateTime } from "#/lib/date";
import type { CommentSearchHit } from "./api";

export function CommentSearch({
	open,
	onOpenChange,
	value,
	onValueChange,
	results,
	isPending,
	isError,
	total,
	onSelect,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	value: string;
	onValueChange: (value: string) => void;
	results: CommentSearchHit[];
	isPending: boolean;
	isError: boolean;
	/** The visible comment count shown when the search is closed. */
	total: number;
	onSelect: (result: CommentSearchHit) => void;
}) {
	return (
		<>
			<div className="flex items-center gap-2 border-b border-app-border px-3 py-1.5">
				{open ? (
					<>
						<div className="relative flex-1">
							<SearchIcon
								aria-hidden
								className="pointer-events-none absolute top-1/2 left-0 size-3.5 -translate-y-1/2 text-app-text-muted"
							/>
							<Input
								type="search"
								value={value}
								onChange={(event) => onValueChange(event.target.value)}
								placeholder="Search this discussion"
								aria-label="Search this discussion"
								className="h-8 pl-6"
								autoFocus
							/>
							{value.length > 0 && (
								<Button
									variant="ghost"
									size="icon-xs"
									className="absolute top-1/2 right-0 -translate-y-1/2"
									aria-label="Clear search"
									onPress={() => onValueChange("")}
								>
									<XIcon aria-hidden />
								</Button>
							)}
						</div>
						<Button
							variant="ghost"
							size="icon-xs"
							aria-label="Close search"
							onPress={() => {
								onOpenChange(false);
								onValueChange("");
							}}
						>
							<XIcon aria-hidden />
						</Button>
					</>
				) : (
					<>
						<span className="text-xs text-app-text-muted">
							{total === 1 ? "1 comment" : `${total} comments`}
						</span>
						<Button
							className="ml-auto"
							variant="ghost"
							size="icon-xs"
							aria-label="Search this discussion"
							onPress={() => onOpenChange(true)}
						>
							<SearchIcon aria-hidden />
						</Button>
					</>
				)}
			</div>

			{open && value.trim().length >= 2 && (
				<div className="max-h-48 overflow-y-auto border-b border-app-border">
					{isPending ? (
						<p className="p-3 text-xs text-app-text-muted">Searching...</p>
					) : isError ? (
						<p role="alert" className="p-3 text-xs text-danger">
							Could not search the discussion.
						</p>
					) : results.length === 0 ? (
						<p className="p-3 text-xs text-app-text-muted">
							No comments match that search.
						</p>
					) : (
						results.map((result) => (
							<button
								key={result.id}
								type="button"
								className="block w-full border-b border-app-border px-3 py-2 text-left transition-colors last:border-b-0 hover:bg-app-panel-subtle focus-visible:bg-app-selected focus-visible:outline-none"
								onClick={() => onSelect(result)}
							>
								<span className="flex items-baseline gap-2">
									<span className="text-xs font-medium text-app-text">
										{result.authorName}
									</span>
									<span className="whitespace-nowrap text-[0.65rem] tabular-nums text-app-text-muted">
										{formatDateTime(result.createdAt)}
									</span>
								</span>
								<span className="mt-0.5 block truncate text-xs text-app-text-muted">
									{result.snippet}
								</span>
							</button>
						))
					)}
				</div>
			)}
		</>
	);
}
