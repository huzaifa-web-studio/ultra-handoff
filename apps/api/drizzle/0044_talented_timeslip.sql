ALTER TABLE "conversation" ADD COLUMN "image" text;--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "avatar_kind" text DEFAULT 'image' NOT NULL;--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "avatar_icon" text;--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "avatar_emoji" text;--> statement-breakpoint
ALTER TABLE "conversation" ADD COLUMN "avatar_color" text;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "avatar_kind" text DEFAULT 'image' NOT NULL;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "avatar_icon" text;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "avatar_emoji" text;--> statement-breakpoint
ALTER TABLE "project" ADD COLUMN "avatar_color" text;--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_avatar_kind_check" CHECK ("conversation"."avatar_kind" in ('image', 'icon', 'emoji'));--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_avatar_icon_check" CHECK ("conversation"."avatar_icon" is null or char_length("conversation"."avatar_icon") between 1 and 64);--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_avatar_emoji_check" CHECK ("conversation"."avatar_emoji" is null or char_length("conversation"."avatar_emoji") between 1 and 64);--> statement-breakpoint
ALTER TABLE "conversation" ADD CONSTRAINT "conversation_avatar_color_check" CHECK ("conversation"."avatar_color" is null or "conversation"."avatar_color" ~ '^#[0-9a-f]{6}$');--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_avatar_kind_check" CHECK ("project"."avatar_kind" in ('image', 'icon', 'emoji'));--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_avatar_icon_check" CHECK ("project"."avatar_icon" is null or char_length("project"."avatar_icon") between 1 and 64);--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_avatar_emoji_check" CHECK ("project"."avatar_emoji" is null or char_length("project"."avatar_emoji") between 1 and 64);--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_avatar_color_check" CHECK ("project"."avatar_color" is null or "project"."avatar_color" ~ '^#[0-9a-f]{6}$');