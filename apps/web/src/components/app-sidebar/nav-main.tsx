"use client";

/**
 * Primary navigation rows for the sidebar.
 *
 * Why the icon rail gets a different row for a file with children: in icon mode
 * the group label and the submenu are both hidden by CSS, so the disclosure
 * would toggle something the reader cannot see. The row becomes a plain link to
 * its landing page instead, which is what the icon promises.
 *
 * Collapse state is shared with the other sidebar sections through
 * `useSidebarSections`, so Settings and Projects cannot overwrite each other's
 * saved layout.
 *
 * Used by: components/app-sidebar/app-sidebar.tsx.
 */

import {
	Collapsible,
	CollapsibleContent,
} from "@org/ui/components/collapsible";
import {
	SidebarGroup,
	SidebarGroupLabel,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarMenuSub,
	SidebarMenuSubButton,
	SidebarMenuSubItem,
} from "@org/ui/components/sidebar";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import type * as React from "react";
import { useRailCollapsed } from "./sidebar-section";
import { HIDDEN_IN_ICON_RAIL, useSidebarSections } from "./sidebar-sections";

export function NavMain({
	items,
}: {
	items: {
		title: string;
		url: string;
		icon?: React.ReactNode;
		isActive?: boolean;
		/*
		 * Optional trailing slot for a leaf row, such as the notifications
		 * unread count. It is rendered inside the button so assistive tech
		 * reads the count as part of the row, not as a stray sibling.
		 */
		badge?: React.ReactNode;
		items?: {
			title: string;
			url: string;
		}[];
	}[];
}) {
	const navigate = useNavigate();
	const { pathname } = useLocation();
	const { sections, setSection } = useSidebarSections();
	const railCollapsed = useRailCollapsed();

	/** True when the current page is this row or a page nested under it. */
	function isItemActive(url: string): boolean {
		return pathname === url || pathname.startsWith(`${url}/`);
	}

	return (
		<SidebarGroup>
			<SidebarGroupLabel>Platform</SidebarGroupLabel>
			<SidebarMenu>
				{items.map((item) => {
					const active = isItemActive(item.url);
					const hasChildren = Boolean(item.items?.length);

					if (hasChildren && railCollapsed) {
						return (
							<SidebarMenuItem key={item.title}>
								<SidebarMenuButton
									href={item.url}
									isActive={active}
									aria-current={pathname === item.url ? "page" : undefined}
									aria-label={item.title}
									tooltip={item.title}
									onClick={(event: React.MouseEvent) => {
										event.preventDefault();
										navigate({ to: item.url });
									}}
								>
									{item.icon}
								</SidebarMenuButton>
							</SidebarMenuItem>
						);
					}

					if (hasChildren) {
						return (
							<Collapsible
								key={item.title}
								isExpanded={sections[item.title] ?? item.isActive ?? false}
								onExpandedChange={(open) => setSection(item.title, open)}
								className="group/collapsible"
								render={(props) => <SidebarMenuItem {...props} />}
							>
								<SidebarMenuButton
									slot="trigger"
									tooltip={item.title}
									isActive={active}
								>
									{item.icon}
									<span>{item.title}</span>
									<ChevronRightIcon
										aria-hidden
										className="ml-auto transition-transform duration-200 group-data-expanded/collapsible:rotate-90"
									/>
								</SidebarMenuButton>
								<CollapsibleContent>
									<SidebarMenuSub>
										{item.items?.map((subItem) => (
											<SidebarMenuSubItem key={subItem.title}>
												<SidebarMenuSubButton
													href={subItem.url}
													isActive={pathname === subItem.url}
													aria-current={
														pathname === subItem.url ? "page" : undefined
													}
													onClick={(e: React.MouseEvent) => {
														e.preventDefault();
														navigate({ to: subItem.url });
													}}
												>
													<span>{subItem.title}</span>
												</SidebarMenuSubButton>
											</SidebarMenuSubItem>
										))}
									</SidebarMenuSub>
								</CollapsibleContent>
							</Collapsible>
						);
					}

					return (
						<SidebarMenuItem key={item.title}>
							<SidebarMenuButton
								href={item.url}
								isActive={pathname === item.url}
								// Announce the current page, matching NavProjects.
								aria-current={pathname === item.url ? "page" : undefined}
								// Icon mode hides the text, so the row names itself.
								// Expanded rows keep their content name, which also
								// carries the unread count from the badge.
								aria-label={railCollapsed ? item.title : undefined}
								onClick={(e: React.MouseEvent) => {
									e.preventDefault();
									navigate({ to: item.url });
								}}
								tooltip={item.title}
							>
								{item.icon}
								<span className={HIDDEN_IN_ICON_RAIL}>{item.title}</span>
								{item.badge}
							</SidebarMenuButton>
						</SidebarMenuItem>
					);
				})}
			</SidebarMenu>
		</SidebarGroup>
	);
}
