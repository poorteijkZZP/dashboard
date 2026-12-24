#!/usr/bin/env bash
# Draait schema.sql twee keer op een lege Postgres en controleert het vastzetten. Verbinding via PG*-variabelen.
set -euo pipefail
cd "$(dirname "$0")/.."
Q() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }
Q <<'SQL'
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key, email text);
create or replace function auth.uid() returns uuid language sql stable as 'select null::uuid';
create or replace function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;
do $$ begin create publication supabase_realtime; exception when duplicate_object then null; end $$;
SQL
Q -f supabase/schema.sql >/dev/null 2>&1 || Q -f supabase/schema.sql
Q -f supabase/schema.sql >/dev/null
Q <<'SQL'
insert into public.klanten (naam) values ('Testklant vastzetten');
insert into public.jaardossier (klant_id, jaar, fp) select id, 2026, '{"resultaat":"1"}' from public.klanten where naam = 'Testklant vastzetten';
update public.jaardossier set vast = '{"wie":"test"}' where jaar = 2026;
update public.jaardossier set pdf = '{"wie":"test"}' where jaar = 2026;
do $$ begin
  begin
    update public.jaardossier set fp = '{"resultaat":"2"}' where jaar = 2026;
    raise exception 'FOUT: vastgezet dossier kon worden gewijzigd';
  exception when raise_exception then if sqlerrm like 'FOUT%' then raise; end if; end;
end $$;
update public.jaardossier set vast = null where jaar = 2026;
update public.jaardossier set fp = '{"resultaat":"2"}' where jaar = 2026;
do $$ begin assert (select fp->>'resultaat' from public.jaardossier where jaar = 2026) = '2'; end $$;
delete from public.klanten where naam = 'Testklant vastzetten';
SQL
echo "Database: goed"
