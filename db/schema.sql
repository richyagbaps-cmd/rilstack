-- Order workflow. Lives in its own schema so Supabase's public API does not expose it.
create schema if not exists ops;

create table if not exists ops.users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique check (email = lower(email)),
  password_hash text not null,
  role text not null check (role in ('field_marketer','marketing_officer','marketing_manager','director','accountant','warehouse')),
  active boolean not null default true,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists ops.sessions (
  token_hash text primary key,
  user_id uuid not null references ops.users(id),
  expires_at timestamptz not null
);

create table if not exists ops.counters (name text primary key, value int not null);

create table if not exists ops.orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  source text not null check (source in ('field_marketer','officer')),
  submitted_by uuid not null references ops.users(id),
  customer_name text not null,
  customer_phone text not null,
  fulfilment text not null check (fulfilment in ('delivery','pickup')),
  address text not null default '',
  notes text not null default '',
  requested_items text not null,
  status text not null check (status in (
    'submitted','returned','accepted','item_list_review','items_approved','payment_confirmed',
    'invoice_review','invoice_signed','invoice_recorded','goods_loaded','waybill_review',
    'waybill_signed','dispatched','picked_up','completed','cancelled')),
  waiting_since timestamptz not null default now(),
  items_approved_at timestamptz,
  payment_confirmed_at timestamptz,
  released_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists ops.documents (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references ops.orders(id),
  kind text not null check (kind in ('item_list','invoice','waybill')),
  version int not null,
  number text not null,
  content text not null,
  hash text not null,
  status text not null check (status in ('in_review','queried','rejected','superseded','approved','signed')),
  created_by uuid not null references ops.users(id),
  created_at timestamptz not null default now(),
  unique (order_id, kind, version)
);

create table if not exists ops.signatures (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null unique references ops.documents(id),
  version int not null,
  hash text not null,
  signer_id uuid not null references ops.users(id),
  signer_name text not null,
  signed_at timestamptz not null default now()
);

create table if not exists ops.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references ops.orders(id),
  amount_kobo bigint not null check (amount_kobo > 0),
  method text not null check (method in ('cash','transfer','pos')),
  reference text not null default '',
  paid_on date not null,
  recorded_by uuid not null references ops.users(id),
  created_at timestamptz not null default now(),
  voided_at timestamptz
);
-- One bank reference can only ever be counted once.
create unique index if not exists payments_reference
  on ops.payments (method, lower(reference)) where voided_at is null and reference <> '';

create table if not exists ops.events (
  id bigserial primary key,
  order_id uuid not null references ops.orders(id),
  action text not null,
  actor_id uuid not null references ops.users(id),
  actor_name text not null,
  actor_role text not null,
  from_status text,
  to_status text not null,
  note text not null default '',
  document_id uuid references ops.documents(id),
  doc_kind text,
  doc_version int,
  doc_hash text,
  created_at timestamptz not null default now()
);
create index if not exists events_order on ops.events (order_id, id);
create index if not exists orders_status on ops.orders (status, waiting_since);

-- History and signatures can be added to, never changed.
create or replace function ops.refuse_change() returns trigger language plpgsql as $$
begin
  raise exception '% records cannot be changed or deleted', tg_table_name;
end $$;
drop trigger if exists events_locked on ops.events;
create trigger events_locked before update or delete on ops.events
  for each row execute function ops.refuse_change();
drop trigger if exists signatures_locked on ops.signatures;
create trigger signatures_locked before update or delete on ops.signatures
  for each row execute function ops.refuse_change();

-- A document's contents never change; a signed or approved one is frozen completely.
create or replace function ops.guard_document() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'documents cannot be deleted';
  end if;
  if old.status in ('signed','approved') then
    raise exception 'a signed or approved document cannot be changed';
  end if;
  if (new.order_id, new.kind, new.version, new.number, new.content, new.hash, new.created_by, new.created_at)
     is distinct from
     (old.order_id, old.kind, old.version, old.number, old.content, old.hash, old.created_by, old.created_at) then
    raise exception 'document contents cannot be changed; create a new version';
  end if;
  return new;
end $$;
drop trigger if exists documents_locked on ops.documents;
create trigger documents_locked before update or delete on ops.documents
  for each row execute function ops.guard_document();

