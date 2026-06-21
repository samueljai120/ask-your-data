import { NextRequest, NextResponse } from "next/server";
import { recentQueries } from "@/lib/history";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public feed of recent questions (read via the RLS public-read policy). */
export async function GET(req: NextRequest) {
  const rows = await recentQueries(req, 8);
  return NextResponse.json({ rows });
}
