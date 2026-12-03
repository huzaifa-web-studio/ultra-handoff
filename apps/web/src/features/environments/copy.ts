/**
 * Clipboard helper for secret values.
 *
 * Why one helper: the browser clipboard needs a secure context and can reject,
 * and every caller must show the same clear failure instead of pretending the
 * copy worked. There is no attempt to auto-clear the clipboard, because that is
 * not reliable and a false promise is worse than none.
 *
 * Used by: features/environments/.
 */

/** Write text to the clipboard. Returns false when the browser refuses. */
export async function copyText(text: string): Promise<boolean> {
	try {
		if (!navigator.clipboard?.writeText) return false;

		await navigator.clipboard.writeText(text);

		return true;
	} catch {
		return false;
	}
}

/** Human readable byte size for a masked value row. */
export function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;

	const kb = bytes / 1024;

	if (kb < 1024) {
		return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
	}

	const mb = kb / 1024;

	return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}
