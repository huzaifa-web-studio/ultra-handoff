/**
 * Generic presigned upload client.
 *
 * Why one helper: avatars are the first upload surface, but deliverables and
 * attachments will reuse the same three steps. Keeping create, PUT and verify
 * here means no feature reimplements the storage protocol.
 *
 * Flow:
 *   1. POST /uploads -> short lived presigned PUT URL
 *   2. PUT the file straight to SeaweedFS (never through the API)
 *   3. POST /uploads/:id/complete -> queues verification, returns 202
 *   4. poll POST /uploads/:id/complete until verified or rejected
 *
 * The limits below mirror the API policy for instant feedback. The API and the
 * worker are still authoritative and re-check everything.
 *
 * Used by: src/features/account/avatar-uploader.tsx and future upload UIs.
 */

import { api, readApiError } from "./api";

export type UploadPurpose =
	| "avatar"
	| "organization-logo"
	| "project-logo"
	| "channel-avatar"
	| "milestone-image"
	| "milestone-file"
	| "comment-image"
	| "comment-file";

export type FilePolicy = {
	maxBytes: number;
	mime: readonly string[];
	/** Value for the file input `accept` attribute. */
	accept: string;
	/** Short text shown next to the picker. */
	label: string;
};

/**
 * Documents a milestone description or a comment may carry.
 *
 * Kept in one place so the two policies can never drift apart. The list is the
 * same one the API signs, and it deliberately excludes HTML and SVG.
 */
const DOCUMENT_MIME = [
	"application/pdf",
	"text/plain",
	"text/csv",
	"application/msword",
	"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	"application/vnd.ms-excel",
	"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
	"application/vnd.ms-powerpoint",
	"application/vnd.openxmlformats-officedocument.presentationml.presentation",
	"application/zip",
] as const;

/** The document list as a file input `accept` value. */
const DOCUMENT_ACCEPT =
	"application/pdf,.pdf,text/plain,.txt,text/csv,.csv,application/msword,.doc,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.docx,application/vnd.ms-excel,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.xlsx,application/vnd.ms-powerpoint,.ppt,application/vnd.openxmlformats-officedocument.presentationml.presentation,.pptx,application/zip,.zip";

export const FILE_POLICIES: Record<UploadPurpose, FilePolicy> = {
	avatar: {
		maxBytes: 5 * 1024 * 1024,
		mime: ["image/png", "image/jpeg"],
		accept: "image/png,image/jpeg",
		label: "PNG or JPG up to 5 MB",
	},
	"organization-logo": {
		maxBytes: 5 * 1024 * 1024,
		mime: ["image/png", "image/jpeg"],
		accept: "image/png,image/jpeg",
		label: "PNG or JPG up to 5 MB, square recommended",
	},
	"project-logo": {
		maxBytes: 5 * 1024 * 1024,
		mime: ["image/png", "image/jpeg"],
		accept: "image/png,image/jpeg",
		label: "PNG or JPG up to 5 MB, square recommended",
	},
	"channel-avatar": {
		maxBytes: 5 * 1024 * 1024,
		mime: ["image/png", "image/jpeg"],
		accept: "image/png,image/jpeg",
		label: "PNG or JPG up to 5 MB, square recommended",
	},
	"milestone-image": {
		maxBytes: 5 * 1024 * 1024,
		mime: ["image/png", "image/jpeg"],
		accept: "image/png,image/jpeg",
		label: "PNG or JPG up to 5 MB",
	},
	"milestone-file": {
		maxBytes: 10 * 1024 * 1024,
		mime: DOCUMENT_MIME,
		accept: DOCUMENT_ACCEPT,
		label: "PDF, Office, text or ZIP up to 10 MB",
	},
	"comment-image": {
		maxBytes: 5 * 1024 * 1024,
		mime: ["image/png", "image/jpeg"],
		accept: "image/png,image/jpeg",
		label: "PNG or JPG up to 5 MB",
	},
	"comment-file": {
		maxBytes: 10 * 1024 * 1024,
		mime: DOCUMENT_MIME,
		accept: DOCUMENT_ACCEPT,
		label: "PDF, Office, text or ZIP up to 10 MB",
	},
};

export type UploadedFile = {
	id: string;
	url: string;
};

export type UploadFileOptions = {
	file: File;
	purpose: UploadPurpose;
	/** Required for organization scoped purposes. */
	organizationId?: string;
	onProgress?: (percent: number) => void;
	signal?: AbortSignal;
};

/**
 * Validate a file before any network call.
 *
 * Returns a user facing message, or null when the file is acceptable. The MIME
 * type can be empty on some systems, so the extension is used as a fallback.
 */
