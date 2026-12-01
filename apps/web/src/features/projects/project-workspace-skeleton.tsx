/**
 * Project workspace loading shape.
 *
 * Why a component: the layout renders this while the project request is in
 * flight. It mirrors the real tab bar and content area only, because the
 * identity block now lives on the Overview tab and no longer reserves height on
 * every project page.
 *
 * Used by: project-workspace.tsx.
 */

import { Skeleton } from "@org/ui/components/skeleton";

export function ProjectWorkspaceSkeleton() {
	return (
		<div className="-mx-8 flex h-full min-h-0 flex-col">
			<div className="flex items-center gap-4 border-b border-app-border px-8">
				<Skeleton className="my-3 h-6 w-24" />
				<Skeleton className="my-3 h-6 w-24" />
				<Skeleton className="my-3 h-6 w-24" />
			</div>
			<div className="flex flex-col gap-4 px-8 pt-6 pb-8">
				<Skeleton className="h-10 w-full" />
				<Skeleton className="h-64 w-full" />
			</div>
		</div>
	);
}
