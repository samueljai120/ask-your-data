/**
 * Human/LLM-readable description of the database the agent is allowed to query.
 * Kept in sync with the seed in db.ts. The agent is given ONLY this — it never
 * sees real rows when generating SQL, which keeps prompts small and avoids
 * leaking data into the model context.
 */
export const SCHEMA_DESCRIPTION = `
Tables (PostgreSQL):

customers(id, name, country, signup_date DATE)
products(id, name, category, price NUMERIC)
orders(id, customer_id -> customers.id, order_date DATE, status TEXT)   -- status in ('completed','pending','refunded')
order_items(id, order_id -> orders.id, product_id -> products.id, quantity INTEGER)

Revenue of an order item = products.price * order_items.quantity.
Only 'completed' orders count as realized revenue unless asked otherwise.
`.trim();

export const SAMPLE_QUESTIONS = [
  "What are the top 3 products by revenue?",
  "How many customers signed up each month?",
  "Which country has the most completed orders?",
  "What is the average order value?",
  "Show revenue by product category.",
];
