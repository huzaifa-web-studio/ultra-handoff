"use client";

/**
 * The compact rich text toolbar.
 *
 * Why one toolbar for messages and milestone comments: both are short,
 * conversational bodies with the same insert, upload, emoji and GIF needs.
 * Keeping one component means the two surfaces cannot drift.
 *
 * Layout: a plus menu, mention, variable, italic, link and GIF. Tables, media,
 * lists, block styles, the less common marks and emoji live in the plus menu,
 * so the row stays short. Keyboard shortcuts still work for the marks.
 *
 * The toolbar is rendered inside the Plate provider. Every insert either acts
 * on the live selection or on a selection captured before a popover or a file
 * picker steals focus.
 *
 * Used by: `message-composer.tsx`, `message-item.tsx`, `comment-composer.tsx`
 * and `comment-item.tsx`.
 */

import { Button } from "@org/ui/components/button";
import { Popover } from "@org/ui/components/popover";
import { triggerFloatingLinkInsert } from "@platejs/link/react";
import {
	AtSignIcon,
	DollarSignIcon,
	LinkIcon,
	Loader2Icon,
	SmileIcon,
} from "lucide-react";
import type { TRange } from "platejs";
import { useEditorRef } from "platejs/react";
import { lazy, Suspense, useId, useRef, useState } from "react";
import { ComposerPicker } from "./compact/composer-picker";
import {
	type InsertBlockStyle,
	type InsertListStyle,
	type InsertMark,
	InsertMenu,
} from "./compact/insert-menu";
import { runFormatAction } from "./editor-actions";
import {
	captureEditorRange,
	type EditorInsertPoint,
	insertTableBlock,
	insertVoidBlock,
	resolveInsertPoint,
} from "./editor-insert";
import { gifNode } from "./editor-nodes";
import { ToolbarButton, ToolbarSeparator } from "./editor-toolbar-primitives";
import type { GifResult } from "./emoji-gif/gif-api";
import { EDITOR_UPLOAD_ACCEPT, useEditorUploads } from "./use-editor-uploads";

/** The picker is only downloaded when the plus menu asks for it. */
const LazyEmojiPicker = lazy(() =>
	import("./emoji-gif/emoji-gif-picker").then((module) => ({
		default: module.EmojiGifPicker,
	})),
);

