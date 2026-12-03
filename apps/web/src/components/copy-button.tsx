/**
 * Copy a short value to the clipboard with honest feedback.
 *
 * Why a shared component: the milestone reference, the branch name and the
 * project links all need the same clipboard fallback and the same accessible
 * label. One implementation means a denied clipboard cannot look like a
 * successful copy on one surface and fail silently on another.
 *
 * Used by: the milestone metadata fields and the project links card.
 */

import { Button } from "@org/ui/components/button";
import { CheckIcon, CopyIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

export function CopyButton({
	value,
	label,
	className,
}: {
	/** The exact text to place on the clipboard. */
	value: string;
	/** Human readable name, used in the accessible label and the error. */
	label: string;
	className?: string;
}) {
	const [copied, setCopied] = useState(false);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

	// A copy confirmation is temporary. Clearing the timer on unmount keeps a
	// closed dialog from setting state on a component that no longer exists.
	useEffect(
		() => () => {
			if (timer.current) clearTimeout(timer.current);
		},
		[],
	);

	async function copy(): Promise<void> {
		try {
			if (!navigator.clipboard) {
				throw new Error("Clipboard unavailable");
			}

			await navigator.clipboard.writeText(value);
			setCopied(true);

			if (timer.current) clearTimeout(timer.current);
			timer.current = setTimeout(() => setCopied(false), 1500);
		} catch {
			toast.error(`Could not copy the ${label}. Select it manually.`);
		}
	}

	return (
		<Button
			type="button"
			variant="ghost"
			size="icon-xs"
			className={className}
			aria-label={`Copy ${label}`}
			onPress={() => void copy()}
		>
			{copied ? (
				<CheckIcon className="size-3.5" aria-hidden />
			) : (
				<CopyIcon className="size-3.5" aria-hidden />
			)}
			<span className="sr-only" aria-live="polite">
				{copied ? "Copied" : ""}
			</span>
		</Button>
	);
}
