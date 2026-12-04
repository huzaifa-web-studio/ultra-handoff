"use client";

/**
 * The hover card behind an environment variable chip.
 *
 * Why a card: a chip only shows `$KEY`. The reader usually wants to know which
 * environments carry that key, whether a value is actually set, and whether it
 * is admin only before they ask somebody. The card answers that without leaving
 * the discussion.
 *
 * Security:
 *   - the card loads metadata only. No value is decrypted until the reader
 *     presses Reveal or Copy on one environment
 *   - both actions go through the existing, rate limited reveal route, so this
 *     card cannot bypass a restricted flag or an environment access rule
 *   - a revealed value lives in local component state and disappears when the
 *     card closes. It is never cached by react-query
 *   - inside a covered or inert pane the card is not mounted at all
 *
 * Used by: mention-element.tsx.
 */

import { Badge } from "@org/ui/components/badge";
import { Button, buttonVariants } from "@org/ui/components/button";
import { HoverCard, HoverCardTrigger } from "@org/ui/components/hover-card";
import { Skeleton } from "@org/ui/components/skeleton";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import {
	CheckIcon,
	CopyIcon,
	EyeIcon,
	EyeOffIcon,
	KeyRoundIcon,
} from "lucide-react";
import type { ComponentProps } from "react";
import { useState } from "react";
import { Focusable } from "react-aria-components";
import { toast } from "sonner";

import { useHoverCardSuppressed } from "#/components/hover-card-suppression";
import type {
	EnvironmentMentionPreview,
	EnvironmentMentionRow,
} from "#/features/environments/api";
import {
	useEnvironmentMentionPreview,
	useRevealVariable,
} from "#/features/environments/hooks";
import { ApiRequestError } from "#/lib/api";
import { formatRelativeTime } from "#/lib/date";

/** How long the pointer must rest before the card opens. */
const OPEN_DELAY_MS = 400;

/** How long the card stays after the pointer leaves, so it can be entered. */
const CLOSE_DELAY_MS = 150;

/**
 * Wrap a variable chip with its preview.
 *
 * A chip without a stored project cannot be queried, and a covered pane cannot
 * be focused, so both cases return the plain chip.
 */
export function EnvironmentMentionHover({
	orgSlug,
	projectId,
	variableKey,
	children,
}: {
	orgSlug: string;
	projectId: string | null;
	variableKey: string;
	children: ComponentProps<typeof Focusable>["children"];
}) {
	const suppressed = useHoverCardSuppressed();

	if (!projectId || suppressed) return <>{children}</>;

	return (
		<HoverCardTrigger delay={OPEN_DELAY_MS} closeDelay={CLOSE_DELAY_MS}>
			<Focusable>{children}</Focusable>

			<HoverCard className="w-96 max-w-[calc(100vw-2rem)] p-0">
				<EnvironmentMentionCard
					orgSlug={orgSlug}
					projectId={projectId}
					variableKey={variableKey}
				/>
			</HoverCard>
		</HoverCardTrigger>
	);
}

/** The card body, mounted only while the popover exists. */
function EnvironmentMentionCard({
	orgSlug,
	projectId,
	variableKey,
}: {
	orgSlug: string;
	projectId: string;
	variableKey: string;
}) {
	const query = useEnvironmentMentionPreview(orgSlug, projectId, variableKey);
	const missing =
		query.isError &&
		query.error instanceof ApiRequestError &&
		query.error.status === 404;

	if (query.isPending) {
		return (
			<div className="flex flex-col gap-3 p-4" aria-busy="true">
				<span className="sr-only">Loading the variable</span>
				<Skeleton className="h-4 w-40" />
				<Skeleton className="h-3 w-52" />
				<Skeleton className="mt-1 h-16 w-full" />
			</div>
		);
	}

	if (missing || !query.data) {
		return (
			<div className="flex flex-col gap-2 p-4">
				<p className="text-sm font-semibold text-app-text">
					{missing ? "Variable removed" : "Could not load the variable"}
				</p>
				<p className="text-xs text-app-text-muted">
					{missing
						? "The key is no longer in this project, or you cannot read any environment that holds it."
						: "Close the card and try again."}
				</p>
			</div>
		);
	}

	return (
		<EnvironmentMentionBody
			orgSlug={orgSlug}
			projectId={projectId}
			preview={query.data}
		/>
	);
}

