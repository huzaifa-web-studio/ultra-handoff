/**
 * Shared project create and edit form.
 *
 * Why a separate component: the project dialog and the settings page need the
 * same avatar, name, slug and description fields, the same slug suggestion and
 * the same mutations. Keeping one form means a validation or copy change
 * applies to both.
 *
 * The form does not close anything. Callers receive `onCreated` or `onSaved` and
 * decide whether to close a dialog or stay on the page.
 *
 * Used by: project-dialog.tsx and project-settings/general-card.tsx.
 */

import { Button } from "@org/ui/components/button";
import { Field, FieldError, FieldLabel } from "@org/ui/components/field";
import { Input } from "@org/ui/components/input";
import { Textarea } from "@org/ui/components/textarea";
import { useForm } from "@tanstack/react-form";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { FieldMeta } from "#/components/field-meta";
import { IdentityEditor } from "#/components/identity/identity-editor";
import {
	type EntityIdentity,
	sameIdentity,
	toEntityIdentity,
} from "#/components/identity/types";
import { toFieldErrors } from "#/lib/form-errors";
import { slugify } from "#/lib/slug";
import type { ProjectDetailResponse, ProjectRow } from "./api";
import { useCreateProject, useUpdateProject } from "./hooks";
import { ProjectLinksFields } from "./project-links-fields";
import {
	PROJECT_DESCRIPTION_MAX,
	PROJECT_NAME_MAX,
	PROJECT_SLUG_MAX,
	PROJECT_SLUG_MIN,
	type ProjectLinksValues,
	projectLinksSchema,
	projectSchema,
} from "./schema";

type ProjectGeneralFormProps = {
	orgSlug: string;
	organizationId: string;
	mode: "create" | "edit";
	/** Required in edit mode. */
	project?: ProjectRow;
	submitLabel?: string;
	/** Omit to hide the cancel action, as on the settings page. */
	onCancel?: () => void;
	onCreated?: () => void;
	onSaved?: (project: ProjectDetailResponse) => void;
	/** Lets a dialog disable dismissal while the request is in flight. */
	onSubmittingChange?: (submitting: boolean) => void;
	/**
	 * Save an appearance change immediately instead of waiting for the form
	 * submit. Used by the settings page so the project header updates at once.
	 */
	saveAppearanceImmediately?: boolean;
	/** Ask before removing the image. Off inside another dialog. */
	confirmImageRemoval?: boolean;
};

