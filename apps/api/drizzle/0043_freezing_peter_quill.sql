CREATE TABLE "comment_reaction" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"comment_id" text NOT NULL,
	"user_id" text NOT NULL,
	"emoji" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "comment_reaction_emoji_check" CHECK (char_length("comment_reaction"."emoji") between 1 and 64)
);
--> statement-breakpoint
ALTER TABLE "comment_reaction" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "comment_reaction" ADD CONSTRAINT "comment_reaction_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comment_reaction" ADD CONSTRAINT "comment_reaction_comment_id_comment_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."comment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comment_reaction" ADD CONSTRAINT "comment_reaction_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "comment_reaction_comment_user_emoji_idx" ON "comment_reaction" USING btree ("comment_id","user_id","emoji");--> statement-breakpoint
CREATE INDEX "comment_reaction_organization_comment_idx" ON "comment_reaction" USING btree ("organization_id","comment_id");--> statement-breakpoint
CREATE INDEX "comment_reaction_organization_idx" ON "comment_reaction" USING btree ("organization_id");--> statement-breakpoint
CREATE POLICY "comment_reaction_select" ON "comment_reaction" AS PERMISSIVE FOR SELECT TO "app_tenant" USING ("comment_reaction"."organization_id" = current_setting('app.current_org_id', true));--> statement-breakpoint
CREATE POLICY "comment_reaction_insert" ON "comment_reaction" AS PERMISSIVE FOR INSERT TO "app_tenant" WITH CHECK ("comment_reaction"."organization_id" = current_setting('app.current_org_id', true)
				and "comment_reaction"."user_id" = current_setting('app.current_user_id', true));--> statement-breakpoint
CREATE POLICY "comment_reaction_delete" ON "comment_reaction" AS PERMISSIVE FOR DELETE TO "app_tenant" USING ("comment_reaction"."organization_id" = current_setting('app.current_org_id', true)
				and "comment_reaction"."user_id" = current_setting('app.current_user_id', true));