/**
 * Inline error state for a bento card.
 *
 * Why one component: the cards fail independently, and each failure should stay
 * inside its own card instead of replacing the page. The retry action is the
 * same everywhere.
 *
 * Used by: every overview card that owns a query.
 */

import { Button } from "@org/ui/components/button";
import { CircleAlertIcon } from "lucide-react";

export function CardError({
	message,
	onRetry,
}: {
	message: string;
	onRetry: () => void;
}) {
	return (
		<div
			role="alert"
			className="flex flex-wrap items-center gap-3 border border-danger bg-danger-bg p-3 text-sm text-danger"
		>
			<CircleAlertIcon className="size-4 shrink-0" aria-hidden />
			<span className="min-w-0 flex-1">{message}</span>
			<Button size="sm" variant="surface" onPress={onRetry}>
				Try again
			</Button>
		</div>
	);
}
