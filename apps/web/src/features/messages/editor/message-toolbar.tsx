"use client";

/**
 * The message composer toolbar.
 *
 * Layout: one plus menu for inserts and block structure, then the marks that
 * people use while writing, then link, emoji and GIF. There is no block style
 * select and no icon for every insert, which is what keeps a chat composer
 * short.
 *
 * The toolbar is rendered inside the Plate provider. Every insert either acts
 * on the live selection or on a selection captured before a popover or a file
 * picker steals focus.
 *
 * Used by: `message-composer.tsx` and the inline editor in `message-item.tsx`.
 */

import { Button } from "@org/ui/components/button";
import { triggerFloatingLinkInsert } from "@platejs/link/react";
import {
	BoldIcon,
	CodeIcon,
	ItalicIcon,
	LinkIcon,
	SmileIcon,
	StrikethroughIcon,
	UnderlineIcon,
} from "lucide-react";
import type { TRange } from "platejs";
import { useEditorRef } from "platejs/react";
import { useId, useRef } from "react";

import { runFormatAction } from "#/components/rich-text/editor-actions";
import {
	captureEditorRange,
	type EditorInsertPoint,
	resolveInsertPoint,
} from "#/components/rich-text/editor-insert";
import { gifNode } from "#/components/rich-text/editor-nodes";
import {
	MarkButton,
	ToolbarButton,
	ToolbarSeparator,
} from "#/components/rich-text/editor-toolbar-primitives";
import {
	EDITOR_UPLOAD_ACCEPT,
	useEditorUploads,
} from "#/components/rich-text/use-editor-uploads";
import {
	insertCommentBlock,
	insertCommentTable,
} from "#/features/milestones/comments/editor/comment-insert";
import type { GifResult } from "../gif-api";
import { ComposerPicker } from "./composer-picker";
import {
	type InsertBlockStyle,
	type InsertListStyle,
	InsertMenu,
} from "./insert-menu";

export function MessageToolbar({
	organizationId,
	organizationSlug,
	onUploadingChange,
}: {
	organizationId: string;
	organizationSlug: string;
	/** Lets the composer disable Send while a file is still uploading. */
	onUploadingChange?: (uploading: boolean) => void;
}) {
	const uploadInputId = `message-upload-${useId().replace(/:/g, "")}`;
	const editor = useEditorRef();
	const pointRef = useRef<EditorInsertPoint | null>(null);
	const rangeRef = useRef<TRange | null>(null);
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

		insertCommentBlock(editor, point, gifNode(gif.fullUrl, gif.title, height));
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

	function insertTable() {
		insertCommentTable(editor, resolveInsertPoint(editor));
		window.setTimeout(() => editor.tf.focus(), 0);
	}

	return (
		<>
			<div
				role="toolbar"
				aria-label="Message formatting"
				className="flex flex-wrap items-center gap-0.5"
			>
				<InsertMenu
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
				/>

				<ToolbarSeparator />

				<MarkButton mark="bold" label="Bold">
					<BoldIcon aria-hidden />
				</MarkButton>
				<MarkButton mark="italic" label="Italic">
					<ItalicIcon aria-hidden />
				</MarkButton>
				<MarkButton mark="underline" label="Underline">
					<UnderlineIcon aria-hidden />
				</MarkButton>
				<MarkButton mark="strikethrough" label="Strikethrough">
					<StrikethroughIcon aria-hidden />
				</MarkButton>
				<MarkButton mark="code" label="Inline code">
					<CodeIcon aria-hidden />
				</MarkButton>

				<ToolbarSeparator />

				<ToolbarButton
					label="Link"
					onPress={() => triggerFloatingLinkInsert(editor, { focused: true })}
				>
					<LinkIcon aria-hidden />
				</ToolbarButton>

				<ComposerPicker
					orgSlug={organizationSlug}
					initialTab="emoji"
					onBeforeOpen={captureSelection}
					onSelectEmoji={insertEmoji}
					onSelectGif={insertGif}
				>
					<Button
						type="button"
						variant="ghost"
						size="icon-sm"
						aria-label="Insert emoji"
						onMouseDown={(event) => event.preventDefault()}
					>
						<SmileIcon aria-hidden />
					</Button>
				</ComposerPicker>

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
