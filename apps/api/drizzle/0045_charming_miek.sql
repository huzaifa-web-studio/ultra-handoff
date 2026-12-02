CREATE TABLE "user_presence" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"user_id" text NOT NULL,
	"last_seen_at" timestamp NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_presence" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "user_presence" ADD CONSTRAINT "user_presence_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_presence" ADD CONSTRAINT "user_presence_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "user_presence_org_user_idx" ON "user_presence" USING btree ("organization_id","user_id");--> statement-breakpoint
CREATE INDEX "user_presence_organization_idx" ON "user_presence" USING btree ("organization_id");--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "user_presence" AS PERMISSIVE FOR ALL TO "app_tenant" USING ("user_presence"."organization_id" = current_setting('app.current_org_id', true)) WITH CHECK ("user_presence"."organization_id" = current_setting('app.current_org_id', true));