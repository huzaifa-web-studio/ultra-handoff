"use client";

/**
 * The composer's insert and format menu.
 *
 * Why one plus menu: a message or a comment is written far more often than a
 * table is inserted. The plus keeps the row short and puts media, lists, block
 * styles and the less used marks one press away. Bold, underline, strike, code
 * and emoji therefore do not need their own permanent buttons.
 *
 * The menu is React Aria's non-modal menu, so the editor selection survives
 * while it is open. Every action still captures the selection where it needs
 * to, because a native file picker does steal focus.
 *
 * Used by: `compact-toolbar.tsx`.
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
	BoldIcon,
	CodeIcon,
	Heading2Icon,
	Heading3Icon,
	ImageIcon,
	ItalicIcon,
	LinkIcon,
	ListIcon,
	ListOrderedIcon,
	ListTodoIcon,
	PaperclipIcon,
	PlusIcon,
	QuoteIcon,
	SmileIcon,
	StrikethroughIcon,
	TableIcon,
	UnderlineIcon,
} from "lucide-react";
import type { Ref } from "react";

/** One block style the menu offers. */
export type InsertBlockStyle = "h2" | "h3" | "blockquote";

/** One list style the menu offers. */
export type InsertListStyle = "ul" | "ol" | "taskList";

/** One mark the menu offers. */
export type InsertMark =
	| "bold"
	| "italic"
	| "underline"
	| "strikethrough"
	| "code";

export function InsertMenu({
	triggerRef,
	onTable,
	onImage,
	onFile,
	onLink,
	onList,
	onBlock,
	onMark,
	onEmoji,
}: {
	triggerRef?: Ref<HTMLButtonElement>;
	onTable: () => void;
	onImage: () => void;
	onFile: () => void;
	onLink: () => void;
	onList: (list: InsertListStyle) => void;
	onBlock: (block: InsertBlockStyle) => void;
	onMark: (mark: InsertMark) => void;
	onEmoji: () => void;
}) {
	return (
		<DropdownMenuTrigger>
			<Button
				ref={triggerRef}
				variant="ghost"
				size="icon-sm"
				aria-label="Insert content"
			>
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

				<DropdownMenuSeparator />

				<DropdownMenuGroup>
					<DropdownMenuLabel>Format</DropdownMenuLabel>

					<DropdownMenuItem onAction={() => onMark("bold")}>
						<BoldIcon aria-hidden />
						Bold
					</DropdownMenuItem>
					<DropdownMenuItem onAction={() => onMark("italic")}>
						<ItalicIcon aria-hidden />
						Italic
					</DropdownMenuItem>
					<DropdownMenuItem onAction={() => onMark("underline")}>
						<UnderlineIcon aria-hidden />
						Underline
					</DropdownMenuItem>
					<DropdownMenuItem onAction={() => onMark("strikethrough")}>
						<StrikethroughIcon aria-hidden />
						Strikethrough
					</DropdownMenuItem>
					<DropdownMenuItem onAction={() => onMark("code")}>
						<CodeIcon aria-hidden />
						Inline code
					</DropdownMenuItem>
				</DropdownMenuGroup>

				<DropdownMenuSeparator />

				<DropdownMenuItem onAction={onEmoji}>
					<SmileIcon aria-hidden />
					Emoji
				</DropdownMenuItem>
			</DropdownMenu>
		</DropdownMenuTrigger>
	);
}
