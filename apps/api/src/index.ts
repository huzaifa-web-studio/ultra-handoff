// Must stay first: validates the production environment before any module that
// reads it (auth, database, Redis) is evaluated.
import "./lib/validate-boot";

import { cors } from "@elysiajs/cors";
import { Elysia } from "elysia";

import { betterAuth } from "./auth/plugin";
import { isDevelopment, realtimeEnv, serverEnv } from "./lib/env";
import { securityHeaders } from "./middleware/security-headers";
import { tenantPlugin } from "./middleware/tenant";
import { queues } from "./queues";
import { startRealtime } from "./realtime";
import { realtimeRoutes } from "./realtime/gateway";
import { accountRoutes } from "./routes/account";
import { changeRequestRoutes } from "./routes/change-requests";
import { channelRoutes } from "./routes/channels";
import { commentReactionRoutes } from "./routes/comment-reactions";
import { commentRoutes } from "./routes/comments";
import { conversationMentionRoutes } from "./routes/conversation-mentions";
import { conversationRoutes } from "./routes/conversations";
import { environmentRoutes } from "./routes/environments";
import { fileRoutes } from "./routes/files";
import { gifRoutes } from "./routes/gifs";
import { healthRoutes } from "./routes/health";
import { publicInvitationRoutes } from "./routes/invitations";
import { linkPreviewRoutes } from "./routes/link-previews";
import { memberRoutes } from "./routes/members";
import { mentionRoutes } from "./routes/mentions";
import { messageReactionRoutes } from "./routes/message-reactions";
import { milestoneRoutes } from "./routes/milestones";
import { notificationRoutes } from "./routes/notifications";
import { organizationRoutes } from "./routes/organization";
import { overviewRoutes } from "./routes/overview";
import { peopleRoutes } from "./routes/people";
import { presenceRoutes } from "./routes/presence";
import { projectRoutes } from "./routes/projects";
import { pushRoutes } from "./routes/push";
import { uploadRoutes } from "./routes/uploads";
import { startWorkers } from "./workers";

const { port, host: hostname, webUrl } = serverEnv;

// Bull Board is a development-only dashboard for BullMQ queues.
// It is never mounted in production, so the routes stay inaccessible there.
async function buildApp() {
	const app = new Elysia({
		// Bun rejects an oversized WebSocket frame before Elysia's message parser
		// allocates for it, so the inbound frame limit is enforced at the protocol
		// edge, not only in the handler.
		websocket: { maxPayloadLength: realtimeEnv.maxFrameBytes },
	})
		.use(
			cors({
				origin: webUrl,
				// PATCH is used by the members page to change one role.
				methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
				credentials: true,
				allowedHeaders: ["Content-Type", "Authorization"],
			}),
		)
		// Referrer, framing and CSP on every response. Global so it also covers
		// the auth handler and the routes mounted below.
		.use(securityHeaders)
		.use(betterAuth)
		// Exposes the `tenant` macro. Routes opt in with `{ tenant: true }`
		// and must live under an `:orgSlug` path.
		.use(tenantPlugin)
		// Account level routes. Uploads are user scoped, not tenant scoped.
		.use(uploadRoutes)
		.use(fileRoutes)
		.use(accountRoutes)
		.use(pushRoutes)
		.use(organizationRoutes)
		// Workspace member and invitation management (tenant scoped).
		.use(memberRoutes)
		// One member's profile, read by hover cards and the profile page.
		.use(peopleRoutes)
		// Workspace presence: one snapshot of who is online and when the rest
		// were last seen (tenant scoped).
		.use(presenceRoutes)
		// Project list, lifecycle and project membership (tenant scoped).
		.use(projectRoutes)
		// Milestones inside a project (tenant scoped).
		.use(milestoneRoutes)
		// Project environments: encrypted variables, import, export and audit.
		.use(environmentRoutes)
		// Dashboard and project overview composition reads (tenant scoped).
		.use(overviewRoutes)
		// Discussion threads on a milestone (tenant scoped).
		.use(commentRoutes)
		.use(commentReactionRoutes)
		// Direct conversations and their messages (tenant scoped).
		.use(conversationRoutes)
		.use(conversationMentionRoutes)
		.use(messageReactionRoutes)
		.use(gifRoutes)
		.use(channelRoutes)
		// Client change requests on a milestone (tenant scoped).
		.use(changeRequestRoutes)
		// Live comment, milestone and presence stream for the project workspace.
		.use(realtimeRoutes)
		// Personal bell, unread badge and read actions (tenant scoped).
		.use(notificationRoutes)
		// Mention suggestions for the comment editor (tenant scoped).
		.use(mentionRoutes)
		// Cached link previews for the milestone editor (tenant scoped).
		.use(linkPreviewRoutes)
		// Invitation preview and magic link request for the public accept page.
		.use(publicInvitationRoutes)
		// Liveness and readiness. `/ready` exercises the session fast path.
		.use(healthRoutes)
		// Neutral root payload. The old "Hello Huzaifa" string was a leftover
		// development marker and also showed on magic-link callbacks.
		.get("/", () => ({ name: "Handoff API" }));

	if (isDevelopment) {
		const { openapi } = await import("@elysiajs/openapi");
		app.use(openapi());

		const { createBullBoard } = await import("@bull-board/api");
		const { BullMQAdapter } = await import("@bull-board/api/bullMQAdapter");
		const { ElysiaAdapter } = await import("@bull-board/elysia");

		const serverAdapter = new ElysiaAdapter({
			prefix: "/bull-board",
			basePath: "/bull-board",
		});

		createBullBoard({
			queues: queues.map((queue) => new BullMQAdapter(queue)),
			serverAdapter,
		});

		app.use(await serverAdapter.registerPlugin());
	}

	return app;
}

