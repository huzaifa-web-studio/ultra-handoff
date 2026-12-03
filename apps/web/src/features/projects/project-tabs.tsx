/**
 * Project tabs.
 *
 * Why links instead of a tab widget: each section is a real route, so the URL
 * changes, deep links work and the back button behaves correctly. A nav of
 * links is the accessible pattern for URL driven tabs.
 *
 * The right side carries the two project actions: pin (a personal sidebar
 * preference) and New milestone. Both are icon buttons with a tooltip and a
 * real accessible name, so the bar stays compact now that the identity block
 * lives on the Overview tab.
 *
 * The bar is not sticky because the project workspace itself is a fixed height
 * column, so the bar is already outside the scrolling area of each tab.
 *
 * Used by: project-workspace.tsx.
 */

import { Button } from "@org/ui/components/button";
import { Tooltip, TooltipTrigger } from "@org/ui/components/tooltip";
import { Link, useLocation } from "@tanstack/react-router";
import { cn } from "cn";
import {
	KeyRoundIcon,
	LayoutDashboardIcon,
	type LucideIcon,
	MessageSquareIcon,
	MilestoneIcon,
	PinIcon,
	PinOffIcon,
	PlusIcon,
	SettingsIcon,
} from "lucide-react";

import { useProjectActions } from "./project-actions";

type ProjectTab = {
	label: string;
	icon: LucideIcon;
	to:
		| "/$orgSlug/projects/$projectSlug"
		| "/$orgSlug/projects/$projectSlug/messages"
		| "/$orgSlug/projects/$projectSlug/milestones"
		| "/$orgSlug/projects/$projectSlug/environments"
		| "/$orgSlug/projects/$projectSlug/settings";
	path: string;
	exact: boolean;
};

/**
 * The project sections, in display order.
 *
 * `path` is the concrete URL used for the active check, while `to` is the typed
 * route template. Overview is exact so it is not active on a child tab.
 */
function projectTabs(orgSlug: string, projectSlug: string): ProjectTab[] {
	const base = `/${orgSlug}/projects/${projectSlug}`;

	return [
		{
			label: "Overview",
			icon: LayoutDashboardIcon,
			to: "/$orgSlug/projects/$projectSlug",
			path: base,
			exact: true,
		},
		{
			label: "Milestones",
			icon: MilestoneIcon,
			to: "/$orgSlug/projects/$projectSlug/milestones",
			path: `${base}/milestones`,
			exact: false,
		},
		{
			label: "Messages",
			icon: MessageSquareIcon,
			to: "/$orgSlug/projects/$projectSlug/messages",
			path: `${base}/messages`,
			exact: false,
		},
		{
			label: "Environments",
			icon: KeyRoundIcon,
			to: "/$orgSlug/projects/$projectSlug/environments",
			path: `${base}/environments`,
			exact: false,
		},
		{
			label: "Settings",
			icon: SettingsIcon,
			to: "/$orgSlug/projects/$projectSlug/settings",
			path: `${base}/settings`,
			exact: false,
		},
	];
}

export function ProjectTabs({
	orgSlug,
	projectSlug,
	pinned,
	pinDisabled,
	isPinning,
	onTogglePin,
	canCreateMilestone,
	messageUnread,
	showEnvironments,
}: {
	orgSlug: string;
	projectSlug: string;
	/** True when the caller pinned this project in their own sidebar. */
	pinned: boolean;
	/** True while a pin is saving, or when an archived project cannot be pinned. */
	pinDisabled: boolean;
	isPinning: boolean;
	onTogglePin: () => void;
	/** False for a client, an archived project or a missing capability. */
	canCreateMilestone: boolean;
	/** Unread messages in the project room, for the Messages dot. */
	messageUnread: number;
	/** False for a client who cannot read any environment. */
	showEnvironments: boolean;
}) {
	const { pathname } = useLocation();
	const { openCreateMilestone } = useProjectActions();
	const tabs = projectTabs(orgSlug, projectSlug).filter(
		(tab) => tab.label !== "Environments" || showEnvironments,
	);

	// The label describes the action, not the state, so it always matches what
	// pressing the button does.
	const pinLabel = pinned ? "Unpin from sidebar" : "Pin to sidebar";

	return (
		<div className="flex shrink-0 items-stretch gap-2 border-b border-app-border px-8">
			<nav
				aria-label="Project sections"
				className="flex min-w-0 flex-1 gap-1 overflow-x-auto"
			>
				{tabs.map((tab) => {
					const active = tab.exact
						? pathname === tab.path
						: pathname === tab.path || pathname.startsWith(`${tab.path}/`);
					const Icon = tab.icon;

					return (
						<Link
							key={tab.label}
							to={tab.to}
							params={{ orgSlug, projectSlug }}
							/*
							 * The router also writes `aria-current` from its own
							 * active match. Passing the tab's exactness here keeps
							 * the router and the visual check in step, so Overview
							 * is not announced as current on a child tab while
							 * Settings still matches its members subroute.
							 */
							activeOptions={{ exact: tab.exact }}
							aria-current={active ? "page" : undefined}
							className={cn(
								"flex shrink-0 items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors",
								active
									? "border-app-focus text-app-text"
									: "border-transparent text-app-text-muted hover:text-app-text",
							)}
						>
							<Icon className="size-4" aria-hidden />
							{/*
							 * Below `sm` the labels collapse to icons, so the dot has
							 * to stay visible while its meaning moves into a hidden
							 * suffix.
							 */}
							<span className="sr-only sm:not-sr-only">{tab.label}</span>
							{tab.label === "Messages" && messageUnread > 0 && (
								<>
									<span
										className="size-1.5 shrink-0 bg-app-attention"
										aria-hidden
									/>
									<span className="sr-only">, unread messages</span>
								</>
							)}
						</Link>
					);
				})}
			</nav>

			{/* Pinned to the right so the actions never scroll away with the tabs. */}
			<div className="flex shrink-0 items-center gap-1">
				<TooltipTrigger>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={pinLabel}
						isDisabled={pinDisabled || isPinning}
						onPress={onTogglePin}
					>
						{pinned ? (
							<PinOffIcon className="size-4" aria-hidden />
						) : (
							<PinIcon className="size-4" aria-hidden />
						)}
					</Button>
					<Tooltip placement="bottom">{pinLabel}</Tooltip>
				</TooltipTrigger>

				{canCreateMilestone && (
					<TooltipTrigger>
						<Button
							variant="default"
							size="icon-sm"
							aria-label="New milestone"
							onPress={openCreateMilestone}
						>
							<PlusIcon className="size-4" aria-hidden />
						</Button>
						<Tooltip placement="bottom">New milestone</Tooltip>
					</TooltipTrigger>
				)}
			</div>
		</div>
	);
}
