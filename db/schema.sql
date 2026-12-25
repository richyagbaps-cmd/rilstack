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

-- All that the public website ever reads. (ops.public_products is defined further down, once products have
-- their picture, category and recycle bin.)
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

-- Work done offline that has already arrived, so that sending it twice changes nothing.
create table if not exists ops.offline_batches (id uuid primary key, at timestamptz not null default now());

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

-- ---------- who brought each sale ----------
-- Sellers from before this app: they can hold sales and commission, and can never log in.
alter table ops.users add column if not exists historical boolean not null default false;
alter table ops.orders add column if not exists attributed_to uuid references ops.users(id);
alter table ops.orders add column if not exists attribution_note text not null default '';
alter table ops.orders add column if not exists attribution_locked_at timestamptz;
-- The day the invoice was signed, once that invoice is in the books. A sale happens on this day.
alter table ops.orders add column if not exists sold_on date;
alter table ops.orders add column if not exists import_id uuid;
update ops.orders o set attributed_to = submitted_by from ops.users u
  where o.attributed_to is null and u.id = o.submitted_by and o.source <> 'website';
update ops.orders set sold_on = (released_at at time zone 'Africa/Lagos')::date where sold_on is null and released_at is not null;
update ops.orders o set attributed_to = (select e.actor_id from ops.events e where e.order_id = o.id and e.action = 'accepted' order by e.id limit 1)
  where o.attributed_to is null and o.status not in ('submitted','returned','cancelled');
alter table ops.orders drop constraint if exists orders_attributed;
alter table ops.orders add constraint orders_attributed
  check (attributed_to is not null or status in ('submitted','returned','cancelled')) not valid;
create index if not exists orders_sold on ops.orders (sold_on) where sold_on is not null;

alter table ops.products add column if not exists category text not null default '';

-- ---------- how money left ----------
alter table ops.bills add column if not exists method text not null default '';
alter table ops.bills add column if not exists reference text not null default '';
alter table ops.bills add column if not exists paid_from text references ops.accounts(code);
alter table ops.bills add column if not exists cleared_on date;
alter table ops.bills add column if not exists import_id uuid;
alter table ops.journal_entries add column if not exists payee text not null default '';
alter table ops.journal_entries add column if not exists method text not null default '';
alter table ops.journal_entries add column if not exists reference text not null default '';
alter table ops.journal_entries add column if not exists import_id uuid;
alter table ops.journal_entries drop constraint if exists journal_entries_source_type_check;
alter table ops.journal_entries add constraint journal_entries_source_type_check check (source_type in
  ('payment','invoice','advance','goods','refund','cancellation','bill','bill_payment','manual','commission','commission_payment','opening'));
alter table ops.payments drop constraint if exists payments_method_check;
alter table ops.payments add constraint payments_method_check check (method in ('cash','transfer','pos','cheque'));
insert into ops.accounts (code, name, type) values
  ('2300','Commission payable','liability'), ('2310','Tax withheld','liability'), ('6060','Sales commission','expense'), ('6070','Taxes and levies','expense')
on conflict (code) do nothing;

-- ---------- commission ----------
-- One row for each sale and one for each sale taken back. Rows are never changed.
create table if not exists ops.commission_entries (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references ops.orders(id),
  invoice_id uuid not null references ops.documents(id),
  user_id uuid not null references ops.users(id),
  sold_on date not null,
  year int not null,
  base_kobo bigint not null,
  rate numeric(6,5) not null,
  amount_kobo bigint not null,
  reversal_of uuid unique references ops.commission_entries(id),
  reason text not null default '',
  migration boolean not null default false,
  created_at timestamptz not null default now(),
  check ((reversal_of is null and amount_kobo >= 0) or (reversal_of is not null and amount_kobo <= 0))
);
create index if not exists commission_invoice on ops.commission_entries (invoice_id);
-- An invoice earns commission once. Only after that is taken back can somebody else earn it.
-- A negative entry, such as a share taken back when some goods are returned, is not a second earning.
create or replace function ops.commission_once() returns trigger language plpgsql as $$
begin
  if new.reversal_of is null and new.amount_kobo > 0 and exists (select 1 from ops.commission_entries c where c.invoice_id = new.invoice_id and c.reversal_of is null
      and not exists (select 1 from ops.commission_entries r where r.reversal_of = c.id)) then
    raise exception 'commission on this invoice has already been recorded';
  end if;
  return new;