export function validateUploadFile(
	file: File,
	purpose: UploadPurpose,
): string | null {
	const policy = FILE_POLICIES[purpose];
	const mime = normalizeMime(file);

	if (!mime || !policy.mime.includes(mime)) {
		return `This file type is not supported. ${policy.label}.`;
	}

	if (file.size <= 0) {
		return "The selected file is empty.";
	}

	if (file.size > policy.maxBytes) {
		return `This file is too large. ${policy.label}.`;
	}

	return null;
}

/**
 * Resolve the MIME type the API will sign.
 *
 * Some platforms report an empty type, and others report the generic
 * `application/octet-stream` for a perfectly ordinary document. In both cases
 * the extension is the better answer, and the server re-checks the declared type
 * against the purpose policy anyway.
 */
const EXTENSION_MIME: Record<string, string> = {
	png: "image/png",
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	pdf: "application/pdf",
	txt: "text/plain",
	csv: "text/csv",
	doc: "application/msword",
	docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	xls: "application/vnd.ms-excel",
	xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
	ppt: "application/vnd.ms-powerpoint",
	pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
	zip: "application/zip",
};

/** Browser aliases that the API policy already accepts under one name. */
const MIME_ALIASES: Record<string, string> = {
	"application/x-zip-compressed": "application/zip",
};

function normalizeMime(file: File): string | null {
	// Some platforms add parameters such as `; charset=binary`.
	const declared = file.type.split(";")[0]?.trim().toLowerCase();
	const normalized = declared ? (MIME_ALIASES[declared] ?? declared) : null;

	if (normalized && normalized !== "application/octet-stream") {
		return normalized;
	}

	const name = file.name.toLowerCase();
	const extension = name.slice(name.lastIndexOf(".") + 1);

	return EXTENSION_MIME[extension] ?? null;
}

/**
 * Upload a file and resolve once the worker has verified it.
 *
 * Throws a plain `Error` with a message the caller can render. An aborted
 * upload throws a `DOMException` named "AbortError", which callers can ignore.
 */
export async function uploadFile({
	file,
	purpose,
	organizationId,
	onProgress,
	signal,
}: UploadFileOptions): Promise<UploadedFile> {
	const problem = validateUploadFile(file, purpose);
	if (problem) throw new Error(problem);

	const mime = normalizeMime(file);
	if (!mime) {
		throw new Error(
			`This file type is not supported. ${FILE_POLICIES[purpose].label}.`,
		);
	}

	const created = await api.uploads.post({
		purpose,
		contentType: mime,
		size: file.size,
		organizationId,
	});

	if (created.error || !created.data) {
		throw new Error(
			readApiError(created.error, "Could not prepare the upload."),
		);
	}

	// Use the Content-Type returned by the API. It is part of the signature,
	// so sending the browser's value could produce a signature mismatch.
	await putToStorage(
		created.data.uploadUrl,
		file,
		created.data.contentType,
		onProgress,
		signal,
	);

	return completeUpload(created.data.id);
}

/**
 * Ask the API to verify, polling while a job is still running.
 *
 * The first call queues the job and answers 202, so the browser owns the
 * waiting. Each poll re-reads the upload session, and the call that sees
 * `verified` also applies the avatar or logo.
 */
async function completeUpload(id: string): Promise<UploadedFile> {
	for (let attempt = 0; attempt < 12; attempt += 1) {
		const result = await api.uploads({ id }).complete.post();

		if (result.error) {
			throw new Error(
				readApiError(result.error, "Could not verify the upload."),
			);
		}

		if (result.data?.status === "verified" && result.data.url) {
			return { id, url: result.data.url };
		}

		await sleep(500);
	}

	throw new Error(
		"Verification is taking longer than expected. Please try again.",
	);
}

/** PUT the bytes with progress and abort support. */
function putToStorage(
	url: string,
	file: File,
	contentType: string,
	onProgress?: (percent: number) => void,
	signal?: AbortSignal,
): Promise<void> {
	return new Promise((resolve, reject) => {
		const request = new XMLHttpRequest();

		request.open("PUT", url);
		request.setRequestHeader("Content-Type", contentType);

		request.upload.onprogress = (event) => {
			if (event.lengthComputable && onProgress) {
				onProgress(Math.round((event.loaded / event.total) * 100));
			}
		};

		request.onload = () => {
			if (request.status >= 200 && request.status < 300) {
				onProgress?.(100);
				resolve();
				return;
			}

			reject(new Error("The upload failed. Please try again."));
		};

		request.onerror = () => {
			reject(new Error("Could not reach the storage service."));
		};

		request.onabort = () => {
			reject(new DOMException("Upload cancelled", "AbortError"));
		};

		if (signal) {
			if (signal.aborted) {
				request.abort();
				return;
			}

			signal.addEventListener("abort", () => request.abort(), {
				once: true,
			});
		}

		request.send(file);
	});
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}
