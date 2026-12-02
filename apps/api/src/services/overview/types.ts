/**
 * Overview wire shapes.
 *
 * Why this file: the workspace dashboard and the project overview share a few
 * ideas (the viewer's local day, capped lists with honest totals) but return
 * different data. Keeping both shapes here means the route, the services and
 * the web feature name the same thing.
 *
 * Used by: `services/overview/`, `routes/overview.ts` and the web feature
 * through Eden Treaty.
 */

import type { MilestoneStatus } from "../../auth/milestone-permissions";
import type { ProjectRole } from "../../auth/project-permissions";
import type { MilestoneCounts, MilestoneSummary } from "../milestone";

/** Capabilities the dashboard header needs to decide which actions to show. */
export type OverviewViewer = {
	organizationRole: string;
	canCreateProject: boolean;
};

/** Milestone totals for one project card. */
export type OverviewProjectMilestones = {
	total: number;
	done: number;
	open: number;
	overdue: number;
	blocked: number;
	cancelled: number;
};

/** One project on the dashboard. Deliberately smaller than a project row. */
export type OverviewProject = {
	id: string;
	name: string;
	slug: string;
	logo: string | null;
	avatarKind: string;
	avatarIcon: string | null;
	avatarEmoji: string | null;
	avatarColor: string | null;
	myRole: ProjectRole;
	memberCount: number;
	pinned: boolean;
	updatedAt: string;
	milestones: OverviewProjectMilestones;
};

/** One open milestone assigned to the viewer. */
export type OverviewAssignment = {
	id: string;
	title: string;
	status: MilestoneStatus;
	/** `YYYY-MM-DD` from the date column, or null when no due date is set. */
	dueDate: string | null;
	projectId: string;
	projectName: string;
	projectSlug: string;
};

/** One scheduled milestone across the visible projects. */
export type OverviewUpcoming = {
	id: string;
	title: string;
	status: MilestoneStatus;
	/** `YYYY-MM-DD`. The query filters undated work out, so this is present. */
	dueDate: string | null;
	projectName: string;
	projectSlug: string;
};

/**
 * A capped list that still reports the real total.
 *
 * The card can say "showing 20 of 43" without a second request, and it never
 * presents a truncated list as complete.
 */
export type OverviewCappedList<T> = {
	items: T[];
	total: number;
	hasMore: boolean;
};

/** Everything the workspace dashboard renders. */
export type WorkspaceOverview = {
	/**
	 * The viewer's local calendar day, as `YYYY-MM-DD`.
	 *
	 * Returned so the client labels "overdue" with the same day the counts were
	 * computed against. Without it, a viewer near midnight could see a count
	 * that disagrees with the row labels.
	 */
	today: string;
	viewer: OverviewViewer;
	counts: {
		projects: { total: number; active: number; archived: number };
		milestones: {
			total: number;
			open: number;
			done: number;
			overdue: number;
			inReview: number;
			blocked: number;
		};
		mine: { open: number; overdue: number; blocked: number };
		changeRequests: { open: number };
	};
	projects: OverviewProject[];
	assignments: OverviewCappedList<OverviewAssignment>;
	/**
	 * The next few milestones due across the visible active projects.
	 *
	 * A capped list with a real total, so the card can say "showing 5 of 7"
	 * instead of presenting a truncated list as complete.
	 */
	upcoming: OverviewCappedList<OverviewUpcoming>;
};

/** One recent comment on a milestone in the open project. */
export type ProjectOverviewComment = {
	id: string;
	/** Plain text mirror, trimmed and capped for a card preview. */
	preview: string;
	createdAt: string;
	/** Null when the author deleted their account. */
	author: { id: string; name: string; image: string | null } | null;
	milestone: { id: string; title: string };
};

/** Everything the project overview tab renders beyond the cached project. */
export type ProjectOverview = {
	/** The viewer's local day, for consistent overdue labels. */
	today: string;
	counts: {
		milestones: MilestoneCounts;
		changeRequests: { open: number };
		mine: { open: number };
	};
	nextMilestones: MilestoneSummary[];
	myMilestones: OverviewCappedList<MilestoneSummary>;
	recentComments: ProjectOverviewComment[];
};
