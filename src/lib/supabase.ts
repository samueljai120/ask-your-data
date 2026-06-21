/**
 * Supabase wiring for this project, via @supabase/server.
 *
 * Architecture note (worth saying out loud in an interview):
 *   - PGlite (db.ts)      = the DATA BEING ANALYZED — the agent's read-only sandbox.
 *   - Supabase (here)     = the APP'S OWN BACKEND — auth + anything we persist
 *                           (e.g. saved query history), with Postgres RLS.
 * Two databases, two jobs, cleanly separated.
 *
 * @supabase/server gives us:
 *   - createSupabaseContext(req, { auth }) -> { data: ctx, error }
 *       ctx.supabase       — RLS-scoped client (publishable / user JWT)
 *       ctx.supabaseAdmin  — service-role client (needs SUPABASE_SECRET_KEY)
 *       ctx.userClaims     — identity from a verified user JWT
 *
 * Env (see .env.local): SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY,
 * SUPABASE_JWKS_URL, and SUPABASE_SECRET_KEY (admin only).
 */

// Minimal hand-written schema type for the one table we use. In a larger app
// you'd generate this:
//   npx supabase gen types typescript --project-id <ref> > src/lib/database.types.ts
export type QueryHistoryRow = {
  id: string;
  question: string;
  sql: string;
  model: string | null;
  row_count: number | null;
  created_at: string;
};

export type Database = {
  public: {
    Tables: {
      query_history: {
        Row: QueryHistoryRow;
        Insert: {
          question: string;
          sql: string;
          model?: string | null;
          row_count?: number | null;
        };
        Update: Partial<QueryHistoryRow>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export const supabaseConfigured = Boolean(
  process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY,
);
