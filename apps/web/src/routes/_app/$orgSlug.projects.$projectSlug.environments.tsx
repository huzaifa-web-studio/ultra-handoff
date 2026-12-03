/**
 * Project environments route.
 *
 * Why this file is thin: the router only resolves the two path params. The rail,
 * the variable table and every dialog live in the environments feature.
 *
 * Used by: the app router at `/$orgSlug/projects/$projectSlug/environments`.
 */

import { createFileRoute } from "@tanstack/react-router";

import { ProjectEnvironmentsPage } from "#/features/environments/environment-page";

export const Route = createFileRoute(
	"/_app/$orgSlug/projects/$projectSlug/environments",
)({
	component: ProjectEnvironmentsRoute,
	staticData: { breadcrumb: "Environments" },
});

function ProjectEnvironmentsRoute() {
	const { orgSlug, projectSlug } = Route.useParams();

	return (
		<ProjectEnvironmentsPage orgSlug={orgSlug} projectSlug={projectSlug} />
	);
}
