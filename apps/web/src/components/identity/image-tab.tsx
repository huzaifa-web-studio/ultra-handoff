"use client";

/**
 * The image option inside the avatar popover.
 *
 * Why no preview here: the editor already shows the one avatar tile. A second
 * preview in the image tab made the UI look like it had two avatars, so this
 * tab only carries the actions and their feedback.
 *
 * Removal uses an inline confirmation instead of a nested dialog, because this
 * content already lives inside a popover and a second overlay would fight the
 * popover for focus.
 *
 * Used by: `identity-editor.tsx`.
 */

import { Button } from "@org/ui/components/button";
import { useMutation } from "@tanstack/react-query";
import { type ChangeEvent, memo, useEffect, useRef, useState } from "react";

import { beginOrganizationOperation } from "#/features/organization/switch-guard";
import { FILE_POLICIES, uploadFile, validateUploadFile } from "#/lib/upload";

export type ImageTabProps = {
	organizationId: string;
	organizationSlug: string;
	purpose: "project-logo" | "channel-avatar";
	image: string | null;
	/** Receives the stored URL, or null when the image is cleared. */
	onChange: (image: string | null, commit: boolean) => void;
	disabled?: boolean;
	/**
	 * True when the parent persists appearance changes when the popover closes,
	 * so the success copy must not tell the user to press Save.
	 */
	immediate?: boolean;
	/** Ask before removing. Off when the parent Save is the confirmation. */
	confirmRemove?: boolean;
};

export const ImageTab = memo(function ImageTab({
	organizationId,
	organizationSlug,
	purpose,
	image,
	onChange,
	disabled = false,
	immediate = false,
	confirmRemove = true,
}: ImageTabProps) {
	const inputRef = useRef<HTMLInputElement>(null);
	const [preview, setPreview] = useState<string | null>(null);
	const [progress, setProgress] = useState(0);
	const [error, setError] = useState<string | null>(null);
	const [success, setSuccess] = useState<string | null>(null);
	const [confirming, setConfirming] = useState(false);

	const policy = FILE_POLICIES[purpose];

	const upload = useMutation({
		mutationFn: (file: File) => {
			const operation = beginOrganizationOperation({
				organizationId,
				organizationSlug,
				reason: `Uploading a ${purpose === "project-logo" ? "project" : "channel"} image`,
			});

			return uploadFile({
				file,
				purpose,
				organizationId,
				onProgress: setProgress,
			}).finally(() => operation.end());
		},
	});

	// The success sentence stays until the next action. Auto-dismissing it made
	// the "Save to apply" reminder easy to miss in the channel flow.

	// Revoke the blob URL when the image is replaced or the tab unmounts.
	useEffect(() => {
		return () => {
			if (preview) URL.revokeObjectURL(preview);
		};
	}, [preview]);

	function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
		const file = event.target.files?.[0];

		// Reset so choosing the same file again still fires a change event.
		event.target.value = "";

		if (!file) return;

		const problem = validateUploadFile(file, purpose);
		if (problem) {
			setError(problem);
			setSuccess(null);
			return;
		}

		setError(null);
		setSuccess(null);
		setConfirming(false);
		setProgress(0);
		setPreview(URL.createObjectURL(file));

		upload.mutate(file, {
			onSuccess: (uploaded) => {
				onChange(uploaded.url, true);
				setPreview(null);
				setSuccess(
					immediate ? "Image updated." : "Image uploaded. Save to apply it.",
				);
			},
			onError: (uploadError) => {
				setPreview(null);

				// An abort is a user action, not an error worth shouting about.
				if (uploadError instanceof DOMException) return;

				setError(
					uploadError instanceof Error
						? uploadError.message
						: "Could not upload the image.",
				);
			},
		});
	}

	function removeImage() {
		onChange(null, true);
		setPreview(null);
		setConfirming(false);
		setSuccess(immediate ? "Image removed." : "Image will be removed on save.");
	}

	function requestRemove() {
		if (confirmRemove) {
			setConfirming(true);
			return;
		}

		removeImage();
	}

	return (
		<div className="flex flex-col gap-3">
			<input
				ref={inputRef}
				type="file"
				accept={policy.accept}
				onChange={handleFileChange}
				disabled={disabled || upload.isPending}
				className="sr-only"
				aria-label="Choose an image"
			/>

			<div className="flex flex-wrap items-center gap-2">
				<Button
					type="button"
					variant="outline"
					onPress={() => inputRef.current?.click()}
					loading={upload.isPending}
					isDisabled={disabled}
				>
					{image ? "Replace image" : "Upload image"}
				</Button>
				{image && (
					<Button
						type="button"
						variant="outline"
						className="text-danger hover:bg-danger-bg hover:text-danger"
						onPress={requestRemove}
						isDisabled={disabled || upload.isPending}
					>
						Remove
					</Button>
				)}
			</div>

			{confirming && (
				<div className="flex flex-col gap-2 border border-danger bg-danger-bg p-2 text-xs text-app-text">
					<p>
						Remove this image? Your previous icon or emoji will show again, if
						you set one.
					</p>
					<div className="flex flex-wrap gap-2">
						<Button
							type="button"
							size="sm"
							variant="destructive"
							onPress={removeImage}
							isDisabled={disabled}
						>
							Remove
						</Button>
						<Button
							type="button"
							size="sm"
							variant="outline"
							onPress={() => setConfirming(false)}
							isDisabled={disabled}
						>
							Cancel
						</Button>
					</div>
				</div>
			)}

			{upload.isPending && (
				<div className="flex flex-col gap-1">
					<progress
						className="h-1 w-full accent-app-action"
						value={progress}
						max={100}
						aria-label="Upload progress"
					/>
					<output className="text-xs text-app-text-muted">
						Uploading {progress}%
					</output>
				</div>
			)}

			{error && (
				<p role="alert" className="text-sm text-danger">
					{error}
				</p>
			)}

			{success && !error && (
				<output className="text-sm text-success">{success}</output>
			)}

			<p className="text-[0.7rem] text-app-text-muted">{policy.label}</p>
		</div>
	);
});
