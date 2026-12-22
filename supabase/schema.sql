-- Real Estate Investor Toolkit — backend schema.
-- Paste into the Supabase SQL editor and run. Safe to re-run, and safe to run
-- against a database that predates the `kind` column.
--
-- One row per (user, tool, deal name). The whole deal state rides in `data` as
-- jsonb so a calculator can gain fields without a migration. Row-level security
-- is the only thing standing between users' data and the publishable key that
-- ships in the browser bundle — every policy below is load-bearing.
--
-- `kind` names the tool that owns the row. It exists because every tool uses the
-- property address as the deal title, so without it the same house underwritten
-- as a rental and as a flip would collide on (user_id, name) — one save would
-- overwrite the other, and mergeDeals() would treat two unrelated underwrites as
-- two versions of one deal.

create table if not exists public.deals (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  kind        text not null default 'rental',
  name        text not null,
  data        jsonb not null,
  updated_at  timestamptz not null default now(),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Migration for databases created before `kind` existed.
-- `create table if not exists` above is a no-op on an existing table, so the
-- column, the constraint swap and the index all have to be done explicitly.
-- Every statement here is idempotent.
-- ---------------------------------------------------------------------------

-- Existing rows are all rentals — the default backfills them in place.
alter table public.deals add column if not exists kind text not null default 'rental';

-- Guard against a typo'd kind silently creating a phantom deal list that the
-- UI would never show. Adding a tool means adding its slug here.
-- 'property' is the Portfolio page: one row per property the user owns.
alter table public.deals drop constraint if exists deals_kind_check;
alter table public.deals add  constraint deals_kind_check check (kind in ('rental', 'flip', 'property'));

-- The uniqueness rule moves from (user, name) to (user, tool, name). Dropping
-- the old constraint first is what lets one address exist as both a rental deal
-- and a flip deal.
alter table public.deals drop constraint if exists deals_user_name_key;
alter table public.deals drop constraint if exists deals_user_kind_name_key;
alter table public.deals add  constraint deals_user_kind_name_key unique (user_id, kind, name);

-- Every query filters by user and tool together. This index serves those and,
-- on its user_id prefix, any query that filters by user alone — so the old
-- user_id-only index is redundant.
create index if not exists deals_user_kind_idx on public.deals (user_id, kind);
drop index if exists public.deals_user_id_idx;

alter table public.deals enable row level security;

-- Four explicit policies rather than one FOR ALL: with_check on insert/update
-- is what stops a client from writing rows owned by someone else. `kind` needs
-- no policy of its own — it partitions one user's own rows, it isn't a
-- security boundary between users.
drop policy if exists "deals: read own"   on public.deals;
drop policy if exists "deals: insert own" on public.deals;
drop policy if exists "deals: update own" on public.deals;
drop policy if exists "deals: delete own" on public.deals;

create policy "deals: read own"   on public.deals for select using (auth.uid() = user_id);
create policy "deals: insert own" on public.deals for insert with check (auth.uid() = user_id);
create policy "deals: update own" on public.deals for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "deals: delete own" on public.deals for delete using (auth.uid() = user_id);

-- keep updated_at honest even if a client forgets to send it
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists deals_touch_updated_at on public.deals;
create trigger deals_touch_updated_at
  before update on public.deals
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Multifamily Underwriter.
--
-- Its deals get their own table because they are keyed by id, not by name: two
-- deals may share a name, and Claude writes to them as well as the page. The
-- id is made by whoever creates the deal and is the same inside `data`.
-- `data` never holds tenant names; the app drops them before saving.
-- ---------------------------------------------------------------------------
create table if not exists public.multifamily_deals (
  id          uuid primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  name        text not null default '',
  data        jsonb not null,
  updated_at  timestamptz not null default now(),
  created_at  timestamptz not null default now()
);
create index if not exists multifamily_deals_user_idx on public.multifamily_deals (user_id, updated_at desc);

-- One row of page settings per user: the targets every deal is tested against.
create table if not exists public.multifamily_settings (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  data        jsonb not null,
  updated_at  timestamptz not null default now()
);

alter table public.multifamily_deals    enable row level security;
alter table public.multifamily_settings enable row level security;

drop policy if exists "multifamily_deals: own rows"    on public.multifamily_deals;
drop policy if exists "multifamily_settings: own rows" on public.multifamily_settings;
create policy "multifamily_deals: own rows"    on public.multifamily_deals
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "multifamily_settings: own rows" on public.multifamily_settings
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- A connected app (Claude, through the online connection) signs in with a
-- token that carries a client_id; the website's own token has none. An app may
-- read and fill in multifamily deals and read the targets. These rules narrow
-- the ones above: it cannot delete a deal, change the targets, or reach the
-- Rental, Flip and Portfolio data or the photos.
create or replace function public.is_connected_app()
returns boolean language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'client_id', '') <> ''
$$;

drop policy if exists "multifamily_deals: no delete by apps"     on public.multifamily_deals;
drop policy if exists "multifamily_settings: no insert by apps"  on public.multifamily_settings;
drop policy if exists "multifamily_settings: no update by apps"  on public.multifamily_settings;
drop policy if exists "multifamily_settings: no delete by apps"  on public.multifamily_settings;
drop policy if exists "deals: website only"                      on public.deals;
create policy "multifamily_deals: no delete by apps"    on public.multifamily_deals    as restrictive for delete using (not public.is_connected_app());
create policy "multifamily_settings: no insert by apps" on public.multifamily_settings as restrictive for insert with check (not public.is_connected_app());
create policy "multifamily_settings: no update by apps" on public.multifamily_settings as restrictive for update using (not public.is_connected_app());
create policy "multifamily_settings: no delete by apps" on public.multifamily_settings as restrictive for delete using (not public.is_connected_app());
create policy "deals: website only"                     on public.deals                as restrictive for all    using (not public.is_connected_app());

grant select, insert, update, delete on public.multifamily_deals, public.multifamily_settings to authenticated;

drop trigger if exists multifamily_deals_touch_updated_at on public.multifamily_deals;
create trigger multifamily_deals_touch_updated_at
  before update on public.multifamily_deals
  for each row execute function public.touch_updated_at();
drop trigger if exists multifamily_settings_touch_updated_at on public.multifamily_settings;
create trigger multifamily_settings_touch_updated_at
  before update on public.multifamily_settings
  for each row execute function public.touch_updated_at();

-- One photo per deal, in a private bucket. Files live under the owner's id
-- (<user id>/<deal id>/<time>.jpg), and the page shows them by signed link.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('deal-photos', 'deal-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "deal-photos: own files" on storage.objects;
create policy "deal-photos: own files" on storage.objects
  for all to authenticated
  using (bucket_id = 'deal-photos' and (storage.foldername(name))[1] = auth.uid()::text and not public.is_connected_app())
  with check (bucket_id = 'deal-photos' and (storage.foldername(name))[1] = auth.uid()::text and not public.is_connected_app());
