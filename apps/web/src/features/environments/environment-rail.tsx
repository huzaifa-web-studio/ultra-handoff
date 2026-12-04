/**
 * Environment rail.
 *
 * Why a vertical list instead of tabs: environments are a list the project can
 * grow, and the count per environment is useful before opening one. Each item is
 * a real button with `aria-current`, so the keyboard and screen reader get the
 * same answer as the visual active state.
 *
 * Used by: environment-page.tsx.
 */

import { Button } from "@org/ui/components/button";
import { cn } from "cn";
import {
	Columns3Icon,
	GlobeIcon,
	LockIcon,
	PlusIcon,
	ServerIcon,
	UsersIcon,
} from "lucide-react";

import type { EnvironmentSummary } from "./api";

/** Access label shown under the count, without leaking anything sensitive. */
function accessLabel(
	environment: EnvironmentSummary,
	isClient: boolean,
): string | null {
	if (environment.minRevealRole === "client") {
		return isClient ? "Shared with clients" : "Clients can read";
	}
	if (environment.isProtected) return "Protected";
	if (environment.minRevealRole === "admin") return "Admins only";
	if (environment.minRevealRole === "owner") return "Owners only";

	return null;
}

export function EnvironmentRail({
	environments,
	selectedId,
	allSelected,
	totalKeys,
	onSelect,
	onSelectAll,
	onCreate,
	canCreate,
	isClient,
}: {
	environments: EnvironmentSummary[];
	selectedId: string | null;
	/** True when the all-variables matrix is the current view. */
	allSelected: boolean;
	/** Unique keys across every readable environment, when known. */
	totalKeys: number | null;
	onSelect: (id: string) => void;
	onSelectAll: () => void;
	onCreate: () => void;
	canCreate: boolean;
	isClient: boolean;
}) {
	return (
		<aside className="hidden w-64 shrink-0 flex-col border-r border-app-border bg-app-panel-subtle lg:flex">
			<div className="flex items-center justify-between px-5 pt-5 pb-3">
				<h2 className="text-xs font-semibold tracking-widest text-app-text-muted uppercase">
					Environments
				</h2>
				<span className="text-xs tabular-nums text-app-text-muted">
					{environments.length}
				</span>
			</div>

			<nav
				aria-label="Project environments"
				className="min-h-0 flex-1 overflow-y-auto px-2 pb-4"
			>
				<ul className="flex flex-col gap-0.5">
					{!isClient && (
						<>
							<li>
								<button
									type="button"
									onClick={onSelectAll}
									aria-current={allSelected ? "true" : undefined}
									className={cn(
										"flex w-full flex-col gap-1 border-l-2 px-3 py-2.5 text-left transition-colors",
										allSelected
											? "border-app-focus bg-app-selected text-app-text"
											: "border-transparent text-app-text-muted hover:bg-app-panel hover:text-app-text",
									)}
								>
									<span className="flex w-full items-center gap-2">
										<Columns3Icon className="size-4 shrink-0" aria-hidden />
										<span className="min-w-0 flex-1 truncate text-sm font-medium">
											All variables
										</span>
										{totalKeys !== null && (
											<span className="shrink-0 border border-app-border px-1.5 py-0.5 text-[0.625rem] font-semibold tabular-nums text-app-text-muted">
												{totalKeys}
											</span>
										)}
									</span>

									<span className="flex items-center gap-1.5 pl-6 text-[0.6875rem] text-app-text-muted">
										<ServerIcon className="size-3" aria-hidden />
										Across {environments.length}{" "}
										{environments.length === 1 ? "environment" : "environments"}
									</span>
								</button>
							</li>

							<li aria-hidden className="my-1 border-t border-app-border" />
						</>
					)}

					{environments.map((environment) => {
						const active = !allSelected && environment.id === selectedId;
						const label = accessLabel(environment, isClient);

						return (
							<li key={environment.id}>
								<button
									type="button"
									onClick={() => onSelect(environment.id)}
									aria-current={active ? "true" : undefined}
									className={cn(
										"flex w-full flex-col gap-1 border-l-2 px-3 py-2.5 text-left transition-colors",
										active
											? "border-app-focus bg-app-selected text-app-text"
											: "border-transparent text-app-text-muted hover:bg-app-panel hover:text-app-text",
									)}
								>
									<span className="flex w-full items-center gap-2">
										<ServerIcon className="size-4 shrink-0" aria-hidden />
										<span className="min-w-0 flex-1 truncate text-sm font-medium">
											{environment.name}
										</span>
										<span className="shrink-0 border border-app-border px-1.5 py-0.5 text-[0.625rem] font-semibold tabular-nums text-app-text-muted">
											{environment.variableCount}
										</span>
									</span>

									<span className="flex items-center gap-1.5 pl-6 text-[0.6875rem] text-app-text-muted">
										{environment.minRevealRole === "client" ? (
											<GlobeIcon className="size-3" aria-hidden />
										) : environment.isProtected ||
											environment.minRevealRole !== "member" ? (
											<LockIcon className="size-3" aria-hidden />
										) : (
											<UsersIcon className="size-3" aria-hidden />
										)}
										{label ?? "Everyone in the project"}
									</span>
								</button>
							</li>
						);
					})}
				</ul>
			</nav>

			{canCreate && (
				<div className="border-t border-app-border p-3">
					<Button
						variant="ghost"
						size="sm"
						className="w-full justify-start gap-2"
						onPress={onCreate}
					>
						<PlusIcon className="size-4" aria-hidden />
						New environment
					</Button>
				</div>
			)}
		</aside>
	);
}
