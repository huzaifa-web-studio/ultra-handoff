/**
 * Dashboard page header.
 *
 * Why a component: the greeting, the workspace line and the primary action are
 * the only parts of the dashboard that render from the session instead of the
 * overview query. Keeping them separate means the header appears immediately
 * while the cards load.
 *
 * Used by: `dashboard-page.tsx`.
 */

import { Button } from "@org/ui/components/button";
import { PlusIcon } from "lucide-react";

import { formatLongDate } from "#/lib/date";

/** Time of day greeting, from the reader's local clock. */
function greetingFor(now: Date): string {
	const hour = now.getHours();

	if (hour < 12) return "Good morning";
	if (hour < 18) return "Good afternoon";

	return "Good evening";
}

/**
 * First name, or null when the stored name is missing or is an email.
 *
 * Why: a greeting that reads "Good morning, huzaifa@" is worse than no name, and
 * the session name can be the email for an account that never set one.
 */
function firstNameFor(name: string | null | undefined): string | null {
	if (!name) return null;

	const trimmed = name.trim();

	if (trimmed.length === 0 || trimmed.includes("@")) return null;

	return trimmed.split(/\s+/)[0] ?? null;
}

export function DashboardHeader({
	organizationName,
	viewerName,
	canCreateProject,
	onCreateProject,
}: {
	organizationName: string | null;
	viewerName: string | null | undefined;
	canCreateProject: boolean;
	onCreateProject: () => void;
}) {
	const now = new Date();
	const firstName = firstNameFor(viewerName);

	return (
		<header className="flex flex-wrap items-end justify-between gap-4">
			<div className="flex min-w-0 flex-col gap-1">
				<p className="text-xs font-semibold tracking-widest text-app-text-muted uppercase">
					Workspace overview
				</p>
				<h1 className="text-2xl font-bold text-app-text">
					{greetingFor(now)}
					{firstName ? `, ${firstName}` : ""}
				</h1>
				<p className="text-sm text-app-text-muted">
					{organizationName && (
						<>
							{organizationName}
							<span aria-hidden> · </span>
						</>
					)}
					{formatLongDate(now)}
				</p>
			</div>

			{canCreateProject && (
				<Button onPress={onCreateProject}>
					<PlusIcon aria-hidden />
					New project
				</Button>
			)}
		</header>
	);
}
