ALTER POLICY "conversation_message_reaction_insert" ON "conversation_message_reaction" TO app_tenant WITH CHECK ("conversation_message_reaction"."organization_id" = current_setting('app.current_org_id', true)
				and "conversation_message_reaction"."user_id" = current_setting('app.current_user_id', true)
				and exists (
		select 1
		from "conversation_participant" participant
		where participant."conversation_id" = "conversation_message_reaction"."conversation_id"
			and participant."user_id" = current_setting('app.current_user_id', true)
			and participant."organization_id" = current_setting('app.current_org_id', true)
			and participant."left_at" is null
	)
				and exists (
					select 1
					from "conversation_message" message
					where message."id" = "conversation_message_reaction"."message_id"
						and message."conversation_id" = "conversation_message_reaction"."conversation_id"
				));