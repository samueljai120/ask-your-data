import { PGlite } from "@electric-sql/pglite";
import Papa from "papaparse";

/**
 * Turn an uploaded CSV into an EPHEMERAL in-memory Postgres table named `data`.
 *
 * Stateless by design: a fresh PGlite is built per request from the CSV the
 * browser sends, queried, then discarded. The visitor's data is never persisted
 * server-side — which is both a privacy guarantee and what makes it work on
 * serverless (no shared state between the upload and the question).
 */

export const LIMITS = { maxBytes: 1_000_000, maxRows: 5000, maxCols: 40 };

export type ParsedCsv = {
  columns: { raw: string; id: string; type: "numeric" | "text" }[];
  rows: Record<string, string>[];
};

function sanitizeId(name: string, used: Set<string>): string {
  let id = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  if (!id) id = "col";
  if (/^[0-9]/.test(id)) id = "c_" + id;
  let unique = id;
  let n = 2;
  while (used.has(unique)) unique = `${id}_${n++}`;
  used.add(unique);
  return unique;
}

const isNum = (v: string) => v.trim() !== "" && Number.isFinite(Number(v));

export function parseCsv(text: string): ParsedCsv {
  const out = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
  });
  const rawCols = (out.meta.fields ?? []).slice(0, LIMITS.maxCols);
  if (rawCols.length === 0) throw new Error("No columns found in CSV.");

  const used = new Set<string>();
  const columns = rawCols.map((raw) => ({ raw, id: sanitizeId(raw, used), type: "text" as const }));

  const rows = out.data.slice(0, LIMITS.maxRows);

  // Infer numeric columns: numeric only if every non-empty value parses.
  for (const col of columns) {
    let sawValue = false;
    let allNum = true;
    for (const r of rows) {
      const v = r[col.raw];
      if (v == null || v === "") continue;
      sawValue = true;
      if (!isNum(v)) {
        allNum = false;
        break;
      }
    }
    (col as { type: "numeric" | "text" }).type = sawValue && allNum ? "numeric" : "text";
  }

  return { columns, rows };
}

export async function buildDbFromCsv(
  text: string,
): Promise<{ db: PGlite; schema: string; rowCount: number }> {
  const { columns, rows } = parseCsv(text);
  const db = new PGlite();

  const colDefs = columns.map((c) => `"${c.id}" ${c.type === "numeric" ? "NUMERIC" : "TEXT"}`);
  await db.query(`CREATE TABLE data (${colDefs.join(", ")})`);

  // Parameterized batch inserts — values never interpolated into SQL.
  const colList = columns.map((c) => `"${c.id}"`).join(", ");
  const BATCH = 100;
  for (let i = 0; i < rows.length; i += BATCH) {
    const slice = rows.slice(i, i + BATCH);
    const params: (string | number | null)[] = [];
    const tuples = slice.map((row, ri) => {
      const placeholders = columns.map((c, ci) => {
        const v = row[c.raw];
        const idx = ri * columns.length + ci + 1;
        if (v == null || v === "") params.push(null);
        else if (c.type === "numeric") params.push(Number(v));
        else params.push(v);
        return `$${idx}`;
      });
      return `(${placeholders.join(", ")})`;
    });
    if (tuples.length) {
      await db.query(`INSERT INTO data (${colList}) VALUES ${tuples.join(", ")}`, params);
    }
  }

  const schema = [
    "Table (PostgreSQL): data",
    "Columns:",
    ...columns.map((c) => `  ${c.id} ${c.type.toUpperCase()}${c.raw !== c.id ? `  -- "${c.raw}"` : ""}`),
    `\nThe table has ${rows.length} rows. Query the table named "data".`,
  ].join("\n");

  return { db, schema, rowCount: rows.length };
}
