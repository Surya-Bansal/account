-- ============================================================================
--  Accounts — household expense overview
--
--  Run this ONCE in the Supabase SQL Editor (Project → SQL Editor → New query
--  → paste → Run). It is safe to run again later and safe to use in a project
--  that already has other tables: it only creates objects whose names start
--  with acct_ and it never drops or changes anything else.
--
--  BEFORE RUNNING: edit the two e-mail addresses in step 1 — here in the SQL Editor, not in
--  the file itself, so real addresses never end up in the public repository. Anyone you want
--  to join later is invited from the app (Settings → People and sign-in); they need not be
--  listed here.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 1. Who may sign up.  >>> EDIT THESE TWO E-MAIL ADDRESSES <<<
--    Only these people can create a login; everyone else is rejected.
--    The name, colour and emoji become their profile.
-- ----------------------------------------------------------------------------
create table if not exists public.acct_allowed_emails (
  email            text primary key,
  name             text not null,
  avatar_color     text not null default '#64748b',
  avatar_emoji     text,
  default_currency text not null default 'CAD'
);

insert into public.acct_allowed_emails (email, name, avatar_color, avatar_emoji) values
  ('surya@example.com', 'Surya', '#3b82f6', null),
  ('sahi@example.com',  'Sahi',  '#ec4899', null)
on conflict (email) do nothing;


-- ----------------------------------------------------------------------------
-- 2. Tables
-- ----------------------------------------------------------------------------

-- People: those with a user_id can sign in; the rest are friends tracked on their behalf.
create table if not exists public.acct_profiles (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid unique references auth.users (id) on delete set null,
  name             text not null,
  email            text,
  avatar_color     text not null default '#64748b',
  avatar_emoji     text,
  default_currency text not null default 'CAD',
  created_by       uuid references public.acct_profiles (id) on delete set null,
  archived_at      timestamptz,
  created_at       timestamptz not null default now()
);

create table if not exists public.acct_friendships (
  profile_id uuid not null references public.acct_profiles (id) on delete cascade,
  friend_id  uuid not null references public.acct_profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, friend_id),
  check (profile_id <> friend_id)
);

create table if not exists public.acct_groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  description text,
  kind        text not null default 'other' check (kind in ('home', 'trip', 'other')),
  emoji       text,
  color       text,
  created_by  uuid references public.acct_profiles (id) on delete set null,
  archived_at timestamptz,
  created_at  timestamptz not null default now()
);

create table if not exists public.acct_group_members (
  group_id   uuid not null references public.acct_groups (id) on delete cascade,
  profile_id uuid not null references public.acct_profiles (id) on delete cascade,
  joined_at  timestamptz not null default now(),
  added_by   uuid references public.acct_profiles (id) on delete set null,
  primary key (group_id, profile_id)
);

