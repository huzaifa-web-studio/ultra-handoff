"use client";

/**
 * The composer's insert menu.
 *
 * Why a plus menu instead of a row of eleven icons: a message is written far
 * more often than a table is inserted. The plus keeps the small set of common
 * actions visible and puts tables, media, lists and block styles one press
 * away. This is the compact toolbar the product asked for.
 *
 * The menu is React Aria's non-modal menu, so the editor selection survives
 * while it is open. Every action still captures the selection where it needs
 * to, because a native file picker does steal focus.
 *
 * Used by: `message-toolbar.tsx`.
 */

import { Button } from "@org/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@org/ui/components/dropdown-menu";
import {
	Heading2Icon,
	Heading3Icon,
	ImageIcon,
	LinkIcon,
	ListIcon,
	ListOrderedIcon,
	ListTodoIcon,
	PaperclipIcon,
	PlusIcon,
	QuoteIcon,
	TableIcon,
} from "lucide-react";

/** One block style the menu offers. */
export type InsertBlockStyle = "h2" | "h3" | "blockquote";

/** One list style the menu offers. */
export type InsertListStyle = "ul" | "ol" | "taskList";

export function InsertMenu({
	onTable,
	onImage,
	onFile,
	onLink,
	onList,
	onBlock,
}: {
	onTable: () => void;
	onImage: () => void;
	onFile: () => void;
	onLink: () => void;
	onList: (list: InsertListStyle) => void;
	onBlock: (block: InsertBlockStyle) => void;
}) {
	return (
		<DropdownMenuTrigger>
			<Button variant="ghost" size="icon-sm" aria-label="Insert content">
				<PlusIcon aria-hidden />
			</Button>

			<DropdownMenu placement="top start" offset={6} className="w-56">
				<DropdownMenuGroup>
					<DropdownMenuLabel>Insert</DropdownMenuLabel>

					<DropdownMenuItem onAction={onTable}>
						<TableIcon aria-hidden />
						Table
					</DropdownMenuItem>
					<DropdownMenuItem onAction={onImage}>
						<ImageIcon aria-hidden />
						Image
					</DropdownMenuItem>
					<DropdownMenuItem onAction={onFile}>
						<PaperclipIcon aria-hidden />
						File
					</DropdownMenuItem>
					<DropdownMenuItem onAction={onLink}>
						<LinkIcon aria-hidden />
						Link
					</DropdownMenuItem>
				</DropdownMenuGroup>

				<DropdownMenuSeparator />

				<DropdownMenuGroup>
					<DropdownMenuLabel>Structure</DropdownMenuLabel>

					<DropdownMenuItem onAction={() => onList("ul")}>
						<ListIcon aria-hidden />
						Bulleted list
					</DropdownMenuItem>
					<DropdownMenuItem onAction={() => onList("ol")}>
						<ListOrderedIcon aria-hidden />
						Numbered list
					</DropdownMenuItem>
					<DropdownMenuItem onAction={() => onList("taskList")}>
						<ListTodoIcon aria-hidden />
						Checklist
					</DropdownMenuItem>
					<DropdownMenuItem onAction={() => onBlock("blockquote")}>
						<QuoteIcon aria-hidden />
						Quote
					</DropdownMenuItem>
					<DropdownMenuItem onAction={() => onBlock("h2")}>
						<Heading2Icon aria-hidden />
						Heading 2
					</DropdownMenuItem>
					<DropdownMenuItem onAction={() => onBlock("h3")}>
						<Heading3Icon aria-hidden />
						Heading 3
					</DropdownMenuItem>
				</DropdownMenuGroup>
			</DropdownMenu>
		</DropdownMenuTrigger>
	);
}