/** The resolved card: header, one row per environment, and a link. */
function EnvironmentMentionBody({
	orgSlug,
	projectId,
	preview,
}: {
	orgSlug: string;
	projectId: string;
	preview: EnvironmentMentionPreview;
}) {
	const count = preview.environments.length;

	return (
		<div className="flex flex-col">
			<div className="flex flex-col gap-1 border-b border-app-border p-4">
				<div className="flex items-center gap-2">
					<span
						aria-hidden
						className="inline-flex size-6 shrink-0 items-center justify-center border border-app-border-strong bg-app-panel-subtle text-app-text-muted"
					>
						<KeyRoundIcon className="size-3.5" />
					</span>
					<span className="min-w-0 truncate font-mono text-sm font-semibold text-app-text">
						${preview.key}
					</span>
				</div>
				<p className="text-[0.65rem] tracking-widest text-app-text-muted uppercase">
					Environment variable
				</p>
				<p className="text-xs text-app-text-muted">
					{count === 0
						? "No readable environment holds this key."
						: count === 1
							? "In 1 environment"
							: `In ${count} environments`}
				</p>
			</div>

			<div className="flex max-h-80 flex-col divide-y divide-app-border overflow-y-auto">
				{preview.environments.map((row) => (
					<EnvironmentMentionRowView
						key={row.environmentId}
						orgSlug={orgSlug}
						projectId={projectId}
						variableKey={preview.key}
						row={row}
					/>
				))}
				{count === 0 && (
					<p className="p-4 text-xs text-app-text-muted">
						Ask a project admin whether the key still exists.
					</p>
				)}
			</div>

			<div className="border-t border-app-border p-2">
				<Link
					to="/$orgSlug/projects/$projectSlug/environments"
					params={{ orgSlug, projectSlug: preview.projectSlug }}
					className={cn(
						buttonVariants({ variant: "ghost", size: "sm" }),
						"w-full justify-center",
					)}
				>
					Open environments
				</Link>
			</div>
		</div>
	);
}

/** One environment, with its own reveal and copy state. */
function EnvironmentMentionRowView({
	orgSlug,
	projectId,
	variableKey,
	row,
}: {
	orgSlug: string;
	projectId: string;
	variableKey: string;
	row: EnvironmentMentionRow;
}) {
	const reveal = useRevealVariable(orgSlug, projectId, row.environmentId);
	const [revealed, setRevealed] = useState<string | null>(null);
	const [copied, setCopied] = useState(false);

	// A placeholder has no value to show. A restricted row hides the controls
	// entirely for anybody below admin, instead of offering an action that
	// would only produce a 403.
	const canReveal = row.canReveal && row.valueSet;

	async function revealValue(): Promise<string | null> {
		if (revealed !== null) return revealed;

		try {
			const result = await reveal.mutateAsync(row.variableId);
			setRevealed(result.value);

			return result.value;
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Could not reveal the value.",
			);

			return null;
		}
	}

	async function copyValue() {
		const value = await revealValue();

		if (value === null) return;

		try {
			await navigator.clipboard.writeText(value);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1500);
		} catch {
			toast.error("Copy failed. Select the value and copy it manually.");
		}
	}

	return (
		<div className="flex flex-col gap-2 p-3">
			<div className="flex flex-wrap items-center gap-2">
				<span className="min-w-0 truncate text-xs font-semibold text-app-text">
					{row.environmentName}
				</span>

				{row.restricted && (
					<Badge className="bg-warning-bg text-warning">Admin only</Badge>
				)}
				{!row.valueSet && (
					<Badge className="bg-neutral-bg text-neutral">Not set</Badge>
				)}

				<span className="ml-auto text-[0.65rem] text-app-text-muted tabular-nums">
					{formatRelativeTime(row.updatedAt)}
				</span>
			</div>

			{row.note && (
				<p className="line-clamp-2 text-[0.7rem] text-app-text-muted">
					{row.note}
				</p>
			)}

			<div className="flex flex-wrap items-center gap-1.5">
				{canReveal && (
					<Button
						size="xs"
						variant="ghost"
						onPress={() =>
							void (revealed === null ? revealValue() : setRevealed(null))
						}
						aria-label={
							revealed === null
								? `Reveal ${variableKey} in ${row.environmentName}`
								: `Hide ${variableKey} in ${row.environmentName}`
						}
					>
						{revealed === null ? (
							<EyeIcon aria-hidden />
						) : (
							<EyeOffIcon aria-hidden />
						)}
						{revealed === null ? "Reveal" : "Hide"}
					</Button>
				)}

				{canReveal && (
					<Button
						size="xs"
						variant="ghost"
						loading={reveal.isPending}
						onPress={() => void copyValue()}
						aria-label={`Copy ${variableKey} from ${row.environmentName}`}
					>
						{copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
						{copied ? "Copied" : "Copy"}
					</Button>
				)}

				{!row.canReveal && row.restricted && (
					<span className="text-[0.65rem] text-app-text-muted">
						Ask an admin to reveal this value.
					</span>
				)}
			</div>

			{revealed !== null && (
				<code
					aria-live="polite"
					className="block max-h-24 overflow-auto border border-app-border bg-app-panel-subtle p-2 font-mono text-[0.7rem] break-all whitespace-pre-wrap text-app-text"
				>
					{revealed}
				</code>
			)}
		</div>
	);
}
