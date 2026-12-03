/**
 * The optional repository and deployment link fields.
 *
 * Why its own component: the shared project form is already close to the file
 * size ceiling, and these four fields are one coherent group. Keeping them here
 * also means the create dialog and the settings page render the same labels and
 * the same validation.
 *
 * Used by: `project-general-form.tsx`.
 */

import { Field, FieldError, FieldLabel } from "@org/ui/components/field";
import { Input } from "@org/ui/components/input";
import { useEffect, useState } from "react";

import {
	PROJECT_URL_MAX,
	type ProjectLinksValues,
	projectLinksSchema,
} from "./schema";

type LinkKey = keyof ProjectLinksValues;

const FIELDS: {
	key: LinkKey;
	id: string;
	label: string;
	placeholder: string;
}[] = [
	{
		key: "repositoryUrl",
		id: "project-repository-url",
		label: "Repository",
		placeholder: "https://github.com/org/repo",
	},
	{
		key: "developmentUrl",
		id: "project-development-url",
		label: "Development",
		placeholder: "https://dev.example.com",
	},
	{
		key: "stagingUrl",
		id: "project-staging-url",
		label: "Staging",
		placeholder: "https://staging.example.com",
	},
	{
		key: "productionUrl",
		id: "project-production-url",
		label: "Production",
		placeholder: "https://example.com",
	},
];

export function ProjectLinksFields({
	value,
	onChange,
	disabled = false,
	resetKey,
}: {
	value: ProjectLinksValues;
	onChange: (next: ProjectLinksValues) => void;
	disabled?: boolean;
	resetKey?: string;
}) {
	const [errors, setErrors] = useState<Partial<Record<LinkKey, string>>>({});

	// A different project (or a fresh create dialog) starts clean. The key is
	// the dependency even though the effect body does not read it.
	// biome-ignore lint/correctness/useExhaustiveDependencies: reset on target change
	useEffect(() => {
		setErrors({});
	}, [resetKey]);

	function change(key: LinkKey, next: string): void {
		onChange({ ...value, [key]: next });

		if (errors[key]) {
			setErrors((current) => ({ ...current, [key]: undefined }));
		}
	}

	function validate(key: LinkKey): void {
		const parsed = projectLinksSchema.shape[key].safeParse(value[key]);

		setErrors((current) => ({
			...current,
			[key]: parsed.success
				? undefined
				: (parsed.error.issues[0]?.message ?? "Enter a valid link."),
		}));
	}

	return (
		<fieldset className="flex flex-col gap-3 border-t border-app-border pt-4">
			<legend className="text-[0.65rem] font-semibold tracking-widest text-app-text-muted uppercase">
				Repository and deployments (optional)
			</legend>

			<div className="grid gap-3 sm:grid-cols-2">
				{FIELDS.map((field) => (
					<Field key={field.key}>
						<FieldLabel htmlFor={field.id}>{field.label}</FieldLabel>
						<Input
							id={field.id}
							type="url"
							autoComplete="off"
							spellCheck={false}
							maxLength={PROJECT_URL_MAX}
							placeholder={field.placeholder}
							value={value[field.key]}
							disabled={disabled}
							onChange={(event) => change(field.key, event.target.value)}
							onBlur={() => validate(field.key)}
						/>
						<FieldError
							errors={
								errors[field.key] ? [{ message: errors[field.key] }] : undefined
							}
						/>
					</Field>
				))}
			</div>

			<p className="text-xs text-app-text-muted">
				Clients see the production link. Repository, development and staging
				stay with the delivery team.
			</p>
		</fieldset>
	);
}
