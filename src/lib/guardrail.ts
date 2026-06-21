/**
 * SQL safety guardrail — the security centerpiece of this demo.
 *
 * Principle: NEVER trust the LLM to "only write SELECTs." We enforce read-only
 * by inspecting the generated SQL ourselves. If this check fails, the query is
 * rejected and never reaches the database — defense that does not depend on the
 * model behaving.
 *
 * This is intentionally conservative (allowlist-first): a single read-only
 * statement, no stacked queries, no data-modifying or schema-modifying verbs.
 *
 * Limitation (called out honestly): this is a lexical check, not a full SQL
 * parser. For a hardened production system you would parse to an AST
 * (e.g. pgsql-ast-parser) and/or run as a role with read-only grants. Both are
 * noted as the next step in the README.
 */

const FORBIDDEN = [
  "insert",
  "update",
  "delete",
  "drop",
  "alter",
  "create",
  "truncate",
  "grant",
  "revoke",
  "copy",
  "merge",
  "call",
  "execute",
  "vacuum",
  "attach",
  "set",
  "begin",
  "commit",
  "rollback",
  "pg_sleep",
];

export type GuardResult =
  | { ok: true; sql: string }
  | { ok: false; reason: string };

export function guardSql(raw: string): GuardResult {
  let sql = raw.trim();

  // Strip a single trailing semicolon (a normal, harmless terminator).
  sql = sql.replace(/;\s*$/, "");

  if (!sql) return { ok: false, reason: "Empty query." };

  // No stacked statements — any remaining semicolon means multiple statements.
  if (sql.includes(";")) {
    return { ok: false, reason: "Multiple statements are not allowed." };
  }

  // Must be a read: SELECT, or a WITH (CTE) that resolves to a SELECT.
  if (!/^(select|with)\b/i.test(sql)) {
    return { ok: false, reason: "Only SELECT queries are allowed." };
  }

  // Block data/schema-modifying or session verbs as whole words.
  const lower = sql.toLowerCase();
  for (const word of FORBIDDEN) {
    const re = new RegExp(`\\b${word}\\b`, "i");
    if (re.test(lower)) {
      return { ok: false, reason: `Disallowed keyword: ${word.toUpperCase()}.` };
    }
  }

  // Block "SELECT ... INTO" (writes a new table).
  if (/\binto\b/i.test(lower)) {
    return { ok: false, reason: "SELECT ... INTO is not allowed." };
  }

  return { ok: true, sql };
}
