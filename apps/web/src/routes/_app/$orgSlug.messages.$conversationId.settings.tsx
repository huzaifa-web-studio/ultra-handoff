/**
 * Channel settings route.
 *
 * Why this is a page: settings outgrew the dialog. A real URL means the page
 * can be reloaded, linked and kept open beside a message without trapping the
 * reader in a modal.
 *
 * Used by: the app router at `/$orgSlug/messages/$conversationId/settings`.
 */

import { createFileRoute } from "@tanstack/react-router";

import { ChannelSettingsPage } from "#/features/messages/channel-settings-page";

export const Route = createFileRoute(
	"/_app/$orgSlug/messages/$conversationId/settings",
)({
	component: ChannelSettingsRoute,
	staticData: { breadcrumb: "Settings" },
});

function ChannelSettingsRoute() {
	const { orgSlug, conversationId } = Route.useParams();

	return (
		<ChannelSettingsPage orgSlug={orgSlug} conversationId={conversationId} />
	);
}