end $$;
drop trigger if exists commission_once on ops.commission_entries;
create trigger commission_once before insert on ops.commission_entries for each row execute function ops.commission_once();
create index if not exists commission_user on ops.commission_entries (user_id, year);
drop trigger if exists commission_locked on ops.commission_entries;
create trigger commission_locked before update or delete on ops.commission_entries
  for each row execute function ops.refuse_change();

create table if not exists ops.commission_payouts (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  year int not null,
  user_id uuid not null references ops.users(id),
  amount_kobo bigint not null check (amount_kobo > 0),
  withheld_kobo bigint not null default 0 check (withheld_kobo >= 0 and withheld_kobo < amount_kobo),
  status text not null default 'approved' check (status in ('approved','paid','cancelled')),
  approved_by uuid not null references ops.users(id),
  approved_at timestamptz not null default now(),
  paid_on date,
  paid_by uuid references ops.users(id),
  entry_id uuid references ops.journal_entries(id),
  check ((status = 'paid') = (entry_id is not null and paid_on is not null))
);
create or replace function ops.guard_payout() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'payouts cannot be deleted'; end if;
  if old.status <> 'approved' then raise exception 'a payout that is paid or cancelled cannot be changed'; end if;
  return new;
end $$;
drop trigger if exists payouts_locked on ops.commission_payouts;
create trigger payouts_locked before update or delete on ops.commission_payouts
  for each row execute function ops.guard_payout();

