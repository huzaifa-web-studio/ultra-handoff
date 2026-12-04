"use client";

/**
 * The mention chip shown inside a comment or message.
 *
 * Why one component for editing and reading: the stored node is the same, and
 * the only difference is whether the chip is clickable. Rendering a read only
 * comment through `PlateStatic` still reaches this component, so a mention looks
 * identical in the composer, an edited comment and the client's view.
 *
 * A stored mention already carries its display name, the project slug and the
 * avatar or logo. That is enough to render without a lookup, so a comment never
 * waits on a request just to show a name.
 *
 * Access: a project or milestone chip can be read by somebody who cannot open
 * the project. A plain click therefore checks access first and shows a short
 * "you do not have access" toast instead of navigating to an error page.
 *
 * A posted project or milestone chip also opens a preview card. The composer
 * keeps plain chips, because a card there would compete with the mention
 * picker, exactly like a person mention.
 *
 * Used by: comment-kit.tsx.
 */

import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { cn } from "cn";
import {
	PlateElement,
	type PlateElementProps,
	useSelected,
} from "platejs/react";
import { type MouseEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { MemberProfileTrigger } from "#/components/member-hover-card";
import { useEditorStatic } from "#/components/rich-text/editor-view-context";
import {
	fetchProjectAccess,
	fetchProjectBySlug,
} from "#/features/projects/api";
import { ApiRequestError } from "#/lib/api";
import {
	projectAccessCacheKey,
	projectBySlugCacheKey,
} from "#/lib/project-cache";
import { EnvironmentMentionHover } from "./environment-mention-hover-card";
import { MentionAvatar } from "./mention-avatar";
import { useMentionContext } from "./mention-context";
import {
	isSafeId,
	isSafeSlug,
	type MentionNode,
	mentionPrefix,
	parseMentionKey,
} from "./mention-key";
import { MilestoneMentionHover } from "./milestone-mention-hover-card";
import { ProjectMentionHover } from "./project-mention-hover-card";

/** The shared chip presentation. */
const chipClass =
	"mx-0.5 inline-flex max-w-full items-center gap-1 border border-app-border-strong bg-app-panel-subtle px-1 py-0 align-baseline text-[0.8125rem] font-medium text-app-text transition-colors hover:border-app-focus hover:bg-app-panel";

export function MentionElement(props: PlateElementProps) {
	const mention = props.element as unknown as MentionNode;
	const target = parseMentionKey(mention.key);
	const staticRender = useEditorStatic();
	const context = useMentionContext();
	const selected = useSelected();
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const [checking, setChecking] = useState(false);
	const checkingRef = useRef(false);

	// A malformed node should never reach the renderer, but a plain span is a
	// safer fallback than crashing a whole discussion.
	if (!target) {
		return <PlateElement {...props} as="span" />;
	}

	const value = typeof mention.value === "string" ? mention.value : "";
	const slug = isSafeSlug(mention.slug) ? mention.slug : null;
	const projectId = isSafeId(mention.projectId) ? mention.projectId : null;
	const image = typeof mention.image === "string" ? mention.image : undefined;
	const avatarIcon =
		typeof mention.avatarIcon === "string" ? mention.avatarIcon : undefined;
	const avatarEmoji =
		typeof mention.avatarEmoji === "string" ? mention.avatarEmoji : undefined;
	const avatarColor =
		typeof mention.avatarColor === "string" ? mention.avatarColor : undefined;
	const avatarKind =
		mention.avatarKind === "icon" || mention.avatarKind === "emoji"
			? mention.avatarKind
			: "image";
	// A project mention always carries its project id in the key, even when the
	// stored node predates the projectId field. A milestone needs the stored id
	// because its key is the milestone id.
	const accessProjectId = target.type === "project" ? target.id : projectId;
	const isEnv = target.type === "env";
	const linkable =
		(target.type === "project" ||
			target.type === "milestone" ||
			target.type === "env") &&
		context !== null &&
		slug !== null &&
		(!isEnv || projectId !== null);

	const chip = (
		<PlateElement
			{...props}
			as="span"
			attributes={{
				...props.attributes,
				contentEditable: false,
			}}
			className={cn(
				chipClass,
				isEnv && "font-mono",
				linkable && "cursor-pointer",
				selected &&
					"border-app-focus bg-app-panel ring-2 ring-app-focus ring-offset-1 ring-offset-app-panel",
				props.className,
			)}
		>
			<MentionAvatar
				type={target.type}
				name={value}
				image={image}
				avatarKind={avatarKind}
				avatarIcon={avatarIcon}
				avatarEmoji={avatarEmoji}
				avatarColor={avatarColor}
			/>
			<span
				className="min-w-0 truncate"
				title={`${mentionPrefix(target.type)}${value}`}
			>
				{mentionPrefix(target.type)}
				{value}
			</span>
			{props.children}
		</PlateElement>
	);

	// A person mention opens their profile in a posted comment. Inside the
	// composer it stays a plain chip: a hover card there would compete with the
	// mention picker for focus while the writer is still typing.
	if (target.type === "user") {
		if (!staticRender || !context) return chip;

		const displayName = value || "this person";

		return (
			<MemberProfileTrigger
				orgSlug={context.orgSlug}
				userId={target.id}
				name={displayName}
				className="cursor-pointer no-underline"
				ariaLabel={`View profile for ${displayName}`}
			>
				{chip}
			</MemberProfileTrigger>
		);
	}

	if (!linkable || !context) return chip;

	const mentionTarget = target;
	const mentionSlug = slug;
	const orgSlug = context.orgSlug;

	/** The destination for one project slug, project, milestone or variable. */
	function hrefForSlug(currentSlug: string): string {
		if (mentionTarget.type === "project") {
			return `/${orgSlug}/projects/${currentSlug}`;
		}

		if (mentionTarget.type === "env") {
			return `/${orgSlug}/projects/${currentSlug}/environments`;
		}

		return `/${orgSlug}/projects/${currentSlug}/milestones?milestone=${mentionTarget.id}`;
	}

	const href = hrefForSlug(mentionSlug);

	/**
	 * Resolve the project the chip points at and confirm the reader can open it.
	 *
	 * The project id is preferred because it survives a rename. Older mentions
	 * have only a slug, so that is the fallback. The lookup also warms the
	 * destination cache, so a successful check is not wasted work.
	 */
	async function resolveProjectSlug(): Promise<string | null> {
		try {
			if (accessProjectId) {
				const access = await queryClient.fetchQuery({
					queryKey: projectAccessCacheKey(orgSlug, accessProjectId),
					queryFn: () => fetchProjectAccess(orgSlug, accessProjectId),
					staleTime: 10_000,
					retry: false,
				});

				return access.slug;
			}

			const data = await queryClient.fetchQuery({
				queryKey: projectBySlugCacheKey(orgSlug, mentionSlug),
				queryFn: () => fetchProjectBySlug(orgSlug, mentionSlug),
				staleTime: 10_000,
				retry: false,
			});

			return data.project.slug;
		} catch (error) {
			const status = error instanceof ApiRequestError ? error.status : 0;

			toast.error(
				status === 403 || status === 404
					? "You do not have access to this project."
					: "Could not open that project. Try again.",
			);

			return null;
		}
	}

	/**
	 * Open the resolved destination in a new tab.
	 *
	 * A window opened after an await is blocked by most browsers, so an empty
	 * tab is opened inside the gesture and pointed at the resolved URL once the
	 * access check answers. That keeps the new tab behaviour and the current
	 * slug.
	 */
	function openResolvedTarget() {
		const tab = window.open("about:blank", "_blank");

		if (tab) tab.opener = null;

		checkingRef.current = true;
		setChecking(true);

		void resolveProjectSlug().then((currentSlug) => {
			checkingRef.current = false;
			setChecking(false);

			if (!currentSlug) {
				tab?.close();
				return;
			}

			const url = new URL(hrefForSlug(currentSlug), window.location.origin)
				.href;

			if (tab) {
				if (!tab.closed) {
					try {
						tab.location.replace(url);
					} catch {
						// The reader closed the tab before the check answered.
					}
				}

				return;
			}

			window.location.assign(url);
		});
	}

	/** Guard a plain left click and resolve modified clicks before opening. */
	function handleProjectClick(event: MouseEvent<HTMLAnchorElement>) {
		if (event.defaultPrevented) return;
		if (checkingRef.current) {
			event.preventDefault();
			return;
		}
		if (event.button !== 0) return;

		if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
			event.preventDefault();
			openResolvedTarget();
			return;
		}

		event.preventDefault();
		checkingRef.current = true;
		setChecking(true);

		void resolveProjectSlug().then((currentSlug) => {
			checkingRef.current = false;
			setChecking(false);

			if (!currentSlug) return;

			if (mentionTarget.type === "project") {
				navigate({
					to: "/$orgSlug/projects/$projectSlug",
					params: { orgSlug, projectSlug: currentSlug },
				});
				return;
			}

			if (mentionTarget.type === "env") {
				navigate({
					to: "/$orgSlug/projects/$projectSlug/environments",
					params: { orgSlug, projectSlug: currentSlug },
				});
				return;
			}

			navigate({
				to: "/$orgSlug/projects/$projectSlug/milestones",
				params: { orgSlug, projectSlug: currentSlug },
				search: { milestone: mentionTarget.id },
			});
		});
	}

	/** A middle click opens a new tab too, so it needs the same resolution. */
	function handleProjectAuxClick(event: MouseEvent<HTMLAnchorElement>) {
		if (event.button !== 1) return;

		event.preventDefault();

		if (checkingRef.current) return;

		openResolvedTarget();
	}

	/**
	 * Composer link.
	 *
	 * A plain anchor inside a contenteditable does not reliably navigate: the
	 * editor consumes the mouse event to manage the selection. Opening on
	 * mousedown is a real user gesture, keeps the draft, and does not depend on
	 * Slate forwarding a click. The writer picked this target from their own
	 * accessible list, so no access check is needed here.
	 */
	if (!staticRender) {
		const open = () => window.open(href, "_blank", "noopener,noreferrer");

		return (
			<a
				href={href}
				target="_blank"
				rel="noreferrer noopener"
				className="cursor-pointer no-underline"
				onMouseDown={(event) => {
					if (event.button !== 0) return;

					event.preventDefault();
					event.stopPropagation();
					open();
				}}
				onClick={(event) => {
					event.preventDefault();
					event.stopPropagation();
				}}
				onKeyDown={(event) => {
					if (event.key !== "Enter") return;

					event.preventDefault();
					open();
				}}
			>
				{chip}
			</a>
		);
	}

	const linkClassName = cn(
		"no-underline",
		checking && "pointer-events-none opacity-60",
	);

	if (mentionTarget.type === "env") {
		return (
			<EnvironmentMentionHover
				orgSlug={orgSlug}
				projectId={projectId}
				variableKey={mentionTarget.id}
			>
				<Link
					to="/$orgSlug/projects/$projectSlug/environments"
					params={{ orgSlug, projectSlug: mentionSlug }}
					className={linkClassName}
					aria-busy={checking}
					onClick={handleProjectClick}
					onAuxClick={handleProjectAuxClick}
				>
					{chip}
				</Link>
			</EnvironmentMentionHover>
		);
	}

	if (mentionTarget.type === "project") {
		return (
			<ProjectMentionHover
				orgSlug={orgSlug}
				projectId={accessProjectId}
				name={value}
				image={image}
			>
				<Link
					to="/$orgSlug/projects/$projectSlug"
					params={{ orgSlug, projectSlug: mentionSlug }}
					className={linkClassName}
					aria-busy={checking}
					onClick={handleProjectClick}
					onAuxClick={handleProjectAuxClick}
				>
					{chip}
				</Link>
			</ProjectMentionHover>
		);
	}

	return (
		<MilestoneMentionHover
			orgSlug={orgSlug}
			projectId={projectId}
			milestoneId={mentionTarget.id}
			title={value}
		>
			<Link
				to="/$orgSlug/projects/$projectSlug/milestones"
				params={{ orgSlug, projectSlug: mentionSlug }}
				search={{ milestone: mentionTarget.id }}
				className={linkClassName}
				aria-busy={checking}
				onClick={handleProjectClick}
				onAuxClick={handleProjectAuxClick}
			>
				{chip}
			</Link>
		</MilestoneMentionHover>
	);
}
