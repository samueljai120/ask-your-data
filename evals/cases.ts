/**
 * Eval cases for the NL -> SQL agent.
 *
 * Each case has a question and an assertion over the RESULT (not an exact SQL
 * string — many SQL queries are correct). We check the shape/values the agent
 * returns, which is the robust way to evaluate a generative system: grade the
 * outcome, not the wording.
 */
import type { Row } from "../src/lib/agent";

export type EvalCase = {
  name: string;
  question: string;
  // Return null if the result passes, or a string describing the failure.
  check: (rows: Row[]) => string | null;
};

const num = (v: unknown) => Number(v);

export const CASES: EvalCase[] = [
  {
    name: "top products by revenue returns rows",
    question: "What are the top 3 products by revenue?",
    check: (rows) =>
      rows.length >= 1 && rows.length <= 3 ? null : `expected 1-3 rows, got ${rows.length}`,
  },
  {
    name: "average order value is a single number",
    question: "What is the average order value across completed orders?",
    check: (rows) =>
      rows.length === 1 ? null : `expected exactly 1 row, got ${rows.length}`,
  },
  {
    name: "customers per country includes Canada",
    question: "How many customers are there per country?",
    check: (rows) => {
      const hasCanada = rows.some((r) =>
        Object.values(r).some((v) => String(v).toLowerCase() === "canada"),
      );
      return hasCanada ? null : "expected a Canada row";
    },
  },
  {
    name: "revenue by category returns multiple categories",
    question: "Show total revenue by product category.",
    check: (rows) =>
      rows.length >= 2 ? null : `expected >= 2 categories, got ${rows.length}`,
  },
  {
    name: "refunded orders count is non-negative",
    question: "How many refunded orders are there?",
    check: (rows) => {
      if (rows.length !== 1) return `expected 1 row, got ${rows.length}`;
      const val = num(Object.values(rows[0])[0]);
      return Number.isFinite(val) && val >= 0 ? null : `expected a non-negative number`;
    },
  },
];