-- ---------- files brought in ----------
-- Everything read from a file waits here as a draft until a person has checked it.
create table if not exists ops.statement_imports (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  method text not null check (method in ('excel','csv','pdf','picture')),
  account text references ops.accounts(code),
  status text not null default 'draft' check (status in ('draft','confirmed','discarded')),
  lines jsonb not null,
  opening_kobo bigint,
  closing_kobo bigint,
  created_by uuid not null references ops.users(id),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
alter table ops.statement_lines add column if not exists import_id uuid references ops.statement_imports(id);

create table if not exists ops.data_imports (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  status text not null default 'draft' check (status in ('draft','confirmed','discarded','rolled_back')),
  sheets jsonb not null,
  choices jsonb not null default '{}',
  result jsonb,
  created_by uuid not null references ops.users(id),
  created_at timestamptz not null default now(),
  confirmed_by uuid references ops.users(id),
  confirmed_at timestamptz,
  rolled_back_at timestamptz
);
create index if not exists orders_import on ops.orders (import_id) where import_id is not null;
create index if not exists bills_import on ops.bills (import_id) where import_id is not null;
create index if not exists journal_import on ops.journal_entries (import_id) where import_id is not null;

create table if not exists ops.saved_reports (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner uuid not null references ops.users(id),
  shared boolean not null default false,
  address text not null,
  created_at timestamptz not null default now()
);

-- ---------- facts that every report is made from ----------
-- One row for each product on each recorded invoice. Their sum is always the sum of the invoices.
create or replace view ops.sales_facts as
  select o.id as order_id, o.number as order_number, d.number as invoice, o.sold_on as day,
         (o.created_at at time zone 'Africa/Lagos')::date as ordered_on, o.customer_name as customer, o.source,
         o.attributed_to as seller_id, s.name as seller, s.role as seller_role,
         o.submitted_by as submitter_id, case when o.source = 'website' then 'Website' else b.name end as submitter,
         i.item->>'product' as product, coalesce(i.item->>'unit', '') as unit,
         (i.item->>'quantity')::numeric as quantity, (i.item->>'line_total')::bigint as amount,
         coalesce((select string_agg(distinct p.method, ', ') from ops.payments p where p.order_id = o.id and p.voided_at is null), '') as method,
         o.import_id
  from ops.orders o
  join lateral (select * from ops.documents d where d.order_id = o.id and d.kind = 'invoice' and d.status = 'signed'
    order by version desc limit 1) d on true
  cross join lateral jsonb_array_elements(d.content::jsonb->'items') as i(item)
  left join ops.users s on s.id = o.attributed_to
  join ops.users b on b.id = o.submitted_by
  where o.sold_on is not null and o.status <> 'cancelled';

-- Approved item lists whose invoice is not in the books yet.
create or replace view ops.pipeline as
  select o.id as order_id, o.number as order_number, o.status, o.customer_name as customer, o.attributed_to as seller_id, s.name as seller,
         (o.created_at at time zone 'Africa/Lagos')::date as day, (d.content::jsonb->>'total')::bigint as amount
  from ops.orders o
  join lateral (select * from ops.documents d where d.order_id = o.id and d.kind = 'item_list' and d.status = 'approved'
    order by version desc limit 1) d on true
  left join ops.users s on s.id = o.attributed_to
  where o.sold_on is null and o.status <> 'cancelled';

-- Money that left or entered cash and the banks, straight from the ledger. Moving it between our own accounts is neither.
-- The bank line says which account; the other side says what it was for.
create or replace view ops.money_facts as
  select e.id as entry_id, e.number, e.date as day, e.source_type, e.source_id, e.memo, e.import_id, b.account, a.name as account_name,
         b.amount, e.reverses is not null as reversal,
         coalesce(nullif(e.payee, ''), l.supplier, o.customer_name, e.memo) as payee,
         case e.source_type
           when 'bill_payment' then lc.name when 'commission_payment' then 'Commission' when 'refund' then 'Refunds to customers'
           when 'payment' then 'Received from customers' else other.name end as category,
         coalesce(nullif(e.method, ''), nullif(l.method, ''), case when b.account = '1000' then 'cash' else 'transfer' end) as method,
         coalesce(nullif(e.reference, ''), l.reference, '') as reference,
         coalesce(l.number, '') as bill
  from ops.journal_entries e
  join lateral (select min(x.account) as account, sum(x.debit - x.credit) as amount from ops.journal_lines x
    join ops.accounts xa on xa.code = x.account where x.entry_id = e.id and xa.is_bank) b on b.amount <> 0
  join ops.accounts a on a.code = b.account
  left join lateral (select xa.name from ops.journal_lines x join ops.accounts xa on xa.code = x.account
    where x.entry_id = e.id and not xa.is_bank order by x.debit + x.credit desc, x.id limit 1) other on true
  left join ops.bills l on e.source_type = 'bill_payment' and l.id::text = e.source_id
  left join ops.accounts lc on lc.code = l.category
  left join ops.orders o on e.source_type in ('payment','refund') and o.id::text = e.source_id
  where e.source_type <> 'opening';

-- What the assistant guessed for each bank line, until a person records it.
create table if not exists ops.offline_hints (statement_id uuid primary key, account text not null);

-- Stock on hand. Each product keeps a running total; every change to it is a move that can be added to, never changed.
alter table ops.products add column if not exists stock numeric(14,3) not null default 0;
create table if not exists ops.stock_moves (
  id bigserial primary key,
  product_id uuid not null references ops.products(id),
  change numeric(14,3) not null check (change <> 0),
  balance numeric(14,3) not null,
  reason text not null,
  order_id uuid references ops.orders(id),
  document_id uuid references ops.documents(id),
  created_by uuid references ops.users(id),
  created_at timestamptz not null default now()
);
create index if not exists stock_moves_product on ops.stock_moves (product_id, id);
create index if not exists stock_moves_order on ops.stock_moves (order_id);
drop trigger if exists stock_moves_locked on ops.stock_moves;
create trigger stock_moves_locked before update or delete on ops.stock_moves
  for each row execute function ops.refuse_change();

-- ================= operations and controls (December 2026) =================

-- Each login knows its device and place, so a person can see and end their own sessions.
alter table ops.sessions add column if not exists id uuid not null default gen_random_uuid();
alter table ops.sessions add column if not exists ip text not null default '';
alter table ops.sessions add column if not exists agent text not null default '';
alter table ops.sessions add column if not exists started_at timestamptz not null default now();
alter table ops.security_log add column if not exists agent text not null default '';

-- Old passwords cannot come back; the director's and accountant's run out after 90 days.
create table if not exists ops.password_history (
  user_id uuid not null references ops.users(id),
  hash text not null,
  changed_at timestamptz not null default now()
);
alter table ops.users add column if not exists password_changed_at timestamptz not null default now();
create table if not exists ops.password_resets (
  token_hash text primary key,
  user_id uuid not null references ops.users(id),
  expires_at timestamptz not null,
  used_at timestamptz
);

-- Away from work, and who covers.
alter table ops.users add column if not exists away_from date;
alter table ops.users add column if not exists away_until date;
alter table ops.users add column if not exists away_alternate uuid references ops.users(id);
alter table ops.users add column if not exists signer_from timestamptz;
alter table ops.users add column if not exists signs_for uuid references ops.users(id);
alter table ops.users add column if not exists muted text[] not null default '{}';

-- A role lent for a few days. It ends by itself.
create table if not exists ops.grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references ops.users(id),
  role text not null,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  reason text not null,
  granted_by uuid not null references ops.users(id),
  granted_at timestamptz not null default now(),
  ended_at timestamptz
);

