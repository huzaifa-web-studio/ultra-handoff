CREATE TABLE "environment_audit_log" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"environment_id" text,
	"variable_id" text,
	"actor_user_id" text,
	"action" text NOT NULL,
	"key_name" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"ip" text,
	"user_agent" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "environment_audit_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "environment_variable" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"environment_id" text NOT NULL,
	"key" text NOT NULL,
	"value_ciphertext" text NOT NULL,
	"value_iv" text NOT NULL,
	"value_tag" text NOT NULL,
	"value_length" integer NOT NULL,
	"key_version" integer NOT NULL,
	"crypto_version" integer DEFAULT 1 NOT NULL,
	"restricted" boolean DEFAULT false NOT NULL,
	"note" text,
	"version" integer DEFAULT 1 NOT NULL,
	"last_revealed_at" timestamp,
	"created_by" text,
	"updated_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp,
	"deleted_by" text,
	CONSTRAINT "environment_variable_key_check" CHECK ("environment_variable"."key" ~ '^[A-Za-z_][A-Za-z0-9_.-]{0,127}$'),
	CONSTRAINT "environment_variable_value_length_check" CHECK ("environment_variable"."value_length" between 0 and 65536),
	CONSTRAINT "environment_variable_key_version_check" CHECK ("environment_variable"."key_version" > 0),
	CONSTRAINT "environment_variable_crypto_version_check" CHECK ("environment_variable"."crypto_version" > 0)
);
--> statement-breakpoint
ALTER TABLE "environment_variable" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "environment_variable_revision" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"environment_id" text NOT NULL,
	"variable_id" text NOT NULL,
	"key" text NOT NULL,
	"value_ciphertext" text NOT NULL,
	"value_iv" text NOT NULL,
	"value_tag" text NOT NULL,
	"key_version" integer NOT NULL,
	"crypto_version" integer DEFAULT 1 NOT NULL,
	"restricted" boolean DEFAULT false NOT NULL,
	"note" text,
	"change_kind" text NOT NULL,
	"changed_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "environment_variable_revision_change_kind_check" CHECK ("environment_variable_revision"."change_kind" in ('created', 'updated', 'renamed', 'deleted', 'restored'))
);
--> statement-breakpoint
ALTER TABLE "environment_variable_revision" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "project_environment" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text,
	"position" integer DEFAULT 0 NOT NULL,
	"min_reveal_role" text DEFAULT 'member' NOT NULL,
	"is_protected" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"deleted_at" timestamp,
	"deleted_by" text,
	CONSTRAINT "project_environment_name_check" CHECK (char_length("project_environment"."name") between 1 and 60),
	CONSTRAINT "project_environment_slug_check" CHECK ("project_environment"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "project_environment_reveal_role_check" CHECK ("project_environment"."min_reveal_role" in ('client', 'member', 'admin', 'owner'))
);
--> statement-breakpoint
ALTER TABLE "project_environment" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "project_environment_key" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"project_id" text NOT NULL,
	"version" integer NOT NULL,
	"wrapped_key" text NOT NULL,
	"wrap_iv" text NOT NULL,
	"wrap_tag" text NOT NULL,
	"kek_key_id" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"retired_at" timestamp,
	CONSTRAINT "project_environment_key_version_check" CHECK ("project_environment_key"."version" > 0),
	CONSTRAINT "project_environment_key_status_check" CHECK ("project_environment_key"."status" in ('active', 'retired'))
);
--> statement-breakpoint
ALTER TABLE "project_environment_key" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "environment_audit_log" ADD CONSTRAINT "environment_audit_log_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "environment_audit_log" ADD CONSTRAINT "environment_audit_log_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "environment_audit_log" ADD CONSTRAINT "environment_audit_log_environment_id_project_environment_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."project_environment"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "environment_audit_log" ADD CONSTRAINT "environment_audit_log_variable_id_environment_variable_id_fk" FOREIGN KEY ("variable_id") REFERENCES "public"."environment_variable"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "environment_audit_log" ADD CONSTRAINT "environment_audit_log_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "environment_variable" ADD CONSTRAINT "environment_variable_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "environment_variable" ADD CONSTRAINT "environment_variable_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "environment_variable" ADD CONSTRAINT "environment_variable_environment_id_project_environment_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."project_environment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "environment_variable" ADD CONSTRAINT "environment_variable_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "environment_variable" ADD CONSTRAINT "environment_variable_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "environment_variable" ADD CONSTRAINT "environment_variable_deleted_by_user_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "environment_variable_revision" ADD CONSTRAINT "environment_variable_revision_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "environment_variable_revision" ADD CONSTRAINT "environment_variable_revision_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "environment_variable_revision" ADD CONSTRAINT "environment_variable_revision_environment_id_project_environment_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."project_environment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "environment_variable_revision" ADD CONSTRAINT "environment_variable_revision_variable_id_environment_variable_id_fk" FOREIGN KEY ("variable_id") REFERENCES "public"."environment_variable"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "environment_variable_revision" ADD CONSTRAINT "environment_variable_revision_changed_by_user_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_environment" ADD CONSTRAINT "project_environment_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_environment" ADD CONSTRAINT "project_environment_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_environment" ADD CONSTRAINT "project_environment_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_environment" ADD CONSTRAINT "project_environment_deleted_by_user_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_environment_key" ADD CONSTRAINT "project_environment_key_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_environment_key" ADD CONSTRAINT "project_environment_key_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "environment_audit_log_organization_idx" ON "environment_audit_log" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE INDEX "environment_audit_log_project_idx" ON "environment_audit_log" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "environment_audit_log_environment_idx" ON "environment_audit_log" USING btree ("environment_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "environment_variable_environment_key_idx" ON "environment_variable" USING btree ("environment_id",lower("key")) WHERE "environment_variable"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "environment_variable_organization_idx" ON "environment_variable" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "environment_variable_project_idx" ON "environment_variable" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "environment_variable_environment_idx" ON "environment_variable" USING btree ("environment_id");--> statement-breakpoint
CREATE INDEX "environment_variable_key_trgm_idx" ON "environment_variable" USING gin ("key" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "environment_variable_revision_organization_idx" ON "environment_variable_revision" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "environment_variable_revision_variable_idx" ON "environment_variable_revision" USING btree ("variable_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "project_environment_project_slug_idx" ON "project_environment" USING btree ("project_id","slug") WHERE "project_environment"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "project_environment_organization_idx" ON "project_environment" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "project_environment_project_idx" ON "project_environment" USING btree ("project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "project_environment_key_project_version_idx" ON "project_environment_key" USING btree ("project_id","version");--> statement-breakpoint
CREATE INDEX "project_environment_key_organization_idx" ON "project_environment_key" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "project_environment_key_project_idx" ON "project_environment_key" USING btree ("project_id");--> statement-breakpoint
CREATE POLICY "environment_audit_log_select" ON "environment_audit_log" AS PERMISSIVE FOR SELECT TO "app_tenant" USING ("environment_audit_log"."organization_id" = current_setting('app.current_org_id', true));--> statement-breakpoint
CREATE POLICY "environment_audit_log_insert" ON "environment_audit_log" AS PERMISSIVE FOR INSERT TO "app_tenant" WITH CHECK ("environment_audit_log"."organization_id" = current_setting('app.current_org_id', true));--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "environment_variable" AS PERMISSIVE FOR ALL TO "app_tenant" USING ("environment_variable"."organization_id" = current_setting('app.current_org_id', true)) WITH CHECK ("environment_variable"."organization_id" = current_setting('app.current_org_id', true));--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "environment_variable_revision" AS PERMISSIVE FOR ALL TO "app_tenant" USING ("environment_variable_revision"."organization_id" = current_setting('app.current_org_id', true)) WITH CHECK ("environment_variable_revision"."organization_id" = current_setting('app.current_org_id', true));--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "project_environment" AS PERMISSIVE FOR ALL TO "app_tenant" USING ("project_environment"."organization_id" = current_setting('app.current_org_id', true)) WITH CHECK ("project_environment"."organization_id" = current_setting('app.current_org_id', true));--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "project_environment_key" AS PERMISSIVE FOR ALL TO "app_tenant" USING ("project_environment_key"."organization_id" = current_setting('app.current_org_id', true)) WITH CHECK ("project_environment_key"."organization_id" = current_setting('app.current_org_id', true));