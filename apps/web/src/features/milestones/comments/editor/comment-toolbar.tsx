"use client";

/**
 * The fixed formatting toolbar at the bottom of the comment composer.
 *
 * Why fixed instead of a selection floating bar: the composer is short and the
 * toolbar doubles as the action row, so the controls are visible before the
 * writer has typed anything. That is the discoverability trade the product
 * asked for, and it keeps the focus on the send action at the bottom edge.
 *
 * Everything a comment can contain is reachable from here: text style, marks,
 * lists and checklists, a table, an uploaded image, an uploaded document and a
 * link. Images and files use the same presigned pipeline as the milestone
 * editor, so the browser still uploads straight to storage and the API only
 * verifies the object.
 *
 * Must be rendered inside the Plate provider: the buttons read the current
 * selection and insert at it.
 *
 * Used by: comments/comment-composer.tsx and comments/comment-item.tsx.
 */

import { triggerFloatingLinkInsert } from "@platejs/link/react";
import {
	AtSignIcon,
	BoldIcon,
	CodeIcon,
	ImageIcon,
	ItalicIcon,
	LinkIcon,
	ListIcon,
	ListOrderedIcon,
	ListTodoIcon,
	PaperclipIcon,
	StrikethroughIcon,
	TableIcon,
	UnderlineIcon,
} from "lucide-react";
import { useEditorRef } from "platejs/react";
import { useId } from "react";
import {
	BlockSelect,
	ListButton,
	MarkButton,
	ToolbarButton,
	ToolbarSeparator,
} from "#/components/rich-text/editor-toolbar-primitives";
import {
	EDITOR_UPLOAD_ACCEPT,
	useEditorUploads,
} from "#/components/rich-text/use-editor-uploads";
import {
	insertCommentTable,
	resolveCommentInsertPoint,
} from "./comment-insert";

export function CommentToolbar({
	organizationId,
	organizationSlug,
	onUploadingChange,
	mentionsEnabled = true,
}: {
	organizationId: string;
	organizationSlug: string;
	/**
	 * Lets the host disable Post or Save while a file is still uploading, so a
	 * message cannot be sent without the attachment the writer just picked.
	 */
	onUploadingChange?: (uploading: boolean) => void;
	/**
	 * Hide the mention button.
	 *
	 * Why: a comment searches its project and a message searches its
	 * conversation, so the action is only offered where the surrounding editor
	 * provides a `MentionProvider`.
	 */
	mentionsEnabled?: boolean;
}) {
	// Hidden file inputs are still form fields. A stable, unique id keeps the
	// browser and assistive tools from reporting an unnamed control when two
	// editors (the conversation and a thread) are mounted at once.
	const uploadInputId = `comment-upload-${useId().replace(/:/g, "")}`;
	const editor = useEditorRef();
	const {
		uploading,
		canUpload,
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
	 * Start a mention from the toolbar.
	 *
	 * Typing `@` is the normal path, but the action row is where every other
	 * insert lives, so the same gesture is offered here. The trigger has to be
	 * inserted at a real selection, so an empty editor gets the caret at the
	 * end first.
	 */
	function startMention() {
		if (!editor.selection) {
			const end = editor.api.end([]);

			if (end) editor.tf.select(end);
		}

		editor.tf.focus();
		editor.tf.insertText("@");
	}

	return (
		<>
			<div
				role="toolbar"
				aria-label="Comment formatting"
				className="flex flex-wrap items-center gap-0.5"
			>
				<BlockSelect />

				<ToolbarSeparator />

				{mentionsEnabled && (
					<>
						<ToolbarButton
							label="Mention a person, project or milestone"
							onPress={startMention}
						>
							<AtSignIcon aria-hidden />
						</ToolbarButton>

						<ToolbarSeparator />
					</>
				)}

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

				<ListButton list="ul" label="Bulleted list">
					<ListIcon aria-hidden />
				</ListButton>
				<ListButton list="ol" label="Numbered list">
					<ListOrderedIcon aria-hidden />
				</ListButton>
				<ListButton list="taskList" label="Checklist">
					<ListTodoIcon aria-hidden />
				</ListButton>

				<ToolbarSeparator />

				<ToolbarButton
					label="Insert table"
					disabled={uploading !== null}
					onPress={() =>
						insertCommentTable(editor, resolveCommentInsertPoint(editor))
					}
				>
					<TableIcon aria-hidden />
				</ToolbarButton>

				<ToolbarButton
					label="Upload image"
					disabled={!canUpload}
					onPress={pickImage}
				>
					<ImageIcon aria-hidden />
				</ToolbarButton>

				<ToolbarButton
					label="Attach file"
					disabled={!canUpload}
					onPress={pickFile}
				>
					<PaperclipIcon aria-hidden />
				</ToolbarButton>

				<ToolbarSeparator />

				<ToolbarButton
					label="Link"
					onPress={() => triggerFloatingLinkInsert(editor, { focused: true })}
				>
					<LinkIcon aria-hidden />
				</ToolbarButton>
			</div>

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
					// Reset first, so picking the same file twice still fires.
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
