"use client";

/**
 * The GIF grid inside the picker.
 *
 * Why a separate component: the emoji tab is instant and local, while the GIF
 * tab has a network, pagination and three empty states. Keeping the search and
 * the grid here means the emoji picker does not carry that state.
 *
 * Preview images use Klipy's small animated WebP. A full GIF is only stored in
 * the message, so the grid never downloads the large file just to browse.
 *
 * Used by: `emoji-gif-picker.tsx`.
 */

import { Button } from "@org/ui/components/button";
import { Input } from "@org/ui/components/input";
import { useInfiniteQuery } from "@tanstack/react-query";
import { ImageOffIcon, Loader2Icon, SearchIcon } from "lucide-react";
import { useId, useState } from "react";

import { useDebouncedValue } from "#/hooks/use-debounced-value";
import { fetchGifs, type GifResult } from "../gif-api";
import { gifSearchKey } from "../keys";

/** Search and pagination for one picker session. */
function useGifSearch(orgSlug: string, search: string, enabled: boolean) {
	const debounced = useDebouncedValue(search, 250);

	return useInfiniteQuery({
		queryKey: gifSearchKey(orgSlug, debounced),
		queryFn: ({ pageParam }) => fetchGifs(orgSlug, debounced, pageParam),
		initialPageParam: 1,
		getNextPageParam: (last) => last.nextPage ?? undefined,
		enabled: enabled && Boolean(orgSlug),
		staleTime: 5 * 60 * 1000,
	});
}

export function GifPicker({
	orgSlug,
	onSelect,
}: {
	orgSlug: string;
	onSelect: (gif: GifResult) => void;
}) {
	const [search, setSearch] = useState("");
	const searchId = `gif-search-${useId().replace(/:/g, "")}`;
	const query = useGifSearch(orgSlug, search, true);
	const pages = query.data?.pages ?? [];
	const enabled = pages[0]?.enabled ?? true;
	const results = pages.flatMap((page) => page.results);

	if (!query.isPending && !enabled) {
		return (
			<div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
				<ImageOffIcon aria-hidden className="size-5 text-app-text-muted" />
				<p className="text-xs text-app-text-muted">
					GIF search is not configured for this workspace.
				</p>
			</div>
		);
	}

	return (
		<div className="flex min-h-0 flex-1 flex-col overflow-hidden">
			<div className="relative shrink-0 p-2">
				<SearchIcon
					aria-hidden
					className="pointer-events-none absolute top-1/2 left-4 size-3.5 -translate-y-1/2 text-app-text-muted"
				/>
				<Input
					id={searchId}
					name={searchId}
					value={search}
					onChange={(event) => setSearch(event.target.value)}
					placeholder="Search GIFs"
					aria-label="Search GIFs"
					className="h-8 pl-8 text-xs"
				/>
			</div>

			<div key={search} className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
				{query.isPending ? (
					<div className="flex items-center justify-center py-10">
						<Loader2Icon
							aria-hidden
							className="size-5 animate-spin text-app-text-muted"
						/>
						<span className="sr-only">Loading GIFs</span>
					</div>
				) : query.isError ? (
					<div className="flex flex-col items-center gap-2 py-10 text-center">
						<p role="alert" className="text-xs text-danger">
							{query.error instanceof Error
								? query.error.message
								: "Could not search GIFs."}
						</p>
						<Button
							size="xs"
							variant="surface"
							onPress={() => void query.refetch()}
						>
							Try again
						</Button>
					</div>
				) : results.length === 0 ? (
					<div className="flex flex-col items-center gap-1 py-10 text-center">
						<p className="text-xs font-medium text-app-text">No GIFs found</p>
						<p className="text-xs text-app-text-muted">
							Try a different search.
						</p>
					</div>
				) : (
					<>
						<div className="grid grid-cols-3 gap-1">
							{results.map((gif) => (
								<button
									key={gif.id}
									type="button"
									onClick={() => onSelect(gif)}
									className="group relative aspect-square overflow-hidden border border-app-border bg-app-panel-subtle focus-visible:border-app-focus focus-visible:outline focus-visible:outline-app-focus"
									aria-label={`Insert GIF: ${gif.title}`}
								>
									<img
										src={gif.previewUrl}
										alt=""
										loading="lazy"
										decoding="async"
										width={gif.width}
										height={gif.height}
										className="size-full object-cover transition-opacity group-hover:opacity-85"
									/>
								</button>
							))}
						</div>

						{query.hasNextPage && (
							<div className="flex justify-center pt-2">
								<Button
									size="xs"
									variant="ghost"
									loading={query.isFetchingNextPage}
									onPress={() => void query.fetchNextPage()}
								>
									Load more
								</Button>
							</div>
						)}
					</>
				)}
			</div>

			<a
				href="https://klipy.com"
				target="_blank"
				rel="noopener noreferrer"
				className="shrink-0 border-t border-app-border px-3 py-1.5 text-center text-[0.65rem] text-app-text-muted hover:text-app-text"
			>
				Powered by KLIPY
			</a>
		</div>
	);
}
