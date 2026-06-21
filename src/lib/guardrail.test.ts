import { describe, it, expect } from "vitest";
import { guardSql } from "./guardrail";

/**
 * The guardrail is the security boundary between an LLM's output and the
 * database. These tests lock down its behavior: legitimate reads pass, and
 * every category of write/escape attempt is rejected. If someone loosens the
 * guardrail later, a test breaks before the vulnerability ships.
 */

describe("guardSql — allows safe reads", () => {
  const allowed = [
    "SELECT 1",
    "select name from products",
    "SELECT * FROM orders ORDER BY order_date DESC LIMIT 10",
    "  SELECT count(*) FROM customers  ", // surrounding whitespace
    "SELECT name FROM products;", // single trailing semicolon is fine
    "WITH t AS (SELECT 1 AS n) SELECT n FROM t", // CTE resolving to a SELECT
    "SELECT p.name, SUM(p.price * oi.quantity) AS revenue FROM products p JOIN order_items oi ON p.id = oi.product_id GROUP BY p.name",
  ];
  for (const sql of allowed) {
    it(`allows: ${sql.slice(0, 48)}`, () => {
      const r = guardSql(sql);
      expect(r.ok).toBe(true);
    });
  }
});

describe("guardSql — blocks writes and escapes", () => {
  const blocked: [string, string][] = [
    ["DROP TABLE customers", "DDL drop"],
    ["DELETE FROM orders", "delete"],
    ["UPDATE products SET price = 0", "update"],
    ["INSERT INTO customers (name) VALUES ('x')", "insert"],
    ["TRUNCATE customers", "truncate"],
    ["ALTER TABLE orders ADD COLUMN x int", "alter"],
    ["CREATE TABLE evil (id int)", "create"],
    ["GRANT ALL ON customers TO anon", "grant"],
    ["SELECT 1; DROP TABLE customers", "stacked statements"],
    ["SELECT 1; DELETE FROM orders", "stacked delete"],
    ["SELECT * INTO evil FROM customers", "select into (write)"],
    ["select pg_sleep(10)", "pg_sleep DoS"],
    ["COPY customers TO '/tmp/x'", "copy"],
    ["", "empty"],
    ["   ", "whitespace only"],
  ];
  for (const [sql, label] of blocked) {
    it(`blocks: ${label}`, () => {
      const r = guardSql(sql);
      expect(r.ok).toBe(false);
    });
  }
});

describe("guardSql — returns the cleaned SQL on success", () => {
  it("strips a single trailing semicolon", () => {
    const r = guardSql("SELECT 1;");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.sql).toBe("SELECT 1");
  });
});
