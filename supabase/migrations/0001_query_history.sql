-- Query history for Ask-Your-Data.
--
-- Security design (worth explaining in an interview):
--   * RLS is ON.
--   * A public SELECT policy lets the publishable (anon) client read the recent
--     feed — safe, this data is non-sensitive demo telemetry.
--   * There is intentionally NO insert/update/delete policy. Writes therefore
--     succeed ONLY through the service-role client (supabaseAdmin), which
--     bypasses RLS. So the browser can read history but can never forge or
--     delete rows — only our server can write.

create table if not exists public.query_history (
  id         uuid primary key default gen_random_uuid(),
  question   text not null,
  sql        text not null,
  model      text,
  row_count  integer,
  created_at timestamptz not null default now()
);

alter table public.query_history enable row level security;

drop policy if exists "public can read recent history" on public.query_history;
create policy "public can read recent history"
  on public.query_history
  for select
  using (true);

create index if not exists query_history_created_at_idx
  on public.query_history (created_at desc);