-- Login security: a second step, forced password changes, idle time-outs and a record of access.
alter table ops.users add column if not exists must_change boolean not null default false;
alter table ops.users add column if not exists totp_secret text;
alter table ops.users add column if not exists totp_step bigint not null default 0;
alter table ops.users add column if not exists recovery_hashes text[] not null default '{}';
alter table ops.sessions add column if not exists verified boolean not null default false;
alter table ops.sessions add column if not exists last_seen timestamptz not null default now();
-- The authenticator key and recovery codes being set up; removed once they are in use.
alter table ops.sessions add column if not exists setup jsonb;

create table if not exists ops.throttle (
  key text primary key,
  failures int not null,
  resets_at timestamptz not null
);

create table if not exists ops.security_log (
  id bigserial primary key,
  user_id uuid references ops.users(id),
  event text not null,
  ip text not null default '',
  created_at timestamptz not null default now()
);
drop trigger if exists security_log_locked on ops.security_log;
create trigger security_log_locked before update or delete on ops.security_log
  for each row execute function ops.refuse_change();

-- ---------- several roles per person, and a temporary stand-in signer ----------
alter table ops.users add column if not exists extra_roles text[] not null default '{}';
alter table ops.users add column if not exists signer_until timestamptz;

alter table ops.orders drop constraint if exists orders_source_check;
alter table ops.orders add constraint orders_source_check
  check (source in ('field_marketer','officer','manager','director','website'));
alter table ops.orders add column if not exists refund_request text;
alter table ops.orders add column if not exists refund_due boolean not null default false;

alter table ops.signatures add column if not exists signer_role text not null default 'director';
alter table ops.signatures add column if not exists auth_method text not null default 'password';
alter table ops.signatures add column if not exists ip text not null default '';
alter table ops.signatures add column if not exists user_agent text not null default '';
alter table ops.events add column if not exists ip text not null default '';

-- security: logins and accounts. change: settings, products, books. read: financial records opened.
alter table ops.security_log add column if not exists kind text not null default 'security';

-- ---------- products and public content ----------
create table if not exists ops.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  unit text not null default '',
  availability text not null default 'in_stock' check (availability in ('in_stock','low','out')),
  internal_quantity text not null default '',
  cost_kobo bigint check (cost_kobo > 0),
  public_visible boolean not null default false,
  active boolean not null default true
);
create unique index if not exists products_name on ops.products (lower(name));
create table if not exists ops.settings (key text primary key, value jsonb not null);

-- The price for one unit, such as a carton, and how many kilos are in it.
alter table ops.products add column if not exists price_kobo bigint check (price_kobo > 0);
alter table ops.products add column if not exists unit_kg numeric(8,3) check (unit_kg > 0);

-- All that the public website ever reads.
create or replace view ops.public_products as
  select name, description, availability, unit, price_kobo, unit_kg from ops.products where public_visible and active;
create or replace view ops.public_site as
  select value from ops.settings where key = 'site';

-- ---------- the ledger ----------
create table if not exists ops.accounts (
  code text primary key check (code ~ '^[0-9]{4}$'),
  name text not null,
  type text not null check (type in ('asset','liability','equity','revenue','expense')),
  parent text references ops.accounts(code),
  is_bank boolean not null default false,
  active boolean not null default true
);
insert into ops.accounts (code, name, type, is_bank) values
  ('1000','Cash in hand','asset',true), ('1010','Bank account','asset',true),
  ('1100','Accounts receivable','asset',false), ('1200','Inventory','asset',false),
  ('2000','Accounts payable','liability',false), ('2100','Customer advances','liability',false),
  ('2200','VAT payable','liability',false),
  ('3000','Owner''s capital','equity',false), ('3100','Retained earnings','equity',false),
  ('4000','Sales','revenue',false), ('4900','Other income','revenue',false),
  ('5000','Cost of goods sold','expense',false), ('6000','Rent','expense',false),
  ('6010','Salaries and wages','expense',false), ('6020','Transport and delivery','expense',false),
  ('6030','Electricity, water and internet','expense',false), ('6040','Office costs','expense',false),
  ('6050','Bank charges','expense',false), ('6090','Other expenses','expense',false)
on conflict (code) do nothing;

create table if not exists ops.closed_periods (
  period text primary key check (period ~ '^[0-9]{4}-[0-9]{2}$'),
  closed_by uuid not null references ops.users(id),
  closed_at timestamptz not null default now()
);

