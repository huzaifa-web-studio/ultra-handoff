"use client";

/**
 * Project level actions shared by the shell and its tabs.
 *
 * Why a context: the New milestone action lives in the project tab bar, but the
 * dialog needs the project members and the organization id that the shell
 * already loaded, and the milestone list needs to open the same dialog from its
 * empty state. A context keeps one dialog instance and one entry point, so the
 * two triggers can never drift.
 *
 * The provider only carries the opener. The dialog itself is mounted by the
 * workspace, because that is the component that owns the cached project detail
 * and the navigation that follows a create.
 *
 * Used by: `project-workspace.tsx` (provider), `project-tabs.tsx` and
 * `milestone-list-panel.tsx` (consumers).
 */

import { createContext, type ReactNode, useContext, useMemo } from "react";

type ProjectActions = {
	/** Open the create milestone dialog for this project. */
	openCreateMilestone: () => void;
};

const ProjectActionsContext = createContext<ProjectActions | null>(null);

export function ProjectActionsProvider({
	openCreateMilestone,
	children,
}: {
	openCreateMilestone: () => void;
	children: ReactNode;
}) {
	const value = useMemo(() => ({ openCreateMilestone }), [openCreateMilestone]);

	return (
		<ProjectActionsContext.Provider value={value}>
			{children}
		</ProjectActionsContext.Provider>
	);
}

/** Read the shared project actions. Throws outside the project shell. */
export function useProjectActions(): ProjectActions {
	const value = useContext(ProjectActionsContext);

	if (!value) {
		throw new Error(
			"useProjectActions must be used inside ProjectActionsProvider.",
		);
	}

	return value;
}
