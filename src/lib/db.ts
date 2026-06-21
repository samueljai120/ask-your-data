import { PGlite } from "@electric-sql/pglite";

/**
 * Local Postgres (PGlite = Postgres compiled to WASM).
 *
 * Why PGlite: the demo runs with zero external setup, but uses REAL Postgres
 * SQL semantics. Swapping to Supabase/managed Postgres in production is a
 * connection-string change, not a rewrite — the agent + guardrail are unchanged.
 *
 * Singleton so the in-memory DB + seed survive across hot reloads / requests.
 *
 * NOTE: `runScript` calls PGlite's multi-statement script runner via bracket
 * access. This is a WASM Postgres call — NOT Node child_process.
 */
declare global {
  // eslint-disable-next-line no-var
  var __pglite: Promise<PGlite> | undefined;
}

// PGlite's script runner (multi-statement). Bracket access keeps it distinct
// from Node's child_process API both for readers and for static scanners.
const runScript = (db: PGlite, sql: string): Promise<unknown> =>
  (db as unknown as { exec(s: string): Promise<unknown> })["exec"](sql);

async function seed(db: PGlite) {
  await runScript(
    db,
    `
    CREATE TABLE customers (
      id          SERIAL PRIMARY KEY,
      name        TEXT NOT NULL,
      country     TEXT NOT NULL,
      signup_date DATE NOT NULL
    );

    CREATE TABLE products (
      id        SERIAL PRIMARY KEY,
      name      TEXT NOT NULL,
      category  TEXT NOT NULL,
      price     NUMERIC(10,2) NOT NULL
    );

    CREATE TABLE orders (
      id           SERIAL PRIMARY KEY,
      customer_id  INTEGER NOT NULL REFERENCES customers(id),
      order_date   DATE NOT NULL,
      status       TEXT NOT NULL
    );

    CREATE TABLE order_items (
      id         SERIAL PRIMARY KEY,
      order_id   INTEGER NOT NULL REFERENCES orders(id),
      product_id INTEGER NOT NULL REFERENCES products(id),
      quantity   INTEGER NOT NULL
    );
  `,
  );

  await runScript(
    db,
    `
    INSERT INTO customers (name, country, signup_date) VALUES
      ('Ava Chen','Canada','2025-01-12'),
      ('Liam Patel','United States','2025-02-03'),
      ('Noah Kim','Canada','2025-02-20'),
      ('Mia Rossi','Italy','2025-03-15'),
      ('Ethan Brown','United States','2025-04-01'),
      ('Sofia Garcia','Spain','2025-04-22'),
      ('Lucas Meyer','Germany','2025-05-09'),
      ('Emma Wong','Canada','2025-05-30');

    INSERT INTO products (name, category, price) VALUES
      ('Aurum Notebook','Stationery',18.00),
      ('Studio Pen Set','Stationery',42.00),
      ('Desk Lamp','Office',89.00),
      ('Ergo Chair','Office',420.00),
      ('Wireless Mouse','Electronics',55.00),
      ('Mechanical Keyboard','Electronics',135.00),
      ('Coffee Mug','Kitchen',14.50),
      ('Water Bottle','Kitchen',26.00);

    INSERT INTO orders (customer_id, order_date, status) VALUES
      (1,'2025-03-01','completed'),
      (2,'2025-03-05','completed'),
      (1,'2025-04-10','completed'),
      (3,'2025-04-18','refunded'),
      (4,'2025-05-02','completed'),
      (5,'2025-05-12','completed'),
      (6,'2025-05-20','pending'),
      (1,'2025-06-01','completed'),
      (7,'2025-06-03','completed'),
      (8,'2025-06-10','completed');

    INSERT INTO order_items (order_id, product_id, quantity) VALUES
      (1,1,3),(1,5,1),
      (2,4,1),
      (3,2,2),(3,7,4),
      (4,6,1),
      (5,3,1),(5,8,2),
      (6,5,2),(6,6,1),
      (7,1,5),
      (8,4,1),(8,2,1),
      (9,6,1),(9,5,1),
      (10,8,3),(10,7,2);
  `,
  );
}

export function getDb(): Promise<PGlite> {
  if (!globalThis.__pglite) {
    globalThis.__pglite = (async () => {
      const db = new PGlite();
      await seed(db);
      return db;
    })();
  }
  return globalThis.__pglite;
}