create table if not exists ops.journal_entries (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  date date not null,
  memo text not null,
  source_type text not null check (source_type in
    ('payment','invoice','advance','goods','refund','cancellation','bill','bill_payment','manual')),
  source_id text not null default '',
  reverses uuid unique references ops.journal_entries(id),
  posted_by uuid not null references ops.users(id),
  posted_at timestamptz not null default now()
);
create index if not exists journal_date on ops.journal_entries (date);
create index if not exists journal_source on ops.journal_entries (source_id);
create table if not exists ops.journal_lines (
  id bigserial primary key,
  entry_id uuid not null references ops.journal_entries(id),
  account text not null references ops.accounts(code),
  debit bigint not null default 0 check (debit >= 0),
  credit bigint not null default 0 check (credit >= 0),
  check ((debit = 0) <> (credit = 0))
);
create index if not exists journal_lines_entry on ops.journal_lines (entry_id);
create index if not exists journal_lines_account on ops.journal_lines (account);

drop trigger if exists journal_entries_locked on ops.journal_entries;
create trigger journal_entries_locked before update or delete on ops.journal_entries
  for each row execute function ops.refuse_change();
drop trigger if exists journal_lines_locked on ops.journal_lines;
create trigger journal_lines_locked before update or delete on ops.journal_lines
  for each row execute function ops.refuse_change();

create or replace function ops.refuse_closed_period() returns trigger language plpgsql as $$
begin
  if exists (select 1 from ops.closed_periods where period = to_char(new.date, 'YYYY-MM')) then
    raise exception 'the books for % are closed', to_char(new.date, 'YYYY-MM');
  end if;
  return new;
end $$;
drop trigger if exists journal_period_open on ops.journal_entries;
create trigger journal_period_open before insert on ops.journal_entries
  for each row execute function ops.refuse_closed_period();

-- Checked when the transaction ends, once every line is in.
create or replace function ops.check_balanced() returns trigger language plpgsql as $$
begin
  if (select sum(debit) is distinct from sum(credit) from ops.journal_lines where entry_id = new.entry_id) then
    raise exception 'journal entry does not balance';
  end if;
  return null;
end $$;
drop trigger if exists journal_balanced on ops.journal_lines;
create constraint trigger journal_balanced after insert on ops.journal_lines
  deferrable initially deferred for each row execute function ops.check_balanced();

alter table ops.payments add column if not exists account text references ops.accounts(code);
alter table ops.payments add column if not exists entry_id uuid references ops.journal_entries(id);

create table if not exists ops.refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references ops.orders(id),
  amount_kobo bigint not null check (amount_kobo > 0),
  account text not null references ops.accounts(code),
  reference text not null default '',
  paid_on date not null,
  recorded_by uuid not null references ops.users(id),
  entry_id uuid not null references ops.journal_entries(id),
  created_at timestamptz not null default now()
);

create table if not exists ops.bills (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  supplier text not null,
  description text not null default '',
  category text not null references ops.accounts(code),
  amount_kobo bigint not null check (amount_kobo > 0),
  billed_on date not null,
  due_on date,
  paid_on date,
  voided_at timestamptz,
  created_by uuid not null references ops.users(id),
  created_at timestamptz not null default now()
);

create table if not exists ops.statement_lines (
  id uuid primary key default gen_random_uuid(),
  account text not null references ops.accounts(code),
  date date not null,
  description text not null default '',
  amount_kobo bigint not null check (amount_kobo <> 0),
  journal_line_id bigint unique references ops.journal_lines(id),
  created_at timestamptz not null default now()
);

create table if not exists ops.ledger_queries (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references ops.journal_entries(id),
  question text not null,
  asked_by uuid not null references ops.users(id),
  asked_at timestamptz not null default now(),
  answer text,
  answered_by uuid references ops.users(id),
  answered_at timestamptz
);

-- ---------- the practice year ----------
-- Made-up records to learn from. They are kept apart so that they can never reach the real books.
create table if not exists ops.practice_log (
  id serial primary key,
  day date not null,
  kind text not null,
  title text not null,
  details text not null default '',
  money_in bigint not null default 0,
  money_out bigint not null default 0,
  kilos numeric(12,3) not null default 0
);
create index if not exists practice_day on ops.practice_log (day, id);
