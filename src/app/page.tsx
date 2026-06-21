"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Papa from "papaparse";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type ChartSpec = { type: "bar" | "line" | "none"; x: string | null; y: string | null };
type Row = Record<string, unknown>;
type Attempt = { model: string; ok: boolean; error?: string };

type AskResult = {
  question: string;
  sql: string;
  rows: Row[];
  columns: string[];
  explanation: string;
  chart: ChartSpec;
  confidence: number;
  model: string;
  attempts: Attempt[];
  trace: { tokens: number; ms: number; calls: number };
};

type HistoryRow = { id: string; question: string; model: string | null; created_at: string };

const SAMPLES = [
  "What are the top 3 products by revenue?",
  "How many customers signed up each month?",
  "Which country has the most completed orders?",
  "Show revenue by product category.",
];

type Dataset = { name: string; csv: string; columns: string[]; rows: number };

const PILL = "rounded-full px-2.5 py-1 font-mono text-[11px]";

export default function Home() {
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AskResult | null>(null);
  const [error, setError] = useState<{ message: string; sql?: string | null } | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [dataset, setDataset] = useState<Dataset | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function onFile(file: File) {
    if (file.size > 1_000_000) {
      setError({ message: "CSV too large (max 1MB for the demo)." });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const csv = String(reader.result ?? "");
      const parsed = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: true });
      const columns = parsed.meta.fields ?? [];
      if (columns.length === 0) {
        setError({ message: "Couldn't read columns from that CSV." });
        return;
      }
      setError(null);
      setResult(null);
      setDataset({ name: file.name, csv, columns, rows: parsed.data.length });
    };
    reader.readAsText(file);
  }

  const loadHistory = useCallback(async () => {
    try {
      const res = await fetch("/api/history");
      const data = await res.json();
      setHistory(data.rows ?? []);
    } catch {
      // history is non-essential
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function run(q: string) {
    const text = q.trim();
    if (!text || loading) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: text, csv: dataset?.csv ?? null }),
      });
      const data = await res.json();
      if (!res.ok) setError({ message: data.error ?? "Something went wrong.", sql: data.sql });
      else {
        setResult(data);
        loadHistory();
      }
    } catch (e) {
      setError({ message: (e as Error).message });
    } finally {
      setLoading(false);
    }
  }

  const fellBack = result && result.attempts.filter((a) => !a.ok).length > 0;

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-9 px-6 py-16">
      <header className="space-y-3">
        <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-[#9a8868]">
          LeumaStudio · AI Engineering
        </p>
        <h1 className="font-display text-5xl font-medium leading-[1.02] tracking-tight sm:text-6xl">
          Talk to your <span className="gold-mark">data.</span>
        </h1>
        <p className="max-w-xl text-[17px] leading-relaxed text-[#5b554d]">
          Ask in plain English. An agent writes the SQL, a guardrail keeps it read-only, and you get
          a chart back — with the query shown.
        </p>
        <p className="pt-1 font-mono text-[12px] text-[#8a8276]">
          <span className="font-semibold uppercase tracking-[0.14em] text-[#9a8868]">
            Demonstrates
          </span>{" "}
          NL→SQL tool-calling · read-only guardrail · model fallback · eval harness
        </p>
      </header>

      <div className="rounded-2xl border border-dashed border-[#ddd4c4] bg-[#f5f1e8] p-4">
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFile(f);
            e.target.value = "";
          }}
        />
        {dataset ? (
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <div>
              <span className="font-medium text-[#9a8868]">▲ Querying your data:</span>{" "}
              <span className="font-medium">{dataset.name}</span>
              <span className="text-[#8a8276]">
                {" "}
                · {dataset.rows} rows · {dataset.columns.length} columns
              </span>
              <p className="mt-1 truncate text-xs text-[#8a8276]">{dataset.columns.join(", ")}</p>
            </div>
            <button
              type="button"
              onClick={() => setDataset(null)}
              className="rounded-full border border-[#ddd4c4] px-3 py-1 text-xs text-[#5b554d] hover:border-[#9a8868]"
            >
              Use sample instead
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="text-[#5b554d]">
              Querying a <span className="font-medium text-[#171411]">sample shop database</span>.
              Want proof? <span className="font-medium text-[#171411]">Upload your own CSV</span> and
              ask it anything — it&apos;s never stored.
            </span>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="rounded-full bg-[#9a8868] px-4 py-1.5 text-xs font-semibold text-[#FAF8F3] hover:bg-[#857655]"
            >
              Upload CSV
            </button>
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(question);
        }}
        className="space-y-3"
      >
        <div className="flex gap-2">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. What are the top 3 products by revenue?"
            className="flex-1 rounded-xl border border-[#e6e0d6] bg-white px-4 py-3.5 text-sm outline-none focus:border-[#9a8868]"
          />
          <button
            type="submit"
            disabled={loading}
            className="font-display rounded-xl bg-[#171411] px-6 py-3.5 text-[15px] font-medium text-[#FAF8F3] transition hover:bg-[#2a241e] disabled:opacity-50"
          >
            {loading ? "Thinking…" : "Ask"}
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {(dataset
            ? [
                "How many rows are there?",
                `Show the top 10 rows by ${dataset.columns[dataset.columns.length - 1]}`,
                "Summarize this data",
              ]
            : SAMPLES
          ).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setQuestion(s);
                run(s);
              }}
              className="rounded-full border border-[#e6e0d6] bg-white px-3 py-1 text-xs text-[#5b554d] transition hover:border-[#9a8868] hover:text-[#171411]"
            >
              {s}
            </button>
          ))}
        </div>
      </form>

      {error && (
        <div className="rounded-xl border border-[#e2b4a4] bg-[#faece7] p-4 text-sm">
          <p className="font-medium text-[#993c1d]">{error.message}</p>
          {error.sql && (
            <pre className="mt-2 overflow-x-auto rounded bg-white/70 p-3 text-xs text-[#5b554d]">
              {error.sql}
            </pre>
          )}
          <p className="mt-2 text-xs text-[#b06a4d]">
            The guardrail blocks anything that isn&apos;t a single read-only SELECT.
          </p>
        </div>
      )}

      {result && (
        <section className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`${PILL} bg-[#eef2e9] text-[#5b7a3f]`}>answered by {result.model}</span>
            <span
              className={`${PILL} ${
                result.confidence >= 70 ? "bg-[#eef2e9] text-[#5b7a3f]" : "bg-[#faeeda] text-[#854f0b]"
              }`}
              title={
                result.confidence < 70
                  ? "Low confidence — verify the SQL below."
                  : "Confidence the SQL answers the question."
              }
            >
              confidence {result.confidence}%{result.confidence < 70 ? " · verify" : ""}
            </span>
            {fellBack && (
              <span className={`${PILL} bg-[#faeeda] text-[#854f0b]`}>
                {result.attempts.filter((a) => !a.ok).length} model(s) rate-limited → fell back
              </span>
            )}
            {result.trace && (
              <span
                className={`${PILL} bg-[#f3eee4] text-[#8a8276]`}
                title={`${result.trace.calls} LLM call(s)`}
              >
                {result.trace.tokens.toLocaleString()} tok · {result.trace.ms}ms · ~$
                {((result.trace.tokens / 1_000_000) * 0.45).toFixed(5)}
              </span>
            )}
          </div>

          <p className="font-display text-2xl leading-snug text-[#171411]">{result.explanation}</p>

          {result.chart.type !== "none" && result.chart.x && result.chart.y ? (
            <div className="grid items-start gap-4 sm:grid-cols-[1.6fr_1fr]">
              <ChartView rows={result.rows} chart={result.chart} />
              <TopMetric rows={result.rows} chart={result.chart} />
            </div>
          ) : null}

          <ResultTable rows={result.rows} columns={result.columns} />

          <details className="group overflow-hidden rounded-xl border border-[#ece6db] bg-white">
            <summary className="cursor-pointer select-none px-4 py-3 text-sm text-[#5b554d]">
              Show the SQL it ran
            </summary>
            <pre className="overflow-x-auto border-t border-[#ece6db] bg-[#f6f2ea] p-4 font-mono text-xs text-[#5b554d]">
              {result.sql}
            </pre>
          </details>
        </section>
      )}

      {history.length > 0 && (
        <section className="space-y-3 border-t border-[#ece6db] pt-8">
          <h2 className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#9a8868]">
            Recent questions
          </h2>
          <p className="text-xs text-[#8a8276]">
            Persisted in Supabase (Postgres + RLS). Reads use the public-read policy; writes go only
            through the server&apos;s service-role client.
          </p>
          <ul className="divide-y divide-[#ece6db]">
            {history.map((h) => (
              <li key={h.id}>
                <button
                  type="button"
                  onClick={() => {
                    setQuestion(h.question);
                    run(h.question);
                  }}
                  className="flex w-full items-center justify-between gap-4 py-2 text-left text-sm text-[#5b554d] transition hover:text-[#171411]"
                >
                  <span className="truncate">{h.question}</span>
                  {h.model && <span className="shrink-0 font-mono text-xs text-[#a59c8d]">{h.model}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

/** The bold moment — a tilted gold card highlighting the top value. */
function TopMetric({ rows, chart }: { rows: Row[]; chart: ChartSpec }) {
  const x = chart.x as string;
  const y = chart.y as string;
  const nums = rows
    .map((r) => ({ label: String(r[x]), val: Number(r[y]) }))
    .filter((d) => Number.isFinite(d.val));
  if (nums.length === 0) return null;
  const top = nums.reduce((a, b) => (b.val > a.val ? b : a));
  const fmt = top.val >= 1000 ? top.val.toLocaleString() : String(top.val);
  return (
    <div className="rotate-[1.6deg] rounded-2xl bg-[#9a8868] p-5 text-[#FAF8F3] shadow-[0_18px_40px_-22px_rgba(154,136,104,0.7)]">
      <p className="font-mono text-[10px] uppercase tracking-[0.14em] opacity-75">top · {y}</p>
      <p className="font-display mt-1 text-5xl font-medium leading-none">{fmt}</p>
      <p className="mt-1.5 truncate text-xs opacity-85">{top.label}</p>
    </div>
  );
}

function ChartView({ rows, chart }: { rows: Row[]; chart: ChartSpec }) {
  const x = chart.x as string;
  const y = chart.y as string;
  const data = rows.map((r) => ({ ...r, [y]: Number(r[y]) }));
  const axis = { stroke: "#a59c8d", fontSize: 12 };
  return (
    <div className="h-72 w-full rounded-2xl border border-[#ece6db] bg-white p-4">
      <ResponsiveContainer width="100%" height="100%">
        {chart.type === "line" ? (
          <LineChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0ebe1" />
            <XAxis dataKey={x} {...axis} />
            <YAxis {...axis} />
            <Tooltip contentStyle={{ background: "#fff", border: "1px solid #ece6db", borderRadius: 8 }} />
            <Line type="monotone" dataKey={y} stroke="#9a8868" strokeWidth={2} dot={false} />
          </LineChart>
        ) : (
          <BarChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#f0ebe1" />
            <XAxis dataKey={x} {...axis} />
            <YAxis {...axis} />
            <Tooltip
              cursor={{ fill: "#f6f2ea" }}
              contentStyle={{ background: "#fff", border: "1px solid #ece6db", borderRadius: 8 }}
            />
            <Bar dataKey={y} fill="#9a8868" radius={[5, 5, 0, 0]} />
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

function ResultTable({ rows, columns }: { rows: Row[]; columns: string[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-[#8a8276]">No rows returned.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-xl border border-[#ece6db] bg-white">
      <table className="w-full text-left text-sm">
        <thead className="bg-[#f6f2ea] text-[#8a8276]">
          <tr>
            {columns.map((c) => (
              <th key={c} className="px-4 py-2 font-medium">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, 50).map((r, i) => (
            <tr key={i} className="border-t border-[#f0ebe1]">
              {columns.map((c) => (
                <td key={c} className="px-4 py-2 text-[#3a352e]">
                  {String(r[c])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
