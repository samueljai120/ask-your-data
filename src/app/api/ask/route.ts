import { NextRequest, NextResponse } from "next/server";
import { ask } from "@/lib/agent";
import { saveQuery } from "@/lib/history";
import { buildDbFromCsv, LIMITS } from "@/lib/userdata";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  let question: string;
  let csv: string | null = null;
  try {
    const body = await req.json();
    question = String(body?.question ?? "").trim();
    if (typeof body?.csv === "string" && body.csv.trim()) csv = body.csv;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!question) {
    return NextResponse.json({ error: "Missing 'question'." }, { status: 400 });
  }
  if (question.length > 500) {
    return NextResponse.json({ error: "Question too long." }, { status: 400 });
  }
  if (csv && csv.length > LIMITS.maxBytes) {
    return NextResponse.json(
      { error: `CSV too large (max ${LIMITS.maxBytes / 1_000_000}MB).` },
      { status: 413 },
    );
  }

  try {
    // Bring-your-own data: build an ephemeral Postgres from the uploaded CSV.
    // It is never persisted — discarded when the request ends.
    const dataset = csv ? await buildDbFromCsv(csv) : undefined;

    const result = await ask(question, dataset);

    // Only log questions against the SAMPLE dataset to the public feed.
    // Never persist anything about a visitor's uploaded data.
    if (!csv) {
      await saveQuery(req, {
        question: result.question,
        sql: result.sql,
        model: result.model,
        row_count: result.rows.length,
      });
    }
    return NextResponse.json({ ...result, source: csv ? "upload" : "sample" });
  } catch (err) {
    const e = err as Error & { sql?: string; attempts?: unknown };
    return NextResponse.json(
      { error: e.message, sql: e.sql ?? null, attempts: e.attempts ?? null },
      { status: 422 },
    );
  }
}
