/**
 * Project repository and deployment links.
 *
 * Why one module: the overview card and the settings summary show the same four
 * links with the same safety guard. Keeping them together means a link cannot
 * render as external on one surface and as raw text on the other.
 *
 * Client visibility is decided by the API: a client receives production only,
 * so this file only has to decide which of the values it was given exist.
 *
 * Used by: `project-overview.tsx`, `project-general-card.tsx`.
 */

import { Link } from "@tanstack/react-router";
import {
	Code2Icon,
	ExternalLinkIcon,
	GitBranchIcon,
	GlobeIcon,
	type LucideIcon,
	ServerIcon,
} from "lucide-react";

import { CopyButton } from "#/components/copy-button";
import { BentoCard } from "../overview/bento";
import type { ProjectRow } from "./api";

type ProjectLinkEntry = {
	key: "repositoryUrl" | "developmentUrl" | "stagingUrl" | "productionUrl";
	label: string;
	icon: LucideIcon;
	href: string;
};

/**
 * Read a stored link only when it is safe to render.
 *
 * The API validates every write, so this is mainly a guard for a row written
 * before validation existed. A URL that is not http or https is treated as
 * absent rather than being placed in an anchor.
 */
function safeExternalUrl(value: string | null): string | null {
	if (!value) return null;

	try {
		const parsed = new URL(value);

		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
			return null;
		}

		if (parsed.username.length > 0 || parsed.password.length > 0) {
			return null;
		}

		return value;
	} catch {
		return null;
	}
}

/** Collect the links this viewer actually received. */
export function projectLinkEntries(project: ProjectRow): ProjectLinkEntry[] {
	const candidates: Omit<ProjectLinkEntry, "href">[] = [
		{ key: "repositoryUrl", label: "Repository", icon: GitBranchIcon },
		{ key: "developmentUrl", label: "Development", icon: Code2Icon },
		{ key: "stagingUrl", label: "Staging", icon: ServerIcon },
		{ key: "productionUrl", label: "Production", icon: GlobeIcon },
	];

	return candidates.flatMap((candidate) => {
		const href = safeExternalUrl(project[candidate.key]);

		return href ? [{ ...candidate, href }] : [];
	});
}

/** A compact label and host, so a long path does not take over the row. */
function linkLabel(href: string): string {
	try {
		const parsed = new URL(href);

		return `${parsed.host}${parsed.pathname === "/" ? "" : parsed.pathname}`;
	} catch {
		return href;
	}
}

/** One link row, with open and copy actions. */
export function ProjectLinkRow({ entry }: { entry: ProjectLinkEntry }) {
	const Icon = entry.icon;

	return (
		<div className="flex min-w-0 items-center gap-2">
			<Icon className="size-4 shrink-0 text-app-text-muted" aria-hidden />
			<div className="flex min-w-0 flex-1 flex-col">
				<span className="text-[0.65rem] font-semibold tracking-widest text-app-text-muted uppercase">
					{entry.label}
				</span>
				<a
					href={entry.href}
					target="_blank"
					rel="noreferrer noopener"
					title={entry.href}
					className="truncate text-sm text-app-text underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
				>
					{linkLabel(entry.href)}
				</a>
			</div>
			<CopyButton value={entry.href} label={`${entry.label} link`} />
			<a
				href={entry.href}
				target="_blank"
				rel="noreferrer noopener"
				aria-label={`Open the ${entry.label} link in a new tab`}
				title={`Open ${entry.label}`}
				className="inline-flex size-7 shrink-0 items-center justify-center text-app-text-muted transition-colors hover:text-app-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-app-focus"
			>
				<ExternalLinkIcon className="size-3.5" aria-hidden />
			</a>
		</div>
	);
}

/** The list used by the settings summary. */
export function ProjectLinksList({ project }: { project: ProjectRow }) {
	const entries = projectLinkEntries(project);

	if (entries.length === 0) {
		return <p className="text-sm text-app-text-muted">No links yet.</p>;
	}

	return (
		<div className="flex flex-col gap-3">
			{entries.map((entry) => (
				<ProjectLinkRow key={entry.key} entry={entry} />
			))}
		</div>
	);
}

/**
 * The Overview card.
 *
 * A viewer with no visible links and no edit permission gets nothing at all,
 * instead of an empty panel. An editor gets the add action, so the card is
 * still discoverable before the first link exists.
 */
export function ProjectLinksCard({
	orgSlug,
	projectSlug,
	project,
	canEdit,
	className,
}: {
	orgSlug: string;
	projectSlug: string;
	project: ProjectRow;
	canEdit: boolean;
	className?: string;
}) {
	const entries = projectLinkEntries(project);

	if (entries.length === 0 && !canEdit) return null;

	return (
		<BentoCard
			title="Repository and deployments"
			icon={GitBranchIcon}
			className={className}
			action={
				canEdit ? (
					<Link
						to="/$orgSlug/projects/$projectSlug/settings"
						params={{ orgSlug, projectSlug }}
						className="text-xs font-semibold tracking-widest text-app-text-muted uppercase transition-colors hover:text-app-text"
					>
						{entries.length === 0 ? "Add links" : "Edit links"}
					</Link>
				) : undefined
			}
		>
			{entries.length === 0 ? (
				<p className="text-sm text-app-text-muted">
					Add the repository, development, staging and production links on the
					project settings page.
				</p>
			) : (
				<div className="flex flex-col gap-3">
					{entries.map((entry) => (
						<ProjectLinkRow key={entry.key} entry={entry} />
					))}
				</div>
			)}
		</BentoCard>
	);
}
