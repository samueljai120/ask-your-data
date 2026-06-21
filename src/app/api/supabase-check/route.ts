import { NextRequest, NextResponse } from "next/server";
import { createSupabaseContext } from "@supabase/server";
import { supabaseConfigured, type Database } from "@/lib/supabase";

export const runtime = "nodejs";

/**
 * Connectivity check for the @supabase/server wiring.
 *
 * auth: 'none' -> no credentials required; we just want to prove the SDK
 * initializes from env and can create a client against the live project.
 * Read-only: it does not create or modify anything in your Supabase project.
 */
export async function GET(req: NextRequest) {
  if (!supabaseConfigured) {
    return NextResponse.json(
      { ok: false, reason: "Supabase env not set (SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY)." },
      { status: 503 },
    );
  }

  const { data: ctx, error } = await createSupabaseContext<Database>(req, {
    auth: "none",
  });

  if (error) {
    return NextResponse.json(
      { ok: false, stage: "context", message: error.message },
      { status: error.status ?? 500 },
    );
  }

  // Harmless probe: query a table that almost certainly doesn't exist. A clean
  // PostgREST error ("relation does not exist") still proves we authenticated
  // and reached Postgres — connectivity confirmed without mutating anything.
  const probe = await ctx.supabase
    .from("__connectivity_probe__")
    .select("*")
    .limit(1);

  return NextResponse.json({
    ok: true,
    authMode: ctx.authMode,
    clientReady: Boolean(ctx.supabase),
    adminReady: Boolean(ctx.supabaseAdmin),
    probe: {
      reached_postgres: true,
      error_code: probe.error?.code ?? null,
      error: probe.error?.message ?? null,
      rows: probe.data?.length ?? 0,
    },
  });
}
