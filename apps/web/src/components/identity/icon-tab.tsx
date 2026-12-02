"use client";

/**
 * The icon option inside the identity editor.
 *
 * Why a radio group and not a grid of buttons: a curated icon is a single
 * choice, so a radio group gives the right arrow key movement and a roving tab
 * stop. Walking 60 buttons with Tab would be a poor keyboard experience.
 *
 * The list is filtered locally by its key, label and search aliases, so people
 * can find the rocket by typing "rocket" even though its curated label is
 * "Launch". The aliases live in `icon-set.ts` with the labels.
 *
 * Used by: `identity-editor.tsx`.
 */

import { Input } from "@org/ui/components/input";
import { cn } from "cn";
import { memo, useState } from "react";
import { Radio, RadioGroup } from "react-aria-components";
import {
	AVATAR_ICON_KEYWORDS,
	AVATAR_ICONS,
	type AvatarIconKey,
} from "./icon-set";

const ENTRIES = Object.entries(AVATAR_ICONS) as [
	AvatarIconKey,
	(typeof AVATAR_ICONS)[AvatarIconKey],
][];

/** Every searchable word for one icon, lowercased. */
function searchText(key: AvatarIconKey, label: string): string {
	return [key.replaceAll("-", " "), label, ...(AVATAR_ICON_KEYWORDS[key] ?? [])]
		.join(" ")
		.toLowerCase();
}

export const IconTab = memo(function IconTab({
	value,
	onSelect,
	disabled = false,
}: {
	value: string | null;
	onSelect: (icon: AvatarIconKey | null) => void;
	disabled?: boolean;
}) {
	const [search, setSearch] = useState("");
	const term = search.trim().toLowerCase();
	const visible = term
		? ENTRIES.filter(([key, definition]) =>
				searchText(key, definition.label).includes(term),
			)
		: ENTRIES;

	return (
		<div className="flex flex-col gap-2">
			<Input
				type="search"
				value={search}
				onChange={(event) => setSearch(event.target.value)}
				onKeyDown={(event) => {
					// The editor can sit inside the project form. Enter in the
					// icon search must filter, not submit the form.
					if (event.key === "Enter") event.preventDefault();
				}}
				placeholder="Search icons"
				aria-label="Search icons"
				className="h-8"
			/>

			<div className="max-h-48 overflow-y-auto border border-app-border p-1">
				<RadioGroup
					aria-label="Choose an icon"
					value={value ?? ""}
					onChange={(next) => {
						if (next === "") {
							onSelect(null);
							return;
						}

						onSelect(next as AvatarIconKey);
					}}
					isDisabled={disabled}
					className="grid grid-cols-8 gap-1"
				>
					{/* The clear option is not a search result. Showing it while a
					    term is active reads as a match and wastes a cell. */}
					{!term && (
						<Radio
							value=""
							className={({ isSelected }) =>
								cn(
									"flex aspect-square cursor-pointer items-center justify-center border text-[0.6rem] text-app-text-muted data-[focus-visible]:outline-2 data-[focus-visible]:outline-app-focus",
									isSelected
										? "border-app-focus bg-app-selected text-app-text"
										: "border-app-border hover:bg-app-panel-subtle",
								)
							}
						>
							None
						</Radio>
					)}

					{visible.map(([key, definition]) => {
						const Icon = definition.icon;

						return (
							<Radio
								key={key}
								value={key}
								className={({ isSelected }) =>
									cn(
										"flex aspect-square cursor-pointer items-center justify-center border data-[focus-visible]:outline-2 data-[focus-visible]:outline-app-focus",
										isSelected
											? "border-app-focus bg-app-selected text-app-text"
											: "border-app-border text-app-text-muted hover:bg-app-panel-subtle",
									)
								}
							>
								<Icon aria-hidden className="size-4" />
								<span className="sr-only">{definition.label}</span>
							</Radio>
						);
					})}
				</RadioGroup>

				{visible.length === 0 && (
					<p className="p-2 text-xs text-app-text-muted">
						No icon matches that search.
					</p>
				)}
			</div>
		</div>
	);
});
