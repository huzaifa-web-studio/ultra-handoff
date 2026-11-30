CREATE TABLE "conversation_message_reaction" (
	"id" text PRIMARY KEY NOT NULL,
	"organization_id" text NOT NULL,
	"conversation_id" text NOT NULL,
	"message_id" text NOT NULL,
	"user_id" text NOT NULL,
	"emoji" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "conversation_message_reaction_emoji_check" CHECK (char_length("conversation_message_reaction"."emoji") between 1 and 64)
);
--> statement-breakpoint
ALTER TABLE "conversation_message_reaction" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "conversation_message_reaction" ADD CONSTRAINT "conversation_message_reaction_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_message_reaction" ADD CONSTRAINT "conversation_message_reaction_conversation_id_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversation"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_message_reaction" ADD CONSTRAINT "conversation_message_reaction_message_id_conversation_message_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."conversation_message"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_message_reaction" ADD CONSTRAINT "conversation_message_reaction_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "conversation_message_reaction_unique_idx" ON "conversation_message_reaction" USING btree ("message_id","user_id","emoji");--> statement-breakpoint
CREATE INDEX "conversation_message_reaction_message_idx" ON "conversation_message_reaction" USING btree ("conversation_id","message_id");--> statement-breakpoint
CREATE INDEX "conversation_message_reaction_organization_idx" ON "conversation_message_reaction" USING btree ("organization_id");--> statement-breakpoint
CREATE POLICY "conversation_message_reaction_select" ON "conversation_message_reaction" AS PERMISSIVE FOR SELECT TO "app_tenant" USING ("conversation_message_reaction"."organization_id" = current_setting('app.current_org_id', true)
				and exists (
		select 1
		from "conversation_participant" participant
		where participant."conversation_id" = "conversation_message_reaction"."conversation_id"
			and participant."user_id" = current_setting('app.current_user_id', true)
			and participant."organization_id" = current_setting('app.current_org_id', true)
			and participant."left_at" is null
	));--> statement-breakpoint
CREATE POLICY "conversation_message_reaction_insert" ON "conversation_message_reaction" AS PERMISSIVE FOR INSERT TO "app_tenant" WITH CHECK ("conversation_message_reaction"."organization_id" = current_setting('app.current_org_id', true)
				and "conversation_message_reaction"."user_id" = current_setting('app.current_user_id', true)
				and exists (
		select 1
		from "conversation_participant" participant
		where participant."conversation_id" = "conversation_message_reaction"."conversation_id"
			and participant."user_id" = current_setting('app.current_user_id', true)
			and participant."organization_id" = current_setting('app.current_org_id', true)
			and participant."left_at" is null
	));--> statement-breakpoint
CREATE POLICY "conversation_message_reaction_delete" ON "conversation_message_reaction" AS PERMISSIVE FOR DELETE TO "app_tenant" USING ("conversation_message_reaction"."organization_id" = current_setting('app.current_org_id', true)
				and "conversation_message_reaction"."user_id" = current_setting('app.current_user_id', true)
				and exists (
		select 1
		from "conversation_participant" participant
		where participant."conversation_id" = "conversation_message_reaction"."conversation_id"
			and participant."user_id" = current_setting('app.current_user_id', true)
			and participant."organization_id" = current_setting('app.current_org_id', true)
			and participant."left_at" is null
	));