/**
 * Project milestones route.
 *
 * Why this file stays thin: it owns the URL contract (`?milestone=` and
 * `?milestoneTab=`) and the small memory that lets the reader resume. All
 * rendering behaviour lives in features/milestones/milestone-page.tsx.
 *
 * The selected milestone is a search parameter rather than a path segment so
 * the list stays mounted while the detail changes. That keeps filter state,
 * scroll position and the mobile sheet's back button behaviour intact.
 *
 * The memory is per project and per milestone: leaving the tab and coming back
 * reopens the milestone the reader was on, on the tab they left it on. Closing
 * the detail clears the reopen marker but keeps each milestone's last tab.
 *
 * Used by: the project workspace layout.
 */

import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import {
	MilestonePage,
	type MilestoneSelectionHandler,
} from "#/features/milestones/milestone-page";
import {
	forgetOpenMilestone,
	milestoneTabFor,
	resolveSelectedTab,
} from "#/features/milestones/selection-memory";
import {
	type MilestoneTabKey,
	type MilestoneTabSearch,
	parseMilestoneTabSearch,
	toMilestoneTabSearchValue,
} from "#/features/milestones/tabs";
import { useMilestoneSelectionMemory } from "#/features/milestones/use-selection-memory";
import { useMediaQuery } from "#/hooks/use-media-query";

/** The tab values the URL contract accepts. Anything else is dropped. */
type MilestoneSearch = {
	milestone?: string;
	/**
	 * The detail tab. It is always written when a tab is chosen, including
	 * Overview, so an explicit Overview click wins over the milestone's
	 * remembered tab. A focused tab uses the `scope:` or `comment:` id prefix,
	 * and the shared parser is the allowlist.
	 */
	milestoneTab?: MilestoneTabSearch;
};

export const Route = createFileRoute(
	"/_app/$orgSlug/projects/$projectSlug/milestones",
)({
	// Validate instead of trusting the URL: a hand edited or stale link can
	// carry anything, and the detail fetch should only receive a plausible id.
	validateSearch: (search: Record<string, unknown>): MilestoneSearch => {
		return {
			milestone:
				typeof search.milestone === "string" && search.milestone.length > 0
					? search.milestone
					: undefined,
			milestoneTab: parseMilestoneTabSearch(search.milestoneTab) ?? undefined,
		};
	},
	component: MilestonesRoute,
	staticData: { breadcrumb: "Milestones" },
});

function MilestonesRoute() {
	const { orgSlug, projectSlug } = Route.useParams();
	const { milestone, milestoneTab } = Route.useSearch();
	const navigate = useNavigate();
	const isDesktop = useMediaQuery("(min-width: 1024px)");

	/**
	 * Resolve the tab the detail should open on.
	 *
	 * An explicit `milestoneTab` wins, because it is the live URL contract used
	 * by notification links. When a link carries only `?milestone=<id>`, the
	 * milestone's remembered tab is used instead of defaulting to Overview. That
	 * keeps a plain milestone link consistent with a row click, and it stops such
	 * a link from overwriting the remembered tab with Overview.
	 */
	const selectedTab = useMemo<MilestoneTabKey>(
		() =>
			resolveSelectedTab(
				orgSlug,
				projectSlug,
				milestone ?? null,
				milestoneTab ?? null,
			),
		[milestoneTab, milestone, orgSlug, projectSlug],
	);

	/**
	 * Write the selection into the URL.
	 *
	 * `replace` is used on a wide screen where selecting a row is browsing, not
	 * navigating, so the back button is not flooded with one entry per row. On a
	 * narrow screen the selection opens a sheet, so it pushes and the back
	 * button closes it.
	 *
	 * The tab is taken from the target milestone's own memory, so switching
	 * milestones does not carry the previous milestone's Comments or Scope tab
	 * across. Closing clears both values and the reopen marker.
	 */
	const setMilestone = useCallback<MilestoneSelectionHandler>(
		(id, options) => {
			/*
			 * Closing is an explicit action, so the reopen marker is cleared
			 * here rather than inside the search updater, which must stay pure.
			 */
			if (id === null) forgetOpenMilestone(orgSlug, projectSlug);

			const tab = id
				? (milestoneTabFor(orgSlug, projectSlug, id) ?? "overview")
				: null;

			void navigate({
				to: "/$orgSlug/projects/$projectSlug/milestones",
				params: { orgSlug, projectSlug },
				search: (previous) => ({
					...previous,
					milestone: id ?? undefined,
					milestoneTab: tab
						? (toMilestoneTabSearchValue(tab) ?? undefined)
						: undefined,
				}),
				replace: options?.replace ?? false,
			});
		},
		[navigate, orgSlug, projectSlug],
	);

	/**
	 * Write the active detail tab into the URL.
	 *
	 * `replace` is deliberate: changing tabs is not navigation, so the back
	 * button should still close the detail or leave the page. Keeping the tab in
	 * the URL means it survives a refresh and a deep link, and the memory effect
	 * below stores it for the next visit.
	 */
	const setMilestoneTab = useCallback(
		(tab: MilestoneTabKey) => {
			void navigate({
				to: "/$orgSlug/projects/$projectSlug/milestones",
				params: { orgSlug, projectSlug },
				search: (previous) => ({
					...previous,
					milestoneTab: toMilestoneTabSearchValue(tab) ?? undefined,
				}),
				replace: true,
			});
		},
		[navigate, orgSlug, projectSlug],
	);

	/**
	 * Reopen the remembered milestone on its remembered tab.
	 *
	 * Why one navigation: writing the milestone and the tab separately would
	 * render the detail twice, once on the wrong tab.
	 */
	const restoreSelection = useCallback(
		(selection: { milestoneId: string; tab: MilestoneTabKey }) => {
			void navigate({
				to: "/$orgSlug/projects/$projectSlug/milestones",
				params: { orgSlug, projectSlug },
				search: {
					milestone: selection.milestoneId,
					milestoneTab: toMilestoneTabSearchValue(selection.tab) ?? undefined,
				},
				replace: true,
			});
		},
		[navigate, orgSlug, projectSlug],
	);

	useMilestoneSelectionMemory({
		orgSlug,
		projectSlug,
		selectedId: milestone ?? null,
		selectedTab,
		isDesktop,
		onRestore: restoreSelection,
	});

	return (
		<MilestonePage
			key={`${orgSlug}/${projectSlug}`}
			orgSlug={orgSlug}
			projectSlug={projectSlug}
			selectedId={milestone ?? null}
			selectedTab={selectedTab}
			onSelect={setMilestone}
			onTabChange={setMilestoneTab}
		/>
	);
}