-- The ways the household pays for things: cash, and each card or account.
create table if not exists public.acct_payment_methods (
  id          uuid primary key,
  label       text not null,
  kind        text not null default 'card' check (kind in ('cash', 'card')),
  color       text not null default '#64748b',
  sort_order  integer not null default 0,
  archived_at timestamptz,
  created_by  uuid references public.acct_profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- The starting list. The ids are fixed so the app can recognise them; rename,
-- hide or add to the list in the app's Settings at any time.
insert into public.acct_payment_methods (id, label, kind, color, sort_order) values
  ('a0000000-0000-4000-8000-000000000001', 'Cash',        'cash', '#64748b', 1),
  ('a0000000-0000-4000-8000-000000000002', 'Scotiabank',  'card', '#dc2626', 2),
  ('a0000000-0000-4000-8000-000000000003', 'PC',          'card', '#16a34a', 3),
  ('a0000000-0000-4000-8000-000000000004', 'Costco CIBC', 'card', '#ea580c', 4),
  ('a0000000-0000-4000-8000-000000000005', 'Walmart',     'card', '#2563eb', 5),
  ('a0000000-0000-4000-8000-000000000006', 'Rogers card', 'card', '#7c3aed', 6)
on conflict (id) do nothing;

-- group_id is null for an expense shared directly with friends (no group).
create table if not exists public.acct_expenses (
  id                uuid primary key default gen_random_uuid(),
  group_id          uuid references public.acct_groups (id) on delete set null,
  description       text not null,
  notes             text,
  amount            numeric(12,2) not null check (amount >= 0),
  currency          char(3) not null default 'CAD',
  category          text not null default 'General',
  expense_date      date not null,
  payer_profile_id  uuid not null references public.acct_profiles (id),
  is_payment        boolean not null default false,
  split_method      text not null default 'equal' check (split_method in ('equal', 'exact', 'percent', 'shares')),
  source            text not null default 'manual' check (source in ('manual', 'csv_import', 'statement_import')),
  import_batch_id   uuid,
  payment_method_id uuid references public.acct_payment_methods (id) on delete set null,
  receipt_path      text,
  created_by        uuid references public.acct_profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz
);
create index if not exists acct_expenses_group_idx on public.acct_expenses (group_id);
create index if not exists acct_expenses_date_idx on public.acct_expenses (expense_date desc);

-- For a project that ran an earlier version of this script: bring the tables up to date.
alter table public.acct_expenses add column if not exists payment_method_id uuid references public.acct_payment_methods (id) on delete set null;
alter table public.acct_expenses add column if not exists receipt_path text;
alter table public.acct_expenses drop constraint if exists acct_expenses_source_check;
alter table public.acct_expenses add constraint acct_expenses_source_check check (source in ('manual', 'csv_import', 'statement_import'));

-- Who paid what and who owes what, per expense. paid and owed are plain dollars.
create table if not exists public.acct_expense_shares (
  expense_id uuid not null references public.acct_expenses (id) on delete cascade,
  profile_id uuid not null references public.acct_profiles (id) on delete cascade,
  paid       numeric(12,2) not null default 0 check (paid >= 0),
  owed       numeric(12,2) not null default 0 check (owed >= 0),
  primary key (expense_id, profile_id)
);

-- The activity feed. Written by the app alongside every change.
create table if not exists public.acct_activity (
  id                uuid primary key default gen_random_uuid(),
  kind              text not null,
  actor_profile_id  uuid references public.acct_profiles (id) on delete set null,
  group_id          uuid,
  expense_id        uuid,
  target_profile_id uuid references public.acct_profiles (id) on delete set null,
  detail            jsonb,
  created_at        timestamptz not null default now()
);
create index if not exists acct_activity_created_idx on public.acct_activity (created_at desc);

-- Learned merchant names from bank statements: "COSTCO" → Costco / Groceries.
create table if not exists public.acct_merchant_rules (
  id               uuid primary key default gen_random_uuid(),
  key              text not null unique,
  match_names      text[] not null default '{}',
  description      text not null,
  category         text,
  group_id         uuid references public.acct_groups (id) on delete set null,
  payer_profile_id uuid references public.acct_profiles (id) on delete set null,
  ignore           boolean not null default false,
  use_count        integer not null default 0,
  created_by       uuid references public.acct_profiles (id) on delete set null,
  last_used_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create table if not exists public.acct_import_batches (
  id               uuid primary key default gen_random_uuid(),
  kind             text not null check (kind in ('csv', 'statement')),
  file_name        text not null,
  source           text not null default '',
  account_label    text,
  payer_profile_id uuid references public.acct_profiles (id) on delete set null,
  group_id         uuid references public.acct_groups (id) on delete set null,
  total_rows       integer not null default 0,
  imported_rows    integer not null default 0,
  skipped_rows     integer not null default 0,
  note             text,
  created_by       uuid references public.acct_profiles (id) on delete set null,
  created_at       timestamptz not null default now()
);
alter table public.acct_import_batches drop constraint if exists acct_import_batches_kind_check;
alter table public.acct_import_batches add constraint acct_import_batches_kind_check check (kind in ('csv', 'statement'));

-- One row per statement line that was imported, so re-uploading an overlapping
-- statement never creates the same expense twice.
create table if not exists public.acct_statement_txns (
  id          uuid primary key default gen_random_uuid(),
  fingerprint text not null unique,
  expense_id  uuid references public.acct_expenses (id) on delete set null,
  batch_id    uuid not null references public.acct_import_batches (id) on delete cascade,
  txn_date    date,
  description text not null,
  amount      numeric(12,2) not null,
  created_at  timestamptz not null default now()
);

-- Monthly limits per category: one row for each category that has a budget.
create table if not exists public.acct_budgets (
  category       text primary key,
  monthly_amount numeric(12,2) not null check (monthly_amount > 0),
  updated_by     uuid references public.acct_profiles (id) on delete set null,
  updated_at     timestamptz not null default now()
);

-- The household's own changes to the category list: a category it added, or one of the app's
-- built-ins that it removed. Expenses carry a category by name, so the name is the key. A row
-- whose name the app knows already only says that it was removed (archived_at set) or brought back.
create table if not exists public.acct_categories (
  name        text primary key check (btrim(name) <> '' and length(name) <= 40),
  color       text check (color is null or color ~ '^#[0-9a-fA-F]{6}$'),
  icon        text check (icon is null or icon ~ '^[A-Za-z]{2,24}$'),
  archived_at timestamptz,
  created_by  uuid references public.acct_profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- Full copies of the app's data, for undoing mistakes. Made automatically about once a week
-- and before every restore; only the newest few of each kind are kept (section 10).
create table if not exists public.acct_backups (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('auto', 'manual')),
  label         text,
  data          jsonb not null,
  content_hash  text,
  size_bytes    integer not null default 0,
  expense_count integer not null default 0,
  created_by    uuid references public.acct_profiles (id) on delete set null,
  created_at    timestamptz not null default now()
);
alter table public.acct_backups add column if not exists content_hash text;


-- ----------------------------------------------------------------------------
-- 3. Who is a household member, and what they may do
--    Only people with an active profile can see or change anything — not
--    merely anyone who has an account in this Supabase project. Someone who is
--    removed keeps their Supabase login, but acct_is_member() is false for them
--    from then on, so every rule below shuts them out. All writing goes through
--    acct_bulk_write() below, so the tables themselves are read-only even for
--    members. The public anon key gets nothing.
-- ----------------------------------------------------------------------------
create or replace function public.acct_is_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.acct_profiles p
    where p.user_id = auth.uid() and p.archived_at is null
  );
$$;

revoke all on function public.acct_is_member() from anon, public;
grant execute on function public.acct_is_member() to authenticated;

do $$
declare
  t text;
  tables text[] := array[
    'acct_allowed_emails', 'acct_profiles', 'acct_friendships', 'acct_groups', 'acct_group_members',
    'acct_payment_methods', 'acct_expenses', 'acct_expense_shares', 'acct_activity', 'acct_merchant_rules',
    'acct_import_batches', 'acct_statement_txns', 'acct_budgets', 'acct_categories', 'acct_backups'
  ];
begin
  foreach t in array tables loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists acct_read on public.%I', t);
    execute format('create policy acct_read on public.%I for select to authenticated using (public.acct_is_member())', t);
    execute format('revoke all on table public.%I from anon', t);
    execute format('revoke insert, update, delete on table public.%I from authenticated', t);
    execute format('grant select on table public.%I to authenticated', t);
  end loop;
end $$;


-- ----------------------------------------------------------------------------
-- 4. New sign-up → profile
--    Rejects anyone not on the allowlist and creates their profile. People who
--    can sign in are automatically friends with each other.
-- ----------------------------------------------------------------------------
create or replace function public.acct_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  allowed public.acct_allowed_emails;
  other     public.acct_profiles;
begin
  select * into allowed from public.acct_allowed_emails where lower(email) = lower(new.email);
  if not found then
    raise exception 'Sign-up is limited to invited household members.';
  end if;

  -- Someone already tracked here as a friend with this e-mail keeps that profile and its history.
  update public.acct_profiles
  set user_id = new.id, email = new.email
  where id = (
    select id from public.acct_profiles
    where lower(email) = lower(new.email) and user_id is null and archived_at is null
    order by created_at limit 1
  )
  returning * into other;

  if not found then
    insert into public.acct_profiles (user_id, name, email, avatar_color, avatar_emoji, default_currency)
    values (new.id, allowed.name, new.email, allowed.avatar_color, allowed.avatar_emoji, allowed.default_currency)
    returning * into other;
  end if;

  insert into public.acct_friendships (profile_id, friend_id)
  select p.id, other.id from public.acct_profiles p
  where p.user_id is not null and p.archived_at is null and p.id <> other.id
  union all
  select other.id, p.id from public.acct_profiles p
  where p.user_id is not null and p.archived_at is null and p.id <> other.id;

  return new;
end;
$$;

drop trigger if exists acct_on_auth_user_created on auth.users;
create trigger acct_on_auth_user_created
  after insert on auth.users
  for each row execute function public.acct_handle_new_user();


-- ----------------------------------------------------------------------------
-- 5. acct_bulk_write — every change the app makes, in one transaction
--   Takes a JSON object whose keys are arrays of rows:
--     profiles, groups, members, members_delete, friendships,
--     expenses_insert, expenses_update [{id, ...fields}], shares_delete [expense ids],
--     shares_insert, activity, batches, statement_txns, rules, rules_delete [ids],
--     payment_methods, payment_methods_delete [ids], budgets, budgets_delete [categories],
--     categories [{name, color, icon, archived_at}],
--     allowed_emails [invites], allowed_emails_delete [e-mails],
--     people_remove [profile ids], people_restore [profile ids]
--   Returns the number of rows written per key.
-- ----------------------------------------------------------------------------
create or replace function public.acct_bulk_write(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  actor   uuid;
  result  jsonb := '{}'::jsonb;
  n       integer;
  payload jsonb := coalesce(p_payload, '{}'::jsonb);
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to make changes.';
  end if;
  if public.acct_is_member() is not true then
    raise exception 'Only household members can make changes.';
  end if;
  select id into actor from public.acct_profiles where user_id = auth.uid() and archived_at is null;

  -- Profiles (friends you add, profile edits, archiving). Nobody can archive their own profile.
  insert into public.acct_profiles as p (id, user_id, name, email, avatar_color, avatar_emoji, default_currency, created_by, archived_at, created_at)
  select r.id, null, r.name, r.email, r.avatar_color, r.avatar_emoji, r.default_currency, actor, r.archived_at, coalesce(r.created_at, now())
  from jsonb_to_recordset(payload->'profiles') as r (
    id uuid, name text, email text, avatar_color text, avatar_emoji text,
    default_currency text, archived_at timestamptz, created_at timestamptz
  )
  on conflict (id) do update
    set name = excluded.name, email = excluded.email, avatar_color = excluded.avatar_color,
        avatar_emoji = excluded.avatar_emoji, default_currency = excluded.default_currency,
        archived_at = excluded.archived_at
    where (p.user_id is null or p.user_id = auth.uid())
      and (excluded.archived_at is null or p.user_id is distinct from auth.uid());
  get diagnostics n = row_count;
  result := result || jsonb_build_object('profiles', n);

  insert into public.acct_groups (id, name, description, kind, emoji, color, created_by, archived_at, created_at)
  select r.id, r.name, r.description, r.kind, r.emoji, r.color, actor, r.archived_at, coalesce(r.created_at, now())
  from jsonb_to_recordset(payload->'groups') as r (
    id uuid, name text, description text, kind text, emoji text, color text, archived_at timestamptz, created_at timestamptz
  )
  on conflict (id) do update
    set name = excluded.name, description = excluded.description, kind = excluded.kind,
        emoji = excluded.emoji, color = excluded.color, archived_at = excluded.archived_at;
  get diagnostics n = row_count;
  result := result || jsonb_build_object('groups', n);

  insert into public.acct_group_members (group_id, profile_id, joined_at, added_by)
  select r.group_id, r.profile_id, coalesce(r.joined_at, now()), actor
  from jsonb_to_recordset(payload->'members') as r (group_id uuid, profile_id uuid, joined_at timestamptz)
  on conflict (group_id, profile_id) do nothing;
  get diagnostics n = row_count;
  result := result || jsonb_build_object('members', n);

  delete from public.acct_group_members m
  using jsonb_to_recordset(payload->'members_delete') as r (group_id uuid, profile_id uuid)
  where m.group_id = r.group_id and m.profile_id = r.profile_id;
  get diagnostics n = row_count;
  result := result || jsonb_build_object('members_delete', n);

  insert into public.acct_friendships (profile_id, friend_id, created_at)
  select r.profile_id, r.friend_id, coalesce(r.created_at, now())
  from jsonb_to_recordset(payload->'friendships') as r (profile_id uuid, friend_id uuid, created_at timestamptz)
  on conflict do nothing;
  get diagnostics n = row_count;
  result := result || jsonb_build_object('friendships', n);

  insert into public.acct_expenses (id, group_id, description, notes, amount, currency, category, expense_date,
                                   payer_profile_id, is_payment, split_method, source, import_batch_id,
                                   payment_method_id, receipt_path, created_by, created_at, updated_at, deleted_at)
  select r.id, r.group_id, r.description, r.notes, r.amount, r.currency, r.category, r.expense_date,
         r.payer_profile_id, coalesce(r.is_payment, false), coalesce(r.split_method, 'equal'),
         coalesce(r.source, 'manual'), r.import_batch_id, r.payment_method_id, r.receipt_path,
         actor, coalesce(r.created_at, now()), coalesce(r.updated_at, now()), null
  from jsonb_to_recordset(payload->'expenses_insert') as r (
    id uuid, group_id uuid, description text, notes text, amount numeric, currency text, category text,
    expense_date date, payer_profile_id uuid, is_payment boolean, split_method text, source text,
    import_batch_id uuid, payment_method_id uuid, receipt_path text, created_at timestamptz, updated_at timestamptz
  );
  get diagnostics n = row_count;
  result := result || jsonb_build_object('expenses_insert', n);

  update public.acct_expenses e
  set description      = coalesce(r.description, e.description),
      notes            = r.notes,
      amount           = coalesce(r.amount, e.amount),
      currency         = coalesce(r.currency, e.currency),
      category         = coalesce(r.category, e.category),
      expense_date     = coalesce(r.expense_date, e.expense_date),
      payer_profile_id = coalesce(r.payer_profile_id, e.payer_profile_id),
      split_method     = coalesce(r.split_method, e.split_method),
      payment_method_id = r.payment_method_id,
      receipt_path     = coalesce(r.receipt_path, e.receipt_path),
      deleted_at       = coalesce(r.deleted_at, e.deleted_at),
      updated_at       = coalesce(r.updated_at, now())
  from jsonb_to_recordset(payload->'expenses_update') as r (
    id uuid, group_id uuid, description text, notes text, amount numeric, currency text, category text,
    expense_date date, payer_profile_id uuid, is_payment boolean, split_method text, source text,
    import_batch_id uuid, payment_method_id uuid, receipt_path text, deleted_at timestamptz, updated_at timestamptz
  )
  where e.id = r.id;
  get diagnostics n = row_count;
  result := result || jsonb_build_object('expenses_update', n);

  delete from public.acct_expense_shares s
  using jsonb_array_elements_text(coalesce(payload->'shares_delete', '[]'::jsonb)) as x (expense_id)
  where s.expense_id = x.expense_id::uuid;
  get diagnostics n = row_count;
  result := result || jsonb_build_object('shares_delete', n);

  insert into public.acct_expense_shares (expense_id, profile_id, paid, owed)
  select r.expense_id, r.profile_id, r.paid, r.owed
  from jsonb_to_recordset(payload->'shares_insert') as r (expense_id uuid, profile_id uuid, paid numeric, owed numeric);
  get diagnostics n = row_count;
  result := result || jsonb_build_object('shares_insert', n);

  insert into public.acct_activity (id, kind, actor_profile_id, group_id, expense_id, target_profile_id, detail, created_at)
  select r.id, r.kind, actor, r.group_id, r.expense_id, r.target_profile_id, r.detail, coalesce(r.created_at, now())
  from jsonb_to_recordset(payload->'activity') as r (
    id uuid, kind text, group_id uuid, expense_id uuid, target_profile_id uuid, detail jsonb, created_at timestamptz
  )
  on conflict (id) do nothing;
  get diagnostics n = row_count;
  result := result || jsonb_build_object('activity', n);

  insert into public.acct_import_batches (id, kind, file_name, source, account_label, payer_profile_id, group_id,
                                          total_rows, imported_rows, skipped_rows, note, created_by, created_at)
  select r.id, r.kind, r.file_name, r.source, r.account_label, r.payer_profile_id, r.group_id,
         r.total_rows, r.imported_rows, r.skipped_rows, r.note, actor, coalesce(r.created_at, now())
  from jsonb_to_recordset(payload->'batches') as r (
    id uuid, kind text, file_name text, source text, account_label text, payer_profile_id uuid, group_id uuid,
    total_rows integer, imported_rows integer, skipped_rows integer, note text, created_at timestamptz
  )
  on conflict (id) do nothing;
  get diagnostics n = row_count;
  result := result || jsonb_build_object('batches', n);

  insert into public.acct_statement_txns (id, fingerprint, expense_id, batch_id, txn_date, description, amount, created_at)
  select r.id, r.fingerprint, r.expense_id, r.batch_id, r.txn_date, r.description, r.amount, coalesce(r.created_at, now())
  from jsonb_to_recordset(payload->'statement_txns') as r (
    id uuid, fingerprint text, expense_id uuid, batch_id uuid, txn_date date, description text, amount numeric, created_at timestamptz
  )
  on conflict (fingerprint) do nothing;
  get diagnostics n = row_count;
  result := result || jsonb_build_object('statement_txns', n);

  insert into public.acct_merchant_rules as m (id, key, match_names, description, category, group_id, payer_profile_id,
                                               ignore, use_count, created_by, last_used_at, created_at, updated_at)
  select r.id, upper(r.key), coalesce(r.match_names, '{}'), r.description, r.category, r.group_id, r.payer_profile_id,
         coalesce(r.ignore, false), coalesce(r.use_count, 0), actor, r.last_used_at, coalesce(r.created_at, now()), coalesce(r.updated_at, now())
  from jsonb_to_recordset(payload->'rules') as r (
    id uuid, key text, match_names text[], description text, category text, group_id uuid, payer_profile_id uuid,
    ignore boolean, use_count integer, last_used_at timestamptz, created_at timestamptz, updated_at timestamptz
  )
  on conflict (key) do update
    set match_names = excluded.match_names, description = excluded.description, category = excluded.category,
        group_id = excluded.group_id, payer_profile_id = excluded.payer_profile_id, ignore = excluded.ignore,
        use_count = excluded.use_count, last_used_at = excluded.last_used_at, updated_at = excluded.updated_at;
  get diagnostics n = row_count;
  result := result || jsonb_build_object('rules', n);

  delete from public.acct_merchant_rules m
  using jsonb_array_elements_text(coalesce(payload->'rules_delete', '[]'::jsonb)) as x (id)
  where m.id = x.id::uuid;
  get diagnostics n = row_count;
  result := result || jsonb_build_object('rules_delete', n);

  -- Ways of paying (rename, reorder, hide)
  insert into public.acct_payment_methods as m (id, label, kind, color, sort_order, created_by, archived_at, created_at)
  select r.id, r.label, r.kind, r.color, r.sort_order, actor, r.archived_at, coalesce(r.created_at, now())
  from jsonb_to_recordset(payload->'payment_methods') as r (
    id uuid, label text, kind text, color text, sort_order integer, archived_at timestamptz, created_at timestamptz
  )
  on conflict (id) do update
    set label = excluded.label, kind = excluded.kind, color = excluded.color,
        sort_order = excluded.sort_order, archived_at = excluded.archived_at;
  get diagnostics n = row_count;
  result := result || jsonb_build_object('payment_methods', n);

  delete from public.acct_payment_methods m
  using jsonb_array_elements_text(coalesce(payload->'payment_methods_delete', '[]'::jsonb)) as x (id)
  where m.id = x.id::uuid;
  get diagnostics n = row_count;
  result := result || jsonb_build_object('payment_methods_delete', n);

  -- Monthly budgets (one per category)
  insert into public.acct_budgets as b (category, monthly_amount, updated_by, updated_at)
  select r.category, r.monthly_amount, actor, coalesce(r.updated_at, now())
  from jsonb_to_recordset(payload->'budgets') as r (category text, monthly_amount numeric, updated_at timestamptz)
  on conflict (category) do update
    set monthly_amount = excluded.monthly_amount, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  get diagnostics n = row_count;
  result := result || jsonb_build_object('budgets', n);

  delete from public.acct_budgets b
  using jsonb_array_elements_text(coalesce(payload->'budgets_delete', '[]'::jsonb)) as x (category)
  where b.category = x.category;
  get diagnostics n = row_count;
  result := result || jsonb_build_object('budgets_delete', n);

  -- Categories of the household's own, and ones removed or brought back: one row per name.
  -- Removing is a row with archived_at set; bringing back is the same row with it cleared.
  insert into public.acct_categories as c (name, color, icon, archived_at, created_by, created_at)
  select btrim(r.name), r.color, r.icon, r.archived_at, actor, coalesce(r.created_at, now())
  from jsonb_to_recordset(payload->'categories') as r (name text, color text, icon text, archived_at timestamptz, created_at timestamptz)
  where btrim(coalesce(r.name, '')) <> ''
  on conflict (name) do update
    set color = excluded.color, icon = excluded.icon, archived_at = excluded.archived_at;
  get diagnostics n = row_count;
  result := result || jsonb_build_object('categories', n);

  -- The sign-up list: inviting someone, or changing an invite that hasn't been used yet.
  insert into public.acct_allowed_emails as a (email, name, avatar_color, avatar_emoji, default_currency)
  select lower(btrim(r.email)), btrim(r.name), r.avatar_color, r.avatar_emoji, coalesce(r.default_currency, 'CAD')
  from jsonb_to_recordset(payload->'allowed_emails') as r (
    email text, name text, avatar_color text, avatar_emoji text, default_currency text
  )
  where r.email like '%@%' and btrim(coalesce(r.name, '')) <> ''
  on conflict (email) do update
    set name = excluded.name, avatar_color = excluded.avatar_color,
        avatar_emoji = excluded.avatar_emoji, default_currency = excluded.default_currency;
  get diagnostics n = row_count;
  result := result || jsonb_build_object('allowed_emails', n);

  delete from public.acct_allowed_emails a
  where lower(a.email) in (
    select lower(x.email) from jsonb_array_elements_text(coalesce(payload->'allowed_emails_delete', '[]'::jsonb)) as x (email)
  );
  get diagnostics n = row_count;
  result := result || jsonb_build_object('allowed_emails_delete', n);

  -- Removing a person. They leave the sign-up list and every group, and their profile is
  -- archived, so they can neither sign in again nor read the household's data. Their expenses
  -- and what they owe or are owed are kept. Nobody can remove themselves: every step here
  -- skips the person making the change.
  delete from public.acct_group_members m
  where m.profile_id in (select x.id::uuid from jsonb_array_elements_text(coalesce(payload->'people_remove', '[]'::jsonb)) as x (id))
    and m.profile_id <> actor;

  delete from public.acct_allowed_emails a
  where lower(a.email) in (
    select lower(p.email) from public.acct_profiles p
    where p.email is not null
      and p.id <> actor
      and p.id in (select x.id::uuid from jsonb_array_elements_text(coalesce(payload->'people_remove', '[]'::jsonb)) as x (id))
  );

  update public.acct_profiles p
  set archived_at = now()
  where p.archived_at is null
    and p.id in (select x.id::uuid from jsonb_array_elements_text(coalesce(payload->'people_remove', '[]'::jsonb)) as x (id))
    and p.id <> actor;
  get diagnostics n = row_count;
  result := result || jsonb_build_object('people_remove', n);

  -- Adding a removed person back. Someone with a login may only come back while their
  -- e-mail is on the sign-up list again; friends simply reappear.
  update public.acct_profiles p
  set archived_at = null
  where p.archived_at is not null
    and p.id in (select x.id::uuid from jsonb_array_elements_text(coalesce(payload->'people_restore', '[]'::jsonb)) as x (id))
    and (p.user_id is null or exists (
      select 1 from public.acct_allowed_emails a where lower(a.email) = lower(p.email)
    ));
  get diagnostics n = row_count;
  result := result || jsonb_build_object('people_restore', n);

  return result;
end;
$$;

revoke all on function public.acct_bulk_write(jsonb) from anon, public;
grant execute on function public.acct_bulk_write(jsonb) to authenticated;


-- ----------------------------------------------------------------------------
-- 6. Safety net: create your own profile if the trigger missed you
--    (for an account that existed before this script was run). The e-mail
--    still has to be on the sign-up list, and a removed account stays removed.
-- ----------------------------------------------------------------------------
create or replace function public.acct_claim_profile(p_name text, p_avatar_color text, p_avatar_emoji text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me public.acct_profiles;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  select * into me from public.acct_profiles where user_id = auth.uid();
  if found then
    if me.archived_at is not null then
      raise exception 'This account was removed from the household.';
    end if;
    return me.id;
  end if;
  if not exists (
    select 1 from public.acct_allowed_emails a
    where lower(a.email) = lower((select email from auth.users where id = auth.uid()))
  ) then
    raise exception 'This e-mail is not on the household sign-up list.';
  end if;
  insert into public.acct_profiles (user_id, name, email, avatar_color, avatar_emoji)
  values (auth.uid(), p_name, (select email from auth.users where id = auth.uid()), p_avatar_color, p_avatar_emoji)
  returning * into me;
  insert into public.acct_friendships (profile_id, friend_id)
  select me.id, p.id from public.acct_profiles p where p.user_id is not null and p.archived_at is null and p.id <> me.id
  union all
  select p.id, me.id from public.acct_profiles p where p.user_id is not null and p.archived_at is null and p.id <> me.id;
  return me.id;
end;
$$;

revoke all on function public.acct_claim_profile(text, text, text) from anon, public;
grant execute on function public.acct_claim_profile(text, text, text) to authenticated;


-- ----------------------------------------------------------------------------
-- 7. acct_access_status — why a signed-in account has no active profile, as one
--    word: 'member', 'invited' (on the sign-up list, so show the profile form),
--    'removed', or 'none' (never invited). It reports on the caller and nobody
--    else, so anyone signed in may call it.
-- ----------------------------------------------------------------------------
create or replace function public.acct_access_status()
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me     public.acct_profiles;
  caller text;
begin
  if auth.uid() is null then
    return 'none';
  end if;
  select * into me from public.acct_profiles where user_id = auth.uid();
  if found then
    return case when me.archived_at is null then 'member' else 'removed' end;
  end if;
  select email into caller from auth.users where id = auth.uid();
  if exists (select 1 from public.acct_allowed_emails where lower(email) = lower(caller)) then
    return 'invited';
  end if;
  return 'none';
end;
$$;

revoke all on function public.acct_access_status() from anon, public;
grant execute on function public.acct_access_status() to authenticated;


-- ----------------------------------------------------------------------------
-- 8. Live updates (optional): when one of you adds an expense the other's
--    screen refreshes. Ignored silently if realtime is not available.
-- ----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  foreach t in array array['acct_expenses', 'acct_expense_shares', 'acct_activity', 'acct_profiles', 'acct_groups', 'acct_group_members', 'acct_merchant_rules', 'acct_payment_methods', 'acct_budgets', 'acct_allowed_emails']
  loop
    if not exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;


-- ----------------------------------------------------------------------------
-- 9. Receipt photos (optional): a private bucket in Supabase Storage.
--    Only household members can see or upload receipts (a removed person can't),
--    and the app hands out short-lived links to view one. Skipped where Storage
--    is absent.
-- ----------------------------------------------------------------------------
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'Supabase Storage is not available here; receipt storage was skipped.';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('acct_receipts', 'acct_receipts', false, 5242880, array['image/webp', 'image/jpeg', 'image/png'])
  on conflict (id) do update
    set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

  drop policy if exists acct_receipts_read on storage.objects;
  create policy acct_receipts_read on storage.objects for select to authenticated using (bucket_id = 'acct_receipts' and public.acct_is_member());
  drop policy if exists acct_receipts_add on storage.objects;
  create policy acct_receipts_add on storage.objects for insert to authenticated with check (bucket_id = 'acct_receipts' and public.acct_is_member());
  drop policy if exists acct_receipts_remove on storage.objects;
  create policy acct_receipts_remove on storage.objects for delete to authenticated using (bucket_id = 'acct_receipts' and public.acct_is_member());
end $$;


-- ----------------------------------------------------------------------------
-- 10. Backups
--    A backup is one row holding every table's rows as JSON. The app asks for one
--    automatically the first time it is opened after a week, and makes one itself
--    before every restore, so a restore can be undone. Only the newest few of each
--    kind are kept. Receipt photos are not copied: they stay in storage, and an
--    expense whose photo was deleted since the backup simply shows without one.
-- ----------------------------------------------------------------------------
create or replace function public.acct_backup_snapshot()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'format', 1,
    'taken_at', now(),
    'profiles',        (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at, t.id), '[]'::jsonb) from public.acct_profiles t),
    'allowed_emails',  (select coalesce(jsonb_agg(to_jsonb(t) order by t.email), '[]'::jsonb) from public.acct_allowed_emails t),
    'friendships',     (select coalesce(jsonb_agg(to_jsonb(t) order by t.profile_id, t.friend_id), '[]'::jsonb) from public.acct_friendships t),
    'groups',          (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at, t.id), '[]'::jsonb) from public.acct_groups t),
    'members',         (select coalesce(jsonb_agg(to_jsonb(t) order by t.group_id, t.profile_id), '[]'::jsonb) from public.acct_group_members t),
    'expenses',        (select coalesce(jsonb_agg(to_jsonb(t) order by t.expense_date, t.id), '[]'::jsonb) from public.acct_expenses t),
    'shares',          (select coalesce(jsonb_agg(to_jsonb(t) order by t.expense_id, t.profile_id), '[]'::jsonb) from public.acct_expense_shares t),
    'activity',        (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at, t.id), '[]'::jsonb) from public.acct_activity t),
    'rules',           (select coalesce(jsonb_agg(to_jsonb(t) order by t.key), '[]'::jsonb) from public.acct_merchant_rules t),
    'batches',         (select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at, t.id), '[]'::jsonb) from public.acct_import_batches t),
    'statement_txns',  (select coalesce(jsonb_agg(to_jsonb(t) order by t.fingerprint), '[]'::jsonb) from public.acct_statement_txns t),
    'payment_methods', (select coalesce(jsonb_agg(to_jsonb(t) order by t.sort_order, t.id), '[]'::jsonb) from public.acct_payment_methods t),
    'budgets',         (select coalesce(jsonb_agg(to_jsonb(t) order by t.category), '[]'::jsonb) from public.acct_budgets t),
    'categories',      (select coalesce(jsonb_agg(to_jsonb(t) order by t.name), '[]'::jsonb) from public.acct_categories t)
  );
