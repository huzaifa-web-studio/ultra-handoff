/**
 * Business tables the tenant role may touch.
 *
 * Why this lives in its own module: `bootstrap-db.ts` cannot be imported
 * (it runs `main()` at module load), and `verify-rls.ts` needs the same
 * list to check that every listed table has an RLS policy and vice versa.
 *
 * Deliberately an allowlist rather than ALTER DEFAULT PRIVILEGES. A new table
 * that is not listed here fails loudly with "permission denied", which is much
 * safer than quietly granting access to a table that has no RLS policy.
 *
 * Better Auth tables are intentionally absent. `user`, `session`, `account`,
 * `verification`, `organization`, `member` and `invitation` belong to the auth
 * library and are only touched through its API on the privileged client.
 *
 * Add each new business table (with an RLS policy) to this list.
 *
 * Used by: scripts/bootstrap-db.ts, scripts/verify-rls.ts.
 */
export const TENANT_TABLES: readonly string[] = [
	"project",
	"project_member",
	"project_pin",
	"milestone",
	"milestone_assignee",
	"milestone_status_period",
	"milestone_tag",
	"milestone_tag_assignment",
	"milestone_scope_entry",
	"comment",
	"comment_reaction",
	"conversation",
	"conversation_participant",
	"conversation_message",
	"conversation_message_reaction",
	"conversation_thread_read",
	"change_request",
	"link_preview",
	"notification",
	"comment_thread_read",
	/**
	 * Personal device tokens rather than workspace data.
	 *
	 * Listed here so the tenant role may reach it, but protected by the
	 * user-only policy in src/db/rls.ts instead of `tenantIsolation`.
	 */
	"push_subscription",
	/**
	 * One row per person per workspace, so "last seen" survives a restart.
	 * The live online flag is Redis state and never a row.
	 */
	"user_presence",
	/**
	 * Project environment secrets. Values are ciphertext; the key that
	 * decrypts them is wrapped by a master key that never reaches Postgres.
	 * The audit log is append only: it has SELECT and INSERT policies and no
	 * UPDATE or DELETE policy.
	 */
	"project_environment",
	"environment_variable",
	"environment_variable_revision",
	"project_environment_key",
	"environment_audit_log",
];
