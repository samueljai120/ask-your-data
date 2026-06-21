/**
 * Eval runner. Usage:  pnpm eval
 *
 * Runs each case through the real agent (NL -> SQL -> guardrail -> Postgres),
 * grades the result, and prints a pass/fail scoreboard with the SQL produced.
 * Requires OPENROUTER_API_KEY in the environment.
 *
 * This is the artifact that separates "AI engineer" from "person who called an
 * API once": a repeatable, gradable harness over the agent's behavior.
 */
import { ask } from "../src/lib/agent";
import { CASES } from "./cases";

async function main() {
  let passed = 0;
  const started = Date.now();

  for (const c of CASES) {
    try {
      const res = await ask(c.question);
      const failure = c.check(res.rows);
      if (failure) {
        console.log(`✗ ${c.name}\n    ${failure}\n    sql: ${res.sql}`);
      } else {
        passed++;
        console.log(`✓ ${c.name}  (${res.model})`);
      }
    } catch (err) {
      console.log(`✗ ${c.name}\n    threw: ${(err as Error).message}`);
    }
  }

  const secs = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`\n${passed}/${CASES.length} passed in ${secs}s`);
  process.exit(passed === CASES.length ? 0 : 1);
}

main();
