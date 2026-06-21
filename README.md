# Ask-Your-Data

Ask a question in plain English → an LLM agent writes SQL → a guardrail verifies it's
read-only → it runs against a real Postgres database → you get a chart, a written
explanation, and the exact SQL that ran.

**Live demo:** https://ask-your-data-xi.vercel.app
**Part of:** [LeumaStudio.com](https://leumastudio.com) portfolio

---

## Why this exists

This is an AI-engineering demo built to show the parts that matter in production, not a
chatbot wrapper:

| Concern | How it's handled | Where |
|---|---|---|
| **Safety** | The LLM is never trusted to "only write SELECTs." Generated SQL is inspected by a guardrail (single statement, read-only, no DDL/DML) **before** it touches the DB. | [`src/lib/guardrail.ts`](src/lib/guardrail.ts) |
| **Resilience** | OpenRouter client rotates through a free → cheap model chain. If a model is rate-limited, it falls back to the next and the UI shows which model answered. | [`src/lib/llm.ts`](src/lib/llm.ts) |
| **Agent loop** | NL → SQL → validate → execute → explain, each step independently inspectable. | [`src/lib/agent.ts`](src/lib/agent.ts) |
| **Evaluation** | A repeatable eval harness grades the agent on outcomes (result shape/values), not exact SQL strings. | [`evals/`](evals/) |
| **Portability** | Local Postgres via **PGlite** (Postgres-in-WASM) — zero setup to run; swap to managed Postgres/Supabase with a connection change. | [`src/lib/db.ts`](src/lib/db.ts) |

## Architecture

```
question ──> generateSql() ──> guardSql() ──> Postgres (PGlite) ──> explain() ──> UI
              (LLM, temp 0)    (read-only      (real SQL exec)      (LLM → JSON:
                                check, blocks                        summary + chart spec)
                                stacked/DDL/DML)
```

The guardrail is the security centerpiece: defense that **does not depend on the model
behaving**. It's a conservative lexical check today; the honest next step for hardening is
an AST parse (e.g. `pgsql-ast-parser`) plus a read-only DB role.

## Run locally

```bash
pnpm install
cp .env.example .env.local   # add your OPENROUTER_API_KEY
pnpm dev                     # http://localhost:3000
```

Get a free OpenRouter key at https://openrouter.ai/keys. **The default model chain is
free-first** (`openai/gpt-oss-120b:free` → `google/gemma-4-31b-it:free` → … ) with a cheap
paid model as a last-resort backstop — so the demo runs at **$0** as long as a free tier is
up, and the fallback rotation keeps it answering when one isn't.

## Eval the agent

```bash
pnpm eval     # runs evals/cases.ts through the real agent, prints pass/fail + SQL
```

## Tech

Next.js (App Router) · TypeScript · PGlite (Postgres/WASM) · OpenRouter · Recharts · Zod

## The sample dataset

A small e-commerce schema — `customers`, `products`, `orders`, `order_items` — seeded in
[`src/lib/db.ts`](src/lib/db.ts). Try: _"top 3 products by revenue"_, _"customers per
month"_, _"revenue by category"_.
