import {
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarHeader,
	SidebarRail,
} from "@org/ui/components/sidebar";

import { BellIcon, LayoutDashboardIcon, Settings2Icon } from "lucide-react";
import type * as React from "react";
import { authClient } from "#/features/auth/client";
import { NotificationNavBadge } from "#/features/notifications/notification-nav-badge";
import { canManageMembers } from "#/features/organization/permissions";
import { NavMain } from "./nav-main";
import { NavMessages } from "./nav-messages";
import { NavProjects } from "./nav-projects";
import { NavUser } from "./nav-user";
import { OrganizationSwitcher } from "./organization-switcher";

export function AppSidebar({
	user,
	onSignOut,
	...props
}: React.ComponentProps<typeof Sidebar> & {
	user?: {
		name: string;
		email: string;
		avatar?: string;
	};
	onSignOut?: () => void | Promise<void>;
}) {
	const { data: activeOrg } = authClient.useActiveOrganization();
	const { data: activeMember } = authClient.useActiveMember();
	const orgSlug = activeOrg?.slug ?? "";
	// Invitations are manager only. Hiding the link is cosmetic; the API still
	// returns 403 for a member who types the URL.
	const showInvitations = canManageMembers(activeMember?.role);
	return (
		<Sidebar collapsible="icon" {...props}>
			<SidebarHeader>
				<OrganizationSwitcher />
			</SidebarHeader>
			<SidebarContent>
				{/*
				 * Without an active organization the dashboard and settings
				 * links would point at `/` and `/settings`, which do not exist.
				 * Account settings still needs the shell, so the nav is simply
				 * empty until an organization is selected.
				 */}
				{activeOrg && (
					<>
						<NavMain
							items={[
								{
									title: "Dashboard",
									url: `/${orgSlug}`,
									icon: <LayoutDashboardIcon />,
								},
								{
									/*
									 * Notifications sit beside the dashboard because
									 * they are a daily surface: the bell in the header
									 * is the glance, this row is the full page. The
									 * badge reuses the bell's query, so it costs no
									 * extra request.
									 */
									title: "Notifications",
									url: `/${orgSlug}/notifications`,
									icon: <BellIcon />,
									badge: <NotificationNavBadge orgSlug={orgSlug} />,
								},
								{
									title: "Settings",
									url: `/${orgSlug}/settings`,
									icon: <Settings2Icon />,
									items: [
										{ title: "General", url: `/${orgSlug}/settings` },
										{
											title: "Members",
											url: `/${orgSlug}/settings/members`,
										},
										...(showInvitations
											? [
													{
														title: "Invitations",
														url: `/${orgSlug}/settings/invitations`,
													},
												]
											: []),
									],
								},
							]}
						/>
						{/*
						 * Projects get their own section instead of one link in
						 * the platform list. The full projects page stays one
						 * click away through the "All projects" row, so the
						 * list of opened projects can grow without hiding the
						 * way to everything else.
						 */}
						<NavProjects orgSlug={orgSlug} />
						{/*
						 * Recent conversations live in their own section. The
						 * full list and the person picker are one click away on
						 * the Messages page, so the rail stays short.
						 */}
						<NavMessages orgSlug={orgSlug} />
					</>
				)}
			</SidebarContent>
			<SidebarFooter>
				<NavUser
					user={
						user ?? {
							name: "shadcn",
							email: "m@example.com",
						}
					}
					onSignOut={onSignOut}
				/>
			</SidebarFooter>
			<SidebarRail />
		</Sidebar>
	);
}
