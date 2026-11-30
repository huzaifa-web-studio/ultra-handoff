/**
 * Organization dashboard route.
 *
 * Why a separate index route: `$orgSlug.tsx` is the layout that renders the
 * organization's child routes. The dashboard itself lives at the index so the
 * layout can own the `<Outlet />` without also rendering dashboard content on
 * nested pages.
 *
 * The page itself lives in `features/overview/`, so this file only resolves the
 * workspace slug.
 *
 * Used by: the `_app` layout at `/$orgSlug`.
 */

import { createFileRoute } from "@tanstack/react-router";

import { DashboardPage } from "#/features/overview/dashboard-page";

export const Route = createFileRoute("/_app/$orgSlug/")({
	component: DashboardRoute,
});

function DashboardRoute() {
	const { orgSlug } = Route.useParams();

	return <DashboardPage orgSlug={orgSlug} />;
}
