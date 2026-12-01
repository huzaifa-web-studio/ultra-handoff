"use client";

/**
 * A collapsible section in the primary sidebar.
 *
 * Why one component: Projects, Channels, Archived and Direct messages all need
 * the same header behaviour, the same persistence and the same "hide in the
 * icon rail" rule. Repeating that per section is how the rail drifts.
 *
 * The header is a native button rather than the label text itself, because a
 * section toggle has to be reachable and announced. `aria-expanded` and
 * `aria-controls` are wired to the content panel, and the chevron rotates with
 * the same state a screen reader hears.
 *
 * The content stays mounted and is hidden with the `hidden` attribute instead
 * of unmounting. That keeps the `aria-controls` target present and preserves
 * avatar image state, while the projected rows still stop rendering their
 * layout. A collapsed section therefore costs almost nothing.
 *
 * Used by: nav-projects.tsx and nav-messages.tsx.
 */

import {
	SidebarGroup,
	SidebarGroupContent,
	SidebarGroupLabel,
	useSidebar,
} from "@org/ui/components/sidebar";
import { cn } from "cn";
import { ChevronRightIcon } from "lucide-react";
import { type ReactNode, useId } from "react";

import { useSidebarSections } from "./sidebar-sections";

/**
 * True when the rail is showing icons only on a real desktop rail.
 *
 * The mobile sidebar is a full width sheet and never carries
 * `data-collapsible`, so the CSS variants cannot answer this. It also reuses
 * the desktop `open` state, which may still say "collapsed" while the sheet is
 * open, hence the `isMobile` guard.
 */
export function useRailCollapsed(): boolean {
	const { state, isMobile } = useSidebar();

	return state === "collapsed" && !isMobile;
}

type SidebarSectionProps = {
	/** Storage key. Stable, lowercase, never shown to a user. */
	id: string;
	/** Header text, also the button's accessible name. */
	title: string;
	/** Open state for a first time reader. Defaults to open. */
	defaultExpanded?: boolean;
	/** Optional leading glyph, such as the archive icon. */
	icon?: ReactNode;
	/** Optional trailing slot, such as an unread count. */
	badge?: ReactNode;
	/** Optional group action, such as create or compose. */
	action?: ReactNode;
	/**
	 * Rows that stay visible when the section is collapsed.
	 *
	 * Projects uses this for "All projects", which is the shortcut to the full
	 * page and must not disappear with the list beneath it.
	 */
	persistent?: ReactNode;
	/** True when the current route lives inside this section. */
	active?: boolean;
	/** Section rows. */
	children: ReactNode;
	className?: string;
};

export function SidebarSection({
	id,
	title,
	defaultExpanded = true,
	icon,
	badge,
	action,
	persistent,
	active = false,
	children,
	className,
}: SidebarSectionProps) {
	const { sections, setSection } = useSidebarSections();
	const railCollapsed = useRailCollapsed();
	const contentId = useId();

	/*
	 * The icon rail hides the header, so a collapsed section could never be
	 * reopened from there. Sections are therefore always rendered while the rail
	 * is icon only, and the saved collapse state applies again as soon as the
	 * rail is expanded.
	 */
	const open = railCollapsed || (sections[id] ?? defaultExpanded);

	/*
	 * A collapsed section hides the row that would normally carry the active
	 * highlight. Tinting the header keeps the reader oriented without expanding
	 * a section they deliberately closed.
	 */
	const showActive = active && !open;

	return (
		<SidebarGroup className={className}>
			<SidebarGroupLabel className="p-0">
				<button
					type="button"
					aria-expanded={open}
					aria-controls={contentId}
					onClick={() => {
						if (railCollapsed) return;
						setSection(id, !open);
					}}
					className={cn(
						"flex h-full w-full cursor-pointer items-center gap-1.5 px-3 text-left text-sidebar-foreground/70 transition-colors hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:outline-hidden",
						/*
						 * The group action is absolutely positioned at the right
						 * edge. Reserve its width so the badge can never sit under
						 * the plus button.
						 */
						action && "pr-10",
						showActive && "text-sidebar-primary",
					)}
				>
					<ChevronRightIcon
						aria-hidden
						className={cn(
							"size-3.5 shrink-0 transition-transform duration-200",
							open && "rotate-90",
						)}
					/>
					{icon}
					<span className="truncate">{title}</span>
					{/*
					 * The space is for the accessible name. Without it the badge
					 * text joins the title as "Channels1 unread". A whitespace
					 * only node is not rendered as a flex item, so the visual
					 * layout is unchanged.
					 */}
					{badge ? <> {badge}</> : null}
				</button>
			</SidebarGroupLabel>

			{action}
			{persistent}

			<SidebarGroupContent id={contentId} hidden={!open}>
				{children}
			</SidebarGroupContent>
		</SidebarGroup>
	);
}
