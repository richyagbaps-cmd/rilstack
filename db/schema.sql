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
