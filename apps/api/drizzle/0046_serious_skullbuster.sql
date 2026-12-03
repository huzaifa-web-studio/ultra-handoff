CREATE TABLE "milestone_tag" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"name" text NOT NULL,
	"color" text NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "milestone_tag_name_check" CHECK (char_length("milestone_tag"."name") between 1 and 40),
	CONSTRAINT "milestone_tag_color_check" CHECK ("milestone_tag"."color" ~ '^#[0-9a-f]{6}$')
);
--> statement-breakpoint
ALTER TABLE "milestone_tag" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "milestone_tag_assignment" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"milestone_id" text NOT NULL,
	"tag_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "milestone_tag_assignment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "milestone" ADD COLUMN "reference" text;--> statement-breakpoint
ALTER TABLE "milestone" ADD COLUMN "branch_name" text;--> statement-breakpoint
ALTER TABLE "milestone" ADD COLUMN "phase_number" integer;--> statement-breakpoint
ALTER TABLE "milestone" ADD COLUMN "version" text;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "repository_url" text;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "development_url" text;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "staging_url" text;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "production_url" text;--> statement-breakpoint
ALTER TABLE "milestone_tag" ADD CONSTRAINT "milestone_tag_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "milestone_tag" ADD CONSTRAINT "milestone_tag_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "milestone_tag" ADD CONSTRAINT "milestone_tag_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "milestone_tag_assignment" ADD CONSTRAINT "milestone_tag_assignment_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "milestone_tag_assignment" ADD CONSTRAINT "milestone_tag_assignment_milestone_id_milestone_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "public"."milestone"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "milestone_tag_assignment" ADD CONSTRAINT "milestone_tag_assignment_tag_id_milestone_tag_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."milestone_tag"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "milestone_tag_project_name_idx" ON "milestone_tag" USING btree ("project_id",lower("name"));--> statement-breakpoint
CREATE INDEX "milestone_tag_organization_idx" ON "milestone_tag" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "milestone_tag_project_idx" ON "milestone_tag" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "milestone_tag_assignment_milestone_tag_idx" ON "milestone_tag_assignment" USING btree ("milestone_id","tag_id");--> statement-breakpoint
CREATE INDEX "milestone_tag_assignment_organization_idx" ON "milestone_tag_assignment" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "milestone_tag_assignment_tag_idx" ON "milestone_tag_assignment" USING btree ("tag_id");--> statement-breakpoint
CREATE UNIQUE INDEX "milestone_organization_reference_idx" ON "milestone" USING btree ("organization_id","reference") WHERE "milestone"."reference" is not null;--> statement-breakpoint
CREATE INDEX "milestone_reference_trgm_idx" ON "milestone" USING gin ("reference" gin_trgm_ops) WHERE "milestone"."reference" is not null;--> statement-breakpoint
CREATE INDEX "milestone_project_phase_idx" ON "milestone" USING btree ("project_id","phase_number");--> statement-breakpoint
CREATE INDEX "milestone_project_version_idx" ON "milestone" USING btree ("project_id","version");--> statement-breakpoint
ALTER TABLE "milestone" ADD CONSTRAINT "milestone_reference_check" CHECK ("milestone"."reference" is null or "milestone"."reference" ~ '^[A-Z0-9]{2,3}-[0-9A-HJKMNP-TV-Z]{5}$');--> statement-breakpoint
ALTER TABLE "milestone" ADD CONSTRAINT "milestone_branch_name_check" CHECK ("milestone"."branch_name" is null or (char_length("milestone"."branch_name") between 1 and 120 and "milestone"."branch_name" !~ '[[:space:]]'));--> statement-breakpoint
ALTER TABLE "milestone" ADD CONSTRAINT "milestone_phase_number_check" CHECK ("milestone"."phase_number" is null or ("milestone"."phase_number" >= 1 and "milestone"."phase_number" <= 999));--> statement-breakpoint
ALTER TABLE "milestone" ADD CONSTRAINT "milestone_version_check" CHECK ("milestone"."version" is null or (char_length("milestone"."version") between 1 and 32 and "milestone"."version" ~ '^[A-Za-z0-9][A-Za-z0-9._+-]*$'));--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_repository_url_check" CHECK ("project"."repository_url" is null or ("project"."repository_url" ~* '^https?://' and char_length("project"."repository_url") <= 500));--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_development_url_check" CHECK ("project"."development_url" is null or ("project"."development_url" ~* '^https?://' and char_length("project"."development_url") <= 500));--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_staging_url_check" CHECK ("project"."staging_url" is null or ("project"."staging_url" ~* '^https?://' and char_length("project"."staging_url") <= 500));--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_production_url_check" CHECK ("project"."production_url" is null or ("project"."production_url" ~* '^https?://' and char_length("project"."production_url") <= 500));--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "milestone_tag" AS PERMISSIVE FOR ALL TO "app_tenant" USING ("milestone_tag"."organization_id" = current_setting('app.current_org_id', true)) WITH CHECK ("milestone_tag"."organization_id" = current_setting('app.current_org_id', true));--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "milestone_tag_assignment" AS PERMISSIVE FOR ALL TO "app_tenant" USING ("milestone_tag_assignment"."organization_id" = current_setting('app.current_org_id', true)) WITH CHECK ("milestone_tag_assignment"."organization_id" = current_setting('app.current_org_id', true));