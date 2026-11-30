"use client";

/**
 * Image and file insertion for a Plate editor.
 *
 * Why a hook: the comment toolbar and the message toolbar offer the same two
 * uploads, with the same presigned pipeline, the same organization guard and
 * the same insertion rules. Keeping that flow in one place means a fix to the
 * upload path reaches both surfaces.
 *
 * The selection is captured before the native file picker opens, because the
 * picker steals focus. The cloned range keeps an attachment at the caret even
 * after a long upload, and the block point is the fallback for an empty
 * paragraph or a selection that moved on.
 *
 * Used by: `comments/editor/comment-toolbar.tsx` and
 * `features/messages/editor/message-toolbar.tsx`.
 */

import type { TRange } from "platejs";
import { useEditorRef } from "platejs/react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { beginOrganizationOperation } from "#/features/organization/switch-guard";
import {
	FILE_POLICIES,
	type UploadPurpose,
	uploadFile,
	validateUploadFile,
} from "#/lib/upload";
import {
	canInsertInlineAt,
	captureEditorRange,
	type EditorInsertPoint,
	insertInlineInParagraph,
	insertInlineNode,
	insertVoidBlock,
	resolveInsertPoint,
} from "./editor-insert";
import { fileNode, imageNode } from "./editor-nodes";

/** The two upload purposes a rich text surface accepts. */
export type EditorUploadPurpose = Extract<
	UploadPurpose,
	"comment-image" | "comment-file"
>;

/** The state and actions a toolbar needs to offer the two uploads. */
export type EditorUploads = {
	uploading: "image" | "file" | null;
	canUpload: boolean;
	pickImage: () => void;
	pickFile: () => void;
	upload: (file: File, purpose: EditorUploadPurpose) => Promise<void>;
	imageInputRef: React.RefObject<HTMLInputElement | null>;
	fileInputRef: React.RefObject<HTMLInputElement | null>;
};

export function useEditorUploads({
	organizationId,
	organizationSlug,
	onUploadingChange,
}: {
	organizationId: string;
	organizationSlug: string;
	/** Lets the host disable Post or Save while a file is still uploading. */
	onUploadingChange?: (uploading: boolean) => void;
}): EditorUploads {
	const editor = useEditorRef();
	const imageInputRef = useRef<HTMLInputElement>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);
	// The selection is captured before the picker steals focus.
	const pointRef = useRef<EditorInsertPoint | null>(null);
	const rangeRef = useRef<TRange | null>(null);
	const [uploading, setUploading] = useState<"image" | "file" | null>(null);

	const canUpload =
		Boolean(organizationId) && Boolean(organizationSlug) && uploading === null;

	/** Capture both insertion shapes before an async action starts. */
	function captureSelection() {
		pointRef.current = resolveInsertPoint(editor);
		rangeRef.current = captureEditorRange(editor);
	}

	function pickImage() {
		captureSelection();
		imageInputRef.current?.click();
	}

	function pickFile() {
		captureSelection();
		fileInputRef.current?.click();
	}

	/**
	 * Upload one file and insert the matching node.
	 *
	 * The organization guard is used for the same reason as the milestone
	 * editor: a slow upload must not be interrupted by a workspace switch
	 * without telling the person what is happening.
	 */
	async function upload(
		file: File,
		purpose: EditorUploadPurpose,
	): Promise<void> {
		if (!organizationId || !organizationSlug) return;

		const problem = validateUploadFile(file, purpose);

		if (problem) {
			toast.error(problem);
			return;
		}

		const kind = purpose === "comment-image" ? "image" : "file";
		const toastId = toast.loading(
			kind === "image" ? "Uploading image..." : "Uploading file...",
		);

		// The guard write can fail on a browser with storage disabled. Keeping
		// the operation optional means a failure still lands in the catch and
		// still releases the composer.
		let operation: ReturnType<typeof beginOrganizationOperation> | null = null;

		try {
			operation = beginOrganizationOperation({
				organizationId,
				organizationSlug,
				reason:
					kind === "image"
						? "Uploading a comment image"
						: "Uploading a comment file",
			});

			setUploading(kind);
			onUploadingChange?.(true);

			const uploaded = await uploadFile({
				file,
				purpose,
				organizationId,
				onProgress: (percent) => {
					toast.loading(
						kind === "image"
							? `Uploading image ${percent}%`
							: `Uploading file ${percent}%`,
						{ id: toastId },
					);
				},
			});

			const point = pointRef.current ?? resolveInsertPoint(editor);

			if (purpose === "comment-image") {
				insertVoidBlock(editor, point, imageNode(uploaded.url, file.name));
			} else {
				const node = fileNode(uploaded.url, file);
				const range = rangeRef.current;

				// The chip is inline, so the caret position is preferred. A null or
				// stale range means the editor moved on, so the block point is the
				// safe place to fall back to.
				if (range && canInsertInlineAt(editor, range)) {
					insertInlineNode(editor, range, node);
				} else {
					insertInlineInParagraph(editor, point, node);
				}
			}

			toast.success(kind === "image" ? "Image added." : "File added.", {
				id: toastId,
			});
		} catch (error) {
			toast.error(
				error instanceof Error
					? error.message
					: kind === "image"
						? "Could not upload the image."
						: "Could not upload the file.",
				{ id: toastId },
			);
		} finally {
			operation?.end();
			setUploading(null);
			onUploadingChange?.(false);
			pointRef.current = null;
			rangeRef.current = null;
		}
	}

	return {
		uploading,
		canUpload,
		pickImage,
		pickFile,
		upload,
		imageInputRef,
		fileInputRef,
	};
}

/** The accept values the two hidden file inputs use. */
export const EDITOR_UPLOAD_ACCEPT = {
	image: FILE_POLICIES["comment-image"].accept,
	file: FILE_POLICIES["comment-file"].accept,
} as const;