-- Customers: one record per phone number.
create table if not exists ops.customers (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique,
  name text not null,
  email text not null default '',
  address text not null default '',
  notes text not null default '',
  terms_days int not null default 15 check (terms_days between 0 and 365),
  notify boolean not null default false,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  anonymized_at timestamptz
);
alter table ops.orders add column if not exists customer_id uuid references ops.customers(id);
create index if not exists orders_customer on ops.orders (customer_id);

-- Products: category, code, low-stock line, picture, price history, recycle bin.
alter table ops.products add column if not exists category text not null default '';
alter table ops.products add column if not exists sku text;
create unique index if not exists products_sku on ops.products (lower(sku)) where sku is not null and sku <> '';
alter table ops.products add column if not exists low_at numeric(14,3);
alter table ops.products add column if not exists vat boolean not null default true;
alter table ops.products add column if not exists image bytea;
alter table ops.products add column if not exists image_type text;
alter table ops.products add column if not exists deleted_at timestamptz;
create table if not exists ops.price_history (
  id bigserial primary key,
  product_id uuid not null references ops.products(id),
  old_kobo bigint,
  new_kobo bigint,
  changed_by uuid references ops.users(id),
  changed_at timestamptz not null default now()
);
drop trigger if exists price_history_locked on ops.price_history;
create trigger price_history_locked before update or delete on ops.price_history
  for each row execute function ops.refuse_change();

-- Messages on an order. Added to, never changed.
create table if not exists ops.order_messages (
  id bigserial primary key,
  order_id uuid not null references ops.orders(id),
  user_id uuid not null references ops.users(id),
  user_name text not null,
  role text not null,
  body text not null,
  created_at timestamptz not null default now()
);
drop trigger if exists order_messages_locked on ops.order_messages;
create trigger order_messages_locked before update or delete on ops.order_messages
  for each row execute function ops.refuse_change();

-- Saved orders, and the ones that come round every month.
create table if not exists ops.order_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  customer_id uuid not null references ops.customers(id),
  items jsonb not null,
  fulfilment text not null default 'pickup',
  address text not null default '',
  day_of_month int check (day_of_month between 1 and 28),
  last_run date,
  created_by uuid not null references ops.users(id),
  created_at timestamptz not null default now(),
  active boolean not null default true
);

