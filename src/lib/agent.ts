import { z } from "zod";
import type { PGlite } from "@electric-sql/pglite";
import { getDb } from "./db";
import { guardSql } from "./guardrail";
import { chat, type ChatResult } from "./llm";
import { SCHEMA_DESCRIPTION } from "./schema";

/**
 * The NL -> SQL -> result -> explanation agent loop.
 *
 * Step 1: model writes a single read-only SQL query from the question + schema.
 * Step 2: guardrail validates it (read-only, single statement) BEFORE execution.
 * Step 3: run it against Postgres (PGlite).
 * Step 4: model explains the result and proposes a chart mapping.
 *
 * Each step is independently inspectable, which is what makes the whole thing
 * defensible in an interview: you can point at exactly where SQL is generated,
 * where it's validated, and where results are summarized.
 */

export type Row = Record<string, unknown>;

export type ChartSpec = {
  type: "bar" | "line" | "none";
  x: string | null;
  y: string | null;
};

export type AskResult = {
  question: string;
  sql: string;
  rows: Row[];
  columns: string[];
  explanation: string;
  chart: ChartSpec;
  confidence: number; // 0-100, the agent's confidence the SQL answers the question
  model: string; // model that answered (last step)
  attempts: ChatResult["attempts"];
  trace: { tokens: number; ms: number; calls: number }; // observability
};

function stripFences(s: string): string {
  // Models often wrap SQL in ```sql ... ``` — pull it out.
  const fenced = s.match(/```(?:sql)?\s*([\s\S]*?)```/i);
  return (fenced ? fenced[1] : s).trim();
}

async function generateSql(
  question: string,
  schema: string,
  correction?: { sql: string; error: string },
): Promise<ChatResult> {
  const userContent = correction
    ? `${question}\n\nYour previous query failed:\n${correction.sql}\nError: ${correction.error}\nReturn a corrected query.`
    : question;
  return chat(
    [
      {
        role: "system",
        content:
          "You are a careful data analyst. Given a Postgres schema and a question, " +
          "return ONE read-only SQL SELECT query that answers it. " +
          "Rules: SELECT only; no INSERT/UPDATE/DELETE/DDL; a single statement; " +
          "define every table alias you reference; no trailing semicolon needed. " +
          "Return ONLY the SQL, no prose.\n\n" +
          `Schema:\n${schema}`,
      },
      { role: "user", content: userContent },
    ],
    { temperature: 0 },
  );
}

const explainSchema = z.object({
  explanation: z.string(),
  confidence: z.number().min(0).max(100).optional(),
  chart: z.object({
    type: z.enum(["bar", "line", "none"]),
    x: z.string().nullable(),
    y: z.string().nullable(),
  }),
});

async function explain(
  question: string,
  sql: string,
  rows: Row[],
  columns: string[],
): Promise<{ explanation: string; chart: ChartSpec; confidence: number; result: ChatResult }> {
  const sample = rows.slice(0, 20);
  const result = await chat(
    [
      {
        role: "system",
        content:
          "You explain query results to a non-technical reader in 1-2 sentences, " +
          "propose how to chart them, and rate your confidence that the SQL correctly answers " +
          "the question (0-100; lower if the question is ambiguous or the result looks wrong). " +
          "Respond as JSON: " +
          '{"explanation": string, "confidence": number, "chart": {"type": "bar"|"line"|"none", "x": column|null, "y": column|null}}. ' +
          "Choose x as the category/time column and y as the numeric measure. " +
          "Use 'none' if a chart would not help (e.g. a single number).",
      },
      {
        role: "user",
        content: JSON.stringify({ question, sql, columns, rows: sample }),
      },
    ],
    { temperature: 0, json: true },
  );

  try {
    const parsed = explainSchema.parse(JSON.parse(result.content));
    // Only keep a chart if its keys actually exist in the columns.
    const chart =
      parsed.chart.type !== "none" &&
      parsed.chart.x &&
      parsed.chart.y &&
      columns.includes(parsed.chart.x) &&
      columns.includes(parsed.chart.y)
        ? parsed.chart
        : { type: "none" as const, x: null, y: null };
    return { explanation: parsed.explanation, chart, confidence: parsed.confidence ?? 85, result };
  } catch {
    return {
      explanation: "Here are the results.",
      chart: { type: "none", x: null, y: null },
      confidence: 70,
      result,
    };
  }
}

export async function ask(
  question: string,
  dataset?: { db: PGlite; schema: string },
): Promise<AskResult> {
  const schema = dataset?.schema ?? SCHEMA_DESCRIPTION;
  const t0 = Date.now();
  let tokens = 0;
  let calls = 0;
  const sqlGen = await generateSql(question, schema);
  tokens += sqlGen.tokens ?? 0;
  calls++;
  const candidate = stripFences(sqlGen.content);

  const guard = guardSql(candidate);
  if (!guard.ok) {
    const err = new Error(`Query rejected by guardrail: ${guard.reason}`);
    (err as Error & { sql?: string }).sql = candidate;
    throw err;
  }

  const db = dataset?.db ?? (await getDb());
  let activeSql = guard.sql;
  let res;
  try {
    res = await db.query<Row>(activeSql);
  } catch (execErr) {
    // Self-correct once: feed the Postgres error back and regenerate.
    const fix = await generateSql(question, schema, {
      sql: activeSql,
      error: (execErr as Error).message,
    });
    const guard2 = guardSql(stripFences(fix.content));
    if (!guard2.ok) {
      const err = new Error(`Query rejected by guardrail: ${guard2.reason}`);
      (err as Error & { sql?: string }).sql = stripFences(fix.content);
      throw err;
    }
    activeSql = guard2.sql;
    sqlGen.attempts.push(...fix.attempts);
    tokens += fix.tokens ?? 0;
    calls++;
    res = await db.query<Row>(activeSql); // if it still fails, surface it
  }
  const rows = res.rows;
  const columns = res.fields.map((f) => f.name);

  const { explanation, chart, confidence, result } = await explain(
    question,
    activeSql,
    rows,
    columns,
  );
  tokens += result.tokens ?? 0;
  calls++;

  return {
    question,
    sql: activeSql,
    trace: { tokens, ms: Date.now() - t0, calls },
    rows,
    columns,
    explanation,
    chart,
    confidence,
    model: result.model,
    attempts: [...sqlGen.attempts, ...result.attempts],
  };
}