export function ProjectGeneralForm({
	orgSlug,
	organizationId,
	mode,
	project,
	submitLabel,
	onCancel,
	onCreated,
	onSaved,
	onSubmittingChange,
	saveAppearanceImmediately = false,
	confirmImageRemoval = true,
}: ProjectGeneralFormProps) {
	const createProject = useCreateProject(orgSlug);
	const updateProject = useUpdateProject(orgSlug);

	const [identity, setIdentity] = useState<EntityIdentity>(() =>
		toEntityIdentity({
			kind: project?.avatarKind,
			image: project?.logo,
			icon: project?.avatarIcon,
			emoji: project?.avatarEmoji,
			color: project?.avatarColor,
		}),
	);
	const [slugTouched, setSlugTouched] = useState(mode === "edit");
	const [links, setLinks] = useState<ProjectLinksValues>(() => ({
		repositoryUrl: project?.repositoryUrl ?? "",
		developmentUrl: project?.developmentUrl ?? "",
		stagingUrl: project?.stagingUrl ?? "",
		productionUrl: project?.productionUrl ?? "",
	}));
	const [error, setError] = useState<string | null>(null);
	const [submittingForm, setSubmittingForm] = useState(false);

	// The last appearance the server accepted, so a failed immediate save can
	// restore the tile instead of leaving an unsaved colour on screen.
	const persistedIdentity = useRef(identity);
	// Appearance writes are serialized and coalesced. A fast series of choices
	// therefore costs one request per settled value, and the last choice always
	// wins instead of racing an earlier response.
	const pendingAppearance = useRef<EntityIdentity | null>(null);
	const savingAppearance = useRef(false);

	const form = useForm({
		defaultValues: {
			name: project?.name ?? "",
			slug: project?.slug ?? "",
			description: project?.description ?? "",
		},
		// Validate the whole object on submit. Live feedback comes from each
		// field's onChange validator, so typing in one input never marks the
		// other one invalid.
		validators: { onSubmit: projectSchema },
		onSubmit: async ({ value }) => {
			setError(null);
			setSubmittingForm(true);

			const name = value.name.trim();
			const slug = value.slug.trim();
			const description = value.description.trim();
			const parsedLinks = projectLinksSchema.safeParse(links);

			if (!parsedLinks.success) {
				setError(
					parsedLinks.error.issues[0]?.message ?? "Check the delivery links.",
				);
				setSubmittingForm(false);
				return;
			}

			try {
				if (mode === "create") {
					await createProject.mutateAsync({
						name,
						slug,
						description: description || undefined,
						logo: identity.image ?? undefined,
						avatarKind: identity.kind,
						avatarIcon: identity.icon,
						avatarEmoji: identity.emoji,
						avatarColor: identity.color,
						repositoryUrl: parsedLinks.data.repositoryUrl || undefined,
						developmentUrl: parsedLinks.data.developmentUrl || undefined,
						stagingUrl: parsedLinks.data.stagingUrl || undefined,
						productionUrl: parsedLinks.data.productionUrl || undefined,
					});
					toast.success(`${name} was created.`);
					onCreated?.();
				} else if (project) {
					const updated = await updateProject.mutateAsync({
						projectId: project.id,
						name,
						slug,
						description,
						repositoryUrl: parsedLinks.data.repositoryUrl,
						developmentUrl: parsedLinks.data.developmentUrl,
						stagingUrl: parsedLinks.data.stagingUrl,
						productionUrl: parsedLinks.data.productionUrl,
						// On the settings page the appearance has its own queue, so
						// the form must not re-send it and race that write. The
						// dialog has no queue and submits the draft here.
						...(saveAppearanceImmediately
							? {}
							: {
									logo: identity.image,
									avatarKind: identity.kind,
									avatarIcon: identity.icon,
									avatarEmoji: identity.emoji,
									avatarColor: identity.color,
								}),
					});
					toast.success(`${name} was updated.`);
					onSaved?.(updated);
				}
			} catch (submitError) {
				setError(
					submitError instanceof Error
						? submitError.message
						: "Could not save the project.",
				);
			} finally {
				setSubmittingForm(false);
			}
		},
	});

	const isSubmitting = submittingForm;

	// Reset only when the target project changes, not on every refetch. An
	// appearance save or a background refresh must not wipe a name the user is
	// typing.
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset when the project identity changes
	useEffect(() => {
		form.reset({
			name: project?.name ?? "",
			slug: project?.slug ?? "",
			description: project?.description ?? "",
		});

		setLinks({
			repositoryUrl: project?.repositoryUrl ?? "",
			developmentUrl: project?.developmentUrl ?? "",
			stagingUrl: project?.stagingUrl ?? "",
			productionUrl: project?.productionUrl ?? "",
		});

		const next = toEntityIdentity({
			kind: project?.avatarKind,
			image: project?.logo,
			icon: project?.avatarIcon,
			emoji: project?.avatarEmoji,
			color: project?.avatarColor,
		});

		setIdentity(next);
		persistedIdentity.current = next;
		pendingAppearance.current = null;
		setSlugTouched(mode === "edit");
		setError(null);
	}, [project?.id, mode, form]);

	/**
	 * Persist the appearance.
	 *
	 * The editor commits when its popover closes. Writes are serialized and
	 * coalesced, so a drag or a fast sequence of choices cannot race, and the
	 * last settled value always wins. A failed save restores the last accepted
	 * appearance.
	 */
	function persistIdentity(next: EntityIdentity) {
		if (!saveAppearanceImmediately || mode !== "edit" || !project) return;
		if (sameIdentity(next, persistedIdentity.current)) return;

		pendingAppearance.current = next;
		void drainAppearanceSaves();
	}

	async function drainAppearanceSaves() {
		if (!project || savingAppearance.current) return;

		savingAppearance.current = true;
		setError(null);

		try {
			while (pendingAppearance.current) {
				const target = pendingAppearance.current;
				pendingAppearance.current = null;

				if (sameIdentity(target, persistedIdentity.current)) continue;

				try {
					const updated = await updateProject.mutateAsync({
						projectId: project.id,
						logo: target.image,
						avatarKind: target.kind,
						avatarIcon: target.icon,
						avatarEmoji: target.emoji,
						avatarColor: target.color,
					});

					persistedIdentity.current = target;
					onSaved?.(updated);
				} catch (appearanceError) {
					pendingAppearance.current = null;
					setIdentity(persistedIdentity.current);
					setError(
						appearanceError instanceof Error
							? appearanceError.message
							: "Could not update the appearance.",
					);
					return;
				}
			}
		} finally {
			savingAppearance.current = false;
		}
	}

	useEffect(() => {
		onSubmittingChange?.(isSubmitting);
	}, [isSubmitting, onSubmittingChange]);

	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				event.stopPropagation();
				form.handleSubmit();
			}}
			className="flex flex-col gap-5"
		>
			<IdentityEditor
				organizationId={organizationId}
				organizationSlug={orgSlug}
				purpose="project-logo"
				name={form.state.values.name}
				value={identity}
				onChange={setIdentity}
				onCommit={saveAppearanceImmediately ? persistIdentity : undefined}
				disabled={isSubmitting}
				confirmImageRemoval={confirmImageRemoval}
			/>

			<form.Field
				name="name"
				validators={{ onChange: projectSchema.shape.name }}
			>
				{(field) => (
					<Field>
						<FieldLabel htmlFor="project-name">Project name</FieldLabel>
						<Input
							id="project-name"
							type="text"
							autoComplete="off"
							maxLength={PROJECT_NAME_MAX}
							value={field.state.value}
							disabled={isSubmitting}
							onBlur={field.handleBlur}
							onChange={(event) => {
								field.handleChange(event.target.value);

								// Keep suggesting a slug until the user edits the
								// slug themselves.
								if (!slugTouched) {
									form.setFieldValue(
										"slug",
										slugify(event.target.value, PROJECT_SLUG_MAX),
									);
								}
							}}
						/>
						<FieldError errors={toFieldErrors(field.state.meta.errors)} />
						<FieldMeta
							counter={{
								current: field.state.value.length,
								max: PROJECT_NAME_MAX,
							}}
						>
							Shown in the projects table and the sidebar.
						</FieldMeta>
					</Field>
				)}
			</form.Field>

			<form.Field
				name="description"
				validators={{ onChange: projectSchema.shape.description }}
			>
				{(field) => (
					<Field>
						<FieldLabel htmlFor="project-description">
							Description (optional)
						</FieldLabel>
						<Textarea
							id="project-description"
							rows={4}
							maxLength={PROJECT_DESCRIPTION_MAX}
							className="max-h-32 overflow-y-auto"
							value={field.state.value}
							disabled={isSubmitting}
							onBlur={field.handleBlur}
							onChange={(event) => field.handleChange(event.target.value)}
						/>
						<FieldError errors={toFieldErrors(field.state.meta.errors)} />
						<FieldMeta
							counter={{
								current: field.state.value.length,
								max: PROJECT_DESCRIPTION_MAX,
							}}
						>
							A short summary of the engagement.
						</FieldMeta>
					</Field>
				)}
			</form.Field>

			<form.Field
				name="slug"
				validators={{ onChange: projectSchema.shape.slug }}
			>
				{(field) => (
					<Field>
						<FieldLabel htmlFor="project-slug">Slug</FieldLabel>
						<Input
							id="project-slug"
							type="text"
							autoComplete="off"
							spellCheck={false}
							maxLength={PROJECT_SLUG_MAX}
							value={field.state.value}
							disabled={isSubmitting}
							onBlur={field.handleBlur}
							onChange={(event) => {
								setSlugTouched(true);
								field.handleChange(event.target.value.toLowerCase());
							}}
						/>
						<FieldError errors={toFieldErrors(field.state.meta.errors)} />
						<FieldMeta
							counter={{
								current: field.state.value.length,
								max: PROJECT_SLUG_MAX,
							}}
						>
							<span>Unique inside this organization.</span>
							<span>
								Lowercase letters, numbers and single hyphens. At least{" "}
								{PROJECT_SLUG_MIN} characters.
							</span>
						</FieldMeta>
					</Field>
				)}
			</form.Field>

			<ProjectLinksFields
				value={links}
				onChange={setLinks}
				disabled={isSubmitting}
				resetKey={project?.id ?? "create"}
			/>

			{error && (
				<p role="alert" className="text-sm text-danger">
					{error}
				</p>
			)}

			{saveAppearanceImmediately && mode === "edit" && (
				<p className="text-xs text-app-text-muted">
					The avatar saves as you change it. This button saves the name,
					description, slug and delivery links.
				</p>
			)}

			<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
				{onCancel && (
					<Button
						type="button"
						variant="outline"
						onPress={onCancel}
						isDisabled={isSubmitting}
					>
						Cancel
					</Button>
				)}
				<Button type="submit" loading={isSubmitting}>
					{submitLabel ??
						(mode === "create"
							? "Create project"
							: saveAppearanceImmediately
								? "Save details"
								: "Save changes")}
				</Button>
			</div>
		</form>
	);
}