-- Notices for all staff, and alerts for one person.
create table if not exists ops.announcements (
  id uuid primary key default gen_random_uuid(),
  body text not null,
  ends_at timestamptz not null,
  created_by uuid not null references ops.users(id),
  created_at timestamptz not null default now()
);
create table if not exists ops.dismissals (
  announcement_id uuid not null references ops.announcements(id),
  user_id uuid not null references ops.users(id),
  primary key (announcement_id, user_id)
);
create table if not exists ops.notifications (
  id bigserial primary key,
  user_id uuid not null references ops.users(id),
  kind text not null,
  body text not null,
  link text not null default '',
  dedupe text,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create unique index if not exists notifications_once on ops.notifications (user_id, dedupe) where dedupe is not null;
create index if not exists notifications_user on ops.notifications (user_id, id desc);

-- Sales targets per person, by month (2026-12) or quarter (2026-Q4).
create table if not exists ops.targets (
  user_id uuid not null references ops.users(id),
  period text not null check (period ~ '^[0-9]{4}-([0-9]{2}|Q[1-4])$'),
  amount_kobo bigint not null check (amount_kobo > 0),
  primary key (user_id, period)
);

-- Goods brought back after a completed order.
create table if not exists ops.returns (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  order_id uuid not null references ops.orders(id),
  items jsonb not null,
  mode text not null check (mode in ('restock','write_off')),
  refund_kobo bigint not null default 0 check (refund_kobo >= 0),
  credit_kobo bigint not null default 0 check (credit_kobo >= 0),
  reason text not null,
  created_by uuid not null references ops.users(id),
  created_at timestamptz not null default now()
);
drop trigger if exists returns_locked on ops.returns;
create trigger returns_locked before update or delete on ops.returns
  for each row execute function ops.refuse_change();

-- Proof of a transfer, attached by the accountant.
alter table ops.payments add column if not exists proof bytea;
alter table ops.payments add column if not exists proof_type text;

-- Large bills need the director, and the largest need the accountant and the director.
alter table ops.bills add column if not exists approvals jsonb not null default '[]';

-- Scans of the code on a waybill: when the goods left, and when they arrived.
create table if not exists ops.delivery_scans (
  id bigserial primary key,
  document_id uuid not null references ops.documents(id),
  stage text not null check (stage in ('dispatched','received')),
  name text not null default '',
  user_id uuid references ops.users(id),
  ip text not null default '',
  agent text not null default '',
  created_at timestamptz not null default now()
);
drop trigger if exists delivery_scans_locked on ops.delivery_scans;
create trigger delivery_scans_locked before update or delete on ops.delivery_scans
  for each row execute function ops.refuse_change();

-- Returns, the year-end close and the petty cash float post to the books too.
alter table ops.journal_entries drop constraint if exists journal_entries_source_type_check;
alter table ops.journal_entries add constraint journal_entries_source_type_check check (source_type in
  ('payment','invoice','advance','goods','refund','cancellation','bill','bill_payment','manual','commission',
   'commission_payment','opening','return','year_end','petty_cash'));
insert into ops.accounts (code, name, type, is_bank) values ('1020','Petty cash','asset',true), ('6080','Stock written off','expense',false)
on conflict (code) do nothing;
create table if not exists ops.closed_years (
  year int primary key,
  entry_id uuid references ops.journal_entries(id),
  closed_by uuid not null references ops.users(id),
  closed_at timestamptz not null default now()
);

-- Every order belongs to one customer, found by phone number. 0803..., +234803... and 234803... are the same.
create or replace function ops.phone_key(raw text) returns text language sql immutable as $$
  select case when d like '234%' and length(d) = 13 then '0' || substr(d, 4) else d end
  from (select regexp_replace(coalesce(raw, ''), '\D', '', 'g') as d) x
$$;
create or replace function ops.link_customer() returns trigger language plpgsql as $$
declare key text := ops.phone_key(new.customer_phone);
begin
  if new.customer_phone like 'removed-%' or key = '' then return new; end if;
  insert into ops.customers (phone, name, address) values (key, new.customer_name, coalesce(new.address, ''))
  on conflict (phone) do update set deleted_at = null,
    address = case when ops.customers.address = '' then excluded.address else ops.customers.address end
  returning id into new.customer_id;
  return new;
end $$;
drop trigger if exists orders_customer on ops.orders;
create trigger orders_customer before insert or update of customer_phone on ops.orders
  for each row execute function ops.link_customer();
update ops.orders set customer_phone = customer_phone where customer_id is null and customer_phone not like 'removed-%';

-- The website shows a product's picture when it has one; products in the recycle bin are never shown.
create or replace view ops.public_products as
  select name, description, availability, unit, price_kobo, unit_kg, id, image is not null as has_image, category
  from ops.products where public_visible and active and deleted_at is null;
alter table ops.returns add column if not exists credit_kobo bigint not null default 0;

-- A share of commission taken back, such as when some of the goods are returned, points at the entry it reduces.
alter table ops.commission_entries add column if not exists partial_of uuid references ops.commission_entries(id);
alter table ops.commission_entries drop constraint if exists commission_entries_check;
alter table ops.commission_entries add constraint commission_entries_check check (
  (reversal_of is null and partial_of is null and amount_kobo >= 0)
  or ((reversal_of is not null or partial_of is not null) and amount_kobo <= 0));

-- Delivery: the state goods go to (empty for pickup). The fee is worked out on the item list from the rate table.
alter table ops.orders add column if not exists delivery_state text not null default '';
insert into ops.accounts (code, name, type, is_bank) values ('4100','Delivery income','revenue',false) on conflict (code) do nothing;

-- ---------- paying for an order with commission ----------
-- A seller can pay for goods out of the commission they have earned. The payout points at the payment;
-- it is settled when the payment is booked, and cancelled if the payment is voided.
alter table ops.payments drop constraint if exists payments_method_check;
alter table ops.payments add constraint payments_method_check check (method in ('cash','transfer','pos','cheque','commission'));
alter table ops.commission_payouts add column if not exists payment_id uuid unique references ops.payments(id);
create or replace function ops.guard_payout() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then raise exception 'payouts cannot be deleted'; end if;
  -- Commission spent on an order goes back to the seller when that payment is voided (its entry is reversed).
  if old.status = 'paid' and old.payment_id is not null and new.status = 'cancelled' and new.paid_on is null
     and new.entry_id is not distinct from old.entry_id and new.amount_kobo = old.amount_kobo and new.user_id = old.user_id then
    return new;
  end if;
  if old.status <> 'approved' then raise exception 'a payout that is paid or cancelled cannot be changed'; end if;
  return new;
end $$;
alter table ops.commission_payouts drop constraint if exists commission_payouts_check;
alter table ops.commission_payouts add constraint commission_payouts_check check (
  (status = 'paid') = (entry_id is not null and paid_on is not null) or (status = 'cancelled' and payment_id is not null and paid_on is null));

-- ================= commission by role (December 2026) =================
-- People outside the company who bring a customer. They are kept as sellers with no login, found again by phone.
alter table ops.users add column if not exists referrer boolean not null default false;
alter table ops.users add column if not exists referrer_phone text not null default '';
create unique index if not exists users_referrer_phone on ops.users (referrer_phone) where referrer;
-- Commission paid straight away is tied to the order it came from, so undoing the sale cancels it if still unpaid.
alter table ops.commission_payouts add column if not exists order_id uuid references ops.orders(id);

-- ================= alerts on the phone or computer (December 2026) =================
-- Each device that turned alerts on. The keys only let our server send to that device; they open nothing else.
create table if not exists ops.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references ops.users(id),
  p256dh text not null,
  auth text not null,
  agent text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on ops.push_subscriptions (user_id);
alter table ops.notifications add column if not exists pushed_at timestamptz;
update ops.notifications set pushed_at = created_at where pushed_at is null and created_at < now() - interval '15 minutes';
