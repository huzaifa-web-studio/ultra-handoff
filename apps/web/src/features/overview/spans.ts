/**
 * Bento spans shared by a page and its loading skeleton.
 *
 * Why a module: the skeleton has to occupy exactly the same grid area as the
 * card it replaces, or the page jumps when the data arrives. Keeping the span
 * strings here means the page and the skeleton cannot disagree.
 *
 * Every span starts at `md` and again at `xl`. A two row card sits beside two
 * one row cards, so all three end on the same line.
 *
 * Used by: `dashboard-page.tsx`, `dashboard-skeleton.tsx`,
 * `project-overview.tsx` and the project overview skeleton.
 */

/** Dashboard: My work and Projects are the two tall cards. */
export const DASHBOARD_SPAN = {
	myWork: "md:col-span-2 md:row-span-2 xl:col-span-8 xl:row-span-2",
	attention: "md:col-span-1 md:row-span-1 xl:col-span-4 xl:row-span-1",
	activity: "md:col-span-1 md:row-span-1 xl:col-span-4 xl:row-span-1",
	projects: "md:col-span-2 md:row-span-2 xl:col-span-8 xl:row-span-2",
	upcoming: "md:col-span-1 md:row-span-1 xl:col-span-4 xl:row-span-1",
	messages: "md:col-span-1 md:row-span-1 xl:col-span-4 xl:row-span-1",
} as const;

/**
 * Project overview: content-sized cards, two per row at xl.
 *
 * The project overview no longer uses the dashboard's fixed two row spans. Its
 * data cards are often empty, and a fixed two row span turned "Next up" into a
 * large empty panel. Each card now takes one grid cell, the row height comes
 * from its content, and every card in the row stretches to that line so the row
 * ends together.
 */
export const PROJECT_OVERVIEW_SPAN = {
	next: "md:col-span-2 xl:col-span-8",
	progress: "md:col-span-1 xl:col-span-4",
	myWork: "md:col-span-1 xl:col-span-4",
	comments: "md:col-span-2 xl:col-span-8",
	team: "md:col-span-1 xl:col-span-6",
	details: "md:col-span-1 xl:col-span-6",
	/** Full width below the two column facts row. */
	links: "md:col-span-2 xl:col-span-12",
	/** Error state keeps the two surviving cards balanced. */
	errorHalf: "md:col-span-2 xl:col-span-6",
} as const;
