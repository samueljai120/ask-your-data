import { createSupabaseContext } from "@supabase/server";
import type { Database } from "./supabase";

/**
 * Query-history persistence on Supabase.
 *
 * Writes go through ctx.supabaseAdmin (service role, bypasses RLS) — only the
 * server can record history. Reads go through ctx.supabase (publishable/anon),
 * which the table's public-read RLS policy allows. See
 * supabase/migrations/0001_query_history.sql.
 *
 * Everything is best-effort: if Supabase isn't configured or the table hasn't
 * been migrated yet, these silently no-op so the core app keeps working.
 */

export type HistoryRow = {
  id: string;
  question: string;
  sql: string;
  model: string | null;
  row_count: number | null;
  created_at: string;
};

export async function saveQuery(
  req: Request,
  entry: { question: string; sql: string; model: string | null; row_count: number },
): Promise<void> {
  try {
    const { data: ctx, error } = await createSupabaseContext<Database>(req, { auth: "none" });
    if (error || !ctx) return;
    await ctx.supabaseAdmin.from("query_history").insert(entry);
  } catch {
    // Table not migrated yet / Supabase down — non-fatal for the demo.
  }
}

export async function recentQueries(req: Request, limit = 8): Promise<HistoryRow[]> {
  try {
    const { data: ctx, error } = await createSupabaseContext<Database>(req, { auth: "none" });
    if (error || !ctx) return [];
    const { data } = await ctx.supabase
      .from("query_history")
      .select("id, question, sql, model, row_count, created_at")
      .order("created_at", { ascending: false })
      .limit(limit);
    return (data as HistoryRow[] | null) ?? [];
  } catch {
    return [];
  }
}