export function CompactToolbar({
	organizationId,
	organizationSlug,
	onUploadingChange,
	mentionsEnabled = false,
}: {
	organizationId: string;
	organizationSlug: string;
	/** Lets the composer disable Send or Post while a file is uploading. */
	onUploadingChange?: (uploading: boolean) => void;
	/**
	 * Shows the mention and variable actions.
	 *
	 * A comment searches the project, and a message searches its conversation.
	 * Both scopes support people, so the action is available wherever the
	 * surrounding editor provides a `MentionProvider`. A variable search only
	 * returns rows in a project room, so the same button is harmless elsewhere
	 * and simply shows no matches.
	 */
	mentionsEnabled?: boolean;
}) {
	const uploadInputId = `editor-upload-${useId().replace(/:/g, "")}`;
	const editor = useEditorRef();
	const plusRef = useRef<HTMLButtonElement>(null);
	const emojiRef = useRef<HTMLButtonElement>(null);
	const pointRef = useRef<EditorInsertPoint | null>(null);
	const rangeRef = useRef<TRange | null>(null);
	const [emojiOpen, setEmojiOpen] = useState(false);
	const {
		uploading,
		pickImage,
		pickFile,
		upload,
		imageInputRef,
		fileInputRef,
	} = useEditorUploads({
		organizationId,
		organizationSlug,
		onUploadingChange,
	});

	/**
	 * Capture the two insertion shapes before a popover opens.
	 *
	 * A picker is a dialog and takes focus. Without this snapshot the emoji or
	 * GIF would land at the start of the document, or wherever the last click
	 * left the caret.
	 */
	function captureSelection() {
		pointRef.current = resolveInsertPoint(editor);
		rangeRef.current = captureEditorRange(editor);
	}

	/** Insert an emoji at the caret that was active when the picker opened. */
	function insertEmoji(emoji: string) {
		const range = rangeRef.current;

		if (range) editor.tf.select(range);

		editor.tf.focus();
		editor.tf.insertText(emoji);
		rangeRef.current = null;

		/*
		 * Closing the popover returns focus to the button that opened it. Put
		 * the caret back in the editor after that happens, so the writer can
		 * keep typing without clicking the composer again.
		 */
		window.setTimeout(() => editor.tf.focus(), 0);
	}

	/** Insert a GIF block at the captured block position. */
	function insertGif(gif: GifResult) {
		const point = pointRef.current ?? resolveInsertPoint(editor);
		const height =
			gif.width > 0 ? Math.round((gif.height / gif.width) * 320) : undefined;

		insertVoidBlock(editor, point, gifNode(gif.fullUrl, gif.title, height));
		pointRef.current = null;
		rangeRef.current = null;
		window.setTimeout(() => editor.tf.focus(), 0);
	}

	function insertList(list: InsertListStyle) {
		runFormatAction(editor, { type: "list", list });
		// The plus menu returns focus to its trigger when it closes.
		window.setTimeout(() => editor.tf.focus(), 0);
	}

	function insertBlock(block: InsertBlockStyle) {
		runFormatAction(editor, { type: "block", block });
		window.setTimeout(() => editor.tf.focus(), 0);
	}

	function insertMark(mark: InsertMark) {
		runFormatAction(editor, { type: "mark", mark });
		window.setTimeout(() => editor.tf.focus(), 0);
	}

	function insertTable() {
		insertTableBlock(editor, resolveInsertPoint(editor));
		window.setTimeout(() => editor.tf.focus(), 0);
	}

	function openEmoji() {
		captureSelection();
		setEmojiOpen(true);
	}

	/** Start a mention at the current caret. */
	function startMention() {
		startTrigger("@");
	}

	/** Start an environment variable mention at the current caret. */
	function startVariableMention() {
		startTrigger("$");
	}

	/** Put the caret at the end when nothing is selected, then type a trigger. */
	function startTrigger(trigger: "@" | "$") {
		if (!editor.selection) {
			const end = editor.api.end([]);

			if (end) editor.tf.select(end);
		}

		editor.tf.focus();
		editor.tf.insertText(trigger);
	}

	return (
		<>
			<div
				role="toolbar"
				aria-label="Formatting"
				className="flex flex-wrap items-center gap-0.5"
			>
				<InsertMenu
					triggerRef={plusRef}
					onTable={insertTable}
					onImage={pickImage}
					onFile={pickFile}
					onLink={() =>
						window.setTimeout(
							() => triggerFloatingLinkInsert(editor, { focused: true }),
							0,
						)
					}
					onList={insertList}
					onBlock={insertBlock}
					onMark={insertMark}
					onEmoji={openEmoji}
				/>

				{mentionsEnabled && (
					<ToolbarButton
						label="Mention a person, project or milestone"
						onPress={startMention}
					>
						<AtSignIcon aria-hidden />
					</ToolbarButton>
				)}

				{mentionsEnabled && (
					<ToolbarButton
						label="Mention an environment variable"
						onPress={startVariableMention}
					>
						<DollarSignIcon aria-hidden />
					</ToolbarButton>
				)}

				<ToolbarSeparator />

				<Button
					ref={emojiRef}
					type="button"
					variant="ghost"
					size="icon-sm"
					aria-label="Insert emoji"
					onMouseDown={(event) => event.preventDefault()}
					onPress={openEmoji}
				>
					<SmileIcon aria-hidden />
				</Button>

				<ToolbarButton
					label="Link"
					onPress={() => triggerFloatingLinkInsert(editor, { focused: true })}
				>
					<LinkIcon aria-hidden />
				</ToolbarButton>

				<ComposerPicker
					orgSlug={organizationSlug}
					initialTab="gif"
					onBeforeOpen={captureSelection}
					onSelectEmoji={insertEmoji}
					onSelectGif={insertGif}
				>
					<Button
						type="button"
						variant="ghost"
						size="icon-sm"
						aria-label="Insert GIF"
						onMouseDown={(event) => event.preventDefault()}
					>
						<span
							aria-hidden
							className="text-[0.65rem] font-semibold tracking-normal"
						>
							GIF
						</span>
					</Button>
				</ComposerPicker>

				<Popover
					isOpen={emojiOpen}
					onOpenChange={setEmojiOpen}
					triggerRef={emojiRef}
					placement="top start"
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
							orgSlug={organizationSlug}
							mode="insert"
							initialTab="emoji"
							onSelectEmoji={(emoji) => {
								insertEmoji(emoji);
								setEmojiOpen(false);
							}}
							onSelectGif={(gif) => {
								insertGif(gif);
								setEmojiOpen(false);
							}}
						/>
					</Suspense>
				</Popover>
			</div>

			<span className="sr-only" aria-live="polite">
				{uploading === "image"
					? "Uploading an image"
					: uploading === "file"
						? "Uploading a file"
						: ""}
			</span>

			<input
				ref={imageInputRef}
				id={`${uploadInputId}-image`}
				name={`${uploadInputId}-image`}
				type="file"
				accept={EDITOR_UPLOAD_ACCEPT.image}
				aria-hidden
				tabIndex={-1}
				className="hidden"
				onChange={(event) => {
					const file = event.target.files?.[0];
					event.target.value = "";
					if (file) void upload(file, "comment-image");
				}}
			/>

			<input
				ref={fileInputRef}
				id={`${uploadInputId}-file`}
				name={`${uploadInputId}-file`}
				type="file"
				accept={EDITOR_UPLOAD_ACCEPT.file}
				aria-hidden
				tabIndex={-1}
				className="hidden"
				onChange={(event) => {
					const file = event.target.files?.[0];
					event.target.value = "";
					if (file) void upload(file, "comment-file");
				}}
			/>
		</>
	);
}