// Top-level await is not supported by `bun build --compile`, so the async
// bootstrap runs through a promise chain instead. The exported type is derived
// from the builder, keeping Eden Treaty types intact.
export type App = Awaited<ReturnType<typeof buildApp>>;

/**
 * Realtime event payloads for the web app.
 *
 * Type only, same reason as above. The browser recomputes the viewer
 * capabilities that `RealtimeComment` deliberately leaves out.
 */
export type {
	ChangeRequestRealtimePayload,
	CommentReactionPayload,
	CommentReadPayload,
	CommentRealtimePayload,
	ConversationActivity,
	ConversationMemberChangedPayload,
	ConversationMessageRealtimePayload,
	ConversationReactionPayload,
	ConversationReadPayload,
	ConversationTypingPayload,
	ConversationUpdatedPayload,
	MilestoneChangedField,
	MilestoneCreatedPayload,
	MilestoneDeletedPayload,
	MilestoneTypingPayload,
	MilestoneUpdatedPayload,
	NotificationCreatedPayload,
	NotificationReadPayload,
	PresenceChangedPayload,
	RealtimeChangeRequest,
	RealtimeComment,
	RealtimeConversationMessage,
} from "./realtime/events";
/**
 * Realtime wire types for the web app.
 *
 * Exported as types only, so the browser bundle never pulls in the server
 * module (which imports node:crypto). The web client validates frames against
 * the same version constant through this contract.
 */
export type {
	RealtimeEnvelope,
	RealtimeEventType,
} from "./realtime/protocol";

void buildApp()
	.then((app) => {
		// Workers share the process so deployment stays a single container.
		// The returned function closes every queue and connection cleanly.
		const stopWorkers = startWorkers();

		app.listen({ port, hostname });

		// Realtime attaches after listen because it needs the running Bun
		// server for topic fan-out. A missing server is a boot error, not a
		// reason to run the API with a silently dead stream.
		const server = app.server;

		if (!server) throw new Error("Realtime requires a listening server");

		const stopRealtime = startRealtime(server);

		const shutdown = async () => {
			// Stop accepting requests first. Better Auth now reads sessions from
			// Redis, so closing the connections before in-flight requests finish
			// would turn a graceful deploy into visible auth errors.
			await app.stop();
			// Close the stream subscriber before the shared Redis client it
			// borrows its connection options from.
			stopRealtime();
			// A failing Redis connection must not stop the HTTP server from
			// closing cleanly during a deploy.
			await stopWorkers().catch(() => undefined);
			process.exit(0);
		};

		process.once("SIGTERM", shutdown);
		process.once("SIGINT", shutdown);

		// A development comfort only. Rule 11 forbids unguarded console logging
		// in production code, and a deployment relies on the healthcheck.
		if (isDevelopment) {
			console.log(
				`🦊 Elysia is running at ${app.server?.hostname}:${app.server?.port}`,
			);
		}
	})
	.catch((error) => {
		console.error("Failed to start API", error);
		process.exit(1);
	});