$$;

-- Only the two functions below may call it: it reads every table.
revoke all on function public.acct_backup_snapshot() from anon, authenticated, public;

-- How many of each kind are kept. 'auto' is the weekly copy; 'manual' is what someone asked
-- for and the copy made before a restore.
create or replace function public.acct_backup_keep(p_kind text)
returns integer
language sql
immutable
as $$
  select case when p_kind = 'auto' then 2 else 3 end;
$$;

-- The newest few of one kind are kept; the rest are overwritten in effect (deleted).
create or replace function public.acct_backup_prune(p_kind text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.acct_backups b
  where b.kind = p_kind
    and b.id not in (
      select id from public.acct_backups
      where kind = p_kind
      order by created_at desc, id
      limit public.acct_backup_keep(p_kind)
    );
$$;

revoke all on function public.acct_backup_keep(text) from anon, authenticated, public;
revoke all on function public.acct_backup_prune(text) from anon, authenticated, public;

-- Makes a backup now and returns its id. An automatic one is skipped (null) when a backup
-- was made this week already, or when nothing has changed since the newest one — so the
-- rolling window keeps older states that differ, not copies of the same thing.
create or replace function public.acct_backup_create(p_kind text, p_label text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  caller  public.acct_profiles;
  snap    jsonb;
  new_id  uuid;
  digest  text;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  select * into caller from public.acct_profiles where user_id = auth.uid() and archived_at is null;
  if not found then
    raise exception 'Only household members can make changes.';
  end if;
  if p_kind is null or p_kind not in ('auto', 'manual') then
    raise exception 'Unknown kind of backup.';
  end if;

  -- One at a time, so two people opening the app the same moment make one backup, not two.
  perform pg_advisory_xact_lock(hashtext('acct_backups'));

  snap := public.acct_backup_snapshot();
  -- The activity log is left out of the comparison: making a backup writes to it, which would
  -- otherwise make every following automatic copy look like a change.
  digest := md5((snap - 'taken_at' - 'activity')::text);
  if p_kind = 'auto' then
    if exists (select 1 from public.acct_backups where created_at > now() - interval '7 days') then
      return null;
    end if;
    if exists (select 1 from public.acct_backups where content_hash = digest) then
      return null;
    end if;
  end if;

  insert into public.acct_backups (id, kind, label, data, content_hash, size_bytes, expense_count, created_by)
  values (
    gen_random_uuid(), p_kind, nullif(btrim(coalesce(p_label, '')), ''), snap, digest, octet_length(snap::text),
    jsonb_array_length(coalesce(snap->'expenses', '[]'::jsonb)), caller.id
  )
  returning id into new_id;

  perform public.acct_backup_prune(p_kind);

  if p_kind = 'manual' then
    insert into public.acct_activity (kind, actor_profile_id, detail)
    values ('backup_created', caller.id, jsonb_build_object('backup_id', new_id));
  end if;
  return new_id;
end;
$$;

revoke all on function public.acct_backup_create(text, text) from anon, public;
grant execute on function public.acct_backup_create(text, text) to authenticated;

-- Puts a backup back in place: the current rows are replaced by the backup's. `p_data` is
-- the backup's JSON, either from acct_backups or from a saved file. The way things are now
-- is saved as its own backup first, so nothing is lost by restoring itself.
create or replace function public.acct_backup_restore(p_data jsonb, p_source text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  caller      public.acct_profiles;
  caller_mail text;
  current     jsonb;
  safety_id   uuid;
  me_id       uuid;
  attached_id uuid;
  key         text;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  select * into caller from public.acct_profiles where user_id = auth.uid() and archived_at is null;
  if not found then
    raise exception 'Only household members can make changes.';
  end if;
  if p_data is null or p_data->>'format' is distinct from '1' then
    raise exception 'This is not an Accounts backup.';
  end if;
  foreach key in array array['profiles', 'allowed_emails', 'friendships', 'groups', 'members', 'expenses', 'shares',
                               'activity', 'rules', 'batches', 'statement_txns', 'payment_methods', 'budgets', 'categories']
  loop
    if p_data->key is not null and jsonb_typeof(p_data->key) is distinct from 'array' then
      raise exception 'This is not an Accounts backup.';
    end if;
  end loop;

  perform pg_advisory_xact_lock(hashtext('acct_backups'));

  -- The safety copy.
  current := public.acct_backup_snapshot();
  insert into public.acct_backups (kind, label, data, content_hash, size_bytes, expense_count)
  values (
    'manual', 'Before restoring', current, md5((current - 'taken_at')::text), octet_length(current::text),
    jsonb_array_length(coalesce(current->'expenses', '[]'::jsonb))
  )
  returning id into safety_id;
  perform public.acct_backup_prune('manual');

  caller_mail := (select email from auth.users where id = auth.uid());

  -- Out with the current rows: children before parents.
  delete from public.acct_statement_txns;
  delete from public.acct_expense_shares;
  delete from public.acct_expenses;
  delete from public.acct_activity;
  delete from public.acct_merchant_rules;
  delete from public.acct_group_members;
  delete from public.acct_import_batches;
  delete from public.acct_friendships;
  delete from public.acct_groups;
  delete from public.acct_budgets;
  delete from public.acct_categories;
  delete from public.acct_payment_methods;
  delete from public.acct_allowed_emails;
  delete from public.acct_profiles;

  -- In with the backup's rows: parents before children. A sign-in that no longer exists (for
  -- example after moving to a new Supabase project) leaves the person as a friend without one.
  insert into public.acct_profiles (id, user_id, name, email, avatar_color, avatar_emoji, default_currency, archived_at, created_at)
  select p.id, case when u.id is null then null else p.user_id end, p.name, p.email, p.avatar_color, p.avatar_emoji,
         p.default_currency, p.archived_at, p.created_at
  from jsonb_populate_recordset(null::public.acct_profiles, p_data->'profiles') p
  left join auth.users u on u.id = p.user_id;

  -- Who added whom, now that every profile is in place.
  update public.acct_profiles p
  set created_by = r.created_by
  from jsonb_populate_recordset(null::public.acct_profiles, p_data->'profiles') r
  where p.id = r.id and r.created_by is not null and exists (select 1 from public.acct_profiles c where c.id = r.created_by);

  insert into public.acct_groups           select * from jsonb_populate_recordset(null::public.acct_groups, p_data->'groups');
  insert into public.acct_payment_methods  select * from jsonb_populate_recordset(null::public.acct_payment_methods, p_data->'payment_methods');
  insert into public.acct_allowed_emails   select * from jsonb_populate_recordset(null::public.acct_allowed_emails, p_data->'allowed_emails');
  insert into public.acct_budgets          select * from jsonb_populate_recordset(null::public.acct_budgets, p_data->'budgets');
  -- A copy from before categories could be changed simply has none, and then this adds no rows.
  insert into public.acct_categories       select * from jsonb_populate_recordset(null::public.acct_categories, p_data->'categories');
  insert into public.acct_import_batches   select * from jsonb_populate_recordset(null::public.acct_import_batches, p_data->'batches');
  insert into public.acct_friendships      select * from jsonb_populate_recordset(null::public.acct_friendships, p_data->'friendships');
  insert into public.acct_group_members    select * from jsonb_populate_recordset(null::public.acct_group_members, p_data->'members');
  insert into public.acct_merchant_rules   select * from jsonb_populate_recordset(null::public.acct_merchant_rules, p_data->'rules');
  insert into public.acct_expenses         select * from jsonb_populate_recordset(null::public.acct_expenses, p_data->'expenses');
  insert into public.acct_expense_shares   select * from jsonb_populate_recordset(null::public.acct_expense_shares, p_data->'shares');
  insert into public.acct_statement_txns   select * from jsonb_populate_recordset(null::public.acct_statement_txns, p_data->'statement_txns');
  insert into public.acct_activity         select * from jsonb_populate_recordset(null::public.acct_activity, p_data->'activity');

  -- Whoever is restoring must still be able to use the app afterwards. If the backup does
  -- not have their profile (a new project), they take over the person with their e-mail, or
  -- failing that keep the profile they have now.
  me_id := caller.id;
  if not exists (select 1 from public.acct_profiles where id = me_id) then
    update public.acct_profiles
    set user_id = auth.uid(), email = caller_mail
    where id = (
      select id from public.acct_profiles
      where lower(email) = lower(caller_mail)
      order by created_at
      limit 1
    )
    returning id into attached_id;
    if attached_id is null then
      insert into public.acct_profiles (id, user_id, name, email, avatar_color, avatar_emoji, default_currency, created_at)
      values (caller.id, caller.user_id, caller.name, caller.email, caller.avatar_color, caller.avatar_emoji, caller.default_currency, caller.created_at)
      returning id into me_id;
    else
      me_id := attached_id;
    end if;
    if not exists (select 1 from public.acct_allowed_emails where lower(email) = lower(caller_mail)) then
      insert into public.acct_allowed_emails (email, name, avatar_color, avatar_emoji, default_currency)
      select lower(caller_mail), name, avatar_color, avatar_emoji, default_currency from public.acct_profiles where id = me_id;
    end if;
  end if;
  update public.acct_profiles set archived_at = null where id = me_id;

  update public.acct_backups set created_by = me_id where id = safety_id;
  insert into public.acct_activity (kind, actor_profile_id, detail)
  values ('backup_restored', me_id, jsonb_build_object('taken_at', p_data->'taken_at', 'source', p_source));
  return safety_id;
end;
$$;

revoke all on function public.acct_backup_restore(jsonb, text) from anon, public;
grant execute on function public.acct_backup_restore(jsonb, text) to authenticated;
