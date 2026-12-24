-- IM Engineering client and team portal: database and file rules.
-- Run once in Supabase: SQL Editor, New query, paste this whole file, Run.
-- Safe to run again: it only adds what is missing and replaces the rules.
--
-- Who gets in:
--   admin  : the owner. Sees and manages everything, gives access and permissions.
--            Must use an @imengineering.net email.
--   staff  : IM Engineering team. Uses an @imengineering.net email, unless the admin ticks
--            "allow an outside email" for that person. Sees only the
--            companies the admin assigns (or all, if the admin allows it), and can only
--            do what the admin allows: update work, handle files, handle invoices and
--            payments, see fees, invoices and payments, answer client requests, use team files,
--            see and change company contacts.
--   client : sees only their own company's work, fees, invoices, payments, contracts and
--            files; can comment on their files and request new work.
-- Sign-up is turned off in Supabase, so every login is created by IM Engineering.
-- Every check below runs inside the database, so nobody can get round it from the browser.

-- 1. Tables -------------------------------------------------------------------

create table if not exists public.clients (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) > 0),
  name_ar    text,
  created_at timestamptz not null default now()
);
-- Company logo, uploaded by the admin into clients/<company id>/ in the portal bucket.
alter table public.clients add column if not exists logo_path text;

create table if not exists public.portal_access (
  email        text primary key check (email = lower(trim(email)) and email like '%_@_%._%'),
  full_name    text,
  role         text not null check (role in ('admin', 'staff', 'client')),
  client_id    uuid references public.clients(id) on delete cascade,
  active       boolean not null default true,
  -- what a staff member may do (the admin can do everything; clients ignore these)
  all_clients  boolean not null default false,
  can_work     boolean not null default true,   -- update work items and progress
  can_files    boolean not null default true,   -- upload and remove client files
  can_finance  boolean not null default false,  -- add invoices and payments
  can_requests boolean not null default true,   -- answer client requests
  can_internal boolean not null default true,   -- use team-only files
  created_at   timestamptz not null default now(),
  constraint staff_use_company_domain
    check (role = 'client' or email like '%@imengineering.net'),
  constraint client_has_company
    check ((role = 'client') = (client_id is not null))
);
-- Added later: a team member may be kept from seeing fees, invoices and payments,
-- and the admin may let a team member sign in with an email outside @imengineering.net.
-- Added later: moderators, who see and do what the admin does except managing accounts.
-- The admin may let a moderator, like a team member, use an email outside @imengineering.net.
alter table public.portal_access drop constraint if exists portal_access_role_check;
alter table public.portal_access add constraint portal_access_role_check check (role in ('admin', 'moderator', 'staff', 'client'));
alter table public.portal_access add column if not exists can_money boolean not null default true;
alter table public.portal_access add column if not exists outside_email boolean not null default false;
alter table public.portal_access drop constraint if exists staff_use_company_domain;
alter table public.portal_access add constraint staff_use_company_domain
  check (role = 'client' or email like '%@imengineering.net' or (role in ('staff', 'moderator') and outside_email));
-- Added later: only team members the admin chooses may see company contacts.
alter table public.portal_access add column if not exists can_contacts boolean not null default false;

-- Which companies each staff member works on.
create table if not exists public.staff_clients (
  email     text not null references public.portal_access(email) on delete cascade on update cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  primary key (email, client_id)
);

create table if not exists public.documents (
  id           uuid primary key default gen_random_uuid(),
  area         text not null check (area in ('client', 'internal')),
  client_id    uuid references public.clients(id) on delete cascade,
  title        text not null check (length(trim(title)) > 0),
  category     text not null default 'report',
  storage_path text not null unique,
  file_name    text,
  size_bytes   bigint,
  mime_type    text,
  uploaded_by  text default lower(auth.jwt() ->> 'email'),
  created_at   timestamptz not null default now(),
  unique (id, client_id),
  constraint client_files_have_company
    check ((area = 'client') = (client_id is not null)),
  constraint path_matches_area check (
    (area = 'client'   and storage_path like 'clients/' || client_id::text || '/%')
 or (area = 'internal' and storage_path like 'internal/%')
  )
);

-- Comments on a client's files (reports, schedules, contracts). Not on team files.
create table if not exists public.document_comments (
  id           uuid primary key default gen_random_uuid(),
  document_id  uuid not null,
  client_id    uuid not null,
  author_email text not null default lower(auth.jwt() ->> 'email'),
  author_name  text,
  from_client  boolean not null default false,
  body         text not null check (length(trim(body)) between 1 and 4000),
  created_at   timestamptz not null default now(),
  foreign key (document_id, client_id) references public.documents (id, client_id) on delete cascade
);

-- New work a client asks for, and the team's answer.
create table if not exists public.client_requests (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.clients(id) on delete cascade,
  title        text not null check (length(trim(title)) between 1 and 200),
  details      text check (details is null or length(details) <= 4000),
  needed_by    date,
  status       text not null default 'new'
               check (status in ('new', 'accepted', 'in_progress', 'done', 'declined')),
  reply        text,
  requested_by text not null default lower(auth.jwt() ->> 'email'),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- Data the team asks a client for. The client answers by uploading files to it.
create table if not exists public.data_requests (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.clients(id) on delete cascade,
  title        text not null check (length(trim(title)) between 1 and 200),
  details      text check (details is null or length(details) <= 4000),
  due_date     date,
  status       text not null default 'open' check (status in ('open', 'submitted', 'closed')),
  requested_by text not null default lower(auth.jwt() ->> 'email'),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, client_id)
);

-- People to contact at each company. Only the admin and team members allowed to see contacts see them.
create table if not exists public.client_contacts (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references public.clients(id) on delete cascade,
  name       text not null check (length(trim(name)) between 1 and 200),
  job_title  text check (job_title is null or length(job_title) <= 200),
  phone      text check (phone is null or length(phone) <= 60),
  email      text check (email is null or length(email) <= 200),
  notes      text check (notes is null or length(notes) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists client_contacts_client_idx on public.client_contacts (client_id);
-- The main person to contact at the company (one at a time, set by the page).
alter table public.client_contacts add column if not exists is_main boolean not null default false;

-- A file can answer one data request of the same company.
alter table public.documents add column if not exists request_id uuid;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'documents_request_fk') then
    alter table public.documents add constraint documents_request_fk
      foreign key (request_id, client_id) references public.data_requests (id, client_id)
      on delete set null (request_id);
  end if;
end $$;

-- Added later: a post can be a written note instead of, or as well as, a file.
alter table public.documents add column if not exists body text;
alter table public.documents alter column storage_path drop not null;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'documents_file_or_text') then
    alter table public.documents add constraint documents_file_or_text
      check (storage_path is not null or length(trim(coalesce(body, ''))) > 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'documents_body_length') then
    alter table public.documents add constraint documents_body_length
      check (body is null or length(body) <= 8000);
  end if;
end $$;

-- Work done for each client, with its agreed fee and where it stands.
create table if not exists public.work_items (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.clients(id) on delete cascade,
  title        text not null check (length(trim(title)) > 0),
  details      text,
  fee          numeric(14,2) check (fee is null or fee >= 0),
  currency     text not null default 'EGP',
  status       text not null default 'in_progress'
               check (status in ('planned', 'in_progress', 'submitted', 'approved', 'on_hold')),
  progress     int not null default 0 check (progress between 0 and 100),
  start_date   date,
  submitted_on date,
  approved_on  date,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, client_id)
);

-- Invoices to each client. A payment always belongs to an invoice of the same client.
create table if not exists public.invoices (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.clients(id) on delete cascade,
  work_item_id uuid,
  invoice_no   text not null check (length(trim(invoice_no)) > 0),
  description  text,
  issue_date   date not null default current_date,
  due_date     date,
  amount       numeric(14,2) not null check (amount > 0),
  currency     text not null default 'EGP',
  cancelled    boolean not null default false,
  created_at   timestamptz not null default now(),
  unique (client_id, invoice_no),
  unique (id, client_id),
  foreign key (work_item_id, client_id) references public.work_items (id, client_id)
    on delete set null (work_item_id)
);
-- Optional copy of the invoice sent to the client (PDF or picture), in clients/<company>/invoices/.
alter table public.invoices add column if not exists file_path text;
-- Dec 2026: the client says they paid by InstaPay, with a screenshot (see the InstaPay section)
alter table public.invoices add column if not exists paid_notice_at timestamptz;
alter table public.invoices add column if not exists paid_proof_path text;

create table if not exists public.payments (
  id         uuid primary key default gen_random_uuid(),
  invoice_id uuid not null,
  client_id  uuid not null references public.clients(id) on delete cascade,
  paid_on    date not null default current_date,
  amount     numeric(14,2) not null check (amount > 0),
  method     text,
  reference  text,
  created_at timestamptz not null default now(),
  foreign key (invoice_id, client_id) references public.invoices (id, client_id) on delete cascade
);

create index if not exists portal_access_client_idx on public.portal_access (client_id);
create index if not exists staff_clients_client_idx on public.staff_clients (client_id);
create index if not exists documents_client_idx on public.documents (client_id, created_at desc);
create index if not exists comments_doc_idx on public.document_comments (document_id, created_at);
create index if not exists comments_client_idx on public.document_comments (client_id);
create index if not exists requests_client_idx on public.client_requests (client_id, created_at desc);
create index if not exists data_requests_client_idx on public.data_requests (client_id, created_at desc);
create index if not exists documents_request_idx on public.documents (request_id);
create index if not exists work_items_client_idx on public.work_items (client_id);
create index if not exists invoices_client_idx on public.invoices (client_id, issue_date desc);
create index if not exists payments_client_idx on public.payments (client_id, paid_on desc);

-- 2. Who is signed in ----------------------------------------------------------
-- These read the email from Supabase's own user record (not from the browser),
-- count only confirmed emails, and give team rights only to @imengineering.net, or to an
-- outside email the admin approved for that team member.

create or replace function public.my_access()
returns setof public.portal_access
language sql stable security definer set search_path = ''
as $$
  select a.*
  from auth.users u
  join public.portal_access a on a.email = lower(u.email) and a.active
  where u.id = auth.uid()
    and u.email_confirmed_at is not null
    and (a.role = 'client' or lower(u.email) like '%@imengineering.net' or (a.role in ('staff', 'moderator') and a.outside_email))
$$;

create or replace function public.portal_role()
returns text language sql stable security definer set search_path = ''
as $$ select role from public.my_access() $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select role = 'admin' from public.my_access()), false) $$;

-- admin or moderator: sees and does everything except managing accounts and companies
create or replace function public.is_manager()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select role in ('admin', 'moderator') from public.my_access()), false) $$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select role in ('admin', 'moderator', 'staff') from public.my_access()), false) $$;

create or replace function public.my_client_id()
returns uuid language sql stable security definer set search_path = ''
as $$ select client_id from public.my_access() where role = 'client' $$;

-- Can the signed-in team member do this for this company?
-- perm: view, work, files, money (see fees, invoices, payments), finance (change them), requests, contacts. Takes the company id as text so a
-- file path can be checked without risk of a bad cast.
create or replace function public.staff_can(cid text, perm text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select case
      when a.role in ('admin', 'moderator') then exists (select 1 from public.clients c where c.id::text = cid)
      when a.role <> 'staff' then false
      when not (a.all_clients and exists (select 1 from public.clients c where c.id::text = cid))
           and not exists (select 1 from public.staff_clients s where s.email = a.email and s.client_id::text = cid)
        then false
      else case perm
        when 'view'     then true
        when 'work'     then a.can_work
        when 'files'    then a.can_files
        when 'money'    then a.can_money
        when 'finance'  then a.can_finance and a.can_money
        when 'requests' then a.can_requests
        when 'contacts' then a.can_contacts
        else false end
    end
    from public.my_access() a), false)
$$;

create or replace function public.staff_internal()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select role in ('admin', 'moderator') or (role = 'staff' and can_internal) from public.my_access()), false) $$;

-- What the page shows after sign-in: role, name, company and permissions.
drop function if exists public.portal_me();
create or replace function public.portal_me()
returns table (email text, full_name text, role text, client_id uuid, client_name text, client_name_ar text,
               all_clients boolean, can_work boolean, can_files boolean, can_finance boolean,
               can_requests boolean, can_internal boolean, can_money boolean, can_contacts boolean)
language sql stable security definer set search_path = ''
as $$
  select a.email, a.full_name, a.role, a.client_id, c.name, c.name_ar,
         a.role in ('admin', 'moderator') or a.all_clients,
         a.role in ('admin', 'moderator') or a.can_work, a.role in ('admin', 'moderator') or a.can_files,
         a.role in ('admin', 'moderator') or (a.can_finance and a.can_money), a.role in ('admin', 'moderator') or a.can_requests,
         a.role in ('admin', 'moderator') or a.can_internal, a.role <> 'staff' or a.can_money,
         a.role in ('admin', 'moderator') or (a.role = 'staff' and a.can_contacts)
  from public.my_access() a
  left join public.clients c on c.id = a.client_id
$$;

-- For the admin's Accounts tab: everyone with access, their companies, and whether their login exists.
drop function if exists public.portal_access_list();
create or replace function public.portal_access_list()
returns table (email text, full_name text, role text, client_id uuid, client_name text, active boolean,
               all_clients boolean, can_work boolean, can_files boolean, can_finance boolean,
               can_requests boolean, can_internal boolean, staff_client_ids uuid[],
               has_login boolean, last_sign_in timestamptz, can_money boolean, outside_email boolean,
               can_contacts boolean)
language sql stable security definer set search_path = ''
as $$
  select a.email, a.full_name, a.role, a.client_id, c.name, a.active,
         a.all_clients, a.can_work, a.can_files, a.can_finance, a.can_requests, a.can_internal,
         coalesce((select array_agg(s.client_id) from public.staff_clients s where s.email = a.email), '{}'),
         (u.id is not null), u.last_sign_in_at, a.can_money, a.outside_email, a.can_contacts
  from public.portal_access a
  left join public.clients c on c.id = a.client_id
  left join auth.users u on lower(u.email) = a.email
  where public.is_admin()
  order by a.role, c.name nulls first, a.email
$$;

-- Keeps the free project awake (a free Supabase project pauses after 7 quiet days).
create or replace function public.ping()
returns text language sql stable as $$ select 'ok'::text $$;

revoke all on function public.my_access(), public.portal_role(), public.is_admin(), public.is_manager(), public.is_staff(),
  public.my_client_id(), public.staff_can(text, text), public.staff_internal(), public.portal_me(),
  public.portal_access_list() from public, anon;
grant execute on function public.my_access(), public.portal_role(), public.is_admin(), public.is_manager(), public.is_staff(),
  public.my_client_id(), public.staff_can(text, text), public.staff_internal(), public.portal_me(),
  public.portal_access_list() to authenticated;
grant execute on function public.ping() to anon, authenticated;

-- Fill in who wrote a comment or request from their account, never from the browser.
create or replace function public.stamp_author()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare me public.portal_access;
begin
  select * into me from public.my_access();
  if tg_table_name = 'document_comments' then
    new.author_email := coalesce(me.email, new.author_email);
    new.author_name  := coalesce(me.full_name, split_part(coalesce(me.email, ''), '@', 1));
    new.from_client  := coalesce(me.role = 'client', false);
    new.created_at   := now();
  elsif tg_table_name = 'client_requests' then
    if tg_op = 'INSERT' then
      new.requested_by := coalesce(me.email, new.requested_by);
      new.created_at   := now();
      if me.role = 'client' then new.status := 'new'; new.reply := null; end if;
    else
      new.requested_by := old.requested_by;
      new.created_at   := old.created_at;
      new.client_id    := old.client_id;
    end if;
    new.updated_at := now();
  elsif tg_table_name = 'data_requests' then
    if tg_op = 'INSERT' then
      new.requested_by := coalesce(me.email, new.requested_by);
      new.created_at   := now();
    else
      new.requested_by := old.requested_by;
      new.created_at   := old.created_at;
      new.client_id    := old.client_id;
    end if;
    new.updated_at := now();
  elsif tg_table_name = 'documents' then
    new.uploaded_by := coalesce(me.email, new.uploaded_by);
    new.created_at  := now();
  end if;
  return new;
end $$;

-- When a client uploads a file for a data request, the request shows as answered.
create or replace function public.data_request_answered()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.request_id is not null and public.portal_role() = 'client' then
    update public.data_requests set status = 'submitted', updated_at = now()
     where id = new.request_id and client_id = new.client_id and status = 'open';
  end if;
  return new;
end $$;

drop trigger if exists comments_author on public.document_comments;
create trigger comments_author before insert on public.document_comments
  for each row execute function public.stamp_author();
drop trigger if exists requests_author on public.client_requests;
create trigger requests_author before insert or update on public.client_requests
  for each row execute function public.stamp_author();
drop trigger if exists data_requests_author on public.data_requests;
create trigger data_requests_author before insert or update on public.data_requests
  for each row execute function public.stamp_author();
drop trigger if exists documents_author on public.documents;
create trigger documents_author before insert on public.documents
  for each row execute function public.stamp_author();
drop trigger if exists documents_answer on public.documents;
create trigger documents_answer after insert on public.documents
  for each row execute function public.data_request_answered();

-- 3. Table rules -----------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array['clients', 'portal_access', 'staff_clients', 'documents', 'document_comments',
                           'client_requests', 'data_requests', 'client_contacts', 'work_items', 'invoices', 'payments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- drop the old rules so this file can be run again
do $$
declare p record;
begin
  for p in select policyname, tablename from pg_policies
           where schemaname = 'public' and tablename in ('clients', 'portal_access', 'staff_clients', 'documents',
             'document_comments', 'client_requests', 'data_requests', 'client_contacts', 'work_items', 'invoices', 'payments') loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

create policy clients_read on public.clients for select to authenticated
  using (public.staff_can(id::text, 'view') or id = public.my_client_id());
create policy clients_admin on public.clients for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy contacts_read on public.client_contacts for select to authenticated
  using (public.staff_can(client_id::text, 'contacts'));
create policy contacts_write on public.client_contacts for all to authenticated
  using (public.staff_can(client_id::text, 'contacts'))
  with check (public.staff_can(client_id::text, 'contacts'));

create policy access_admin on public.portal_access for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy staff_clients_admin on public.staff_clients for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy docs_read on public.documents for select to authenticated
  using (case when area = 'internal' then public.staff_internal()
              else (public.staff_can(client_id::text, 'view') and (category <> 'invoice' or public.staff_can(client_id::text, 'money')))
                   or client_id = public.my_client_id() end);
create policy docs_insert on public.documents for insert to authenticated
  with check (case when area = 'internal' then public.staff_internal()
                   else public.staff_can(client_id::text, 'files') end);
-- a client may add files or a written answer only to answer one of its own data requests that is still open
create policy docs_insert_client on public.documents for insert to authenticated
  with check (area = 'client' and client_id = public.my_client_id() and request_id is not null
              and (storage_path is null or storage_path like 'clients/' || client_id::text || '/requests/%')
              and exists (select 1 from public.data_requests r
                          where r.id = request_id and r.client_id = documents.client_id and r.status <> 'closed'));
create policy docs_update on public.documents for update to authenticated
  using (case when area = 'internal' then public.staff_internal() else public.staff_can(client_id::text, 'files') end)
  with check (case when area = 'internal' then public.staff_internal() else public.staff_can(client_id::text, 'files') end);
create policy docs_delete on public.documents for delete to authenticated
  using (case when area = 'internal' then public.staff_internal() else public.staff_can(client_id::text, 'files') end);

-- anyone who can see a client file can comment on it; only the writer or the admin removes a comment
create policy comments_read on public.document_comments for select to authenticated
  using (public.staff_can(client_id::text, 'view') or client_id = public.my_client_id());
create policy comments_insert on public.document_comments for insert to authenticated
  with check (public.staff_can(client_id::text, 'view') or client_id = public.my_client_id());
create policy comments_delete on public.document_comments for delete to authenticated
  using (public.is_manager() or author_email = (select email from public.my_access()));

-- a client asks for new work; the team answers if allowed
create policy requests_read on public.client_requests for select to authenticated
  using (public.staff_can(client_id::text, 'view') or client_id = public.my_client_id());
create policy requests_insert on public.client_requests for insert to authenticated
  with check (client_id = public.my_client_id() or public.staff_can(client_id::text, 'requests'));
create policy requests_update on public.client_requests for update to authenticated
  using (public.staff_can(client_id::text, 'requests'))
  with check (public.staff_can(client_id::text, 'requests'));
create policy requests_delete on public.client_requests for delete to authenticated
  using (public.is_manager());

-- the team asks a client for data; the client sees its own requests
create policy data_requests_read on public.data_requests for select to authenticated
  using (public.staff_can(client_id::text, 'view') or client_id = public.my_client_id());
create policy data_requests_write on public.data_requests for all to authenticated
  using (public.staff_can(client_id::text, 'requests')) with check (public.staff_can(client_id::text, 'requests'));

create policy work_read on public.work_items for select to authenticated
  using (public.staff_can(client_id::text, 'view') or client_id = public.my_client_id());
create policy work_write on public.work_items for all to authenticated
  using (public.staff_can(client_id::text, 'work')) with check (public.staff_can(client_id::text, 'work'));

create policy invoices_read on public.invoices for select to authenticated
  using (public.staff_can(client_id::text, 'money') or client_id = public.my_client_id());
create policy invoices_write on public.invoices for all to authenticated
  using (public.staff_can(client_id::text, 'finance')) with check (public.staff_can(client_id::text, 'finance'));

create policy payments_read on public.payments for select to authenticated
  using (public.staff_can(client_id::text, 'money') or client_id = public.my_client_id());
create policy payments_write on public.payments for all to authenticated
  using (public.staff_can(client_id::text, 'finance')) with check (public.staff_can(client_id::text, 'finance'));

-- 4. File storage ----------------------------------------------------------------
-- One private bucket. Paths: clients/<company id>/<file> and internal/<file>.

insert into storage.buckets (id, name, public, file_size_limit)
values ('portal', 'portal', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

drop policy if exists portal_files_read   on storage.objects;
drop policy if exists portal_files_insert on storage.objects;
drop policy if exists portal_files_update on storage.objects;
drop policy if exists portal_files_delete on storage.objects;
create policy portal_files_read on storage.objects for select to authenticated
  using (bucket_id = 'portal' and case (storage.foldername(name))[1]
    when 'internal' then public.staff_internal()
    when 'clients'  then case when (storage.foldername(name))[3] in ('invoices', 'payments')
                           then public.staff_can((storage.foldername(name))[2], 'money')
                           else public.staff_can((storage.foldername(name))[2], 'view') end
                         or (storage.foldername(name))[2] = public.my_client_id()::text
    else false end);
create policy portal_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'portal' and case (storage.foldername(name))[1]
    when 'internal' then public.staff_internal()
    when 'clients'  then case (storage.foldername(name))[3]
                           when 'invoices' then public.staff_can((storage.foldername(name))[2], 'finance')
                           when 'updates'  then public.staff_can((storage.foldername(name))[2], 'work')
                           when 'submittals' then public.staff_can((storage.foldername(name))[2], 'work')
                           else public.staff_can((storage.foldername(name))[2], 'files')
                                or ((storage.foldername(name))[2] = public.my_client_id()::text
                                    and (storage.foldername(name))[3] = 'requests') end
    else false end);
create policy portal_files_update on storage.objects for update to authenticated
  using (bucket_id = 'portal' and case (storage.foldername(name))[1]
    when 'internal' then public.staff_internal()
    when 'clients'  then case (storage.foldername(name))[3]
                           when 'invoices' then public.staff_can((storage.foldername(name))[2], 'finance')
                           when 'updates'  then public.staff_can((storage.foldername(name))[2], 'work')
                           when 'submittals' then public.staff_can((storage.foldername(name))[2], 'work')
                           else public.staff_can((storage.foldername(name))[2], 'files') end
    else false end);
create policy portal_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'portal' and case (storage.foldername(name))[1]
    when 'internal' then public.staff_internal()
    when 'clients'  then case (storage.foldername(name))[3]
                           when 'invoices' then public.staff_can((storage.foldername(name))[2], 'finance')
                           when 'updates'  then public.staff_can((storage.foldername(name))[2], 'work')
                           when 'submittals' then public.staff_can((storage.foldername(name))[2], 'work')
                           else public.staff_can((storage.foldername(name))[2], 'files') end
    else false end);

-- 4b. Site updates with photos ---------------------------------------------------
-- The team posts dated progress notes with photos for a company; its client sees them.
-- Photos sit in clients/<company id>/updates/ in the portal bucket.
create table if not exists public.site_updates (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.clients(id) on delete cascade,
  work_item_id uuid,
  title        text not null check (length(trim(title)) between 1 and 200),
  note         text check (note is null or length(note) <= 4000),
  taken_on     date not null default current_date,
  photos       text[] not null default '{}' check (cardinality(photos) <= 12),
  posted_by    text default lower(auth.jwt() ->> 'email'),
  created_at   timestamptz not null default now(),
  foreign key (work_item_id, client_id) references public.work_items (id, client_id)
    on delete set null (work_item_id)
);
create index if not exists site_updates_client_idx on public.site_updates (client_id, taken_on desc);

create or replace function public.site_update_check()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare p text;
begin
  foreach p in array coalesce(new.photos, '{}') loop
    if p not like 'clients/' || new.client_id::text || '/updates/%' then
      raise exception 'photo path is outside this company''s updates folder';
    end if;
  end loop;
  if tg_op = 'INSERT' then
    new.posted_by  := coalesce((select email from public.my_access()), new.posted_by);
    new.created_at := now();
  else
    new.posted_by  := old.posted_by;
    new.created_at := old.created_at;
    new.client_id  := old.client_id;
  end if;
  return new;
end $$;
drop trigger if exists site_updates_check on public.site_updates;
create trigger site_updates_check before insert or update on public.site_updates
  for each row execute function public.site_update_check();

alter table public.site_updates enable row level security;
revoke all on public.site_updates from anon;
grant select, insert, update, delete on public.site_updates to authenticated;
drop policy if exists updates_read on public.site_updates;
drop policy if exists updates_write on public.site_updates;
create policy updates_read on public.site_updates for select to authenticated
  using (public.staff_can(client_id::text, 'view') or client_id = public.my_client_id());
create policy updates_write on public.site_updates for all to authenticated
  using (public.staff_can(client_id::text, 'work')) with check (public.staff_can(client_id::text, 'work'));

-- 4c. Enquiries from the website's contact form -----------------------------------
-- Anyone may send one (the website has no sign-in); only the admin reads and answers them.
create table if not exists public.quote_requests (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (length(trim(name)) between 1 and 200),
  company    text check (company is null or length(company) <= 200),
  email      text not null check (length(email) <= 200 and email like '%_@_%._%'),
  phone      text check (phone is null or length(phone) <= 60),
  service    text check (service is null or length(service) <= 120),
  message    text not null check (length(trim(message)) between 1 and 5000),
  lang       text check (lang is null or lang in ('en', 'ar')),
  status     text not null default 'new' check (status in ('new', 'contacted', 'quoted', 'won', 'lost')),
  admin_note text check (admin_note is null or length(admin_note) <= 2000),
  created_at timestamptz not null default now()
);
create index if not exists quote_requests_created_idx on public.quote_requests (created_at desc);

-- A website visitor can only add a new enquiry, and the site takes at most 30 an hour.
create or replace function public.quote_request_guard()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_manager() then
    new.status := 'new'; new.admin_note := null; new.created_at := now();
    if (select count(*) from public.quote_requests where created_at > now() - interval '1 hour') >= 30 then
      raise exception 'too many enquiries just now, please try again later';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists quote_requests_guard on public.quote_requests;
create trigger quote_requests_guard before insert on public.quote_requests
  for each row execute function public.quote_request_guard();

alter table public.quote_requests enable row level security;
revoke all on public.quote_requests from anon, authenticated;
grant insert (name, company, email, phone, service, message, lang) on public.quote_requests to anon, authenticated;
grant select, update, delete on public.quote_requests to authenticated;
drop policy if exists quotes_send on public.quote_requests;
drop policy if exists quotes_admin on public.quote_requests;
create policy quotes_send on public.quote_requests for insert to anon, authenticated with check (true);
create policy quotes_admin on public.quote_requests for all to authenticated
  using (public.is_manager()) with check (public.is_manager());

-- 4d. Work submittals ---------------------------------------------------------------
-- The team sends a company drawings, materials and method statements for approval.
-- The client answers each one (approved, approved as noted, revise and resubmit, rejected)
-- with a comment. A new revision or new files send it back to the client for review.
-- Files sit in clients/<company id>/submittals/ in the portal bucket.
create table if not exists public.submittals (
  id             uuid primary key default gen_random_uuid(),
  client_id      uuid not null references public.clients(id) on delete cascade,
  ref            text check (ref is null or length(ref) <= 60),
  title          text not null check (length(trim(title)) between 1 and 200),
  kind           text not null default 'drawing' check (kind in ('drawing', 'material', 'method', 'report', 'other')),
  revision       int not null default 0 check (revision between 0 and 99),
  note           text check (note is null or length(note) <= 4000),
  files          text[] not null default '{}' check (cardinality(files) <= 10),
  file_names     text[] not null default '{}' check (cardinality(file_names) <= 10),
  status         text not null default 'submitted'
                   check (status in ('submitted', 'approved', 'approved_noted', 'revise', 'rejected')),
  client_comment text check (client_comment is null or length(client_comment) <= 4000),
  reviewed_by    text,
  reviewed_at    timestamptz,
  submitted_by   text default lower(auth.jwt() ->> 'email'),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists submittals_client_idx on public.submittals (client_id, created_at desc);

create or replace function public.submittal_check()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  me public.portal_access;
  p text;
begin
  select * into me from public.my_access();
  if tg_op = 'UPDATE' then
    new.client_id    := old.client_id;
    new.submitted_by := old.submitted_by;
    new.created_at   := old.created_at;
  end if;
  foreach p in array coalesce(new.files, '{}') loop
    if p not like 'clients/' || new.client_id::text || '/submittals/%' then
      raise exception 'file path is outside this company''s submittals folder';
    end if;
  end loop;
  if tg_op = 'INSERT' then
    new.submitted_by := coalesce(me.email, new.submitted_by);
    new.created_at   := now();
    new.status := 'submitted'; new.client_comment := null; new.reviewed_by := null; new.reviewed_at := null;
  elsif me.role = 'client' then
    -- a client only gives its review
    new.ref := old.ref; new.title := old.title; new.kind := old.kind; new.revision := old.revision;
    new.note := old.note; new.files := old.files; new.file_names := old.file_names;
    new.project_id := old.project_id;
    if new.status = 'submitted' then new.status := old.status; end if;
    if new.status is distinct from old.status or new.client_comment is distinct from old.client_comment then
      new.reviewed_by := me.email; new.reviewed_at := now();
    else
      new.reviewed_by := old.reviewed_by; new.reviewed_at := old.reviewed_at;
    end if;
  else
    new.client_comment := case when new.revision <> old.revision or new.files is distinct from old.files
                               then null else new.client_comment end;
    if new.revision <> old.revision or new.files is distinct from old.files then
      new.status := 'submitted'; new.reviewed_by := null; new.reviewed_at := null;
    elsif new.status is distinct from old.status then
      new.reviewed_by := case when new.status = 'submitted' then null else me.email end;
      new.reviewed_at := case when new.status = 'submitted' then null else now() end;
    else
      new.reviewed_by := old.reviewed_by; new.reviewed_at := old.reviewed_at;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists submittals_check on public.submittals;
create trigger submittals_check before insert or update on public.submittals
  for each row execute function public.submittal_check();

alter table public.submittals enable row level security;
revoke all on public.submittals from anon;
grant select, insert, update, delete on public.submittals to authenticated;
drop policy if exists submittals_read on public.submittals;
drop policy if exists submittals_insert on public.submittals;
drop policy if exists submittals_update on public.submittals;
drop policy if exists submittals_delete on public.submittals;
create policy submittals_read on public.submittals for select to authenticated
  using (public.staff_can(client_id::text, 'view') or client_id = public.my_client_id());
create policy submittals_insert on public.submittals for insert to authenticated
  with check (public.staff_can(client_id::text, 'work'));
create policy submittals_update on public.submittals for update to authenticated
  using (public.staff_can(client_id::text, 'work') or client_id = public.my_client_id())
  with check (public.staff_can(client_id::text, 'work') or client_id = public.my_client_id());
create policy submittals_delete on public.submittals for delete to authenticated
  using (public.staff_can(client_id::text, 'work'));

-- 4e. Email alerts -----------------------------------------------------------------
-- Clients hear when something new is posted for them; the team hears when a client
-- uploads, comments or asks for a job. Emails go out through Resend, and only once the
-- admin has saved a Resend API key in Supabase's Vault under the name resend_api_key.
-- With no key, nothing is sent and nothing else changes.
create extension if not exists pg_net with schema extensions;

-- 4e. Projects -----------------------------------------------------------------------
-- A company can have several projects. Work, invoices, files, site updates, submittals,
-- data requests and job requests can each belong to one project of the same company,
-- so the portal can show one project at a time or the whole company.
create table if not exists public.projects (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references public.clients(id) on delete cascade,
  name       text not null check (length(trim(name)) between 1 and 200),
  name_ar    text check (name_ar is null or length(name_ar) <= 200),
  location   text check (location is null or length(location) <= 200),
  status     text not null default 'active' check (status in ('active', 'on_hold', 'completed')),
  created_at timestamptz not null default now(),
  unique (id, client_id)
);
create index if not exists projects_client_idx on public.projects (client_id, created_at);

do $$
declare t text;
begin
  foreach t in array array['work_items', 'invoices', 'documents', 'site_updates', 'submittals',
                           'data_requests', 'client_requests'] loop
    execute format('alter table public.%I add column if not exists project_id uuid', t);
    if not exists (select 1 from pg_constraint where conname = t || '_project_fk') then
      execute format('alter table public.%I add constraint %I foreign key (project_id, client_id) '
                     'references public.projects (id, client_id) on delete set null (project_id)', t, t || '_project_fk');
    end if;
    execute format('create index if not exists %I on public.%I (project_id)', t || '_project_idx', t);
  end loop;
end $$;

alter table public.projects enable row level security;
revoke all on public.projects from anon;
grant select, insert, update, delete on public.projects to authenticated;
drop policy if exists projects_read on public.projects;
drop policy if exists projects_write on public.projects;
create policy projects_read on public.projects for select to authenticated
  using (public.staff_can(client_id::text, 'view') or client_id = public.my_client_id());
create policy projects_write on public.projects for all to authenticated
  using (public.staff_can(client_id::text, 'work')) with check (public.staff_can(client_id::text, 'work'));

create or replace function public.project_keep_company()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.client_id := old.client_id;
  new.created_at := old.created_at;
  return new;
end $$;
drop trigger if exists projects_keep_company on public.projects;
create trigger projects_keep_company before update on public.projects
  for each row execute function public.project_keep_company();

create or replace function public.html_text(t text)
returns text language sql immutable set search_path = ''
as $$ select replace(replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;') $$;

-- Notifications: every alert also lands in the person's Notifications tab, and on the phones
-- and computers where they turned notifications on. The portal-push Edge Function sends those.
create table if not exists public.portal_notifications (
  id bigserial primary key,
  email text not null,
  client_id uuid references public.clients (id) on delete cascade,
  title text not null,
  body text,
  section text,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  pushed_at timestamptz
);
create index if not exists portal_notifications_email_idx on public.portal_notifications (email, created_at desc);
-- what a tap should open inside its tab, such as the person who sent a private team chat message
alter table public.portal_notifications add column if not exists ref text;
alter table public.portal_notifications enable row level security;
revoke all on public.portal_notifications from anon, authenticated;
grant select, delete on public.portal_notifications to authenticated;
grant update (read_at) on public.portal_notifications to authenticated;
drop policy if exists notes_own on public.portal_notifications;
create policy notes_own on public.portal_notifications for all to authenticated
  using (email = lower(auth.jwt() ->> 'email')) with check (email = lower(auth.jwt() ->> 'email'));

create table if not exists public.push_subscriptions (
  endpoint text primary key,
  email text not null,
  p256dh text not null,
  auth text not null,
  lang text not null default 'en',
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select on public.push_subscriptions to authenticated;
drop policy if exists push_own on public.push_subscriptions;
create policy push_own on public.push_subscriptions for select to authenticated
  using (email = lower(auth.jwt() ->> 'email'));

-- the key the portal-push function signs notifications with; only that function reads it
create table if not exists public.push_keys (
  id int primary key check (id = 1),
  public_key text not null,
  private_jwk text not null
);
alter table public.push_keys enable row level security;
revoke all on public.push_keys from anon, authenticated;

create or replace function public.portal_push_subscribe(p_endpoint text, p_p256dh text, p_auth text, p_lang text)
returns void language plpgsql security definer set search_path = ''
as $$
declare me text := lower(auth.jwt() ->> 'email');
begin
  if me is null or not exists (select 1 from public.portal_access where email = me and active) then
    raise exception 'no access';
  end if;
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000 or length(p_p256dh) > 200 or length(p_auth) > 100 then
    raise exception 'bad subscription';
  end if;
  insert into public.push_subscriptions (endpoint, email, p256dh, auth, lang)
  values (p_endpoint, me, p_p256dh, p_auth, case when p_lang = 'ar' then 'ar' else 'en' end)
  on conflict (endpoint) do update set email = excluded.email, p256dh = excluded.p256dh,
    auth = excluded.auth, lang = excluded.lang, created_at = now();
end $$;
create or replace function public.portal_push_unsubscribe(p_endpoint text)
returns void language sql security definer set search_path = ''
as $$ delete from public.push_subscriptions where endpoint = p_endpoint and email = lower(auth.jwt() ->> 'email') $$;
revoke all on function public.portal_push_subscribe(text, text, text, text), public.portal_push_unsubscribe(text) from public, anon;
grant execute on function public.portal_push_subscribe(text, text, text, text), public.portal_push_unsubscribe(text) to authenticated;

-- each person's own settings; for now whether they want alerts by email (on unless they turn it off)
create table if not exists public.portal_prefs (
  email text primary key,
  email_alerts boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.portal_prefs enable row level security;
revoke all on public.portal_prefs from anon, authenticated;
grant select on public.portal_prefs to authenticated;
drop policy if exists prefs_own on public.portal_prefs;
create policy prefs_own on public.portal_prefs for select to authenticated
  using (email = lower(auth.jwt() ->> 'email'));
create or replace function public.portal_set_email_alerts(p_on boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare me text := lower(auth.jwt() ->> 'email');
begin
  if me is null or not exists (select 1 from public.portal_access where email = me and active) then
    raise exception 'no access';
  end if;
  -- client accounts always get email; only team accounts can turn it off
  if not coalesce(p_on, true) and exists (select 1 from public.portal_access where email = me and role = 'client') then
    raise exception 'client accounts keep email alerts on';
  end if;
  insert into public.portal_prefs (email, email_alerts) values (me, coalesce(p_on, true))
  on conflict (email) do update set email_alerts = excluded.email_alerts, updated_at = now();
end $$;
revoke all on function public.portal_set_email_alerts(boolean) from public, anon;
grant execute on function public.portal_set_email_alerts(boolean) to authenticated;
update public.portal_prefs p set email_alerts = true, updated_at = now()
  where not p.email_alerts and exists (select 1 from public.portal_access a where a.email = p.email and a.role = 'client');

create or replace function public.portal_email(recipients text[], subject text, intro text, item text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  api_key text;
  r text;
  html text;
  ids bigint[];
begin
  -- the Notifications tab and phone notifications first, whether or not email is set up
  if coalesce(cardinality(recipients), 0) > 0 then
    with ins as (
      insert into public.portal_notifications (email, client_id, title, body, section, ref)
      select distinct lower(x), nullif(current_setting('portal.cid', true), '')::uuid, subject,
        coalesce(nullif(item, ''), intro), nullif(current_setting('portal.sec', true), ''),
        nullif(current_setting('portal.ref', true), '')
      from unnest(recipients) x
      returning id)
    select array_agg(id) into ids from ins;
    delete from public.portal_notifications where created_at < now() - interval '120 days';
    if ids is not null then
      begin
        perform net.http_post(
          url := 'https://jazfkxzepvhjmrovdzub.supabase.co/functions/v1/portal-push',
          headers := jsonb_build_object('Content-Type', 'application/json'),
          body := jsonb_build_object('ids', to_jsonb(ids)));
      exception when others then
        raise warning 'portal push not sent: %', sqlerrm;
      end;
    end if;
  end if;
  if current_setting('portal.noemail', true) = 'on' then return; end if;
  -- the admin can switch all portal emails off in Settings
  begin
    if exists (select 1 from public.portal_config where id and not email_alerts) then return; end if;
  exception when others then null;
  end;
  begin
    select decrypted_secret into api_key from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  exception when others then
    return;
  end;
  if api_key is null or coalesce(cardinality(recipients), 0) = 0 then return; end if;
  html := '<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1a1a;max-width:560px">'
       || '<p style="font-size:18px;font-weight:bold;margin:0 0 12px">IM Engineering Portal</p>'
       || '<p>' || public.html_text(intro) || '</p>'
       || case when coalesce(item, '') <> '' then '<p style="border-left:4px solid #D62027;padding:8px 12px;background:#f5f5f5">'
             || public.html_text(item) || '</p>' else '' end
       || '<p><a href="https://imengineering.net/portal/" style="background:#D62027;color:#fff;padding:10px 18px;text-decoration:none;border-radius:4px;display:inline-block">Open the portal</a></p>'
       || '<p dir="rtl" style="color:#555">لديك تحديث جديد في بوابة IM Engineering. افتح البوابة للاطلاع عليه: '
       || '<a href="https://imengineering.net/ar/portal/">بوابة IM Engineering</a></p>'
       || '<p style="color:#888;font-size:12px">You get this email because you have an account on the IM Engineering portal.</p></div>';
  foreach r in array recipients loop
    -- team members who turned email off in Settings still get the Notifications tab and phone alerts.
    -- Client accounts cannot turn email off, so an old choice of theirs is not used.
    continue when exists (select 1 from public.portal_prefs p where p.email = lower(r) and not p.email_alerts)
      and not exists (select 1 from public.portal_access a where a.email = lower(r) and a.role = 'client');
    perform net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || api_key, 'Content-Type', 'application/json'),
      body := jsonb_build_object('from', 'IM Engineering Portal <portal@imengineering.net>',
                                 'reply_to', 'info@imengineering.net',
                                 'to', jsonb_build_array(r), 'subject', subject, 'html', html));
  end loop;
exception when others then
  raise warning 'portal email not sent: %', sqlerrm;
end $$;

-- who hears about a company: its client logins, or the admin and the team members on it
create or replace function public.client_emails(cid uuid)
returns text[] language sql stable security definer set search_path = ''
as $$ select coalesce(array_agg(distinct a.email), '{}') from public.portal_access a
      where a.active and a.role = 'client' and a.client_id = cid $$;
create or replace function public.team_emails(cid uuid)
returns text[] language sql stable security definer set search_path = ''
as $$ select coalesce(array_agg(distinct a.email), '{}') from public.portal_access a
      where a.active and (a.role in ('admin', 'moderator')
        or (a.role = 'staff' and (a.all_clients
            or exists (select 1 from public.staff_clients s where s.email = a.email and s.client_id = cid)))) $$;

create or replace function public.portal_alert()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  co text;
  who_role text;
  t text;
  pid uuid;
begin
  perform set_config('portal.noemail', 'off', true);
  if tg_table_name = 'quote_requests' then
    perform set_config('portal.cid', '', true);
    perform set_config('portal.sec', 'enquiries', true);
    perform set_config('portal.noemail', 'on', true);  -- the Contact form already emails info@
    perform public.portal_email(
      (select coalesce(array_agg(email), '{}') from public.portal_access where active and role in ('admin', 'moderator')),
      'New enquiry from ' || new.name || coalesce(' (' || nullif(new.company, '') || ')', ''),
      'A new enquiry came in through the website.',
      coalesce(nullif(new.service, '') || ': ', '') || left(coalesce(new.message, ''), 300));
    perform set_config('portal.noemail', 'off', true);
    return null;
  end if;
  perform set_config('portal.cid', coalesce(new.client_id::text, ''), true);
  perform set_config('portal.sec', case tg_table_name when 'invoices' then 'work' when 'documents' then 'files'
    when 'data_requests' then 'data' when 'submittals' then 'submittals' when 'site_updates' then 'updates'
    when 'client_requests' then 'jobs' else 'files' end, true);
  if tg_table_name = 'documents' then
    if new.request_id is not null then perform set_config('portal.sec', 'data', true); end if;
  end if;
  select name into co from public.clients where id = new.client_id;
  -- the project the item belongs to, so people limited to other projects don't hear about it
  pid := nullif(to_jsonb(new) ->> 'project_id', '')::uuid;
  if tg_table_name = 'documents' then
    if pid is null and new.request_id is not null then
      select project_id into pid from public.data_requests where id = new.request_id;
    end if;
  elsif tg_table_name = 'document_comments' then
    select coalesce(d.project_id, r.project_id) into pid from public.documents d
      left join public.data_requests r on r.id = d.request_id where d.id = new.document_id;
  end if;
  if tg_table_name = 'invoices' then
    if not new.cancelled then
      perform public.portal_email(public.client_emails(new.client_id, pid),
        'New invoice ' || new.invoice_no || ' from IM Engineering',
        'IM Engineering has added a new invoice to your portal.',
        'Invoice ' || new.invoice_no || ': ' || to_char(new.amount, 'FM999,999,999,990.00') || ' ' || new.currency
          || coalesce(', due ' || to_char(new.due_date, 'DD Mon YYYY'), ''));
    end if;
  elsif tg_table_name = 'documents' then
    if new.area = 'client' then
      select role into who_role from public.portal_access where email = new.uploaded_by;
      if who_role = 'client' then
        select title into t from public.data_requests where id = new.request_id;
        perform public.portal_email(public.team_emails(new.client_id, pid),
          co || ' sent a file in the portal',
          co || ' uploaded a file' || coalesce(' for the data request "' || t || '"', '') || '.',
          new.title);
      else
        perform public.portal_email(public.client_emails(new.client_id, pid),
          'New file in your IM Engineering portal',
          'IM Engineering has added a new file to your portal.', new.title);
      end if;
    end if;
  elsif tg_table_name = 'data_requests' then
    perform public.portal_email(public.client_emails(new.client_id, pid),
      'IM Engineering needs information from you',
      'IM Engineering has asked you for information. You can upload the files in the portal, under Data requests.',
      new.title || coalesce(' (needed by ' || to_char(new.due_date, 'DD Mon YYYY') || ')', ''));
  elsif tg_table_name = 'submittals' then
    t := coalesce(new.ref || ' ', '') || new.title || ' (rev ' || new.revision || ')';
    if tg_op = 'INSERT' then
      perform public.portal_email(public.client_emails(new.client_id, pid),
        'New submittal for your review',
        'IM Engineering sent you a submittal to review. You can answer it in the portal, under Submittals.', t);
    elsif new.status is distinct from old.status then
      if new.status = 'submitted' then
        perform public.portal_email(public.client_emails(new.client_id, pid),
          'Revised submittal for your review',
          'IM Engineering sent a revised submittal for you to review in the portal, under Submittals.', t);
      else
        select role into who_role from public.portal_access where email = new.reviewed_by;
        if who_role = 'client' then
          perform public.portal_email(public.team_emails(new.client_id, pid),
            co || ' reviewed a submittal',
            co || ' marked a submittal as ' || case new.status when 'approved' then 'Approved'
              when 'approved_noted' then 'Approved as noted' when 'revise' then 'Revise and resubmit'
              else 'Rejected' end || '.',
            t || coalesce(': ' || left(new.client_comment, 500), ''));
        end if;
      end if;
    end if;
  elsif tg_table_name = 'site_updates' then
    perform public.portal_email(public.client_emails(new.client_id, pid),
      'New site update from IM Engineering',
      'IM Engineering has posted a new progress update for your project.', new.title);
  elsif tg_table_name = 'client_requests' then
    select role into who_role from public.portal_access where email = new.requested_by;
    if who_role = 'client' then
      perform public.portal_email(public.team_emails(new.client_id, pid),
        'New job request from ' || co, co || ' asked for new work in the portal.', new.title);
    end if;
  elsif tg_table_name = 'document_comments' then
    select title into t from public.documents where id = new.document_id;
    if new.from_client then
      perform public.portal_email(public.team_emails(new.client_id, pid),
        co || ' commented on a file', coalesce(new.author_name, co) || ' commented on "' || coalesce(t, 'a file') || '".',
        left(new.body, 500));
    else
      perform public.portal_email(public.client_emails(new.client_id, pid),
        'New comment from IM Engineering', 'IM Engineering commented on "' || coalesce(t, 'a file') || '".',
        left(new.body, 500));
    end if;
  end if;
  return null;
exception when others then
  raise warning 'portal alert skipped: %', sqlerrm;
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['documents', 'data_requests', 'site_updates', 'client_requests', 'document_comments', 'quote_requests'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_alert', t);
    execute format('create trigger %I after insert on public.%I for each row execute function public.portal_alert()', t || '_alert', t);
  end loop;
end $$;
drop trigger if exists submittals_alert on public.submittals;
create trigger submittals_alert after insert or update on public.submittals
  for each row execute function public.portal_alert();

revoke all on function public.portal_email(text[], text, text, text), public.client_emails(uuid),
  public.team_emails(uuid), public.portal_alert() from public, anon, authenticated;


-- 4f. Timeline, file versions, project cover photos and storage use ------------------
-- Milestones: dated steps for a company or one of its projects. The client sees them;
-- team members who may update work add, tick and change them.
create table if not exists public.milestones (
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references public.clients(id) on delete cascade,
  project_id uuid,
  title      text not null check (length(trim(title)) between 1 and 200),
  due_date   date,
  done_on    date,
  created_at timestamptz not null default now(),
  foreign key (project_id, client_id) references public.projects (id, client_id) on delete set null (project_id)
);
create index if not exists milestones_client_idx on public.milestones (client_id, due_date);
-- Added later: each milestone can belong to one task (work item), so every task has its own timeline.
alter table public.milestones add column if not exists work_item_id uuid;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'milestones_work_fk') then
    alter table public.milestones add constraint milestones_work_fk foreign key (work_item_id, client_id)
      references public.work_items (id, client_id) on delete cascade;
  end if;
end $$;
create index if not exists milestones_work_idx on public.milestones (work_item_id);
alter table public.milestones enable row level security;
revoke all on public.milestones from anon;
grant select, insert, update, delete on public.milestones to authenticated;
drop policy if exists milestones_read on public.milestones;
drop policy if exists milestones_write on public.milestones;
create policy milestones_read on public.milestones for select to authenticated
  using (public.staff_can(client_id::text, 'view') or client_id = public.my_client_id());
create policy milestones_write on public.milestones for all to authenticated
  using (public.staff_can(client_id::text, 'work')) with check (public.staff_can(client_id::text, 'work'));

-- A new version of a file points the old one at it, so lists show the latest and keep the rest.
-- Removing the newest version makes the one before it current again.
alter table public.documents add column if not exists replaced_by uuid references public.documents (id) on delete set null;
create index if not exists documents_replaced_idx on public.documents (replaced_by);

-- A cover photo for each project, in clients/<company id>/projects/ in the portal bucket.
alter table public.projects add column if not exists cover_path text;
drop policy if exists portal_files_projects on storage.objects;
create policy portal_files_projects on storage.objects for all to authenticated
  using (bucket_id = 'portal' and (storage.foldername(name))[1] = 'clients' and (storage.foldername(name))[3] = 'projects'
         and public.staff_can((storage.foldername(name))[2], 'work'))
  with check (bucket_id = 'portal' and (storage.foldername(name))[1] = 'clients' and (storage.foldername(name))[3] = 'projects'
         and public.staff_can((storage.foldername(name))[2], 'work'));

-- For the admin's Settings tab: how much of the free plan's file storage and database is used.
create or replace function public.portal_storage_used()
returns table (files_bytes bigint, db_bytes bigint)
language sql stable security definer set search_path = ''
as $$
  select coalesce((select sum((o.metadata ->> 'size')::bigint) from storage.objects o where o.bucket_id = 'portal'), 0)::bigint,
         pg_catalog.pg_database_size(pg_catalog.current_database())::bigint
  where public.is_manager()
$$;
revoke all on function public.portal_storage_used() from public, anon;
grant execute on function public.portal_storage_used() to authenticated;


-- 4g. Access by project ---------------------------------------------------------------
-- The admin can limit a team member or a client login to some projects of a company.
-- No rows for a person and company: they see the whole company, as before.
-- Rows: they see only those projects, and items not tied to any project stay hidden from them.
create table if not exists public.access_projects (
  email      text not null references public.portal_access(email) on delete cascade on update cascade,
  client_id  uuid not null,
  project_id uuid not null,
  primary key (email, project_id),
  foreign key (project_id, client_id) references public.projects (id, client_id) on delete cascade
);
create index if not exists access_projects_client_idx on public.access_projects (email, client_id);
alter table public.access_projects enable row level security;
revoke all on public.access_projects from anon;
grant select, insert, update, delete on public.access_projects to authenticated;
drop policy if exists access_projects_admin on public.access_projects;
create policy access_projects_admin on public.access_projects for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- May the signed-in person see an item of this company and project?
create or replace function public.project_ok(cid uuid, pid uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select case
      when a.role in ('admin', 'moderator') then true
      when not exists (select 1 from public.access_projects x where x.email = a.email and x.client_id = cid) then true
      else pid is not null and exists (select 1 from public.access_projects x
                                       where x.email = a.email and x.client_id = cid and x.project_id = pid)
    end
    from public.my_access() a), true)
$$;
revoke all on function public.project_ok(uuid, uuid) from public, anon;
grant execute on function public.project_ok(uuid, uuid) to authenticated;

-- These rules add to the ones above: an item must also pass the project check.
do $$
declare t text;
begin
  foreach t in array array['work_items', 'invoices', 'site_updates', 'submittals', 'data_requests',
                           'client_requests', 'milestones'] loop
    execute format('drop policy if exists %I on public.%I', t || '_by_project', t);
    execute format('create policy %I on public.%I as restrictive for all to authenticated '
                   'using (public.project_ok(client_id, project_id)) with check (public.project_ok(client_id, project_id))',
                   t || '_by_project', t);
  end loop;
end $$;
drop policy if exists projects_by_project on public.projects;
create policy projects_by_project on public.projects as restrictive for all to authenticated
  using (public.project_ok(client_id, id)) with check (public.project_ok(client_id, id));
drop policy if exists documents_by_project on public.documents;
create policy documents_by_project on public.documents as restrictive for all to authenticated
  using (client_id is null or public.project_ok(client_id, coalesce(project_id,
           (select r.project_id from public.data_requests r where r.id = request_id))))
  with check (client_id is null or public.project_ok(client_id, coalesce(project_id,
           (select r.project_id from public.data_requests r where r.id = request_id))));
drop policy if exists payments_by_project on public.payments;
create policy payments_by_project on public.payments as restrictive for all to authenticated
  using (public.project_ok(client_id, (select i.project_id from public.invoices i where i.id = invoice_id)))
  with check (public.project_ok(client_id, (select i.project_id from public.invoices i where i.id = invoice_id)));
drop policy if exists comments_by_project on public.document_comments;
create policy comments_by_project on public.document_comments as restrictive for all to authenticated
  using (public.project_ok(client_id, (select coalesce(d.project_id, r.project_id) from public.documents d
           left join public.data_requests r on r.id = d.request_id where d.id = document_id)))
  with check (public.project_ok(client_id, (select coalesce(d.project_id, r.project_id) from public.documents d
           left join public.data_requests r on r.id = d.request_id where d.id = document_id)));

-- Files: someone limited to some projects of a company may open only that company's files that
-- belong to an item they can see (or its logo).
create or replace function public.file_ok(path text)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare
  cid uuid;
begin
  if split_part(path, '/', 1) <> 'clients' or split_part(path, '/', 2) !~ '^[0-9a-f-]{36}$' then return true; end if;
  cid := split_part(path, '/', 2)::uuid;
  if not exists (select 1 from public.my_access() a join public.access_projects x on x.email = a.email
                 where x.client_id = cid and a.role not in ('admin', 'moderator')) then return true; end if;
  return exists (select 1 from public.clients c where c.id = cid and c.logo_path = path)
      or exists (select 1 from public.documents d left join public.data_requests r on r.id = d.request_id
                 where d.storage_path = path and public.project_ok(d.client_id, coalesce(d.project_id, r.project_id)))
      or exists (select 1 from public.invoices i where i.file_path = path and public.project_ok(i.client_id, i.project_id))
      or exists (select 1 from public.site_updates u where path = any (u.photos) and public.project_ok(u.client_id, u.project_id))
      or exists (select 1 from public.submittals s where path = any (s.files) and public.project_ok(s.client_id, s.project_id))
      or exists (select 1 from public.projects p where p.cover_path = path and public.project_ok(p.client_id, p.id));
end $$;
revoke all on function public.file_ok(text) from public, anon;
grant execute on function public.file_ok(text) to authenticated;
drop policy if exists portal_files_by_project on storage.objects;
create policy portal_files_by_project on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'portal' or public.file_ok(name));

-- who hears about an item: as before, without people limited to other projects of that company
create or replace function public.client_emails(cid uuid, pid uuid)
returns text[] language sql stable security definer set search_path = ''
as $$ select coalesce(array_agg(distinct e), '{}') from unnest(public.client_emails(cid)) e
      where not exists (select 1 from public.access_projects x where x.email = e and x.client_id = cid)
         or (pid is not null and exists (select 1 from public.access_projects x
                                         where x.email = e and x.client_id = cid and x.project_id = pid)) $$;
create or replace function public.team_emails(cid uuid, pid uuid)
returns text[] language sql stable security definer set search_path = ''
as $$ select coalesce(array_agg(distinct e), '{}') from unnest(public.team_emails(cid)) e
      where not exists (select 1 from public.access_projects x where x.email = e and x.client_id = cid)
         or (pid is not null and exists (select 1 from public.access_projects x
                                         where x.email = e and x.client_id = cid and x.project_id = pid)) $$;
revoke all on function public.client_emails(uuid, uuid), public.team_emails(uuid, uuid) from public, anon, authenticated;

-- The page and the Accounts tab learn which projects someone is limited to.
drop function if exists public.portal_me();
create or replace function public.portal_me()
returns table (email text, full_name text, role text, client_id uuid, client_name text, client_name_ar text,
               all_clients boolean, can_work boolean, can_files boolean, can_finance boolean,
               can_requests boolean, can_internal boolean, can_money boolean, can_contacts boolean,
               project_ids uuid[])
language sql stable security definer set search_path = ''
as $$
  select a.email, a.full_name, a.role, a.client_id, c.name, c.name_ar,
         a.role in ('admin', 'moderator') or a.all_clients,
         a.role in ('admin', 'moderator') or a.can_work, a.role in ('admin', 'moderator') or a.can_files,
         a.role in ('admin', 'moderator') or (a.can_finance and a.can_money), a.role in ('admin', 'moderator') or a.can_requests,
         a.role in ('admin', 'moderator') or a.can_internal, a.role <> 'staff' or a.can_money,
         a.role in ('admin', 'moderator') or (a.role = 'staff' and a.can_contacts),
         case when a.role in ('admin', 'moderator') then '{}'::uuid[]
              else coalesce((select array_agg(x.project_id) from public.access_projects x where x.email = a.email), '{}') end
  from public.my_access() a
  left join public.clients c on c.id = a.client_id
$$;
drop function if exists public.portal_access_list();
create or replace function public.portal_access_list()
returns table (email text, full_name text, role text, client_id uuid, client_name text, active boolean,
               all_clients boolean, can_work boolean, can_files boolean, can_finance boolean,
               can_requests boolean, can_internal boolean, staff_client_ids uuid[],
               has_login boolean, last_sign_in timestamptz, can_money boolean, outside_email boolean,
               can_contacts boolean, project_ids uuid[])
language sql stable security definer set search_path = ''
as $$
  select a.email, a.full_name, a.role, a.client_id, c.name, a.active,
         a.all_clients, a.can_work, a.can_files, a.can_finance, a.can_requests, a.can_internal,
         coalesce((select array_agg(s.client_id) from public.staff_clients s where s.email = a.email), '{}'),
         (u.id is not null), u.last_sign_in_at, a.can_money, a.outside_email, a.can_contacts,
         coalesce((select array_agg(x.project_id) from public.access_projects x where x.email = a.email), '{}')
  from public.portal_access a
  left join public.clients c on c.id = a.client_id
  left join auth.users u on lower(u.email) = a.email
  where public.is_admin()
  order by a.role, c.name nulls first, a.email
$$;
revoke all on function public.portal_me(), public.portal_access_list() from public, anon;
grant execute on function public.portal_me(), public.portal_access_list() to authenticated;


-- 4h. RFIs, messages, the activity log and the email switch -------------------------
-- RFIs: a question on a project that either side can raise and the other side answers.
create table if not exists public.rfis (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.clients(id) on delete cascade,
  project_id   uuid,
  ref          text,
  subject      text not null check (length(trim(subject)) between 1 and 200),
  question     text not null check (length(trim(question)) between 1 and 4000),
  files        text[] not null default '{}' check (cardinality(files) <= 10),
  file_names   text[] not null default '{}' check (cardinality(file_names) <= 10),
  due_date     date,
  from_client  boolean not null default false,
  asked_by     text default lower(auth.jwt() ->> 'email'),
  asked_name   text,
  status       text not null default 'open' check (status in ('open', 'answered', 'closed')),
  answer       text check (answer is null or length(answer) <= 4000),
  answered_by  text,
  answered_at  timestamptz,
  created_at   timestamptz not null default now(),
  unique (id, client_id),
  foreign key (project_id, client_id) references public.projects (id, client_id) on delete set null (project_id)
);
create index if not exists rfis_client_idx on public.rfis (client_id, created_at desc);

-- who is asking, a numbered reference per company, and what each side may change
create or replace function public.rfi_check()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  me text := lower(auth.jwt() ->> 'email');
  my_role text := public.portal_role();
begin
  if tg_op = 'INSERT' then
    new.from_client := (my_role = 'client');
    new.asked_by := me;
    new.asked_name := (select case when role in ('admin', 'moderator') then 'Admin' else full_name end from public.portal_access where email = me);
    new.status := 'open'; new.answer := null; new.answered_by := null; new.answered_at := null;
    perform pg_advisory_xact_lock(hashtext('rfi:' || new.client_id::text));
    new.ref := 'RFI-' || lpad((coalesce((select max(nullif(regexp_replace(r.ref, '\D', '', 'g'), '')::int)
                 from public.rfis r where r.client_id = new.client_id), 0) + 1)::text, 3, '0');
    return new;
  end if;
  -- the company, the reference, who asked and when never change
  new.client_id := old.client_id; new.ref := old.ref; new.from_client := old.from_client;
  new.asked_by := old.asked_by; new.asked_name := old.asked_name; new.created_at := old.created_at;
  if my_role = 'client' then
    -- a client answers questions from the team, and may close their own
    if old.from_client then
      new.subject := old.subject; new.question := old.question; new.files := old.files; new.file_names := old.file_names;
      new.due_date := old.due_date; new.project_id := old.project_id;
      new.answer := old.answer; new.answered_by := old.answered_by; new.answered_at := old.answered_at;
      if new.status not in ('open', 'closed') then new.status := old.status; end if;
    else
      new.subject := old.subject; new.question := old.question; new.files := old.files; new.file_names := old.file_names;
      new.due_date := old.due_date; new.project_id := old.project_id;
      if new.status = 'closed' then new.status := old.status; end if;
    end if;
  end if;
  if new.answer is distinct from old.answer then
    new.answered_by := me; new.answered_at := now();
    if new.answer is not null and new.status = 'open' then new.status := 'answered'; end if;
  end if;
  return new;
end $$;
drop trigger if exists rfis_check on public.rfis;
create trigger rfis_check before insert or update on public.rfis for each row execute function public.rfi_check();

alter table public.rfis enable row level security;
revoke all on public.rfis from anon;
grant select, insert, update, delete on public.rfis to authenticated;
drop policy if exists rfis_read on public.rfis;
drop policy if exists rfis_add on public.rfis;
drop policy if exists rfis_change on public.rfis;
drop policy if exists rfis_remove on public.rfis;
drop policy if exists rfis_by_project on public.rfis;
create policy rfis_read on public.rfis for select to authenticated
  using (public.staff_can(client_id::text, 'view') or client_id = public.my_client_id());
create policy rfis_add on public.rfis for insert to authenticated
  with check (public.staff_can(client_id::text, 'work') or client_id = public.my_client_id());
create policy rfis_change on public.rfis for update to authenticated
  using (public.staff_can(client_id::text, 'work') or client_id = public.my_client_id())
  with check (public.staff_can(client_id::text, 'work') or client_id = public.my_client_id());
create policy rfis_remove on public.rfis for delete to authenticated
  using (public.staff_can(client_id::text, 'work'));
create policy rfis_by_project on public.rfis as restrictive for all to authenticated
  using (public.project_ok(client_id, project_id)) with check (public.project_ok(client_id, project_id));

-- RFI files sit in clients/<company id>/rfis/; both sides may add them
drop policy if exists portal_files_rfis on storage.objects;
create policy portal_files_rfis on storage.objects for insert to authenticated
  with check (bucket_id = 'portal' and (storage.foldername(name))[1] = 'clients' and (storage.foldername(name))[3] = 'rfis'
              and (public.staff_can((storage.foldername(name))[2], 'view')
                   or (storage.foldername(name))[2] = public.my_client_id()::text));

-- Messages: the chat between a company and its team, and the question threads under
-- each submittal and RFI. A message can be read by whoever can see what it belongs to.
create table if not exists public.messages (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.clients(id) on delete cascade,
  project_id   uuid,
  kind         text not null default 'chat' check (kind in ('chat', 'submittal', 'rfi')),
  item_id      uuid,
  body         text not null check (length(trim(body)) between 1 and 4000),
  from_client  boolean not null default false,
  author_email text default lower(auth.jwt() ->> 'email'),
  author_name  text,
  created_at   timestamptz not null default now(),
  check ((kind = 'chat') = (item_id is null)),
  foreign key (project_id, client_id) references public.projects (id, client_id) on delete set null (project_id)
);
create index if not exists messages_client_idx on public.messages (client_id, created_at);
create index if not exists messages_item_idx on public.messages (item_id);

create or replace function public.message_check()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare me text := lower(auth.jwt() ->> 'email');
begin
  new.author_email := me;
  -- the admin and moderators write as "Admin"
  new.author_name := (select case when role in ('admin', 'moderator') then 'Admin' else full_name end from public.portal_access where email = me);
  new.from_client := (public.portal_role() = 'client');
  new.created_at := now();
  -- a thread message takes its company and project from what it is about
  if new.kind = 'submittal' then
    select client_id, project_id into new.client_id, new.project_id from public.submittals where id = new.item_id;
  elsif new.kind = 'rfi' then
    select client_id, project_id into new.client_id, new.project_id from public.rfis where id = new.item_id;
  end if;
  if new.client_id is null then raise exception 'not found'; end if;
  return new;
end $$;
drop trigger if exists messages_check on public.messages;
create trigger messages_check before insert on public.messages for each row execute function public.message_check();

alter table public.messages enable row level security;
revoke all on public.messages from anon;
grant select, insert, delete on public.messages to authenticated;
drop policy if exists messages_read on public.messages;
drop policy if exists messages_add on public.messages;
drop policy if exists messages_remove on public.messages;
drop policy if exists messages_by_project on public.messages;
create policy messages_read on public.messages for select to authenticated
  using (case kind
    when 'chat' then public.staff_can(client_id::text, 'view') or client_id = public.my_client_id()
    when 'submittal' then exists (select 1 from public.submittals s where s.id = item_id)
    when 'rfi' then exists (select 1 from public.rfis r where r.id = item_id)
    else false end);
create policy messages_add on public.messages for insert to authenticated
  with check (case kind
    when 'chat' then public.staff_can(client_id::text, 'view') or client_id = public.my_client_id()
    when 'submittal' then exists (select 1 from public.submittals s where s.id = item_id)
    when 'rfi' then exists (select 1 from public.rfis r where r.id = item_id)
    else false end);
create policy messages_remove on public.messages for delete to authenticated
  using (public.is_manager() or (author_email = lower(auth.jwt() ->> 'email') and created_at > now() - interval '15 minutes'));
create policy messages_by_project on public.messages as restrictive for all to authenticated
  using (public.project_ok(client_id, project_id)) with check (public.project_ok(client_id, project_id));

-- files and notifications for these
create or replace function public.file_ok(path text)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare
  cid uuid;
begin
  if split_part(path, '/', 1) <> 'clients' or split_part(path, '/', 2) !~ '^[0-9a-f-]{36}$' then return true; end if;
  cid := split_part(path, '/', 2)::uuid;
  if not exists (select 1 from public.my_access() a join public.access_projects x on x.email = a.email
                 where x.client_id = cid and a.role not in ('admin', 'moderator')) then return true; end if;
  return exists (select 1 from public.clients c where c.id = cid and c.logo_path = path)
      or exists (select 1 from public.documents d left join public.data_requests r on r.id = d.request_id
                 where d.storage_path = path and public.project_ok(d.client_id, coalesce(d.project_id, r.project_id)))
      or exists (select 1 from public.invoices i where i.file_path = path and public.project_ok(i.client_id, i.project_id))
      or exists (select 1 from public.site_updates u where path = any (u.photos) and public.project_ok(u.client_id, u.project_id))
      or exists (select 1 from public.submittals s where path = any (s.files) and public.project_ok(s.client_id, s.project_id))
      or exists (select 1 from public.rfis f where path = any (f.files) and public.project_ok(f.client_id, f.project_id))
      or exists (select 1 from public.projects p where p.cover_path = path and public.project_ok(p.client_id, p.id));
end $$;

create or replace function public.portal_alert2()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  co text;
  t text;
  who text;
begin
  perform set_config('portal.noemail', 'off', true);
  perform set_config('portal.cid', new.client_id::text, true);
  select name into co from public.clients where id = new.client_id;
  if tg_table_name = 'rfis' then
    perform set_config('portal.sec', 'rfis', true);
    t := new.ref || ': ' || new.subject;
    if tg_op = 'INSERT' then
      if new.from_client then
        perform public.portal_email(public.team_emails(new.client_id, new.project_id),
          co || ' sent an RFI', co || ' raised an RFI in the portal.', t || ': ' || left(new.question, 400));
      else
        perform public.portal_email(public.client_emails(new.client_id, new.project_id),
          'New RFI from IM Engineering', 'IM Engineering sent you an RFI to answer in the portal, under RFIs.', t || ': ' || left(new.question, 400));
      end if;
    elsif new.answer is distinct from old.answer and new.answer is not null then
      if new.from_client then
        perform public.portal_email(public.client_emails(new.client_id, new.project_id),
          'IM Engineering answered your RFI', 'IM Engineering answered your RFI in the portal.', t || ': ' || left(new.answer, 400));
      else
        perform public.portal_email(public.team_emails(new.client_id, new.project_id),
          co || ' answered an RFI', co || ' answered an RFI in the portal.', t || ': ' || left(new.answer, 400));
      end if;
    end if;
  elsif tg_table_name = 'messages' then
    perform set_config('portal.sec', case new.kind when 'chat' then 'chat' when 'rfi' then 'rfis' else 'submittals' end, true);
    if new.kind = 'submittal' then select coalesce(ref || ' ', '') || title into t from public.submittals where id = new.item_id;
    elsif new.kind = 'rfi' then select ref || ': ' || subject into t from public.rfis where id = new.item_id; end if;
    who := coalesce(new.author_name, new.author_email);
    if new.from_client then
      perform public.portal_email(public.team_emails(new.client_id, new.project_id),
        case new.kind when 'chat' then 'New message from ' || co else co || ' asked about ' || coalesce(t, 'an item') end,
        who || ' (' || co || ') wrote in the portal.', left(new.body, 500));
    else
      -- the team's own other members do not need a copy of the team's messages
      perform public.portal_email(public.client_emails(new.client_id, new.project_id),
        case new.kind when 'chat' then 'New message from IM Engineering' else 'IM Engineering replied about ' || coalesce(t, 'an item') end,
        who || ' from IM Engineering wrote in the portal.', left(new.body, 500));
    end if;
  end if;
  return null;
exception when others then
  raise warning 'portal alert skipped: %', sqlerrm;
  return null;
end $$;
drop trigger if exists rfis_alert on public.rfis;
create trigger rfis_alert after insert or update on public.rfis for each row execute function public.portal_alert2();
drop trigger if exists messages_alert on public.messages;
create trigger messages_alert after insert on public.messages for each row execute function public.portal_alert2();
revoke all on function public.portal_alert2(), public.rfi_check(), public.message_check() from public, anon, authenticated;

-- The activity log: who added, changed or removed what, and when. Only the admin reads it.
create table if not exists public.activity_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor      text,
  action     text not null,
  item_type  text not null,
  item_id    text,
  client_id  uuid,
  title      text
);
create index if not exists activity_log_at_idx on public.activity_log (at desc);
create index if not exists activity_log_client_idx on public.activity_log (client_id, at desc);
alter table public.activity_log enable row level security;
revoke all on public.activity_log from anon, authenticated;
grant select on public.activity_log to authenticated;
drop policy if exists activity_admin on public.activity_log;
create policy activity_admin on public.activity_log for select to authenticated using (public.is_manager());

create or replace function public.log_activity()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  r jsonb := to_jsonb(coalesce(new, old));
  o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
begin
  -- an edit that changes nothing a person would notice is not logged
  if tg_op = 'UPDATE' and (r - 'updated_at' - 'last_seen') = (o - 'updated_at' - 'last_seen') then return null; end if;
  insert into public.activity_log (actor, action, item_type, item_id, client_id, title)
  values (lower(auth.jwt() ->> 'email'), lower(tg_op), tg_table_name, coalesce(r ->> 'id', r ->> 'email'),
          case when tg_table_name = 'clients' then nullif(r ->> 'id', '')::uuid else nullif(r ->> 'client_id', '')::uuid end,
          left(coalesce(r ->> 'title', r ->> 'subject', r ->> 'name', r ->> 'invoice_no', r ->> 'email',
                        r ->> 'reference', r ->> 'body', r ->> 'amount'), 200));
  if random() < 0.01 then delete from public.activity_log where at < now() - interval '365 days'; end if;
  return null;
exception when others then
  return null;
end $$;
revoke all on function public.log_activity() from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['clients', 'portal_access', 'projects', 'work_items', 'invoices', 'payments', 'documents',
                           'site_updates', 'submittals', 'data_requests', 'client_requests', 'milestones', 'rfis',
                           'client_contacts', 'messages', 'access_projects', 'staff_clients'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_log', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.log_activity()', t || '_log', t);
  end loop;
end $$;

-- One switch for all portal emails, in the admin's Settings; each person still has their own.
create table if not exists public.portal_config (
  id           boolean primary key default true check (id),
  email_alerts boolean not null default true,
  updated_at   timestamptz not null default now()
);
insert into public.portal_config (id) values (true) on conflict (id) do nothing;
alter table public.portal_config enable row level security;
revoke all on public.portal_config from anon, authenticated;
grant select on public.portal_config to authenticated;
drop policy if exists config_read on public.portal_config;
create policy config_read on public.portal_config for select to authenticated using (exists (select 1 from public.my_access()));

create or replace function public.portal_set_config(p_email_alerts boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_manager() then raise exception 'not admin'; end if;
  update public.portal_config set email_alerts = coalesce(p_email_alerts, true), updated_at = now() where id;
end $$;
revoke all on function public.portal_set_config(boolean) from public, anon;
grant execute on function public.portal_set_config(boolean) to authenticated;

-- For the admin's Settings: whether a Resend key is saved, so emails can go out (the key itself is never shown).
create or replace function public.portal_email_ready()
returns boolean language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_manager() then return null; end if;
  return exists (select 1 from vault.decrypted_secrets where name = 'resend_api_key' and coalesce(decrypted_secret, '') <> '');
exception when others then
  return false;
end $$;
revoke all on function public.portal_email_ready() from public, anon;
grant execute on function public.portal_email_ready() to authenticated;


-- 4j. Team chat -------------------------------------------------------------------
-- A chat only for the IM Engineering team: the admin, moderators and team members.
-- Clients never see it. A message goes to the whole team, or privately to one person.
-- The admin can read every message, private ones included.
create table if not exists public.team_messages (
  id           uuid primary key default gen_random_uuid(),
  to_email     text,           -- empty: the whole team; otherwise one team member
  body         text not null check (length(trim(body)) between 1 and 4000),
  author_email text default lower(auth.jwt() ->> 'email'),
  author_role  text,
  author_name  text,
  created_at   timestamptz not null default now()
);
create index if not exists team_messages_time_idx on public.team_messages (created_at desc);

create or replace function public.team_message_check()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare me text := lower(auth.jwt() ->> 'email');
begin
  new.author_email := me;
  select role, full_name into new.author_role, new.author_name from public.my_access();
  new.to_email := nullif(lower(trim(coalesce(new.to_email, ''))), '');
  if new.to_email is not null and not exists (select 1 from public.portal_access a
       where a.email = new.to_email and a.active and a.role <> 'client') then
    raise exception 'not a team member';
  end if;
  new.created_at := now();
  return new;
end $$;
drop trigger if exists team_messages_check on public.team_messages;
create trigger team_messages_check before insert on public.team_messages for each row execute function public.team_message_check();

alter table public.team_messages enable row level security;
revoke all on public.team_messages from anon;
grant select, insert, delete on public.team_messages to authenticated;
drop policy if exists team_messages_read on public.team_messages;
drop policy if exists team_messages_add on public.team_messages;
drop policy if exists team_messages_remove on public.team_messages;
create policy team_messages_read on public.team_messages for select to authenticated
  using (public.is_admin() or (public.is_staff() and (to_email is null or to_email = lower(auth.jwt() ->> 'email')
         or author_email = lower(auth.jwt() ->> 'email'))));
create policy team_messages_add on public.team_messages for insert to authenticated
  with check (public.is_staff());
create policy team_messages_remove on public.team_messages for delete to authenticated
  using (public.is_staff() and author_email = lower(auth.jwt() ->> 'email') and created_at > now() - interval '15 minutes');

-- who is on the team, so anyone on it can pick a person to write to
drop function if exists public.team_directory();
create or replace function public.team_directory()
returns table (email text, full_name text, role text)
language sql stable security definer set search_path = ''
as $$
  select a.email, a.full_name, a.role from public.portal_access a
  where public.is_staff() and a.active and a.role <> 'client'
  order by case a.role when 'admin' then 0 when 'moderator' then 1 else 2 end, a.email
$$;
revoke all on function public.team_directory() from public, anon;
grant execute on function public.team_directory() to authenticated;

-- a note in the Notifications tab and on phones; no email for chat
create or replace function public.team_message_alert()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  who text := coalesce(nullif(new.author_name, ''), new.author_email);
  rcpt text[];
begin
  perform set_config('portal.noemail', 'on', true);
  perform set_config('portal.cid', '', true);
  perform set_config('portal.sec', 'teamchat', true);
  -- a private message opens the chat with its sender; a team message opens the whole-team chat
  perform set_config('portal.ref', case when new.to_email is not null then new.author_email else '' end, true);
  if new.to_email is not null then
    rcpt := array[new.to_email];
  else
    select array_agg(a.email) into rcpt from public.portal_access a
    where a.active and a.role <> 'client' and a.email <> new.author_email;
  end if;
  perform public.portal_email(rcpt,
    case when new.to_email is null then 'Team chat: ' || who else 'Private message from ' || who end,
    who || ' wrote in the team chat.', left(new.body, 500));
  return null;
exception when others then
  raise warning 'team chat alert not sent: %', sqlerrm;
  return null;
end $$;
drop trigger if exists team_messages_alert on public.team_messages;
create trigger team_messages_alert after insert on public.team_messages for each row execute function public.team_message_alert();


-- 4i. Storage clean-up, for the admin ------------------------------------------------
-- Every file in the portal's storage, with its size, date, company, where it was uploaded
-- and what it belongs to, so the admin can clear space before the free plan's 1 GB fills.
create or replace function public.portal_files()
returns table (path text, size_bytes bigint, uploaded_at timestamptz, client_id uuid, client_name text,
               place text, item_title text, item_date timestamptz, project_name text, uploaded_by text)
language sql stable security definer set search_path = ''
as $$
  with f as (
    select o.name as path, coalesce((o.metadata ->> 'size')::bigint, 0) as size_bytes, o.created_at as uploaded_at,
           case when split_part(o.name, '/', 1) = 'clients' and split_part(o.name, '/', 2) ~ '^[0-9a-f-]{36}$'
                then split_part(o.name, '/', 2)::uuid end as cid
    from storage.objects o where o.bucket_id = 'portal' and o.name not like 'business/%'
  )
  select f.path, f.size_bytes, f.uploaded_at, f.cid, c.name,
         coalesce(ref.place, case when f.path like 'internal/%' then 'team_files' else 'unused' end),
         ref.title, ref.at, p.name, ref.who
  from f
  left join public.clients c on c.id = f.cid
  left join lateral (
    select * from (
      select case when d.request_id is not null then 'data_request' when d.category = 'contract' then 'contract'
                  when d.area = 'internal' then 'team_files' else 'files' end as place,
             d.title, d.created_at as at, d.project_id as pid, d.uploaded_by as who, 1 as k
        from public.documents d where d.storage_path = f.path
      union all select 'invoice', i.invoice_no, i.created_at, i.project_id, null, 2 from public.invoices i where i.file_path = f.path
      union all select 'site_update', u.title, u.created_at, u.project_id, u.posted_by, 3 from public.site_updates u where f.path = any (u.photos)
      union all select 'submittal', coalesce(s.ref || ' ', '') || s.title, s.created_at, s.project_id, s.submitted_by, 4 from public.submittals s where f.path = any (s.files)
      union all select 'rfi', r.ref || ' ' || r.subject, r.created_at, r.project_id, r.asked_by, 5 from public.rfis r where f.path = any (r.files)
      union all select 'logo', cl.name, null, null, null, 6 from public.clients cl where cl.logo_path = f.path
      union all select 'project_cover', pr.name, pr.created_at, pr.id, null, 7 from public.projects pr where pr.cover_path = f.path
    ) x order by k limit 1
  ) ref on true
  left join public.projects p on p.id = ref.pid
  where public.is_manager()
  order by f.size_bytes desc
$$;
revoke all on function public.portal_files() from public, anon;
grant execute on function public.portal_files() to authenticated;

-- Before the admin deletes a file, take it out of whatever points to it.
create or replace function public.portal_file_forget(p_path text)
returns void language plpgsql security definer set search_path = ''
as $$
declare i int;
begin
  if not public.is_manager() then raise exception 'not admin'; end if;
  delete from public.documents where storage_path = p_path;
  update public.invoices set file_path = null where file_path = p_path;
  update public.site_updates set photos = array_remove(photos, p_path) where p_path = any (photos);
  update public.clients set logo_path = null where logo_path = p_path;
  update public.projects set cover_path = null where cover_path = p_path;
  -- submittals and RFIs keep their file names in step with their files
  update public.submittals s set files = coalesce(x.files, '{}'), file_names = coalesce(x.names, '{}')
    from (select s2.id, array_agg(t.f order by t.n) filter (where t.f <> p_path) as files,
                 array_agg(t.nm order by t.n) filter (where t.f <> p_path) as names
          from public.submittals s2, unnest(s2.files, s2.file_names) with ordinality t(f, nm, n)
          where p_path = any (s2.files) group by s2.id) x
    where s.id = x.id;
  update public.rfis r set files = coalesce(x.files, '{}'), file_names = coalesce(x.names, '{}')
    from (select r2.id, array_agg(t.f order by t.n) filter (where t.f <> p_path) as files,
                 array_agg(t.nm order by t.n) filter (where t.f <> p_path) as names
          from public.rfis r2, unnest(r2.files, r2.file_names) with ordinality t(f, nm, n)
          where p_path = any (r2.files) group by r2.id) x
    where r.id = x.id;
end $$;
revoke all on function public.portal_file_forget(text) from public, anon;
grant execute on function public.portal_file_forget(text) to authenticated;


-- 4k. Variation orders and the snag list ----------------------------------------------
-- Variation orders: the team raises a change to the scope with its cost and time, and the
-- client approves or rejects it. Only those who see fees see variations; adding one needs
-- the right to add invoices and payments.
create table if not exists public.variations (
  id             uuid primary key default gen_random_uuid(),
  client_id      uuid not null references public.clients(id) on delete cascade,
  project_id     uuid,
  ref            text,
  title          text not null check (length(trim(title)) between 1 and 200),
  description    text check (description is null or length(description) <= 4000),
  amount         numeric(14, 2),
  currency       text not null default 'EGP' check (currency in ('EGP', 'SAR', 'USD')),
  days           integer check (days is null or days between -3650 and 3650),
  files          text[] not null default '{}' check (cardinality(files) <= 10),
  file_names     text[] not null default '{}' check (cardinality(file_names) <= 10),
  status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  client_comment text check (client_comment is null or length(client_comment) <= 4000),
  decided_by     text,
  decided_at     timestamptz,
  raised_by      text default lower(auth.jwt() ->> 'email'),
  created_at     timestamptz not null default now(),
  unique (id, client_id),
  foreign key (project_id, client_id) references public.projects (id, client_id) on delete set null (project_id)
);
create index if not exists variations_client_idx on public.variations (client_id, created_at desc);

create or replace function public.variation_check()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  me text := lower(auth.jwt() ->> 'email');
begin
  if tg_op = 'INSERT' then
    new.raised_by := me; new.status := 'pending'; new.client_comment := null; new.decided_by := null; new.decided_at := null;
    perform pg_advisory_xact_lock(hashtext('vo:' || new.client_id::text));
    new.ref := 'VO-' || lpad((coalesce((select max(nullif(regexp_replace(v.ref, '\D', '', 'g'), '')::int)
                 from public.variations v where v.client_id = new.client_id), 0) + 1)::text, 3, '0');
    return new;
  end if;
  new.client_id := old.client_id; new.ref := old.ref; new.raised_by := old.raised_by; new.created_at := old.created_at;
  if public.portal_role() = 'client' then
    -- a client only approves or rejects a pending variation, with a comment
    new.title := old.title; new.description := old.description; new.amount := old.amount; new.currency := old.currency;
    new.days := old.days; new.files := old.files; new.file_names := old.file_names; new.project_id := old.project_id;
    if old.status <> 'pending' or new.status not in ('approved', 'rejected') then
      raise exception 'only a pending variation can be approved or rejected';
    end if;
  end if;
  if new.status is distinct from old.status then
    if new.status in ('approved', 'rejected') then new.decided_by := me; new.decided_at := now();
    else new.decided_by := null; new.decided_at := null; end if;
  else
    new.decided_by := old.decided_by; new.decided_at := old.decided_at;
  end if;
  return new;
end $$;
drop trigger if exists variations_check on public.variations;
create trigger variations_check before insert or update on public.variations for each row execute function public.variation_check();

alter table public.variations enable row level security;
revoke all on public.variations from anon;
grant select, insert, update, delete on public.variations to authenticated;
drop policy if exists variations_read on public.variations;
drop policy if exists variations_add on public.variations;
drop policy if exists variations_change on public.variations;
drop policy if exists variations_remove on public.variations;
drop policy if exists variations_by_project on public.variations;
create policy variations_read on public.variations for select to authenticated
  using (public.staff_can(client_id::text, 'money') or client_id = public.my_client_id());
create policy variations_add on public.variations for insert to authenticated
  with check (public.staff_can(client_id::text, 'finance'));
create policy variations_change on public.variations for update to authenticated
  using (public.staff_can(client_id::text, 'finance') or client_id = public.my_client_id())
  with check (public.staff_can(client_id::text, 'finance') or client_id = public.my_client_id());
create policy variations_remove on public.variations for delete to authenticated
  using (public.staff_can(client_id::text, 'finance'));
create policy variations_by_project on public.variations as restrictive for all to authenticated
  using (public.project_ok(client_id, project_id)) with check (public.project_ok(client_id, project_id));

-- Snag list: defects to fix, with photos. Both sides add them; the team marks them fixed;
-- either side closes a fixed one, or reopens it.
create table if not exists public.snags (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.clients(id) on delete cascade,
  project_id   uuid,
  ref          text,
  title        text not null check (length(trim(title)) between 1 and 200),
  location     text check (location is null or length(location) <= 200),
  details      text check (details is null or length(details) <= 4000),
  photos       text[] not null default '{}' check (cardinality(photos) <= 10),
  priority     text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  assigned_to  text check (assigned_to is null or length(assigned_to) <= 200),
  due_date     date,
  status       text not null default 'open' check (status in ('open', 'fixed', 'closed')),
  from_client  boolean not null default false,
  raised_by    text default lower(auth.jwt() ->> 'email'),
  raised_name  text,
  fixed_at     timestamptz,
  closed_at    timestamptz,
  created_at   timestamptz not null default now(),
  unique (id, client_id),
  foreign key (project_id, client_id) references public.projects (id, client_id) on delete set null (project_id)
);
create index if not exists snags_client_idx on public.snags (client_id, created_at desc);

create or replace function public.snag_check()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  me text := lower(auth.jwt() ->> 'email');
  is_client boolean := (public.portal_role() = 'client');
begin
  if tg_op = 'INSERT' then
    new.from_client := is_client; new.raised_by := me;
    new.raised_name := (select case when role in ('admin', 'moderator') then 'Admin' else full_name end from public.portal_access where email = me);
    new.status := 'open'; new.fixed_at := null; new.closed_at := null;
    if is_client then new.assigned_to := null; end if;
    perform pg_advisory_xact_lock(hashtext('snag:' || new.client_id::text));
    new.ref := 'SN-' || lpad((coalesce((select max(nullif(regexp_replace(x.ref, '\D', '', 'g'), '')::int)
                 from public.snags x where x.client_id = new.client_id), 0) + 1)::text, 3, '0');
    return new;
  end if;
  new.client_id := old.client_id; new.ref := old.ref; new.from_client := old.from_client;
  new.raised_by := old.raised_by; new.raised_name := old.raised_name; new.created_at := old.created_at;
  if is_client then
    -- a client may edit a snag they raised while it is open, and close or reopen a fixed one
    if not (old.from_client and old.status = 'open') then
      new.title := old.title; new.location := old.location; new.details := old.details; new.photos := old.photos;
      new.priority := old.priority; new.project_id := old.project_id;
    end if;
    new.assigned_to := old.assigned_to; new.due_date := old.due_date;
    if new.status is distinct from old.status and not (old.status = 'fixed' and new.status in ('open', 'closed')) then
      new.status := old.status;
    end if;
  end if;
  if new.status is distinct from old.status then
    if new.status = 'fixed' then new.fixed_at := now(); new.closed_at := null;
    elsif new.status = 'closed' then new.closed_at := now();
    else new.fixed_at := null; new.closed_at := null; end if;
  else
    new.fixed_at := old.fixed_at; new.closed_at := old.closed_at;
  end if;
  return new;
end $$;
drop trigger if exists snags_check on public.snags;
create trigger snags_check before insert or update on public.snags for each row execute function public.snag_check();

alter table public.snags enable row level security;
revoke all on public.snags from anon;
grant select, insert, update, delete on public.snags to authenticated;
drop policy if exists snags_read on public.snags;
drop policy if exists snags_add on public.snags;
drop policy if exists snags_change on public.snags;
drop policy if exists snags_remove on public.snags;
drop policy if exists snags_by_project on public.snags;
create policy snags_read on public.snags for select to authenticated
  using (public.staff_can(client_id::text, 'view') or client_id = public.my_client_id());
create policy snags_add on public.snags for insert to authenticated
  with check (public.staff_can(client_id::text, 'work') or client_id = public.my_client_id());
create policy snags_change on public.snags for update to authenticated
  using (public.staff_can(client_id::text, 'work') or client_id = public.my_client_id())
  with check (public.staff_can(client_id::text, 'work') or client_id = public.my_client_id());
create policy snags_remove on public.snags for delete to authenticated
  using (public.staff_can(client_id::text, 'work') or (client_id = public.my_client_id() and from_client and status = 'open'));
create policy snags_by_project on public.snags as restrictive for all to authenticated
  using (public.project_ok(client_id, project_id)) with check (public.project_ok(client_id, project_id));

-- their files: clients/<company id>/variations/ (team only) and clients/<company id>/snags/ (both sides)
drop policy if exists portal_files_variations on storage.objects;
create policy portal_files_variations on storage.objects for insert to authenticated
  with check (bucket_id = 'portal' and (storage.foldername(name))[1] = 'clients' and (storage.foldername(name))[3] = 'variations'
              and public.staff_can((storage.foldername(name))[2], 'finance'));
drop policy if exists portal_files_snags on storage.objects;
create policy portal_files_snags on storage.objects for insert to authenticated
  with check (bucket_id = 'portal' and (storage.foldername(name))[1] = 'clients' and (storage.foldername(name))[3] = 'snags'
              and (public.staff_can((storage.foldername(name))[2], 'view')
                   or (storage.foldername(name))[2] = public.my_client_id()::text));

-- someone limited to some projects reads only these items' files
create or replace function public.file_ok(path text)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare
  cid uuid;
begin
  if split_part(path, '/', 1) <> 'clients' or split_part(path, '/', 2) !~ '^[0-9a-f-]{36}$' then return true; end if;
  cid := split_part(path, '/', 2)::uuid;
  -- variation files only for those who see fees
  if split_part(path, '/', 3) = 'variations' and not (public.staff_can(cid::text, 'money') or cid = public.my_client_id()) then
    return false;
  end if;
  if not exists (select 1 from public.my_access() a join public.access_projects x on x.email = a.email
                 where x.client_id = cid and a.role not in ('admin', 'moderator')) then return true; end if;
  return exists (select 1 from public.clients c where c.id = cid and c.logo_path = path)
      or exists (select 1 from public.documents d left join public.data_requests r on r.id = d.request_id
                 where d.storage_path = path and public.project_ok(d.client_id, coalesce(d.project_id, r.project_id)))
      or exists (select 1 from public.invoices i where i.file_path = path and public.project_ok(i.client_id, i.project_id))
      or exists (select 1 from public.site_updates u where path = any (u.photos) and public.project_ok(u.client_id, u.project_id))
      or exists (select 1 from public.submittals s where path = any (s.files) and public.project_ok(s.client_id, s.project_id))
      or exists (select 1 from public.rfis f where path = any (f.files) and public.project_ok(f.client_id, f.project_id))
      or exists (select 1 from public.variations v where path = any (v.files) and public.project_ok(v.client_id, v.project_id))
      or exists (select 1 from public.snags g where path = any (g.photos) and public.project_ok(g.client_id, g.project_id))
      or exists (select 1 from public.projects p where p.cover_path = path and public.project_ok(p.client_id, p.id));
end $$;

-- notifications for variations and snags
create or replace function public.portal_alert3()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  co text;
  t text := new.ref || ': ' || new.title;
begin
  perform set_config('portal.noemail', 'off', true);
  perform set_config('portal.cid', new.client_id::text, true);
  select name into co from public.clients where id = new.client_id;
  if tg_table_name = 'variations' then
    perform set_config('portal.sec', 'variations', true);
    if tg_op = 'INSERT' then
      perform public.portal_email(public.client_emails(new.client_id, new.project_id),
        'New variation order from IM Engineering', 'IM Engineering sent a variation order for your approval, under Variations.', t);
    elsif new.status is distinct from old.status and new.status in ('approved', 'rejected') then
      -- only team members who see fees hear about variations
      perform public.portal_email((select array_agg(e) from unnest(public.team_emails(new.client_id, new.project_id)) e
                                   join public.portal_access a on a.email = e where a.role in ('admin', 'moderator') or a.can_money),
        co || ' ' || new.status || ' ' || new.ref, co || ' ' || new.status || ' a variation order in the portal.',
        t || coalesce(': ' || left(new.client_comment, 400), ''));
    end if;
  else
    perform set_config('portal.sec', 'snags', true);
    if tg_op = 'INSERT' then
      if new.from_client then
        perform public.portal_email(public.team_emails(new.client_id, new.project_id),
          co || ' added a snag', co || ' added a snag to fix in the portal.', t || coalesce(' (' || new.location || ')', ''));
      else
        perform public.portal_email(public.client_emails(new.client_id, new.project_id),
          'New snag from IM Engineering', 'IM Engineering added a snag to your list in the portal.', t || coalesce(' (' || new.location || ')', ''));
      end if;
    elsif new.status is distinct from old.status then
      if new.status = 'fixed' then
        perform public.portal_email(public.client_emails(new.client_id, new.project_id),
          'Snag fixed: ' || new.ref, 'IM Engineering marked a snag as fixed. You can check it and close it in the portal.', t);
      elsif public.portal_role() = 'client' then
        perform public.portal_email(public.team_emails(new.client_id, new.project_id),
          co || case when new.status = 'closed' then ' closed ' else ' reopened ' end || new.ref,
          co || case when new.status = 'closed' then ' closed a snag in the portal.' else ' reopened a snag in the portal.' end, t);
      end if;
    end if;
  end if;
  return null;
exception when others then
  raise warning 'portal alert skipped: %', sqlerrm;
  return null;
end $$;
drop trigger if exists variations_alert on public.variations;
create trigger variations_alert after insert or update on public.variations for each row execute function public.portal_alert3();
drop trigger if exists snags_alert on public.snags;
create trigger snags_alert after insert or update on public.snags for each row execute function public.portal_alert3();
revoke all on function public.portal_alert3(), public.variation_check(), public.snag_check() from public, anon, authenticated;
drop trigger if exists variations_log on public.variations;
create trigger variations_log after insert or update or delete on public.variations for each row execute function public.log_activity();
drop trigger if exists snags_log on public.snags;
create trigger snags_log after insert or update or delete on public.snags for each row execute function public.log_activity();

-- the admin's Storage tab knows these files too
create or replace function public.portal_files()
returns table (path text, size_bytes bigint, uploaded_at timestamptz, client_id uuid, client_name text,
               place text, item_title text, item_date timestamptz, project_name text, uploaded_by text)
language sql stable security definer set search_path = ''
as $$
  with f as (
    select o.name as path, coalesce((o.metadata ->> 'size')::bigint, 0) as size_bytes, o.created_at as uploaded_at,
           case when split_part(o.name, '/', 1) = 'clients' and split_part(o.name, '/', 2) ~ '^[0-9a-f-]{36}$'
                then split_part(o.name, '/', 2)::uuid end as cid
    from storage.objects o where o.bucket_id = 'portal' and o.name not like 'business/%'
  )
  select f.path, f.size_bytes, f.uploaded_at, f.cid, c.name,
         coalesce(ref.place, case when f.path like 'internal/%' then 'team_files' else 'unused' end),
         ref.title, ref.at, p.name, ref.who
  from f
  left join public.clients c on c.id = f.cid
  left join lateral (
    select * from (
      select case when d.request_id is not null then 'data_request' when d.category = 'contract' then 'contract'
                  when d.area = 'internal' then 'team_files' else 'files' end as place,
             d.title, d.created_at as at, d.project_id as pid, d.uploaded_by as who, 1 as k
        from public.documents d where d.storage_path = f.path
      union all select 'invoice', i.invoice_no, i.created_at, i.project_id, null, 2 from public.invoices i where i.file_path = f.path
      union all select 'site_update', u.title, u.created_at, u.project_id, u.posted_by, 3 from public.site_updates u where f.path = any (u.photos)
      union all select 'submittal', coalesce(s.ref || ' ', '') || s.title, s.created_at, s.project_id, s.submitted_by, 4 from public.submittals s where f.path = any (s.files)
      union all select 'rfi', r.ref || ' ' || r.subject, r.created_at, r.project_id, r.asked_by, 5 from public.rfis r where f.path = any (r.files)
      union all select 'variation', v.ref || ' ' || v.title, v.created_at, v.project_id, v.raised_by, 6 from public.variations v where f.path = any (v.files)
      union all select 'snag', g.ref || ' ' || g.title, g.created_at, g.project_id, g.raised_by, 7 from public.snags g where f.path = any (g.photos)
      union all select 'logo', cl.name, null, null, null, 8 from public.clients cl where cl.logo_path = f.path
      union all select 'project_cover', pr.name, pr.created_at, pr.id, null, 9 from public.projects pr where pr.cover_path = f.path
    ) x order by k limit 1
  ) ref on true
  left join public.projects p on p.id = ref.pid
  where public.is_manager()
  order by f.size_bytes desc
$$;
revoke all on function public.portal_files() from public, anon;
grant execute on function public.portal_files() to authenticated;

create or replace function public.portal_file_forget(p_path text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_manager() then raise exception 'not admin'; end if;
  delete from public.documents where storage_path = p_path;
  update public.invoices set file_path = null where file_path = p_path;
  update public.site_updates set photos = array_remove(photos, p_path) where p_path = any (photos);
  update public.snags set photos = array_remove(photos, p_path) where p_path = any (photos);
  update public.clients set logo_path = null where logo_path = p_path;
  update public.projects set cover_path = null where cover_path = p_path;
  -- submittals, RFIs and variations keep their file names in step with their files
  update public.submittals s set files = coalesce(x.files, '{}'), file_names = coalesce(x.names, '{}')
    from (select s2.id, array_agg(t.f order by t.n) filter (where t.f <> p_path) as files,
                 array_agg(t.nm order by t.n) filter (where t.f <> p_path) as names
          from public.submittals s2, unnest(s2.files, s2.file_names) with ordinality t(f, nm, n)
          where p_path = any (s2.files) group by s2.id) x
    where s.id = x.id;
  update public.rfis r set files = coalesce(x.files, '{}'), file_names = coalesce(x.names, '{}')
    from (select r2.id, array_agg(t.f order by t.n) filter (where t.f <> p_path) as files,
                 array_agg(t.nm order by t.n) filter (where t.f <> p_path) as names
          from public.rfis r2, unnest(r2.files, r2.file_names) with ordinality t(f, nm, n)
          where p_path = any (r2.files) group by r2.id) x
    where r.id = x.id;
  update public.variations v set files = coalesce(x.files, '{}'), file_names = coalesce(x.names, '{}')
    from (select v2.id, array_agg(t.f order by t.n) filter (where t.f <> p_path) as files,
                 array_agg(t.nm order by t.n) filter (where t.f <> p_path) as names
          from public.variations v2, unnest(v2.files, v2.file_names) with ordinality t(f, nm, n)
          where p_path = any (v2.files) group by v2.id) x
    where v.id = x.id;
end $$;
revoke all on function public.portal_file_forget(text) from public, anon;
grant execute on function public.portal_file_forget(text) to authenticated;

-- Search: one box over what the signed-in person can already see. It runs as that person,
-- so the same rules decide what it finds.
create or replace function public.portal_search(q text)
returns table (kind text, id text, client_id uuid, project_id uuid, title text, snippet text, at timestamptz)
language sql stable security invoker set search_path = ''
as $$
  with w as (select '%' || replace(replace(replace(trim(q), '\', '\\'), '%', '\%'), '_', '\_') || '%' as p
             where length(trim(coalesce(q, ''))) >= 2)
  select * from (
    select case when d.category = 'contract' then 'contract' else 'file' end, d.id::text, d.client_id, d.project_id, d.title,
           coalesce(d.file_name, left(d.body, 160)), d.created_at
      from public.documents d, w where d.area = 'client' and d.request_id is null and (d.title ilike w.p or d.file_name ilike w.p or d.body ilike w.p)
    union all select 'team_file', d.id::text, null, null, d.title, coalesce(d.file_name, left(d.body, 160)), d.created_at
      from public.documents d, w where d.area = 'internal' and (d.title ilike w.p or d.file_name ilike w.p or d.body ilike w.p)
    union all select 'rfi', r.id::text, r.client_id, r.project_id, r.ref || ' ' || r.subject, left(coalesce(r.question, ''), 160), r.created_at
      from public.rfis r, w where r.ref ilike w.p or r.subject ilike w.p or r.question ilike w.p or r.answer ilike w.p
    union all select 'submittal', s.id::text, s.client_id, s.project_id, coalesce(s.ref || ' ', '') || s.title, left(coalesce(s.note, ''), 160), s.created_at
      from public.submittals s, w where s.ref ilike w.p or s.title ilike w.p or s.note ilike w.p or s.client_comment ilike w.p
    union all select 'invoice', i.id::text, i.client_id, i.project_id, i.invoice_no, left(coalesce(i.description, ''), 160), i.created_at
      from public.invoices i, w where i.invoice_no ilike w.p or i.description ilike w.p
    union all select 'variation', v.id::text, v.client_id, v.project_id, v.ref || ' ' || v.title, left(coalesce(v.description, ''), 160), v.created_at
      from public.variations v, w where v.ref ilike w.p or v.title ilike w.p or v.description ilike w.p
    union all select 'snag', g.id::text, g.client_id, g.project_id, g.ref || ' ' || g.title, left(concat_ws(' · ', g.location, g.details), 160), g.created_at
      from public.snags g, w where g.ref ilike w.p or g.title ilike w.p or g.location ilike w.p or g.details ilike w.p
    union all select 'update', u.id::text, u.client_id, u.project_id, u.title, left(coalesce(u.note, ''), 160), u.created_at
      from public.site_updates u, w where u.title ilike w.p or u.note ilike w.p
    union all select 'work', k.id::text, k.client_id, k.project_id, k.title, left(coalesce(k.details, ''), 160), k.created_at
      from public.work_items k, w where k.title ilike w.p or k.details ilike w.p
    union all select 'data', x.id::text, x.client_id, x.project_id, x.title, left(coalesce(x.details, ''), 160), x.created_at
      from public.data_requests x, w where x.title ilike w.p or x.details ilike w.p
    union all select 'job', j.id::text, j.client_id, j.project_id, j.title, left(coalesce(j.details, ''), 160), j.created_at
      from public.client_requests j, w where j.title ilike w.p or j.details ilike w.p
    union all select 'message', m.id::text, m.client_id, m.project_id, coalesce(m.author_name, m.author_email), left(m.body, 160), m.created_at
      from public.messages m, w where m.kind = 'chat' and m.body ilike w.p
    union all select 'teamchat', t.id::text, null, null, t.author_email, left(t.body, 160), t.created_at
      from public.team_messages t, w where t.body ilike w.p
  ) r (kind, id, client_id, project_id, title, snippet, at)
  order by at desc
  limit 80
$$;
revoke all on function public.portal_search(text) from public, anon;
grant execute on function public.portal_search(text) to authenticated;


-- 4l. The admin's private messages, to anyone ---------------------------------------
-- From Accounts the admin can start a private chat with any account, a client included.
-- A client can read only their own private messages and answer the admin who wrote.
create or replace function public.team_message_check()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  me text := lower(auth.jwt() ->> 'email');
  my_role text := public.portal_role();
  to_role text;
begin
  new.author_email := me;
  select role, full_name into new.author_role, new.author_name from public.my_access();
  new.to_email := nullif(lower(trim(coalesce(new.to_email, ''))), '');
  if new.to_email is not null then
    select a.role into to_role from public.portal_access a where a.email = new.to_email and a.active;
    if to_role is null then raise exception 'no such account'; end if;
  end if;
  if my_role = 'client' then
    -- a client writes only to an admin
    if to_role is distinct from 'admin' then raise exception 'clients write only to the admin'; end if;
  elsif to_role = 'client' and my_role is distinct from 'admin' then
    raise exception 'only the admin writes privately to a client';
  end if;
  new.created_at := now();
  return new;
end $$;

drop policy if exists team_messages_read on public.team_messages;
drop policy if exists team_messages_add on public.team_messages;
create policy team_messages_read on public.team_messages for select to authenticated
  using (public.is_admin()
         or (public.is_staff() and to_email is null)
         or to_email = lower(auth.jwt() ->> 'email')
         or author_email = lower(auth.jwt() ->> 'email'));
create policy team_messages_add on public.team_messages for insert to authenticated
  with check (public.is_staff() or (public.portal_role() = 'client' and to_email is not null));
drop policy if exists team_messages_remove on public.team_messages;
create policy team_messages_remove on public.team_messages for delete to authenticated
  using (author_email = lower(auth.jwt() ->> 'email') and created_at > now() - interval '15 minutes');

create or replace function public.team_message_alert()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  who text := coalesce(nullif(new.author_name, ''), new.author_email);
  rcpt text[];
  to_role text;
begin
  perform set_config('portal.noemail', 'on', true);
  perform set_config('portal.cid', '', true);
  perform set_config('portal.sec', 'teamchat', true);
  -- a private message opens the chat with its sender; a team message opens the whole-team chat
  perform set_config('portal.ref', case when new.to_email is not null then new.author_email else '' end, true);
  if new.to_email is not null then
    rcpt := array[new.to_email];
    select role into to_role from public.portal_access where email = new.to_email;
    -- clients see the admin as "Admin"
    if to_role = 'client' then who := 'Admin, IM Engineering'; end if;
  else
    select array_agg(a.email) into rcpt from public.portal_access a
    where a.active and a.role <> 'client' and a.email <> new.author_email;
  end if;
  perform public.portal_email(rcpt,
    case when new.to_email is null then 'Team chat: ' || who else 'Private message from ' || who end,
    who || ' wrote to you in the portal.', left(new.body, 500));
  return null;
exception when others then
  raise warning 'team chat alert not sent: %', sqlerrm;
  return null;
end $$;


-- 4m. Display name change requests --------------------------------------------------
-- Anyone signed in can ask for a new display name in Settings; it changes only when the
-- admin approves it in Accounts.
create table if not exists public.name_requests (
  id          uuid primary key default gen_random_uuid(),
  email       text not null default lower(auth.jwt() ->> 'email'),
  old_name    text,
  new_name    text not null check (length(trim(new_name)) between 2 and 80),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by  text,
  decided_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists name_requests_email_idx on public.name_requests (email, created_at desc);
create unique index if not exists name_requests_one_pending on public.name_requests (email) where status = 'pending';

create or replace function public.name_request_check()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare me text := lower(auth.jwt() ->> 'email');
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from public.my_access()) then raise exception 'not allowed'; end if;
    new.email := me; new.new_name := trim(new.new_name); new.status := 'pending';
    new.decided_by := null; new.decided_at := null; new.created_at := now();
    new.old_name := (select full_name from public.portal_access where email = me);
    return new;
  end if;
  new.email := old.email; new.old_name := old.old_name; new.new_name := old.new_name; new.created_at := old.created_at;
  if old.status <> 'pending' then raise exception 'already decided'; end if;
  if public.is_admin() and new.status in ('approved', 'rejected') then
    new.decided_by := me; new.decided_at := now();
    if new.status = 'approved' then
      update public.portal_access set full_name = new.new_name where email = new.email;
    end if;
  elsif old.email = me and new.status = 'cancelled' then
    new.decided_by := me; new.decided_at := now();
  else
    raise exception 'not allowed';
  end if;
  return new;
end $$;
drop trigger if exists name_requests_check on public.name_requests;
create trigger name_requests_check before insert or update on public.name_requests for each row execute function public.name_request_check();

alter table public.name_requests enable row level security;
revoke all on public.name_requests from anon;
grant select, insert, update on public.name_requests to authenticated;
drop policy if exists name_requests_read on public.name_requests;
drop policy if exists name_requests_add on public.name_requests;
drop policy if exists name_requests_change on public.name_requests;
create policy name_requests_read on public.name_requests for select to authenticated
  using (public.is_admin() or email = lower(auth.jwt() ->> 'email'));
create policy name_requests_add on public.name_requests for insert to authenticated
  with check (email = lower(auth.jwt() ->> 'email'));
create policy name_requests_change on public.name_requests for update to authenticated
  using (public.is_admin() or email = lower(auth.jwt() ->> 'email'))
  with check (public.is_admin() or email = lower(auth.jwt() ->> 'email'));

create or replace function public.name_request_alert()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform set_config('portal.noemail', 'off', true);
  perform set_config('portal.cid', '', true);
  if tg_op = 'INSERT' then
    perform set_config('portal.sec', 'accounts', true);
    perform public.portal_email((select array_agg(email) from public.portal_access where role = 'admin' and active),
      'Name change request', new.email || ' asked to change their display name. You can approve it in Accounts.',
      coalesce(new.old_name, '-') || ' → ' || new.new_name);
  elsif new.status in ('approved', 'rejected') and old.status = 'pending' then
    perform set_config('portal.sec', 'settings', true);
    perform public.portal_email(array[new.email],
      case when new.status = 'approved' then 'Your new display name is approved' else 'Your display name request was not approved' end,
      case when new.status = 'approved' then 'The admin approved your new display name.' else 'The admin did not approve your new display name.' end,
      new.new_name);
  end if;
  return null;
exception when others then
  raise warning 'name request alert skipped: %', sqlerrm;
  return null;
end $$;
drop trigger if exists name_requests_alert on public.name_requests;
create trigger name_requests_alert after insert or update on public.name_requests for each row execute function public.name_request_alert();
revoke all on function public.name_request_check(), public.name_request_alert() from public, anon, authenticated;


-- 4n. Job positions for the IM team (Manager, Senior, Team member), shown on their messages
alter table public.portal_access add column if not exists job_position text;
alter table public.portal_access drop constraint if exists portal_access_position_ok;
alter table public.portal_access add constraint portal_access_position_ok
  check (job_position is null or job_position in ('manager', 'senior', 'member'));
alter table public.messages add column if not exists author_position text;
alter table public.team_messages add column if not exists author_position text;

-- every new message carries its writer's position at the time it was sent
create or replace function public.stamp_position()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  new.author_position := (select case when a.role = 'staff' then coalesce(a.job_position, 'member') end
                          from public.portal_access a where a.email = lower(auth.jwt() ->> 'email'));
  return new;
end $$;
drop trigger if exists zz_messages_position on public.messages;
create trigger zz_messages_position before insert on public.messages for each row execute function public.stamp_position();
drop trigger if exists zz_team_messages_position on public.team_messages;
create trigger zz_team_messages_position before insert on public.team_messages for each row execute function public.stamp_position();

drop function if exists public.portal_access_list();
create or replace function public.portal_access_list()
returns table (email text, full_name text, role text, client_id uuid, client_name text, active boolean,
               all_clients boolean, can_work boolean, can_files boolean, can_finance boolean,
               can_requests boolean, can_internal boolean, staff_client_ids uuid[],
               has_login boolean, last_sign_in timestamptz, can_money boolean, outside_email boolean,
               can_contacts boolean, project_ids uuid[], job_position text)
language sql stable security definer set search_path = ''
as $$
  select a.email, a.full_name, a.role, a.client_id, c.name, a.active,
         a.all_clients, a.can_work, a.can_files, a.can_finance, a.can_requests, a.can_internal,
         coalesce((select array_agg(s.client_id) from public.staff_clients s where s.email = a.email), '{}'),
         (u.id is not null), u.last_sign_in_at, a.can_money, a.outside_email, a.can_contacts,
         coalesce((select array_agg(x.project_id) from public.access_projects x where x.email = a.email), '{}'),
         a.job_position
  from public.portal_access a
  left join public.clients c on c.id = a.client_id
  left join auth.users u on lower(u.email) = a.email
  where public.is_admin()
  order by a.role, c.name nulls first, a.email
$$;
revoke all on function public.portal_access_list() from public, anon;
grant execute on function public.portal_access_list() to authenticated;

drop function if exists public.team_directory();
create or replace function public.team_directory()
returns table (email text, full_name text, role text, job_position text)
language sql stable security definer set search_path = ''
as $$
  select a.email, a.full_name, a.role, a.job_position from public.portal_access a
  where public.is_staff() and a.active and a.role <> 'client'
  order by case a.role when 'admin' then 0 when 'moderator' then 1 else 2 end, a.email
$$;
revoke all on function public.team_directory() from public, anon;
grant execute on function public.team_directory() to authenticated;


-- @mentions in the whole-team chat: the people named get "mentioned you" instead of the usual alert
alter table public.team_messages add column if not exists mentions text[] not null default '{}';
create or replace function public.team_message_alert()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  who text := coalesce(nullif(new.author_name, ''), new.author_email);
  rcpt text[];
  named text[];
  to_role text;
begin
  perform set_config('portal.noemail', 'on', true);
  perform set_config('portal.cid', '', true);
  perform set_config('portal.sec', 'teamchat', true);
  -- a private message opens the chat with its sender; a team message opens the whole-team chat
  perform set_config('portal.ref', case when new.to_email is not null then new.author_email else '' end, true);
  if new.to_email is not null then
    rcpt := array[new.to_email];
    select role into to_role from public.portal_access where email = new.to_email;
    -- clients see the admin as "Admin"
    if to_role = 'client' then who := 'Admin, IM Engineering'; end if;
    perform public.portal_email(rcpt, 'Private message from ' || who, who || ' wrote to you in the portal.', left(new.body, 500));
  else
    select array_agg(a.email) into named from public.portal_access a
    where a.active and a.role <> 'client' and a.email <> new.author_email
      and a.email = any(coalesce(new.mentions, '{}'));
    select array_agg(a.email) into rcpt from public.portal_access a
    where a.active and a.role <> 'client' and a.email <> new.author_email
      and not (a.email = any(coalesce(named, '{}')));
    if named is not null then
      perform public.portal_email(named, who || ' mentioned you in the team chat', who || ' mentioned you in the team chat.', left(new.body, 500));
    end if;
    if rcpt is not null then
      perform public.portal_email(rcpt, 'Team chat: ' || who, who || ' wrote to you in the portal.', left(new.body, 500));
    end if;
  end if;
  return null;
exception when others then
  raise warning 'team chat alert not sent: %', sqlerrm;
  return null;
end $$;


-- 4o. Submittals, RFIs and snags under a work item -----------------------------
-- Each can belong to one of the company's work items, or to none ("General").
do $$
declare t text;
begin
  foreach t in array array['submittals', 'rfis', 'snags'] loop
    execute format('alter table public.%I add column if not exists work_item_id uuid', t);
    if not exists (select 1 from pg_constraint where conname = t || '_work_fk') then
      execute format('alter table public.%I add constraint %I foreign key (work_item_id, client_id) '
                     'references public.work_items (id, client_id) on delete set null (work_item_id)', t, t || '_work_fk');
    end if;
    execute format('create index if not exists %I on public.%I (work_item_id)', t || '_work_idx', t);
  end loop;
end $$;

-- runs as the person saving, so a work item they cannot see can't be picked;
-- a client keeps the work item an item already has; a work item in a project fills in that project
create or replace function public.work_link_check()
returns trigger language plpgsql set search_path = ''
as $$
declare wp uuid;
begin
  if tg_op = 'UPDATE' and public.portal_role() = 'client' then
    new.work_item_id := old.work_item_id;
  end if;
  if new.work_item_id is not null and (tg_op = 'INSERT' or new.work_item_id is distinct from old.work_item_id) then
    select w.project_id into wp from public.work_items w where w.id = new.work_item_id and w.client_id = new.client_id;
    if not found then raise exception 'work item not found for this company'; end if;
    if wp is not null then new.project_id := wp; end if;
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['submittals', 'rfis', 'snags'] loop
    execute format('drop trigger if exists zz_work_link on public.%I', t);
    execute format('create trigger zz_work_link before insert or update on public.%I '
                   'for each row execute function public.work_link_check()', t);
  end loop;
end $$;

-- 4p. Files and photos in chats ----------------------------------------------------
-- Company chats keep files in clients/<company id>/chat/; team and private chats in team/.
alter table public.messages add column if not exists files text[] not null default '{}';
alter table public.messages add column if not exists file_names text[] not null default '{}';
alter table public.team_messages add column if not exists files text[] not null default '{}';
alter table public.team_messages add column if not exists file_names text[] not null default '{}';

create or replace function public.chat_files_check()
returns trigger language plpgsql set search_path = ''
as $$
declare p text; pre text;
begin
  if cardinality(new.files) > 10 or cardinality(new.file_names) <> cardinality(new.files) then
    raise exception 'up to 10 files, each with its name';
  end if;
  if tg_table_name = 'messages' then pre := 'clients/' || (to_jsonb(new) ->> 'client_id') || '/chat/'; else pre := 'team/'; end if;
  foreach p in array new.files loop
    if p not like pre || '%' or p like '%..%' then raise exception 'file path is outside this chat''s folder'; end if;
  end loop;
  return new;
end $$;
drop trigger if exists zz_chat_files on public.messages;
create trigger zz_chat_files before insert on public.messages for each row execute function public.chat_files_check();
drop trigger if exists zz_chat_files on public.team_messages;
create trigger zz_chat_files before insert on public.team_messages for each row execute function public.chat_files_check();

-- both sides of a company chat may add files; team and private chat files can be added by anyone
-- with portal access, and read only by people who can see a message that carries them
drop policy if exists portal_files_chat on storage.objects;
create policy portal_files_chat on storage.objects for insert to authenticated
  with check (bucket_id = 'portal' and (storage.foldername(name))[1] = 'clients' and (storage.foldername(name))[3] = 'chat'
              and (public.staff_can((storage.foldername(name))[2], 'view')
                   or (storage.foldername(name))[2] = public.my_client_id()::text));
drop policy if exists portal_files_team_add on storage.objects;
create policy portal_files_team_add on storage.objects for insert to authenticated
  with check (bucket_id = 'portal' and (storage.foldername(name))[1] = 'team' and exists (select 1 from public.my_access()));
drop policy if exists portal_files_team_read on storage.objects;
create policy portal_files_team_read on storage.objects for select to authenticated
  using (bucket_id = 'portal' and (storage.foldername(name))[1] = 'team'
         and exists (select 1 from public.team_messages m where name = any (m.files)));

create or replace function public.file_ok(path text)
returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare
  cid uuid;
begin
  if split_part(path, '/', 1) <> 'clients' or split_part(path, '/', 2) !~ '^[0-9a-f-]{36}$' then return true; end if;
  cid := split_part(path, '/', 2)::uuid;
  -- variation files only for those who see fees
  if split_part(path, '/', 3) = 'variations' and not coalesce(public.staff_can(cid::text, 'money') or cid = public.my_client_id(), false) then
    return false;
  end if;
  if not exists (select 1 from public.my_access() a join public.access_projects x on x.email = a.email
                 where x.client_id = cid and a.role not in ('admin', 'moderator')) then return true; end if;
  return exists (select 1 from public.clients c where c.id = cid and c.logo_path = path)
      or exists (select 1 from public.documents d left join public.data_requests r on r.id = d.request_id
                 where d.storage_path = path and public.project_ok(d.client_id, coalesce(d.project_id, r.project_id)))
      or exists (select 1 from public.invoices i where i.file_path = path and public.project_ok(i.client_id, i.project_id))
      or exists (select 1 from public.invoices i where i.paid_proof_path = path and public.project_ok(i.client_id, i.project_id))
      or exists (select 1 from public.payment_notices n where n.proof_path = path and public.project_ok(n.client_id, n.project_id))
      or exists (select 1 from public.site_updates u where path = any (u.photos) and public.project_ok(u.client_id, u.project_id))
      or exists (select 1 from public.submittals s where path = any (s.files) and public.project_ok(s.client_id, s.project_id))
      or exists (select 1 from public.rfis f where path = any (f.files) and public.project_ok(f.client_id, f.project_id))
      or exists (select 1 from public.variations v where path = any (v.files) and public.project_ok(v.client_id, v.project_id))
      or exists (select 1 from public.snags g where path = any (g.photos) and public.project_ok(g.client_id, g.project_id))
      or exists (select 1 from public.messages m where path = any (m.files) and public.project_ok(m.client_id, m.project_id))
      or exists (select 1 from public.projects p where p.cover_path = path and public.project_ok(p.client_id, p.id));
end $$;


create or replace function public.portal_files()
returns table (path text, size_bytes bigint, uploaded_at timestamptz, client_id uuid, client_name text,
               place text, item_title text, item_date timestamptz, project_name text, uploaded_by text)
language sql stable security definer set search_path = ''
as $$
  with f as (
    select o.name as path, coalesce((o.metadata ->> 'size')::bigint, 0) as size_bytes, o.created_at as uploaded_at,
           case when split_part(o.name, '/', 1) = 'clients' and split_part(o.name, '/', 2) ~ '^[0-9a-f-]{36}$'
                then split_part(o.name, '/', 2)::uuid end as cid
    from storage.objects o where o.bucket_id = 'portal' and o.name not like 'business/%'
  )
  select f.path, f.size_bytes, f.uploaded_at, f.cid, c.name,
         coalesce(ref.place, case when f.path like 'internal/%' then 'team_files' else 'unused' end),
         ref.title, ref.at, p.name, ref.who
  from f
  left join public.clients c on c.id = f.cid
  left join lateral (
    select * from (
      select case when d.request_id is not null then 'data_request' when d.category = 'contract' then 'contract'
                  when d.area = 'internal' then 'team_files' else 'files' end as place,
             d.title, d.created_at as at, d.project_id as pid, d.uploaded_by as who, 1 as k
        from public.documents d where d.storage_path = f.path
      union all select 'invoice', i.invoice_no, i.created_at, i.project_id, null, 2 from public.invoices i where i.file_path = f.path
      union all select 'invoice', i.invoice_no, i.paid_notice_at, i.project_id, null, 2 from public.invoices i where i.paid_proof_path = f.path
      union all select 'site_update', u.title, u.created_at, u.project_id, u.posted_by, 3 from public.site_updates u where f.path = any (u.photos)
      union all select 'submittal', coalesce(s.ref || ' ', '') || s.title, s.created_at, s.project_id, s.submitted_by, 4 from public.submittals s where f.path = any (s.files)
      union all select 'rfi', r.ref || ' ' || r.subject, r.created_at, r.project_id, r.asked_by, 5 from public.rfis r where f.path = any (r.files)
      union all select 'variation', v.ref || ' ' || v.title, v.created_at, v.project_id, v.raised_by, 6 from public.variations v where f.path = any (v.files)
      union all select 'snag', g.ref || ' ' || g.title, g.created_at, g.project_id, g.raised_by, 7 from public.snags g where f.path = any (g.photos)
      union all select 'logo', cl.name, null, null, null, 8 from public.clients cl where cl.logo_path = f.path
      union all select 'project_cover', pr.name, pr.created_at, pr.id, null, 9 from public.projects pr where pr.cover_path = f.path
      union all select 'chat', left(m.body, 80), m.created_at, m.project_id, m.author_email, 10 from public.messages m where f.path = any (m.files)
      union all select 'team_chat', left(t.body, 80), t.created_at, null, t.author_email, 11 from public.team_messages t where f.path = any (t.files)
    ) x order by k limit 1
  ) ref on true
  left join public.projects p on p.id = ref.pid
  where public.is_manager()
  order by f.size_bytes desc
$$;


create or replace function public.portal_file_forget(p_path text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_manager() then raise exception 'not admin'; end if;
  delete from public.documents where storage_path = p_path;
  update public.invoices set file_path = null where file_path = p_path;
  update public.site_updates set photos = array_remove(photos, p_path) where p_path = any (photos);
  update public.snags set photos = array_remove(photos, p_path) where p_path = any (photos);
  update public.clients set logo_path = null where logo_path = p_path;
  update public.projects set cover_path = null where cover_path = p_path;
  update public.messages m set files = coalesce(x.files, '{}'), file_names = coalesce(x.names, '{}')
    from (select m2.id, array_agg(t.f order by t.n) filter (where t.f <> p_path) as files,
                 array_agg(t.nm order by t.n) filter (where t.f <> p_path) as names
          from public.messages m2, unnest(m2.files, m2.file_names) with ordinality t(f, nm, n)
          where p_path = any (m2.files) group by m2.id) x
    where m.id = x.id;
  update public.team_messages m set files = coalesce(x.files, '{}'), file_names = coalesce(x.names, '{}')
    from (select m2.id, array_agg(t.f order by t.n) filter (where t.f <> p_path) as files,
                 array_agg(t.nm order by t.n) filter (where t.f <> p_path) as names
          from public.team_messages m2, unnest(m2.files, m2.file_names) with ordinality t(f, nm, n)
          where p_path = any (m2.files) group by m2.id) x
    where m.id = x.id;
  -- submittals, RFIs and variations keep their file names in step with their files
  update public.submittals s set files = coalesce(x.files, '{}'), file_names = coalesce(x.names, '{}')
    from (select s2.id, array_agg(t.f order by t.n) filter (where t.f <> p_path) as files,
                 array_agg(t.nm order by t.n) filter (where t.f <> p_path) as names
          from public.submittals s2, unnest(s2.files, s2.file_names) with ordinality t(f, nm, n)
          where p_path = any (s2.files) group by s2.id) x
    where s.id = x.id;
  update public.rfis r set files = coalesce(x.files, '{}'), file_names = coalesce(x.names, '{}')
    from (select r2.id, array_agg(t.f order by t.n) filter (where t.f <> p_path) as files,
                 array_agg(t.nm order by t.n) filter (where t.f <> p_path) as names
          from public.rfis r2, unnest(r2.files, r2.file_names) with ordinality t(f, nm, n)
          where p_path = any (r2.files) group by r2.id) x
    where r.id = x.id;
  update public.variations v set files = coalesce(x.files, '{}'), file_names = coalesce(x.names, '{}')
    from (select v2.id, array_agg(t.f order by t.n) filter (where t.f <> p_path) as files,
                 array_agg(t.nm order by t.n) filter (where t.f <> p_path) as names
          from public.variations v2, unnest(v2.files, v2.file_names) with ordinality t(f, nm, n)
          where p_path = any (v2.files) group by v2.id) x
    where v.id = x.id;
end $$;


-- 4q. Phone numbers (Dec 2026) ----------------------------------------------
-- Everyone adds a phone number on first sign-in and confirms it by sending a code to the
-- company WhatsApp; the admin then marks it confirmed in Accounts. The admin can also mark
-- an account "no phone check", and the admin's own account never needs the check.
alter table public.portal_access add column if not exists phone text;
-- Dec 2026: a new client login made by the admin has to choose its own strong password at first sign-in
alter table public.portal_access add column if not exists must_change_pw boolean not null default false;
alter table public.portal_access add column if not exists phone_verified boolean not null default false;
alter table public.portal_access add column if not exists phone_code text;
alter table public.portal_access add column if not exists phone_sent_at timestamptz;
alter table public.portal_access add column if not exists phone_verified_at timestamptz;
alter table public.portal_access add column if not exists phone_skip boolean not null default false;
alter table public.portal_config add column if not exists whatsapp text;

-- a person saves their own number; it needs confirming again, with a new code
create or replace function public.portal_set_phone(p_phone text)
returns text language plpgsql security definer set search_path = ''
as $$
declare me public.portal_access; ph text; code text;
begin
  select * into me from public.my_access() limit 1;
  if me.email is null then raise exception 'No portal access'; end if;
  ph := regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g');
  if ph like '00%' then ph := '+' || substr(ph, 3); end if;
  if ph !~ '^\+[1-9][0-9]{7,14}$' then raise exception 'bad phone'; end if;
  code := lpad((floor(random() * 1000000))::int::text, 6, '0');
  update public.portal_access
     set phone = ph, phone_code = code, phone_sent_at = null,
         phone_verified = (me.role = 'admin'), phone_verified_at = case when me.role = 'admin' then now() end
   where email = me.email;
  return code;
end $$;
revoke all on function public.portal_set_phone(text) from public, anon;
grant execute on function public.portal_set_phone(text) to authenticated;

-- they sent the code on WhatsApp: tell the admin
create or replace function public.portal_phone_sent()
returns void language plpgsql security definer set search_path = ''
as $$
declare me public.portal_access;
begin
  select * into me from public.my_access() limit 1;
  if me.email is null or me.phone is null or me.phone_verified then return; end if;
  update public.portal_access set phone_sent_at = now() where email = me.email;
  begin
    perform set_config('portal.noemail', 'off', true);
    perform set_config('portal.cid', '', true);
    perform set_config('portal.sec', 'accounts', true);
    perform public.portal_email((select array_agg(email) from public.portal_access where role = 'admin' and active),
      'Phone number to confirm',
      coalesce(nullif(me.full_name, ''), me.email) || ' sent their phone number on WhatsApp. You can confirm it in Accounts.',
      me.phone || ' · code ' || coalesce(me.phone_code, '-'));
  exception when others then raise warning 'phone alert skipped: %', sqlerrm;
  end;
end $$;
revoke all on function public.portal_phone_sent() from public, anon;
grant execute on function public.portal_phone_sent() to authenticated;

-- the admin confirms a number: stamp it and tell the person
create or replace function public.portal_phone_confirmed()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.phone_verified and not old.phone_verified then
    new.phone_verified_at := now();
    if new.email <> lower(coalesce(auth.jwt() ->> 'email', '')) then
      begin
        perform set_config('portal.noemail', 'off', true);
        perform set_config('portal.cid', '', true);
        perform set_config('portal.sec', 'settings', true);
        perform public.portal_email(array[new.email], 'Your phone number is confirmed',
          'IM Engineering confirmed your phone number. You can use the portal now.', new.phone);
      exception when others then raise warning 'phone confirm alert skipped: %', sqlerrm;
      end;
    end if;
  elsif not new.phone_verified then
    new.phone_verified_at := null;
  end if;
  return new;
end $$;
drop trigger if exists zz_phone_confirmed on public.portal_access;
create trigger zz_phone_confirmed before update on public.portal_access for each row execute function public.portal_phone_confirmed();

create or replace function public.portal_set_whatsapp(p_number text)
returns void language plpgsql security definer set search_path = ''
as $$
declare ph text;
begin
  if not public.is_admin() then raise exception 'Only the admin can change this'; end if;
  ph := regexp_replace(coalesce(p_number, ''), '[^0-9]', '', 'g');
  if ph like '00%' then ph := substr(ph, 3); end if;
  if ph <> '' and ph !~ '^[1-9][0-9]{7,14}$' then raise exception 'bad phone'; end if;
  update public.portal_config set whatsapp = nullif(ph, ''), updated_at = now() where id;
end $$;
revoke all on function public.portal_set_whatsapp(text) from public, anon;
grant execute on function public.portal_set_whatsapp(text) to authenticated;

-- Phone check on or off for everyone (admin switch in Settings). Off until the WhatsApp check works.
alter table public.portal_config add column if not exists phone_check boolean not null default false;
create or replace function public.portal_set_phone_check(p_on boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Only the admin can change this'; end if;
  update public.portal_config set phone_check = coalesce(p_on, false), updated_at = now() where id;
end $$;
revoke all on function public.portal_set_phone_check(boolean) from public, anon;
grant execute on function public.portal_set_phone_check(boolean) to authenticated;

drop function if exists public.portal_me();
create or replace function public.portal_me()
returns table (email text, full_name text, role text, client_id uuid, client_name text, client_name_ar text,
               all_clients boolean, can_work boolean, can_files boolean, can_finance boolean,
               can_requests boolean, can_internal boolean, can_money boolean, can_contacts boolean,
               project_ids uuid[], phone text, phone_verified boolean, phone_skip boolean,
               phone_code text, phone_sent_at timestamptz, company_whatsapp text, must_change_pw boolean)
language sql stable security definer set search_path = ''
as $$
  select a.email, a.full_name, a.role, a.client_id, c.name, c.name_ar,
         a.role in ('admin', 'moderator') or a.all_clients,
         a.role in ('admin', 'moderator') or a.can_work, a.role in ('admin', 'moderator') or a.can_files,
         a.role in ('admin', 'moderator') or (a.can_finance and a.can_money), a.role in ('admin', 'moderator') or a.can_requests,
         a.role in ('admin', 'moderator') or a.can_internal, a.role <> 'staff' or a.can_money,
         a.role in ('admin', 'moderator') or (a.role = 'staff' and a.can_contacts),
         case when a.role in ('admin', 'moderator') then '{}'::uuid[]
              else coalesce((select array_agg(x.project_id) from public.access_projects x where x.email = a.email), '{}') end,
         a.phone, a.phone_verified or a.role = 'admin',
         a.phone_skip or not coalesce((select k.phone_check from public.portal_config k where k.id), false),
         a.phone_code, a.phone_sent_at,
         (select k.whatsapp from public.portal_config k where k.id),
         a.must_change_pw
  from public.my_access() a
  left join public.clients c on c.id = a.client_id
$$;
revoke all on function public.portal_me() from public, anon;
grant execute on function public.portal_me() to authenticated;

drop function if exists public.portal_access_list();
create or replace function public.portal_access_list()
returns table (email text, full_name text, role text, client_id uuid, client_name text, active boolean,
               all_clients boolean, can_work boolean, can_files boolean, can_finance boolean,
               can_requests boolean, can_internal boolean, staff_client_ids uuid[],
               has_login boolean, last_sign_in timestamptz, can_money boolean, outside_email boolean,
               can_contacts boolean, project_ids uuid[], job_position text,
               phone text, phone_verified boolean, phone_skip boolean, phone_code text, phone_sent_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select a.email, a.full_name, a.role, a.client_id, c.name, a.active,
         a.all_clients, a.can_work, a.can_files, a.can_finance, a.can_requests, a.can_internal,
         coalesce((select array_agg(s.client_id) from public.staff_clients s where s.email = a.email), '{}'),
         (u.id is not null), u.last_sign_in_at, a.can_money, a.outside_email, a.can_contacts,
         coalesce((select array_agg(x.project_id) from public.access_projects x where x.email = a.email), '{}'),
         a.job_position, a.phone, a.phone_verified, a.phone_skip, a.phone_code, a.phone_sent_at
  from public.portal_access a
  left join public.clients c on c.id = a.client_id
  left join auth.users u on lower(u.email) = a.email
  where public.is_admin()
  order by a.role, c.name nulls first, a.email
$$;
revoke all on function public.portal_access_list() from public, anon;
grant execute on function public.portal_access_list() to authenticated;

-- Access requests (Dec 2026): a client asks for a sign-in from the portal's sign-in page
-- (the portal-users Edge Function makes their login and this row); the admin approves it,
-- adding them to a company, or declines it, in Accounts. Until approved they see a waiting screen.
create table if not exists public.access_requests (
  id         uuid primary key default gen_random_uuid(),
  email      text not null unique check (email = lower(trim(email)) and email like '%_@_%._%'),
  full_name  text not null check (length(trim(full_name)) between 1 and 120),
  company    text not null check (length(trim(company)) between 1 and 160),
  phone      text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  created_at timestamptz not null default now()
);
alter table public.access_requests enable row level security;
revoke all on public.access_requests from anon, authenticated;
grant select on public.access_requests to authenticated;
drop policy if exists req_admin_read on public.access_requests;
create policy req_admin_read on public.access_requests for select to authenticated using (public.is_admin());
-- "Request access" can't create a login with a team address (the admin still adds those in Accounts)
alter table public.access_requests drop constraint if exists access_requests_not_team;
alter table public.access_requests add constraint access_requests_not_team
  check (email not like '%@imengineering.net') not valid;

-- the signed-in person's own waiting request, for the screen they see before approval
create or replace function public.portal_my_request()
returns table (full_name text, company text, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select r.full_name, r.company, r.created_at
  from public.access_requests r join auth.users u on lower(u.email) = r.email
  where u.id = auth.uid()
$$;
revoke all on function public.portal_my_request() from public, anon;
grant execute on function public.portal_my_request() to authenticated;

-- approve: add the person to an existing company, or to a new one by name
create or replace function public.portal_approve_request(p_id uuid, p_client uuid, p_new_company text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare r public.access_requests; cid uuid;
begin
  if not public.is_admin() then raise exception 'Only the admin can do this'; end if;
  select * into r from public.access_requests where id = p_id;
  if not found then raise exception 'request not found'; end if;
  if p_client is not null then
    select id into cid from public.clients where id = p_client;
    if cid is null then raise exception 'company not found'; end if;
  else
    if length(trim(coalesce(p_new_company, ''))) = 0 then raise exception 'company name needed'; end if;
    insert into public.clients (name) values (trim(p_new_company)) returning id into cid;
  end if;
  if exists (select 1 from public.portal_access where email = r.email) then raise exception 'already has access'; end if;
  insert into public.portal_access (email, full_name, role, client_id, phone)
  values (r.email, r.full_name, 'client', cid, r.phone);
  delete from public.access_requests where id = p_id;
  begin
    perform set_config('portal.cid', '', true);
    perform set_config('portal.sec', '', true);
    perform public.portal_email(array[r.email], 'Your IM Engineering Portal access is ready',
      'IM Engineering approved your request. You can sign in to the portal now.', null);
  exception when others then raise warning 'approve alert skipped: %', sqlerrm;
  end;
  return cid;
end $$;
revoke all on function public.portal_approve_request(uuid, uuid, text) from public, anon;
grant execute on function public.portal_approve_request(uuid, uuid, text) to authenticated;

-- the signed-in person has chosen their own password (after a login the admin made)
create or replace function public.portal_pw_changed()
returns void language sql security definer set search_path = ''
as $$ update public.portal_access set must_change_pw = false
      where email = (select lower(u.email) from auth.users u where u.id = auth.uid()) $$;
revoke all on function public.portal_pw_changed() from public, anon;
grant execute on function public.portal_pw_changed() to authenticated;

-- InstaPay (Dec 2026): the admin saves the company's InstaPay link, address and QR code in Settings;
-- clients see "Pay with InstaPay" on unpaid invoices and press "I've paid", which tells the admin.
-- An invoice only counts as paid once the admin adds the payment.
alter table public.portal_config add column if not exists instapay_link text;
alter table public.portal_config add column if not exists instapay_address text;
alter table public.portal_config add column if not exists instapay_qr text;
-- the client uploads the payment screenshot into clients/<company id>/payments/
drop policy if exists portal_files_client_pay on storage.objects;
create policy portal_files_client_pay on storage.objects for insert to authenticated
  with check (bucket_id = 'portal' and (storage.foldername(name))[1] = 'clients'
              and (storage.foldername(name))[2] = public.my_client_id()::text
              and (storage.foldername(name))[3] = 'payments');

create or replace function public.portal_set_instapay(p_link text, p_address text, p_qr text)
returns void language plpgsql security definer set search_path = ''
as $$
declare l text := nullif(trim(coalesce(p_link, '')), ''); a text := nullif(trim(coalesce(p_address, '')), ''); q text := nullif(coalesce(p_qr, ''), '');
begin
  if not public.is_admin() then raise exception 'Only the admin can change this'; end if;
  if l is not null and (l !~ '^https://[^\s<>"]+$' or length(l) > 500) then raise exception 'bad link'; end if;
  if a is not null and length(a) > 120 then raise exception 'bad address'; end if;
  if q is not null and (q !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$' or length(q) > 600000) then raise exception 'bad picture'; end if;
  update public.portal_config set instapay_link = l, instapay_address = a, instapay_qr = q, updated_at = now() where id;
end $$;
revoke all on function public.portal_set_instapay(text, text, text) from public, anon;
grant execute on function public.portal_set_instapay(text, text, text) to authenticated;

drop function if exists public.portal_paid_notice(uuid);
create or replace function public.portal_paid_notice(p_invoice uuid, p_proof text)
returns void language plpgsql security definer set search_path = ''
as $$
declare i public.invoices; co text; who text;
begin
  select v.* into i from public.invoices v
  join public.my_access() a on a.role = 'client' and a.client_id = v.client_id
  where v.id = p_invoice and not v.cancelled;
  if not found then raise exception 'invoice not found'; end if;
  if coalesce(p_proof, '') not like 'clients/' || i.client_id::text || '/payments/%' then raise exception 'screenshot needed'; end if;
  update public.invoices set paid_notice_at = now(), paid_proof_path = p_proof where id = i.id;
  select c.name into co from public.clients c where c.id = i.client_id;
  select coalesce(nullif(a.full_name, ''), a.email) into who from public.my_access() a limit 1;
  begin
    perform set_config('portal.cid', i.client_id::text, true);
    perform set_config('portal.sec', '', true);
    perform set_config('portal.ref', '', true);
    perform public.portal_email(
      coalesce((select array_agg(x.email) from public.portal_access x where x.role in ('admin', 'moderator') and x.active), '{}'),
      'A client says an invoice is paid',
      coalesce(who, 'A client') || ' from ' || coalesce(co, 'a company') || ' says they paid invoice ' || i.invoice_no
        || ' by InstaPay. Please check your InstaPay account and add the payment in the portal.',
      i.invoice_no || ', ' || i.amount::text || ' ' || i.currency);
  exception when others then raise warning 'paid notice alert skipped: %', sqlerrm;
  end;
end $$;
revoke all on function public.portal_paid_notice(uuid, text) from public, anon;
grant execute on function public.portal_paid_notice(uuid, text) to authenticated;

-- Pay tab (Dec 2026): a client pays the full balance or an amount they choose through InstaPay,
-- then sends the screenshot. The team with fee access sees it and marks it checked; the admin
-- still adds the payment itself, so nothing counts as paid until then.
create table if not exists public.payment_notices (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.clients(id) on delete cascade,
  project_id  uuid references public.projects(id) on delete set null,
  invoice_id  uuid references public.invoices(id) on delete set null,
  amount      numeric(14,2) not null check (amount > 0 and amount < 1000000000),
  currency    text not null default 'EGP' check (currency ~ '^[A-Z]{3}$'),
  proof_path  text not null,
  sent_by     text not null,
  handled     boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists payment_notices_client_idx on public.payment_notices (client_id, created_at desc);
alter table public.payment_notices enable row level security;
revoke all on public.payment_notices from anon, authenticated;
grant select, update (handled) on public.payment_notices to authenticated;
drop policy if exists pn_read on public.payment_notices;
create policy pn_read on public.payment_notices for select to authenticated
  using (client_id = public.my_client_id() or public.staff_can(client_id::text, 'money'));
drop policy if exists pn_handle on public.payment_notices;
create policy pn_handle on public.payment_notices for update to authenticated
  using (public.staff_can(client_id::text, 'money')) with check (public.staff_can(client_id::text, 'money'));

create or replace function public.portal_pay_notice(p_amount numeric, p_currency text, p_invoice uuid, p_project uuid, p_proof text)
returns void language plpgsql security definer set search_path = ''
as $$
declare cid uuid := public.my_client_id(); me text; co text; inv text;
begin
  if cid is null then raise exception 'clients only'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'bad amount'; end if;
  if coalesce(p_proof, '') not like 'clients/' || cid::text || '/payments/%' then raise exception 'screenshot needed'; end if;
  if p_invoice is not null and not exists (select 1 from public.invoices where id = p_invoice and client_id = cid) then raise exception 'invoice not found'; end if;
  if p_project is not null and not exists (select 1 from public.projects where id = p_project and client_id = cid) then raise exception 'project not found'; end if;
  select a.email, coalesce(nullif(a.full_name, ''), a.email) into me, co from public.my_access() a limit 1;
  insert into public.payment_notices (client_id, project_id, invoice_id, amount, currency, proof_path, sent_by)
  values (cid, p_project, p_invoice, round(p_amount, 2), upper(coalesce(nullif(p_currency, ''), 'EGP')), p_proof, me);
  if p_invoice is not null then
    update public.invoices set paid_notice_at = now(), paid_proof_path = p_proof where id = p_invoice;
    select invoice_no into inv from public.invoices where id = p_invoice;
  end if;
  begin
    perform set_config('portal.cid', cid::text, true);
    perform set_config('portal.sec', '', true);
    perform set_config('portal.ref', '', true);
    perform public.portal_email(
      coalesce((select array_agg(x.email) from public.portal_access x where x.role in ('admin', 'moderator') and x.active), '{}'),
      'A client sent an InstaPay payment',
      co || ' from ' || coalesce((select name from public.clients where id = cid), 'a company') || ' says they paid '
        || round(p_amount, 2)::text || ' ' || upper(coalesce(nullif(p_currency, ''), 'EGP')) || ' by InstaPay'
        || coalesce(' for invoice ' || inv, '') || '. Please check your InstaPay account and add the payment in the portal.',
      round(p_amount, 2)::text || ' ' || upper(coalesce(nullif(p_currency, ''), 'EGP')));
  exception when others then raise warning 'pay notice alert skipped: %', sqlerrm;
  end;
end $$;
revoke all on function public.portal_pay_notice(numeric, text, uuid, uuid, text) from public, anon;
grant execute on function public.portal_pay_notice(numeric, text, uuid, uuid, text) to authenticated;

-- Client files (Dec 2026): a client can add its own files in the Files tab, filed under one
-- project or under General (all projects). They go in clients/<company id>/shared/; the usual
-- file alert tells the team who see that company.
drop policy if exists docs_insert_client_own on public.documents;
create policy docs_insert_client_own on public.documents for insert to authenticated
  with check (area = 'client' and client_id = public.my_client_id() and request_id is null and category = 'client'
              and (storage_path is null or storage_path like 'clients/' || client_id::text || '/shared/%'));
drop policy if exists portal_files_client_shared on storage.objects;
create policy portal_files_client_shared on storage.objects for insert to authenticated
  with check (bucket_id = 'portal' and (storage.foldername(name))[1] = 'clients'
              and (storage.foldername(name))[2] = public.my_client_id()::text
              and (storage.foldername(name))[3] = 'shared');

-- the existing file alert already tells the team, so no second alert here
drop trigger if exists documents_client_file on public.documents;
drop function if exists public.client_file_added();

-- Automatic messages to clients (Dec 2026), both on unless the admin turns them off in Settings:
--  * payment reminders: 3 days before an invoice is due, the day after, then once a week while late
--  * a weekly summary every Sunday morning: what is waiting on them and what happened that week
alter table public.portal_config add column if not exists pay_reminders boolean not null default true;
alter table public.portal_config add column if not exists weekly_summary boolean not null default true;
create table if not exists public.invoice_reminders (
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  kind       text not null,
  sent_at    timestamptz not null default now(),
  primary key (invoice_id, kind)
);
alter table public.invoice_reminders enable row level security;
revoke all on public.invoice_reminders from anon, authenticated;

create or replace function public.portal_set_auto(p_reminders boolean, p_weekly boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Only the admin can change this'; end if;
  update public.portal_config set pay_reminders = coalesce(p_reminders, true), weekly_summary = coalesce(p_weekly, true),
    updated_at = now() where id;
end $$;
revoke all on function public.portal_set_auto(boolean, boolean) from public, anon;
grant execute on function public.portal_set_auto(boolean, boolean) to authenticated;

create or replace function public.portal_pay_reminders()
returns int language plpgsql security definer set search_path = ''
as $$
declare
  r record; n int := 0; d date := (now() at time zone 'Africa/Cairo')::date; k text; late int; amt text;
begin
  if not coalesce((select c.pay_reminders from public.portal_config c where c.id), true) then return 0; end if;
  for r in
    select i.id, i.client_id, i.project_id, i.invoice_no, i.due_date, i.currency,
           i.amount - coalesce((select sum(p.amount) from public.payments p where p.invoice_id = i.id), 0) as bal
      from public.invoices i
     where not i.cancelled and i.due_date is not null and i.paid_notice_at is null
       and i.due_date between d - 400 and d + 3
  loop
    if r.bal <= 0.004 then continue; end if;
    late := d - r.due_date;
    k := case when late = -3 then 'soon' when late >= 1 and late % 7 = 1 then 'late:' || d::text end;
    if k is null then continue; end if;
    insert into public.invoice_reminders (invoice_id, kind) values (r.id, k) on conflict do nothing;
    if not found then continue; end if;
    amt := to_char(r.bal, 'FM999,999,999,990.00') || ' ' || r.currency;
    begin
      perform set_config('portal.cid', r.client_id::text, true);
      perform set_config('portal.sec', 'pay', true);
      perform set_config('portal.ref', '', true);
      if k = 'soon' then
        perform public.portal_email(public.client_emails(r.client_id, r.project_id),
          'Invoice ' || r.invoice_no || ' is due on ' || to_char(r.due_date, 'DD Mon'),
          'A reminder from IM Engineering: invoice ' || r.invoice_no || ' is due on ' || to_char(r.due_date, 'DD Mon YYYY') || '.',
          amt || ' is left to pay. You can pay it from the Pay tab in the portal.');
      else
        perform public.portal_email(public.client_emails(r.client_id, r.project_id),
          'Invoice ' || r.invoice_no || ' is past its due date',
          'A reminder from IM Engineering: invoice ' || r.invoice_no || ' was due on ' || to_char(r.due_date, 'DD Mon YYYY') || '.',
          'It was due on ' || to_char(r.due_date, 'DD Mon') || ', and ' || amt || ' is left to pay. You can pay it from the Pay tab in the portal.');
      end if;
      n := n + 1;
    exception when others then raise warning 'payment reminder skipped: %', sqlerrm;
    end;
  end loop;
  return n;
end $$;
revoke all on function public.portal_pay_reminders() from public, anon, authenticated;

create or replace function public.portal_weekly_summary()
returns int language plpgsql security definer set search_path = ''
as $$
declare
  a record; n int := 0; since timestamptz := now() - interval '7 days'; lim uuid[];
  w_data int; w_sub int; w_rfi int; w_vo int; w_snag int; w_inv int; upd int; done int; lines text[]; first text;
begin
  if not coalesce((select c.weekly_summary from public.portal_config c where c.id), true) then return 0; end if;
  for a in select x.email, x.client_id from public.portal_access x where x.active and x.role = 'client' and x.client_id is not null loop
    select array_agg(ap.project_id) into lim from public.access_projects ap where ap.email = a.email and ap.client_id = a.client_id;
    select count(*) into w_data from public.data_requests t where t.client_id = a.client_id and t.status = 'open'
      and (lim is null or t.project_id is null or t.project_id = any(lim));
    select count(*) into w_sub from public.submittals t where t.client_id = a.client_id and t.status = 'submitted'
      and (lim is null or t.project_id is null or t.project_id = any(lim));
    select count(*) into w_rfi from public.rfis t where t.client_id = a.client_id and t.status = 'open' and not t.from_client
      and (lim is null or t.project_id is null or t.project_id = any(lim));
    select count(*) into w_vo from public.variations t where t.client_id = a.client_id and t.status = 'pending'
      and (lim is null or t.project_id is null or t.project_id = any(lim));
    select count(*) into w_snag from public.snags t where t.client_id = a.client_id and t.status = 'fixed'
      and (lim is null or t.project_id is null or t.project_id = any(lim));
    select count(*) into w_inv from public.invoices i where i.client_id = a.client_id and not i.cancelled
      and i.amount - coalesce((select sum(p.amount) from public.payments p where p.invoice_id = i.id), 0) > 0.004
      and (lim is null or i.project_id is null or i.project_id = any(lim));
    select count(*) into upd from public.site_updates t where t.client_id = a.client_id and t.created_at >= since
      and (lim is null or t.project_id is null or t.project_id = any(lim));
    select count(*) into done from public.submittals t where t.client_id = a.client_id and t.created_at >= since
      and (lim is null or t.project_id is null or t.project_id = any(lim));
    lines := array_remove(array[
      case when w_sub > 0 then w_sub || ' submittal' || case when w_sub > 1 then 's' else '' end || ' to review' end,
      case when w_data > 0 then w_data || ' data request' || case when w_data > 1 then 's' else '' end || ' to answer' end,
      case when w_rfi > 0 then w_rfi || ' RFI' || case when w_rfi > 1 then 's' else '' end || ' to answer' end,
      case when w_vo > 0 then w_vo || ' variation' || case when w_vo > 1 then 's' else '' end || ' to approve' end,
      case when w_snag > 0 then w_snag || ' fixed snag' || case when w_snag > 1 then 's' else '' end || ' to check' end,
      case when w_inv > 0 then w_inv || ' unpaid invoice' || case when w_inv > 1 then 's' else '' end end], null);
    if cardinality(lines) = 0 and upd = 0 and done = 0 then continue; end if;
    first := case when cardinality(lines) > 0 then 'Waiting on you: ' || array_to_string(lines, ', ') || '.'
                  else 'Nothing is waiting on you this week.' end;
    begin
      perform set_config('portal.cid', a.client_id::text, true);
      perform set_config('portal.sec', 'dash', true);
      perform set_config('portal.ref', '', true);
      perform public.portal_email(array[a.email], 'Your week with IM Engineering',
        'Here is your weekly summary from IM Engineering.',
        first || ' This week: ' || upd || ' site update' || case when upd = 1 then '' else 's' end
          || ' and ' || done || ' new submittal' || case when done = 1 then '' else 's' end || '.');
      n := n + 1;
    exception when others then raise warning 'weekly summary skipped: %', sqlerrm;
    end;
  end loop;
  return n;
end $$;
revoke all on function public.portal_weekly_summary() from public, anon, authenticated;

-- run them on a schedule: every day at 9:00 and Sundays at 9:05, Cairo time (07:00 and 07:05 UTC)
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.unschedule(jobid) from cron.job where jobname in ('portal-pay-reminders', 'portal-weekly-summary');
    perform cron.schedule('portal-pay-reminders', '0 7 * * *', 'select public.portal_pay_reminders()');
    perform cron.schedule('portal-weekly-summary', '5 7 * * 0', 'select public.portal_weekly_summary()');
  end if;
end $$;

-- Alerts from the admin (Dec 2026): the admin sends a title and message to chosen people,
-- a company or everyone. It lands in their Notifications tab and goes to their phones where
-- they turned notifications on (and by email once email is set up, as other alerts do).
create table if not exists public.portal_alerts (
  id         bigserial primary key,
  sent_by    text not null,
  title      text not null check (length(trim(title)) between 1 and 120),
  body       text check (body is null or length(body) <= 2000),
  target     text,
  recipients text[] not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.portal_alerts enable row level security;
revoke all on public.portal_alerts from anon, authenticated;

drop function if exists public.portal_send_alert(text[], text, text, text);
create or replace function public.portal_send_alert(p_emails text[], p_title text, p_body text, p_target text, p_section text default null)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  recips text[];
  me text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if not public.is_admin() then raise exception 'Only the admin can send alerts'; end if;
  if length(trim(coalesce(p_title, ''))) = 0 then raise exception 'Write a title'; end if;
  select coalesce(array_agg(distinct a.email), '{}') into recips
  from public.portal_access a
  where a.active and a.email = any (select lower(trim(x)) from unnest(coalesce(p_emails, '{}')) x);
  if cardinality(recips) = 0 then raise exception 'Choose at least one person'; end if;
  perform set_config('portal.cid', '', true);
  perform set_config('portal.sec', case when p_section in ('pay', 'work', 'files', 'rfis', 'data', 'submittals') then p_section else '' end, true);
  perform set_config('portal.ref', '', true);
  perform public.portal_email(recips, left(trim(p_title), 120), left(trim(p_title), 120), nullif(left(trim(coalesce(p_body, '')), 2000), ''));
  insert into public.portal_alerts (sent_by, title, body, target, recipients)
  values (me, left(trim(p_title), 120), nullif(left(trim(coalesce(p_body, '')), 2000), ''), left(p_target, 200), recips);
  return cardinality(recips);
end $$;
revoke all on function public.portal_send_alert(text[], text, text, text, text) from public, anon;
grant execute on function public.portal_send_alert(text[], text, text, text, text) to authenticated;

create or replace function public.portal_alerts_list()
returns table (id bigint, title text, body text, target text, recipients text[], created_at timestamptz)
language sql stable security definer set search_path = ''
as $$ select id, title, body, target, recipients, created_at from public.portal_alerts
      where public.is_admin() order by created_at desc limit 50 $$;
revoke all on function public.portal_alerts_list() from public, anon;
grant execute on function public.portal_alerts_list() to authenticated;

-- Delete my account (Dec 2026, for the app stores): anyone but the admin can delete their own
-- sign-in and account details from Settings. Files and messages they shared stay with the project.
-- The admin hears about it in Notifications.
create or replace function public.portal_delete_me()
returns void language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  me text;
  who text;
  admins text[];
begin
  if uid is null then raise exception 'Not signed in'; end if;
  select lower(u.email) into me from auth.users u where u.id = uid;
  if me is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from public.portal_access a where a.email = me and a.role = 'admin') then
    raise exception 'The admin account cannot be deleted here';
  end if;
  select coalesce(nullif(trim(a.full_name), ''), me) || coalesce(' (' || c.name || ')', '') into who
  from public.portal_access a left join public.clients c on c.id = a.client_id where a.email = me;
  select coalesce(array_agg(a.email), '{}') into admins from public.portal_access a where a.role = 'admin' and a.active;
  delete from public.push_subscriptions where email = me;
  delete from public.portal_prefs where email = me;
  delete from public.portal_notifications where email = me;
  delete from public.access_requests where email = me;
  delete from public.portal_access where email = me;
  delete from auth.users where id = uid;
  if cardinality(admins) > 0 then
    perform set_config('portal.cid', '', true);
    perform set_config('portal.sec', 'accounts', true);
    perform set_config('portal.ref', '', true);
    perform public.portal_email(admins, 'An account was deleted', coalesce(who, me) || ' deleted their portal account.',
      coalesce(who, me) || ' (' || me || ') deleted their portal account from Settings.');
  end if;
end $$;
revoke all on function public.portal_delete_me() from public, anon;
grant execute on function public.portal_delete_me() to authenticated;

-- Welcome tour once per person (Dec 2026): remembered on the account, not only on the device,
-- so it shows on someone's first sign-in and not again on another phone or after signing out.
alter table public.portal_prefs add column if not exists tour_seen boolean not null default false;
create or replace function public.portal_tour_seen()
returns void language sql security definer set search_path = ''
as $$
  insert into public.portal_prefs (email, tour_seen)
  select lower(u.email), true from auth.users u where u.id = auth.uid()
  on conflict (email) do update set tour_seen = true, updated_at = now()
$$;
revoke all on function public.portal_tour_seen() from public, anon;
grant execute on function public.portal_tour_seen() to authenticated;
-- everyone who has already signed in has had the tour
insert into public.portal_prefs (email, tour_seen)
select lower(u.email), true from auth.users u where u.last_sign_in_at is not null and u.email is not null
on conflict (email) do update set tour_seen = true;

-- 5. First admin -----------------------------------------------------------------
-- The company owner's work email. Their login is created in Authentication, Users.

insert into public.portal_access (email, full_name, role)
values ('muhannad.ramlawi@imengineering.net', 'Muhannad El Ramlawi', 'admin')
on conflict (email) do nothing;


-- 4h. Website visit counts ---------------------------------------------------------
-- The public website (not the portal) adds to a daily total per page. Nothing about the visitor
-- is stored: no name, IP address, cookie or identifier. Only the admin can read the totals.
create table if not exists public.site_visits (
  day      date not null,
  path     text not null check (length(path) <= 120),
  views    bigint not null default 0,
  visitors bigint not null default 0,
  primary key (day, path)
);
alter table public.site_visits enable row level security;
revoke all on public.site_visits from anon, authenticated;

-- p_new is true for a browser's first page of the day. Days are Cairo days.
-- Limits (200 pages and 50,000 views a day) keep a script from filling the database.
create or replace function public.count_visit(p_path text, p_new boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  d date := (now() at time zone 'Africa/Cairo')::date;
begin
  if p_path is null or p_path !~ '^/(ar/)?([a-z0-9-]{1,80}(\.html)?)?$' then return; end if;
  if (select coalesce(sum(views), 0) from public.site_visits where day = d) >= 50000 then return; end if;
  if not exists (select 1 from public.site_visits where day = d and path = p_path)
     and (select count(*) from public.site_visits where day = d) >= 200 then return; end if;
  insert into public.site_visits as v (day, path, views, visitors)
  values (d, p_path, 1, case when p_new is true then 1 else 0 end)
  on conflict (day, path) do update
    set views = v.views + 1, visitors = v.visitors + excluded.visitors;
end $$;
revoke all on function public.count_visit(text, boolean) from public;
grant execute on function public.count_visit(text, boolean) to anon, authenticated;

-- The admin's dashboard card: today, the last 7 and 30 days, each recent day and the top pages.
create or replace function public.site_visit_stats()
returns jsonb language sql stable security definer set search_path = ''
as $$
  with t as (select (now() at time zone 'Africa/Cairo')::date as today),
  m as (select v.* from public.site_visits v, t where v.day > t.today - 30)
  select case when public.is_admin() then jsonb_build_object(
    'since',  (select min(day) from public.site_visits),
    'today',  (select coalesce(sum(m.visitors), 0) from m, t where m.day = t.today),
    'week',   (select coalesce(sum(m.visitors), 0) from m, t where m.day > t.today - 7),
    'month',  (select coalesce(sum(visitors), 0) from m),
    'views',  (select coalesce(sum(views), 0) from m),
    'days',   (select jsonb_agg(jsonb_build_object('day', g.d::date, 'visitors', coalesce(x.v, 0), 'views', coalesce(x.w, 0)) order by g.d desc)
               from t cross join lateral generate_series(t.today - 6, t.today, interval '1 day') as g(d)
               left join (select day, sum(visitors) as v, sum(views) as w from m group by day) x on x.day = g.d::date),
    'pages',  (select coalesce(jsonb_agg(jsonb_build_object('path', p.path, 'views', p.n) order by p.n desc, p.path), '[]'::jsonb)
               from (select path, sum(views) as n from m group by path order by 2 desc, path limit 5) p)
  ) end
$$;
revoke all on function public.site_visit_stats() from public, anon;
grant execute on function public.site_visit_stats() to authenticated;

-- Invoicing (Dec 2026): line items and bill-to details, the certificate settings, and sending.
-- Only the admin creates, changes and records. Nothing is emailed or notified unless the admin presses the button.
alter table public.invoices add column if not exists items jsonb not null default '[]'::jsonb;
alter table public.invoices add column if not exists note text;
alter table public.invoices add column if not exists bill_to text;
alter table public.invoices add column if not exists bill_email text;
alter table public.invoices add column if not exists po_number text;
alter table public.invoices add column if not exists sent_at timestamptz;
alter table public.invoices add column if not exists notified_at timestamptz;
alter table public.portal_config add column if not exists invoice_info jsonb not null default '{}'::jsonb;

drop policy if exists invoices_write on public.invoices;
create policy invoices_write on public.invoices for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists payments_write on public.payments;
create policy payments_write on public.payments for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- a new invoice alerts nobody by itself
drop trigger if exists invoices_alert on public.invoices;

create or replace function public.portal_invoice_alert(p_invoice uuid)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  inv public.invoices;
  recips text[];
begin
  if not public.is_admin() then raise exception 'Only the admin can send alerts'; end if;
  select * into inv from public.invoices where id = p_invoice;
  if not found then raise exception 'No such invoice'; end if;
  recips := public.client_emails(inv.client_id, inv.project_id);
  if coalesce(cardinality(recips), 0) = 0 then return 0; end if;
  perform set_config('portal.cid', inv.client_id::text, true);
  perform set_config('portal.sec', 'work', true);
  perform set_config('portal.ref', '', true);
  perform public.portal_email(recips, 'New invoice ' || inv.invoice_no || ' from IM Engineering',
    'IM Engineering has added a new invoice to your portal.',
    'Invoice ' || inv.invoice_no || ': ' || to_char(inv.amount, 'FM999,999,999,990.00') || ' ' || inv.currency
      || coalesce(', due ' || to_char(inv.due_date, 'DD Mon YYYY'), ''));
  update public.invoices set notified_at = now() where id = p_invoice;
  return cardinality(recips);
end $$;
revoke all on function public.portal_invoice_alert(uuid) from public, anon;
grant execute on function public.portal_invoice_alert(uuid) to authenticated;

create or replace function public.portal_set_invoice_info(p_info jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Only the admin can change invoice settings'; end if;
  update public.portal_config set invoice_info = jsonb_build_object(
      'company', left(coalesce(p_info ->> 'company', ''), 500),
      'payment', left(coalesce(p_info ->> 'payment', ''), 1000),
      'footer', left(coalesce(p_info ->> 'footer', ''), 200)),
    updated_at = now() where id;
end $$;
revoke all on function public.portal_set_invoice_info(jsonb) from public, anon;
grant execute on function public.portal_set_invoice_info(jsonb) to authenticated;

-- email a certificate with its PDF attached; returns null while email sending has no key
create or replace function public.portal_invoice_email(p_invoice uuid, p_to text[], p_subject text, p_message text, p_pdf text)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  api_key text;
  inv public.invoices;
  tos text[];
  html text;
  req bigint;
begin
  if not public.is_admin() then raise exception 'Only the admin can send invoices'; end if;
  select * into inv from public.invoices where id = p_invoice;
  if not found then raise exception 'No such invoice'; end if;
  select coalesce(array_agg(distinct lower(trim(x))), '{}') into tos from unnest(coalesce(p_to, '{}')) x
    where trim(x) ~ '^[^@[:space:],;<>]+@[^@[:space:],;<>]+[.][^@[:space:],;<>]+$';
  if cardinality(tos) = 0 or cardinality(tos) > 5 then raise exception 'Check the email addresses'; end if;
  if length(coalesce(p_pdf, '')) not between 100 and 8000000 then raise exception 'The PDF is missing or too large'; end if;
  select decrypted_secret into api_key from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  if api_key is null then return null; end if;
  html := '<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1a1a;max-width:560px">'
       || '<p style="font-size:18px;font-weight:bold;margin:0 0 12px">Payment Certificate from IM Engineering</p>'
       || '<p style="border-left:4px solid #D62027;padding:8px 12px;background:#f5f5f5">Certificate '
       || public.html_text(inv.invoice_no) || '<br><b>' || to_char(inv.amount, 'FM999,999,999,990.00') || ' ' || public.html_text(inv.currency) || '</b>'
       || coalesce('<br>Due ' || to_char(inv.due_date, 'DD Mon YYYY'), '') || '</p>'
       || '<p>' || replace(public.html_text(left(coalesce(p_message, ''), 2000)), chr(10), '<br>') || '</p>'
       || '<p>The certificate is attached as a PDF.</p>'
       || '<p><a href="https://imengineering.net/portal/" style="background:#D62027;color:#fff;padding:10px 18px;text-decoration:none;border-radius:4px;display:inline-block">Open the portal</a></p></div>';
  select net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || api_key, 'Content-Type', 'application/json'),
    body := jsonb_build_object('from', 'IM Engineering <portal@imengineering.net>', 'reply_to', 'info@imengineering.net',
      'to', to_jsonb(tos),
      'subject', left(coalesce(nullif(trim(p_subject), ''), 'Payment Certificate from IM Engineering'), 150),
      'html', html,
      'attachments', jsonb_build_array(jsonb_build_object(
        'filename', 'Payment-Certificate-' || regexp_replace(inv.invoice_no, '[^A-Za-z0-9._-]+', '-', 'g') || '.pdf',
        'content', p_pdf))),
    timeout_milliseconds := 15000) into req;
  return req;
end $$;
revoke all on function public.portal_invoice_email(uuid, text[], text, text, text) from public, anon;
grant execute on function public.portal_invoice_email(uuid, text[], text, text, text) to authenticated;

-- what the mail service answered; the invoice is marked sent only when it accepted it
create or replace function public.portal_invoice_email_status(p_invoice uuid, p_request bigint)
returns integer language plpgsql security definer set search_path = ''
as $$
declare code integer;
begin
  if not public.is_admin() then raise exception 'Only the admin can see this'; end if;
  select r.status_code into code from net._http_response r where r.id = p_request;
  if code between 200 and 299 then update public.invoices set sent_at = now() where id = p_invoice; end if;
  return code;
end $$;
revoke all on function public.portal_invoice_email_status(uuid, bigint) from public, anon;
grant execute on function public.portal_invoice_email_status(uuid, bigint) to authenticated;

-- Price list for invoices (admin only). The prices live only in the database, never in this public file.
create table if not exists public.price_items (
  id         uuid primary key default gen_random_uuid(),
  section    text,
  name       text not null check (length(trim(name)) between 1 and 200),
  unit       text,
  price      numeric(14,2) not null check (price >= 0),
  currency   text not null default 'EGP',
  suggested  boolean not null default false,
  sort       integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.price_items enable row level security;
revoke all on public.price_items from anon, authenticated;
grant select, insert, update, delete on public.price_items to authenticated;
drop policy if exists price_items_admin on public.price_items;
create policy price_items_admin on public.price_items for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- "See invoices only": a team member may view, never change, the invoices and payments of the
-- companies and projects they work on, without seeing fees. Whoever sees fees already sees them.
alter table public.portal_access add column if not exists can_invoices boolean not null default false;

create or replace function public.staff_can(cid text, perm text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select case
      when a.role in ('admin', 'moderator') then exists (select 1 from public.clients c where c.id::text = cid)
      when a.role <> 'staff' then false
      when not (a.all_clients and exists (select 1 from public.clients c where c.id::text = cid))
           and not exists (select 1 from public.staff_clients s where s.email = a.email and s.client_id::text = cid)
        then false
      else case perm
        when 'view'     then true
        when 'work'     then a.can_work
        when 'files'    then a.can_files
        when 'money'    then a.can_money
        when 'invoices' then a.can_money or a.can_invoices
        when 'finance'  then a.can_finance and a.can_money
        when 'requests' then a.can_requests
        when 'contacts' then a.can_contacts
        else false end
    end
    from public.my_access() a), false)
$$;

drop policy if exists invoices_read on public.invoices;
create policy invoices_read on public.invoices for select to authenticated
  using (public.staff_can(client_id::text, 'invoices') or client_id = public.my_client_id());
drop policy if exists payments_read on public.payments;
create policy payments_read on public.payments for select to authenticated
  using (public.staff_can(client_id::text, 'invoices') or client_id = public.my_client_id());

-- whether the Invoices tab shows for the signed-in team member
create or replace function public.portal_can_invoices()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((select a.role in ('admin', 'moderator') or (a.role = 'staff' and (a.can_money or a.can_invoices))
                   from public.my_access() a), false)
$$;
revoke all on function public.portal_can_invoices() from public, anon;
grant execute on function public.portal_can_invoices() to authenticated;

-- A discount on the whole invoice (a percentage or an amount); item discounts are kept with the items.
alter table public.invoices add column if not exists discount_kind text not null default 'amount' check (discount_kind in ('amount', 'percent'));
alter table public.invoices add column if not exists discount_value numeric(14,2) not null default 0 check (discount_value >= 0);

-- Quotations and contracts (Dec 2026). Only the admin writes them; a client sees the ones sent to their company.
-- Their wording lives in doc_templates, in the database only.
create table if not exists public.billing_docs (
  id             uuid primary key default gen_random_uuid(),
  kind           text not null check (kind in ('quote', 'contract')),
  doc_no         text not null check (length(trim(doc_no)) between 1 and 40),
  client_id      uuid not null references public.clients (id) on delete cascade,
  doc_date       date not null default current_date,
  valid_until    date,
  project        text,
  currency       text not null default 'EGP',
  items          jsonb not null default '[]'::jsonb,
  discount_kind  text not null default 'amount' check (discount_kind in ('amount', 'percent')),
  discount_value numeric(14,2) not null default 0 check (discount_value >= 0),
  amount         numeric(14,2) not null check (amount >= 0),
  bill_to        text,
  bill_email     text,
  note           text,
  data           jsonb not null default '{}'::jsonb,
  shared_at      timestamptz,
  sent_at        timestamptz,
  notified_at    timestamptz,
  created_at     timestamptz not null default now(),
  unique (kind, doc_no)
);
alter table public.billing_docs enable row level security;
revoke all on public.billing_docs from anon, authenticated;
grant select, insert, update, delete on public.billing_docs to authenticated;
drop policy if exists billing_docs_admin on public.billing_docs;
create policy billing_docs_admin on public.billing_docs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists billing_docs_client on public.billing_docs;
create policy billing_docs_client on public.billing_docs for select to authenticated
  using (shared_at is not null and client_id = public.my_client_id());

create table if not exists public.doc_templates (
  kind text primary key check (kind in ('quote', 'contract', 'consultant')),
  body text not null
);
alter table public.doc_templates enable row level security;
revoke all on public.doc_templates from anon, authenticated;
grant select, insert, update on public.doc_templates to authenticated;
drop policy if exists doc_templates_admin on public.doc_templates;
create policy doc_templates_admin on public.doc_templates for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- The email's "View" button opens one document without signing in. Each link carries a long random key,
-- only the database knows which document it opens, and the admin can turn it off.
create table if not exists public.share_links (
  token      text primary key,
  kind       text not null check (kind in ('invoice', 'quote', 'contract')),
  doc_id     uuid not null,
  created_at timestamptz not null default now(),
  unique (kind, doc_id)
);
alter table public.share_links enable row level security;
revoke all on public.share_links from anon, authenticated;
grant select, delete on public.share_links to authenticated;
drop policy if exists share_links_admin on public.share_links;
create policy share_links_admin on public.share_links for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- what the holder of a link may read: only what is printed on that one document
create or replace function public.portal_shared_doc(p_token text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  l public.share_links;
  i public.invoices;
  d public.billing_docs;
begin
  if coalesce(length(p_token), 0) <> 64 then return null; end if;
  select * into l from public.share_links where token = p_token;
  if not found then return null; end if;
  if l.kind = 'invoice' then
    select * into i from public.invoices where id = l.doc_id;
    if not found then return null; end if;
    return jsonb_build_object('kind', 'invoice',
      'inv', jsonb_build_object('invoice_no', i.invoice_no, 'issue_date', i.issue_date, 'due_date', i.due_date, 'po_number', i.po_number,
        'amount', i.amount, 'currency', i.currency, 'items', i.items, 'discount_kind', i.discount_kind, 'discount_value', i.discount_value,
        'note', i.note, 'bill_to', i.bill_to, 'bill_email', i.bill_email, 'description', i.description, 'cancelled', i.cancelled),
      'payments', (select coalesce(jsonb_agg(jsonb_build_object('paid_on', p.paid_on, 'amount', p.amount, 'method', p.method)), '[]'::jsonb)
        from public.payments p where p.invoice_id = i.id),
      'client', (select jsonb_build_object('name', c.name, 'name_ar', c.name_ar) from public.clients c where c.id = i.client_id),
      'info', (select g.invoice_info from public.portal_config g where g.id),
      'instapay', (select jsonb_build_object('instapay_link', g.instapay_link, 'instapay_address', g.instapay_address, 'instapay_qr', g.instapay_qr)
        from public.portal_config g where g.id));
  end if;
  select * into d from public.billing_docs where id = l.doc_id and kind = l.kind;
  if not found then return null; end if;
  return jsonb_build_object('kind', d.kind, 'id', d.id,
    'signed', (select jsonb_build_object('name', s.signer_name, 'at', s.signed_at) from public.doc_signatures s where s.doc_id = d.id and s.method <> 'upload'),
    'rec', jsonb_build_object('kind', d.kind, 'doc_no', d.doc_no, 'doc_date', d.doc_date, 'valid_until', d.valid_until, 'project', d.project,
      'currency', d.currency, 'items', d.items, 'discount_kind', d.discount_kind, 'discount_value', d.discount_value, 'amount', d.amount,
      'bill_to', d.bill_to, 'bill_email', d.bill_email, 'note', d.note, 'data', d.data));
end $$;
revoke all on function public.portal_shared_doc(text) from public;
grant execute on function public.portal_shared_doc(text) to anon, authenticated;

-- One send for an invoice, quotation or contract: a portal notification to the ticked logins and an email
-- with the PDF to the ticked addresses. Works with automatic alert emails on or off.
create or replace function public.portal_send(p_kind text, p_id uuid, p_email text[], p_notify text[],
  p_subject text, p_message text, p_pdf text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  d record;
  t_name text;
  paid numeric := 0;
  due numeric;
  logins text[];
  who text[];
  tos text[];
  api_key text;
  sub numeric;
  off numeric;
  rows_html text;
  sums text;
  link text;
  html text;
  req bigint;
  said text;
  key text;
  cfg public.portal_config;
  pay_link text;
  pay_html text := '';
begin
  if not public.is_admin() then raise exception 'Only the admin can send'; end if;
  if p_kind = 'invoice' then
    select i.client_id, i.project_id, i.invoice_no as no, i.amount, i.currency, i.issue_date as day, i.due_date as due,
      i.items, i.discount_kind, i.discount_value, i.description as title
      into d from public.invoices i where i.id = p_id and not coalesce(i.cancelled, false);
    t_name := 'Payment Certificate';
  elsif p_kind in ('quote', 'contract') then
    select x.client_id, null::uuid as project_id, x.doc_no as no, x.amount, x.currency, x.doc_date as day, x.valid_until as due,
      x.items, x.discount_kind, x.discount_value, x.project as title
      into d from public.billing_docs x where x.id = p_id and x.kind = p_kind;
    t_name := case p_kind when 'quote' then 'Quotation' else 'Services Agreement' end;
  end if;
  if t_name is null or d.client_id is null then raise exception 'No such document'; end if;
  if p_kind = 'invoice' then
    select coalesce(sum(p.amount), 0) into paid from public.payments p where p.invoice_id = p_id;
  end if;
  due := greatest(d.amount - paid, 0);

  select coalesce(array_agg(lower(x)), '{}') into logins from unnest(public.client_emails(d.client_id, d.project_id)) x;
  select coalesce(array_agg(distinct lower(trim(x))), '{}') into who
    from unnest(coalesce(p_notify, '{}')) x where lower(trim(x)) = any(logins);
  select coalesce(array_agg(distinct lower(trim(x))), '{}') into tos from unnest(coalesce(p_email, '{}')) x
    where trim(x) ~ '^[^@[:space:],;<>]+@[^@[:space:],;<>]+[.][^@[:space:],;<>]+$';
  if cardinality(tos) > 6 then raise exception 'Too many email addresses'; end if;
  if cardinality(tos) = 0 and cardinality(who) = 0 then raise exception 'Nobody to send to'; end if;

  said := d.currency || ' ' || to_char(case when p_kind = 'invoice' and due > 0 then due else d.amount end, 'FM999,999,999,990.00')
    || case when p_kind = 'invoice' and due <= 0 then ', paid'
            when d.due is not null then case p_kind when 'quote' then ', valid until ' else ', due ' end || to_char(d.due, 'DD Mon YYYY')
            else '' end;

  if cardinality(who) > 0 then
    perform set_config('portal.cid', d.client_id::text, true);
    perform set_config('portal.sec', 'pay', true);
    perform set_config('portal.ref', 'doc:' || p_kind || '-' || p_id::text, true);
    perform set_config('portal.noemail', 'on', true);
    perform public.portal_email(who, t_name || ' ' || d.no || ' from IM Engineering', 'Open it in the portal.', said);
    perform set_config('portal.noemail', 'off', true);
    perform set_config('portal.ref', '', true);
  end if;

  if cardinality(tos) > 0 then
    if length(coalesce(p_pdf, '')) not between 100 and 8000000 then raise exception 'The PDF is missing or too large'; end if;
    select decrypted_secret into api_key from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  end if;

  if api_key is not null then
    select coalesce(sum(round(coalesce((l ->> 'price')::numeric, 0) * coalesce((l ->> 'qty')::numeric, 0)
        * (1 - coalesce((l ->> 'disc')::numeric, 0) / 100), 2)), 0),
      string_agg('<tr><td style="padding:8px 0;border-bottom:1px solid #e5e5e5">' || public.html_text(coalesce(l ->> 'name', ''))
        || case when coalesce(l ->> 'detail', '') <> '' then '<br><span style="color:#777;font-size:13px">' || public.html_text(l ->> 'detail') || '</span>' else '' end
        || '</td><td align="right" valign="top" style="padding:8px 6px;border-bottom:1px solid #e5e5e5">' || public.html_text(coalesce(l ->> 'qty', '1'))
        || '</td><td align="right" valign="top" style="padding:8px 0;border-bottom:1px solid #e5e5e5;white-space:nowrap">'
        || to_char(round(coalesce((l ->> 'price')::numeric, 0) * coalesce((l ->> 'qty')::numeric, 0) * (1 - coalesce((l ->> 'disc')::numeric, 0) / 100), 2), 'FM999,999,999,990.00')
        || '</td></tr>', '' order by n)
      into sub, rows_html
      from jsonb_array_elements(coalesce(d.items, '[]'::jsonb)) with ordinality as t(l, n);
    off := case when d.discount_kind = 'percent' then round(sub * least(coalesce(d.discount_value, 0), 100) / 100, 2)
                else least(sub, coalesce(d.discount_value, 0)) end;
    -- invoices saved without items, or edited since, show as one line so the figures always add up
    if rows_html is null or abs(sub - off - d.amount) >= 0.01 then
      rows_html := '<tr><td style="padding:8px 0;border-bottom:1px solid #e5e5e5">' || public.html_text(coalesce(d.title, t_name || ' ' || d.no))
        || '</td><td align="right" style="padding:8px 6px;border-bottom:1px solid #e5e5e5">1</td><td align="right" style="padding:8px 0;border-bottom:1px solid #e5e5e5">'
        || to_char(d.amount, 'FM999,999,999,990.00') || '</td></tr>';
      sub := d.amount; off := 0;
    end if;
    sums := case when off > 0 then '<tr><td colspan="2" align="right" style="padding:6px">Subtotal</td><td align="right">' || to_char(sub, 'FM999,999,999,990.00')
                   || '</td></tr><tr><td colspan="2" align="right" style="padding:6px">Discount</td><td align="right">-' || to_char(off, 'FM999,999,999,990.00') || '</td></tr>' else '' end
      || '<tr><td colspan="2" align="right" style="padding:6px"><b>Total (' || public.html_text(d.currency) || ')</b></td><td align="right"><b>' || to_char(d.amount, 'FM999,999,999,990.00') || '</b></td></tr>'
      || case when paid > 0 then '<tr><td colspan="2" align="right" style="padding:6px">Paid</td><td align="right">-' || to_char(paid, 'FM999,999,999,990.00')
                   || '</td></tr><tr><td colspan="2" align="right" style="padding:6px"><b>Amount due</b></td><td align="right"><b>' || to_char(due, 'FM999,999,999,990.00') || '</b></td></tr>' else '' end;
    -- one link per document; sending again keeps it, unless the admin turned it off
    insert into public.share_links (token, kind, doc_id)
      values (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''), p_kind, p_id)
      on conflict (kind, doc_id) do update set kind = excluded.kind
      returning token into key;
    link := '<p style="margin:24px 0"><a href="https://imengineering.net/portal/view.html#' || key
      || '" style="background:#D62027;color:#fff;padding:14px 22px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:bold">View this '
      || t_name || '</a></p>';
    -- InstaPay at the end of an invoice with something still due: the link and the address, read from Settings
    -- at the time of sending. No QR picture in the email body, because mail filters often junk emails that carry
    -- one; the QR code stays on the attached PDF and the online view.
    if p_kind = 'invoice' and due > 0 then
      select * into cfg from public.portal_config g where g.id;
      pay_link := case when cfg.instapay_link ~* '^https://[^[:space:]"<>]+$' then cfg.instapay_link end;
      if pay_link is not null or coalesce(cfg.instapay_address, '') <> '' then
        pay_html := '<div style="border-top:1px solid #e5e5e5;margin-top:22px;padding-top:14px">'
          || '<p style="font-weight:bold;margin:0 0 10px">Pay with InstaPay</p>'
          || case when coalesce(trim(cfg.invoice_info ->> 'payment'), '') <> ''
               then '<p>' || replace(public.html_text(trim(cfg.invoice_info ->> 'payment')), chr(10), '<br>') || '</p>' else '' end
          || case when coalesce(cfg.instapay_address, '') <> ''
               then '<p>InstaPay address: <b>' || public.html_text(cfg.instapay_address) || '</b></p>' else '' end
          || case when pay_link is not null
               then '<p><a href="' || public.html_text(pay_link) || '">' || public.html_text(pay_link) || '</a></p>' else '' end
          || '</div>';
      end if;
    end if;
    html := '<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1a1a;max-width:560px">'
      || '<img src="https://imengineering.net/assets/logo-square.png" width="170" alt="IM Engineering" style="display:block;background:#fff">'
      || '<p style="text-align:right;color:#777;margin:12px 0 28px">' || to_char(d.day, 'Mon DD, YYYY') || '<br>' || t_name || ' #' || public.html_text(d.no) || '</p>'
      || '<p style="font-size:30px;line-height:1.3;font-weight:bold;margin:0 0 24px">' || t_name || ' from IM Engineering</p>'
      || '<p style="font-size:32px;font-weight:bold;margin:0 0 10px">' || public.html_text(d.currency) || ' '
      || to_char(case when p_kind = 'invoice' and due > 0 then due else d.amount end, 'FM999,999,999,990.00') || '</p>'
      || case when p_kind = 'invoice' and due <= 0 then '<p>Paid in full</p>'
              when p_kind <> 'contract' and d.due is not null then '<p>' || case p_kind when 'quote' then 'Valid until: ' else 'Due: ' end || to_char(d.due, 'Mon DD, YYYY') || '</p>'
              else '' end
      || link
      || case when coalesce(trim(p_message), '') <> '' then '<p>' || replace(public.html_text(left(p_message, 2000)), chr(10), '<br>') || '</p>' else '' end
      || '<table width="100%" cellspacing="0" style="border-collapse:collapse;margin-top:18px"><tr style="color:#777;font-size:12px"><td>ITEM</td><td align="right">QTY</td><td align="right">AMOUNT</td></tr>'
      || rows_html || sums || '</table>'
      || '<p style="color:#777;font-size:13px">Prices exclude VAT and any applicable taxes.</p>'
      || '<p style="color:#777;font-size:13px">The ' || lower(t_name) || ' is attached as a PDF.</p>'
      || pay_html || '</div>';
    select net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || api_key, 'Content-Type', 'application/json'),
      body := jsonb_build_object('from', 'IM Engineering <portal@imengineering.net>', 'reply_to', 'info@imengineering.net',
        'to', to_jsonb(tos),
        'subject', left(coalesce(nullif(trim(p_subject), ''), t_name || ' ' || d.no || ' from IM Engineering'), 150),
        'html', html,
        'attachments', jsonb_build_array(jsonb_build_object(
          'filename', replace(t_name, ' ', '') || '#' || regexp_replace(d.no, '[^A-Za-z0-9._-]+', '-', 'g') || '.pdf',
          'content', p_pdf))),
      timeout_milliseconds := 15000) into req;
  end if;

  if p_kind = 'invoice' then
    if cardinality(who) > 0 then update public.invoices set notified_at = now() where id = p_id; end if;
  elsif cardinality(who) > 0 or req is not null then
    update public.billing_docs set shared_at = coalesce(shared_at, now()),
      notified_at = case when cardinality(who) > 0 then now() else notified_at end where id = p_id;
  end if;
  return jsonb_build_object('notified', cardinality(who), 'request', req);
end $$;
revoke all on function public.portal_send(text, uuid, text[], text[], text, text, text) from public, anon;
grant execute on function public.portal_send(text, uuid, text[], text[], text, text, text) to authenticated;

-- what the mail service answered; marked sent only when it accepted it
create or replace function public.portal_send_status(p_kind text, p_id uuid, p_request bigint)
returns integer language plpgsql security definer set search_path = ''
as $$
declare code integer;
begin
  if not public.is_admin() then raise exception 'Only the admin can see this'; end if;
  select r.status_code into code from net._http_response r where r.id = p_request;
  if code between 200 and 299 then
    if p_kind = 'invoice' then update public.invoices set sent_at = now() where id = p_id;
    elsif p_kind in ('quote', 'contract') then update public.billing_docs set sent_at = now() where id = p_id; end if;
  end if;
  return code;
end $$;
revoke all on function public.portal_send_status(text, uuid, bigint) from public, anon;
grant execute on function public.portal_send_status(text, uuid, bigint) to authenticated;

-- Default billing email and service quotation templates (Dec 2026). Admin only. The templates' wording
-- lives in the database, never in this public file.
create table if not exists public.client_billing (
  client_id uuid primary key references public.clients (id) on delete cascade,
  email     text not null check (length(email) between 3 and 200)
);
alter table public.client_billing enable row level security;
revoke all on public.client_billing from anon, authenticated;
grant select, insert, update, delete on public.client_billing to authenticated;
drop policy if exists client_billing_admin on public.client_billing;
create policy client_billing_admin on public.client_billing for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create table if not exists public.quote_templates (
  id             uuid primary key default gen_random_uuid(),
  name           text not null unique check (length(trim(name)) between 1 and 200),
  section        text,
  sort           integer not null default 0,
  currency       text not null default 'EGP',
  items          jsonb not null default '[]'::jsonb,
  discount_kind  text not null default 'amount' check (discount_kind in ('amount', 'percent')),
  discount_value numeric(14,2) not null default 0 check (discount_value >= 0),
  body           text not null default '',
  note           text,
  start_pct      numeric(5,2) not null default 50,
  submit_pct     numeric(5,2) not null default 45,
  approve_pct    numeric(5,2) not null default 5,
  created_at     timestamptz not null default now()
);
alter table public.quote_templates enable row level security;
revoke all on public.quote_templates from anon, authenticated;
grant select, insert, update, delete on public.quote_templates to authenticated;
drop policy if exists quote_templates_admin on public.quote_templates;
create policy quote_templates_admin on public.quote_templates for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
-- payment stages of a service template: [{"label": "Down payment", "pct": 50}, ...], adding up to 100
alter table public.quote_templates add column if not exists stages jsonb not null default '[]'::jsonb;

-- Payment receipts (Dec 2026). When the admin records a payment, the client can get an email with the receipt
-- and a portal notification. A switch of its own in Settings, on unless turned off, and a tick on each payment.
-- Only a payment recorded just now can be sent, so older payments never go out.
alter table public.portal_config add column if not exists payment_receipts boolean not null default true;
alter table public.payments add column if not exists receipt_sent_at timestamptz;

create or replace function public.portal_set_receipts(p_on boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Only the admin can change this'; end if;
  update public.portal_config set payment_receipts = coalesce(p_on, true), updated_at = now() where id;
end $$;
revoke all on function public.portal_set_receipts(boolean) from public, anon;
grant execute on function public.portal_set_receipts(boolean) to authenticated;

create or replace function public.portal_send_receipt(p_payment uuid, p_email text[], p_pdf text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  cfg public.portal_config;
  pay public.payments;
  inv public.invoices;
  paid numeric;
  due numeric;
  no text;
  logins text[];
  tos text[];
  api_key text;
  key text;
  req bigint;
  said text;
  pay_link text;
  pay_html text := '';
  html text;
begin
  if not public.is_admin() then raise exception 'Only the admin can send'; end if;
  select * into cfg from public.portal_config g where g.id;
  if not coalesce(cfg.payment_receipts, true) then raise exception 'Payment receipts are switched off'; end if;
  select * into pay from public.payments p
    where p.id = p_payment and p.receipt_sent_at is null and p.created_at > now() - interval '15 minutes' for update;
  if not found then raise exception 'No new payment to send a receipt for'; end if;
  select * into inv from public.invoices i where i.id = pay.invoice_id;
  if not found or coalesce(inv.cancelled, false) then raise exception 'No such invoice'; end if;
  select coalesce(sum(p.amount), 0) into paid from public.payments p where p.invoice_id = inv.id;
  due := greatest(inv.amount - paid, 0);
  select 'R-' || inv.invoice_no || '-' || count(*) into no from public.payments p
    where p.invoice_id = inv.id and p.created_at <= pay.created_at;

  select coalesce(array_agg(lower(x)), '{}') into logins from unnest(public.client_emails(inv.client_id, inv.project_id)) x;
  select coalesce(array_agg(distinct lower(trim(x))), '{}') into tos from unnest(coalesce(p_email, '{}')) x
    where trim(x) ~ '^[^@[:space:],;<>]+@[^@[:space:],;<>]+[.][^@[:space:],;<>]+$';
  if cardinality(tos) > 3 then raise exception 'Too many email addresses'; end if;
  if cardinality(tos) = 0 and cardinality(logins) = 0 then raise exception 'Nobody to send to'; end if;

  said := inv.currency || ' ' || to_char(pay.amount, 'FM999,999,999,990.00') || ' received'
    || case when due > 0 then ', ' || inv.currency || ' ' || to_char(due, 'FM999,999,999,990.00') || ' still due' else ', paid in full' end;

  if cardinality(logins) > 0 then
    perform set_config('portal.cid', inv.client_id::text, true);
    perform set_config('portal.sec', 'pay', true);
    perform set_config('portal.ref', 'doc:invoice-' || inv.id::text, true);
    perform set_config('portal.noemail', 'on', true);
    perform public.portal_email(logins, 'Payment receipt from IM Engineering', 'Open it in the portal.', said);
    perform set_config('portal.noemail', 'off', true);
    perform set_config('portal.ref', '', true);
  end if;

  if cardinality(tos) > 0 then
    if length(coalesce(p_pdf, '')) not between 100 and 8000000 then raise exception 'The PDF is missing or too large'; end if;
    select decrypted_secret into api_key from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  end if;

  if api_key is not null then
    insert into public.share_links (token, kind, doc_id)
      values (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''), 'invoice', inv.id)
      on conflict (kind, doc_id) do update set kind = excluded.kind
      returning token into key;
    -- the InstaPay link from Settings, only while something is still due
    if due > 0 then
      pay_link := case when cfg.instapay_link ~* '^https://[^[:space:]"<>]+$' then cfg.instapay_link end;
      if pay_link is not null or coalesce(cfg.instapay_address, '') <> '' then
        pay_html := '<div style="border-top:1px solid #e5e5e5;margin-top:22px;padding-top:14px">'
          || '<p style="font-weight:bold;margin:0 0 10px">Pay the rest with InstaPay</p>'
          || case when coalesce(cfg.instapay_address, '') <> ''
               then '<p>InstaPay address: <b>' || public.html_text(cfg.instapay_address) || '</b></p>' else '' end
          || case when pay_link is not null
               then '<p><a href="' || public.html_text(pay_link) || '">' || public.html_text(pay_link) || '</a></p>' else '' end
          || '</div>';
      end if;
    end if;
    html := '<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1a1a;max-width:560px">'
      || '<img src="https://imengineering.net/assets/logo-square.png" width="170" alt="IM Engineering" style="display:block;background:#fff">'
      || '<p style="text-align:right;color:#777;margin:12px 0 28px">' || to_char(pay.paid_on, 'Mon DD, YYYY') || '<br>Receipt #' || public.html_text(no) || '</p>'
      || '<p style="font-size:30px;line-height:1.3;font-weight:bold;margin:0 0 24px">Payment receipt from IM Engineering</p>'
      || '<p style="margin:0;color:#777">We received</p>'
      || '<p style="font-size:32px;font-weight:bold;margin:0 0 14px">' || public.html_text(inv.currency) || ' ' || to_char(pay.amount, 'FM999,999,999,990.00') || '</p>'
      || '<table width="100%" cellspacing="0" style="border-collapse:collapse">'
      || '<tr><td style="padding:8px 0;border-bottom:1px solid #e5e5e5">Payment certificate ' || public.html_text(inv.invoice_no) || ' total</td><td align="right" style="border-bottom:1px solid #e5e5e5;white-space:nowrap">'
      || public.html_text(inv.currency) || ' ' || to_char(inv.amount, 'FM999,999,999,990.00') || '</td></tr>'
      || '<tr><td style="padding:8px 0;border-bottom:1px solid #e5e5e5">Paid to date</td><td align="right" style="border-bottom:1px solid #e5e5e5;white-space:nowrap">'
      || public.html_text(inv.currency) || ' ' || to_char(paid, 'FM999,999,999,990.00') || '</td></tr>'
      || '<tr><td style="padding:8px 0"><b>Remaining amount due</b></td><td align="right" style="white-space:nowrap"><b>'
      || case when due > 0 then public.html_text(inv.currency) || ' ' || to_char(due, 'FM999,999,999,990.00') else 'Paid in full' end || '</b></td></tr></table>'
      || '<p style="margin:24px 0"><a href="https://imengineering.net/portal/view.html#' || key
      || '" style="background:#D62027;color:#fff;padding:14px 22px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:bold">View the payment certificate</a></p>'
      || '<p style="color:#777;font-size:13px">The receipt is attached as a PDF.</p>'
      || pay_html || '</div>';
    select net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || api_key, 'Content-Type', 'application/json'),
      body := jsonb_build_object('from', 'IM Engineering <portal@imengineering.net>', 'reply_to', 'info@imengineering.net',
        'to', to_jsonb(tos), 'subject', left('Payment receipt ' || no || ' from IM Engineering', 150), 'html', html,
        'attachments', jsonb_build_array(jsonb_build_object(
          'filename', 'PaymentReceipt#' || regexp_replace(no, '[^A-Za-z0-9._-]+', '-', 'g') || '.pdf', 'content', p_pdf))),
      timeout_milliseconds := 15000) into req;
  end if;

  if cardinality(logins) > 0 or req is not null then
    update public.payments set receipt_sent_at = now() where id = p_payment;
  end if;
  return jsonb_build_object('notified', cardinality(logins), 'request', req);
end $$;
revoke all on function public.portal_send_receipt(uuid, text[], text) from public, anon;
grant execute on function public.portal_send_receipt(uuid, text[], text) to authenticated;

-- Signing, signed copies, and recoverable delete (Dec 2026) ----------------------------------------------
-- A client signs a quotation or contract sent to them, after signing in. The signature keeps a locked copy of
-- the document as it was. A signed document cannot be changed or signed over; duplicate it instead.
alter table public.billing_docs add column if not exists revision integer not null default 1;

create table if not exists public.doc_signatures (
  id           uuid primary key default gen_random_uuid(),
  doc_id       uuid not null references public.billing_docs (id) on delete cascade,
  client_id    uuid not null,
  method       text not null check (method in ('drawn', 'typed', 'upload')),
  by_role      text not null check (by_role in ('client', 'admin')),
  signer_name  text not null,
  signer_email text not null,
  signed_at    timestamptz not null default now(),
  consent      text,
  image        text,
  file_path    text,
  snapshot     jsonb not null,
  fingerprint  text not null
);
create index if not exists doc_signatures_doc_idx on public.doc_signatures (doc_id);
-- one electronic signature per document
create unique index if not exists doc_signatures_one on public.doc_signatures (doc_id) where method <> 'upload';
alter table public.doc_signatures enable row level security;
revoke all on public.doc_signatures from anon, authenticated;
grant select on public.doc_signatures to authenticated;
drop policy if exists doc_signatures_read on public.doc_signatures;
create policy doc_signatures_read on public.doc_signatures for select to authenticated
  using (public.is_admin() or client_id = public.my_client_id());

create or replace function public.portal_doc_guard()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare skip text[] := array['shared_at', 'sent_at', 'notified_at', 'bill_email', 'revision'];
begin
  if (to_jsonb(new) - skip) is distinct from (to_jsonb(old) - skip) then
    if exists (select 1 from public.doc_signatures s where s.doc_id = old.id) then
      raise exception 'This document is signed and cannot be changed. Duplicate it to make a new version.';
    end if;
    new.revision := old.revision + 1;
  end if;
  return new;
end $$;
drop trigger if exists billing_docs_guard on public.billing_docs;
create trigger billing_docs_guard before update on public.billing_docs
  for each row execute function public.portal_doc_guard();

-- what the signed-in person may do with one document, and the signatures on it
create or replace function public.portal_sign_state(p_doc uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  d public.billing_docs;
  boss boolean := coalesce(public.is_admin(), false);
  mine boolean;
  who text;
begin
  select * into d from public.billing_docs where id = p_doc;
  if not found then return null; end if;
  mine := coalesce(d.shared_at is not null and d.client_id = public.my_client_id(), false);
  if not (boss or mine) then return null; end if;
  select a.full_name into who from public.portal_access a where a.email = lower(auth.jwt() ->> 'email');
  return jsonb_build_object(
    'admin', boss, 'name', who, 'revision', d.revision, 'client_id', d.client_id,
    'can_sign', mine and not boss
      and not exists (select 1 from public.doc_signatures s where s.doc_id = d.id)
      and (d.kind <> 'quote' or d.valid_until is null or d.valid_until >= current_date),
    'can_upload', boss or mine,
    'signatures', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'method', s.method, 'by_role', s.by_role,
        'signer_name', s.signer_name, 'signer_email', s.signer_email, 'signed_at', s.signed_at, 'image', s.image,
        'file_path', s.file_path, 'fingerprint', s.fingerprint, 'consent', s.consent) order by s.signed_at)
      from public.doc_signatures s where s.doc_id = d.id), '[]'::jsonb));
end $$;
revoke all on function public.portal_sign_state(uuid) from public, anon;
grant execute on function public.portal_sign_state(uuid) to authenticated;

-- who hears that something was signed: the admin, in the portal (and by email only if portal emails are on)
create or replace function public.portal_tell_signed(d public.billing_docs, who text)
returns void language plpgsql security definer set search_path = ''
as $$
declare admins text[];
  label text := case d.kind when 'quote' then 'Quotation' else 'Contract' end;
begin
  select coalesce(array_agg(a.email), '{}') into admins from public.portal_access a where a.role = 'admin' and a.active;
  if cardinality(admins) = 0 then return; end if;
  perform set_config('portal.cid', d.client_id::text, true);
  perform set_config('portal.sec', case d.kind when 'quote' then 'quotes' else 'contracts' end, true);
  perform set_config('portal.ref', 'doc:' || d.kind || '-' || d.id::text, true);
  perform public.portal_email(admins, label || ' ' || d.doc_no || ' signed', who || ' signed it in the portal.', who || ' signed it.');
  perform set_config('portal.ref', '', true);
end $$;
revoke all on function public.portal_tell_signed(public.billing_docs, text) from public, anon, authenticated;

-- the client's own signature; the team, the admin included, cannot sign for them
create or replace function public.portal_sign_document(p_doc uuid, p_revision integer, p_name text, p_method text, p_image text, p_consent boolean)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  d public.billing_docs;
  me text := lower(auth.jwt() ->> 'email');
  snap jsonb;
  made uuid;
begin
  select * into d from public.billing_docs where id = p_doc for update;
  if not found or me is null or coalesce(public.is_admin(), false) or d.shared_at is null
     or d.client_id is distinct from public.my_client_id() then
    raise exception 'You cannot sign this document';
  end if;
  if exists (select 1 from public.doc_signatures s where s.doc_id = d.id) then raise exception 'This document is already signed'; end if;
  if d.kind = 'quote' and d.valid_until is not null and d.valid_until < current_date then raise exception 'This quotation is no longer valid'; end if;
  if d.revision is distinct from p_revision then raise exception 'The document changed. Open it again before signing'; end if;
  if p_consent is not true then raise exception 'Tick the agreement box first'; end if;
  if length(trim(coalesce(p_name, ''))) not between 3 and 120 then raise exception 'Write your full name'; end if;
  if p_method not in ('drawn', 'typed') then raise exception 'Unknown signature type'; end if;
  if p_method = 'drawn' and (length(coalesce(p_image, '')) not between 200 and 400000
      or p_image !~ '^data:image/png;base64,[A-Za-z0-9+/=]+$') then raise exception 'Draw your signature first'; end if;
  snap := to_jsonb(d) - array['shared_at', 'sent_at', 'notified_at', 'bill_email'];
  insert into public.doc_signatures (doc_id, client_id, method, by_role, signer_name, signer_email, consent, image, snapshot, fingerprint)
  values (d.id, d.client_id, p_method, 'client', trim(p_name), me,
    'I have read this document and I agree to it. My electronic signature counts as my own signature.',
    case when p_method = 'drawn' then p_image end, snap, encode(sha256(convert_to(snap::text, 'UTF8')), 'hex'))
  returning id into made;
  perform public.portal_tell_signed(d, trim(p_name));
  return made;
end $$;
revoke all on function public.portal_sign_document(uuid, integer, text, text, text, boolean) from public, anon;
grant execute on function public.portal_sign_document(uuid, integer, text, text, text, boolean) to authenticated;

-- a signed copy uploaded as a file, by the client or the admin
create or replace function public.portal_add_signed_copy(p_doc uuid, p_path text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  d public.billing_docs;
  me text := lower(auth.jwt() ->> 'email');
  boss boolean := coalesce(public.is_admin(), false);
  who text;
  snap jsonb;
  made uuid;
begin
  select * into d from public.billing_docs where id = p_doc for update;
  if not found or me is null or not coalesce(boss or (d.shared_at is not null and d.client_id = public.my_client_id()), false) then
    raise exception 'You cannot upload to this document';
  end if;
  if coalesce(p_path, '') not like 'clients/' || d.client_id || '/signed/' || d.id || '-%'
     or not exists (select 1 from storage.objects o where o.bucket_id = 'portal' and o.name = p_path) then
    raise exception 'The file was not found';
  end if;
  if (select count(*) from public.doc_signatures s where s.doc_id = d.id) >= 10 then raise exception 'Too many copies'; end if;
  select coalesce(nullif(trim(a.full_name), ''), me) into who from public.portal_access a where a.email = me;
  snap := to_jsonb(d) - array['shared_at', 'sent_at', 'notified_at', 'bill_email'];
  insert into public.doc_signatures (doc_id, client_id, method, by_role, signer_name, signer_email, file_path, snapshot, fingerprint)
  values (d.id, d.client_id, 'upload', case when boss then 'admin' else 'client' end, coalesce(who, me), me, p_path,
    snap, encode(sha256(convert_to(snap::text, 'UTF8')), 'hex'))
  returning id into made;
  if not boss then perform public.portal_tell_signed(d, coalesce(who, me)); end if;
  return made;
end $$;
revoke all on function public.portal_add_signed_copy(uuid, text) from public, anon;
grant execute on function public.portal_add_signed_copy(uuid, text) to authenticated;

-- signed files are for the admin and that client only
drop policy if exists portal_files_signed_add on storage.objects;
create policy portal_files_signed_add on storage.objects for insert to authenticated
  with check (bucket_id = 'portal' and (storage.foldername(name))[1] = 'clients' and (storage.foldername(name))[3] = 'signed'
    and (public.is_admin() or (storage.foldername(name))[2] = public.my_client_id()::text));
drop policy if exists portal_files_signed_only on storage.objects;
create policy portal_files_signed_only on storage.objects as restrictive for all to authenticated
  using (bucket_id <> 'portal' or (storage.foldername(name))[3] is distinct from 'signed'
    or public.is_admin() or (storage.foldername(name))[2] = public.my_client_id()::text)
  with check (bucket_id <> 'portal' or (storage.foldername(name))[3] is distinct from 'signed'
    or public.is_admin() or (storage.foldername(name))[2] = public.my_client_id()::text);

-- Deleted invoices, quotations and contracts are kept here and can be restored by the admin.
create table if not exists public.deleted_records (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('invoice', 'quote', 'contract')),
  doc_id     uuid not null,
  client_id  uuid,
  label      text,
  amount     numeric(14,2),
  currency   text,
  data       jsonb not null,
  deleted_at timestamptz not null default now(),
  deleted_by text
);
alter table public.deleted_records enable row level security;
revoke all on public.deleted_records from anon, authenticated;
grant select on public.deleted_records to authenticated;
drop policy if exists deleted_records_admin on public.deleted_records;
create policy deleted_records_admin on public.deleted_records for select to authenticated using (public.is_admin());

create or replace function public.portal_keep_invoice()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.deleted_records (kind, doc_id, client_id, label, amount, currency, data, deleted_by)
  values ('invoice', old.id, old.client_id, old.invoice_no, old.amount, old.currency,
    jsonb_build_object('row', to_jsonb(old), 'payments',
      coalesce((select jsonb_agg(to_jsonb(p)) from public.payments p where p.invoice_id = old.id), '[]'::jsonb)),
    lower(auth.jwt() ->> 'email'));
  return old;
end $$;
drop trigger if exists invoices_keep on public.invoices;
create trigger invoices_keep before delete on public.invoices for each row execute function public.portal_keep_invoice();

create or replace function public.portal_keep_doc()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.deleted_records (kind, doc_id, client_id, label, amount, currency, data, deleted_by)
  values (old.kind, old.id, old.client_id, old.doc_no, old.amount, old.currency,
    jsonb_build_object('row', to_jsonb(old), 'signatures',
      coalesce((select jsonb_agg(to_jsonb(s)) from public.doc_signatures s where s.doc_id = old.id), '[]'::jsonb)),
    lower(auth.jwt() ->> 'email'));
  return old;
end $$;
drop trigger if exists billing_docs_keep on public.billing_docs;
create trigger billing_docs_keep before delete on public.billing_docs for each row execute function public.portal_keep_doc();

create or replace function public.portal_restore_deleted(p_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  k public.deleted_records;
  r jsonb;
begin
  if not public.is_admin() then raise exception 'Only the admin can restore'; end if;
  select * into k from public.deleted_records where id = p_id for update;
  if not found then raise exception 'Nothing to restore'; end if;
  r := k.data -> 'row';
  if not exists (select 1 from public.clients c where c.id = k.client_id) then raise exception 'That company no longer exists'; end if;
  if k.kind = 'invoice' then
    -- a work item or project removed since then is left off
    if not exists (select 1 from public.work_items w where w.id::text = r ->> 'work_item_id') then r := r || '{"work_item_id": null}'; end if;
    if not exists (select 1 from public.projects p where p.id::text = r ->> 'project_id') then r := r || '{"project_id": null}'; end if;
    insert into public.invoices select * from jsonb_populate_record(null::public.invoices, r);
    insert into public.payments select * from jsonb_populate_recordset(null::public.payments, k.data -> 'payments');
  else
    insert into public.billing_docs select * from jsonb_populate_record(null::public.billing_docs, r);
    insert into public.doc_signatures select * from jsonb_populate_recordset(null::public.doc_signatures, k.data -> 'signatures');
  end if;
  delete from public.deleted_records where id = p_id;
  return k.doc_id;
end $$;
revoke all on function public.portal_restore_deleted(uuid) from public, anon;
grant execute on function public.portal_restore_deleted(uuid) to authenticated;

-- a wrongly uploaded copy can be taken off by the admin; an electronic signature cannot
create or replace function public.portal_remove_signed_copy(p_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Only the admin can remove a copy'; end if;
  delete from public.doc_signatures where id = p_id and method = 'upload';
end $$;
revoke all on function public.portal_remove_signed_copy(uuid) from public, anon;
grant execute on function public.portal_remove_signed_copy(uuid) to authenticated;

-- Business: expenses register and balance sheet entries (Dec 2026) --------------------------------------
-- Only the admin can see or change them.
create table if not exists public.expenses (
  id           uuid primary key default gen_random_uuid(),
  spent_on     date not null default current_date,
  amount       numeric(14,2) not null check (amount > 0),
  currency     text not null default 'EGP',
  category     text not null check (length(trim(category)) between 1 and 60),
  vendor       text,
  method       text,
  note         text,
  client_id    uuid references public.clients(id) on delete set null,
  receipt_path text,
  created_at   timestamptz not null default now()
);
create index if not exists expenses_date_idx on public.expenses (spent_on desc);
create table if not exists public.balance_entries (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('opening', 'money_in', 'money_out', 'asset', 'debt')),
  name       text not null check (length(trim(name)) between 1 and 120),
  amount     numeric(14,2) not null check (amount >= 0),
  currency   text not null default 'EGP',
  entry_date date not null default current_date,
  created_at timestamptz not null default now()
);
alter table public.expenses enable row level security;
alter table public.balance_entries enable row level security;
revoke all on public.expenses, public.balance_entries from anon, authenticated;
grant select, insert, update, delete on public.expenses, public.balance_entries to authenticated;
drop policy if exists expenses_admin on public.expenses;
create policy expenses_admin on public.expenses for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists balance_entries_admin on public.balance_entries;
create policy balance_entries_admin on public.balance_entries for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- receipts are stored under business/ for the admin only
drop policy if exists portal_files_business on storage.objects;
create policy portal_files_business on storage.objects for all to authenticated
  using (bucket_id = 'portal' and (storage.foldername(name))[1] = 'business' and public.is_admin())
  with check (bucket_id = 'portal' and (storage.foldername(name))[1] = 'business' and public.is_admin());

-- deleted expenses and entries can be restored too
alter table public.deleted_records drop constraint if exists deleted_records_kind_check;
alter table public.deleted_records add constraint deleted_records_kind_check check (kind in ('invoice', 'quote', 'contract', 'expense', 'entry'));

create or replace function public.portal_keep_money()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare r jsonb := to_jsonb(old);
begin
  insert into public.deleted_records (kind, doc_id, client_id, label, amount, currency, data, deleted_by)
  values (case tg_table_name when 'expenses' then 'expense' else 'entry' end, old.id, (r ->> 'client_id')::uuid,
    case tg_table_name when 'expenses' then coalesce(nullif(r ->> 'vendor', ''), r ->> 'category') else r ->> 'name' end,
    old.amount, old.currency, jsonb_build_object('row', r), lower(auth.jwt() ->> 'email'));
  return old;
end $$;
drop trigger if exists expenses_keep on public.expenses;
create trigger expenses_keep before delete on public.expenses for each row execute function public.portal_keep_money();
drop trigger if exists balance_entries_keep on public.balance_entries;
create trigger balance_entries_keep before delete on public.balance_entries for each row execute function public.portal_keep_money();

create or replace function public.portal_restore_deleted(p_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  k public.deleted_records;
  r jsonb;
begin
  if not public.is_admin() then raise exception 'Only the admin can restore'; end if;
  select * into k from public.deleted_records where id = p_id for update;
  if not found then raise exception 'Nothing to restore'; end if;
  r := k.data -> 'row';
  if k.kind in ('expense', 'entry') then
    if k.kind = 'expense' then
      if not exists (select 1 from public.clients c where c.id::text = r ->> 'client_id') then r := r || '{"client_id": null}'; end if;
      insert into public.expenses select * from jsonb_populate_record(null::public.expenses, r);
    else
      insert into public.balance_entries select * from jsonb_populate_record(null::public.balance_entries, r);
    end if;
  else
    if not exists (select 1 from public.clients c where c.id = k.client_id) then raise exception 'That company no longer exists'; end if;
    if k.kind = 'invoice' then
      -- a work item or project removed since then is left off
      if not exists (select 1 from public.work_items w where w.id::text = r ->> 'work_item_id') then r := r || '{"work_item_id": null}'; end if;
      if not exists (select 1 from public.projects p where p.id::text = r ->> 'project_id') then r := r || '{"project_id": null}'; end if;
      insert into public.invoices select * from jsonb_populate_record(null::public.invoices, r);
      insert into public.payments select * from jsonb_populate_recordset(null::public.payments, k.data -> 'payments');
    else
      insert into public.billing_docs select * from jsonb_populate_record(null::public.billing_docs, r);
      insert into public.doc_signatures select * from jsonb_populate_recordset(null::public.doc_signatures, k.data -> 'signatures');
    end if;
  end if;
  delete from public.deleted_records where id = p_id;
  return k.doc_id;
end $$;
revoke all on function public.portal_restore_deleted(uuid) from public, anon;
grant execute on function public.portal_restore_deleted(uuid) to authenticated;

-- Quotations and invoices for someone who is not a company in the portal (Dec 2026) -----------------------
-- Their name and email are typed on the document. It is filed under one hidden record, which can never
-- have a portal login, so the only access they get is the document's own "View" link.
insert into public.clients (id, name, name_ar) values ('00000000-0000-4000-8000-0000000000ff', 'One-off customer', 'عميل لمرة واحدة')
  on conflict (id) do nothing;
alter table public.portal_access drop constraint if exists portal_access_not_one_off;
alter table public.portal_access add constraint portal_access_not_one_off
  check (client_id is distinct from '00000000-0000-4000-8000-0000000000ff'::uuid);

-- Payments to people (Dec 2026). An expense can name the portal login it was paid to. That person sees only
-- their own payments, through the function below, never the expenses register. The portal records and tells
-- them; it moves no money and keeps no bank or card numbers.
alter table public.expenses add column if not exists paid_to text;
alter table public.expenses add column if not exists notified_at timestamptz;
create index if not exists expenses_paid_to_idx on public.expenses (paid_to) where paid_to is not null;

create or replace function public.my_payments_received()
returns table (id uuid, spent_on date, amount numeric, currency text, category text, method text, note text)
language sql stable security definer set search_path = ''
as $$ select e.id, e.spent_on, e.amount, e.currency, e.category, e.method, e.note
      from public.expenses e join public.my_access() a on a.email = e.paid_to
      order by e.spent_on desc, e.created_at desc $$;
revoke all on function public.my_payments_received() from public, anon;
grant execute on function public.my_payments_received() to authenticated;

-- tells the person paid, once: app notification and email. The admin's tick on each payment decides.
create or replace function public.portal_notify_paid(p_expense uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  e public.expenses;
  who text;
  nm text;
  said text;
  api_key text;
  html text;
  req bigint;
begin
  if not public.is_admin() then raise exception 'Only the admin can send'; end if;
  select * into e from public.expenses x where x.id = p_expense and x.paid_to is not null and x.notified_at is null for update;
  if not found then raise exception 'No one to tell about this payment'; end if;
  select a.email, coalesce(nullif(trim(a.full_name), ''), a.email) into who, nm
    from public.portal_access a where a.email = e.paid_to and a.active;
  if who is null then raise exception 'That account is not active'; end if;
  said := e.currency || ' ' || to_char(e.amount, 'FM999,999,999,990.00') || ' on ' || to_char(e.spent_on, 'DD Mon YYYY');

  perform set_config('portal.cid', '', true);
  perform set_config('portal.sec', 'mypay', true);
  perform set_config('portal.ref', '', true);
  perform set_config('portal.noemail', 'on', true);
  perform public.portal_email(array[who], 'You got paid by IM Engineering', 'Open it in the portal.', said);
  perform set_config('portal.noemail', 'off', true);
  perform set_config('portal.sec', '', true);

  select decrypted_secret into api_key from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  if api_key is not null then
    html := '<div style="font-family:Arial,sans-serif;font-size:15px;color:#1a1a1a;max-width:560px">'
      || '<img src="https://imengineering.net/assets/logo-square.png" width="170" alt="IM Engineering" style="display:block;background:#fff">'
      || '<p style="font-size:28px;font-weight:bold;margin:24px 0 8px">You got paid</p>'
      || '<p>Hello ' || public.html_text(nm) || ',</p>'
      || '<p style="font-size:30px;font-weight:bold;margin:8px 0">' || public.html_text(e.currency) || ' ' || to_char(e.amount, 'FM999,999,999,990.00') || '</p>'
      || '<p>Date: ' || to_char(e.spent_on, 'DD Mon YYYY') || '<br>Type: ' || public.html_text(e.category)
      || case when coalesce(e.method, '') <> '' then '<br>Paid by: ' || public.html_text(e.method) else '' end || '</p>'
      || case when coalesce(trim(e.note), '') <> '' then '<p style="border-left:4px solid #D62027;padding:8px 12px;background:#f5f5f5">'
           || replace(public.html_text(left(e.note, 1000)), chr(10), '<br>') || '</p>' else '' end
      || '<p><a href="https://imengineering.net/portal/" style="background:#D62027;color:#fff;padding:12px 20px;text-decoration:none;border-radius:6px;display:inline-block;font-weight:bold">Open the portal</a></p>'
      || '<p dir="rtl" style="color:#555">تم تسجيل دفعة لك في بوابة IM Engineering.</p>'
      || '<p style="color:#777;font-size:13px">This confirms a payment recorded by IM Engineering. The portal itself does not move money.</p></div>';
    select net.http_post(
      url := 'https://api.resend.com/emails',
      headers := jsonb_build_object('Authorization', 'Bearer ' || api_key, 'Content-Type', 'application/json'),
      body := jsonb_build_object('from', 'IM Engineering <portal@imengineering.net>', 'reply_to', 'info@imengineering.net',
        'to', jsonb_build_array(who), 'subject', 'You got paid by IM Engineering', 'html', html),
      timeout_milliseconds := 15000) into req;
  end if;
  update public.expenses set notified_at = now() where id = e.id;
  return jsonb_build_object('request', req);
end $$;
revoke all on function public.portal_notify_paid(uuid) from public, anon;
grant execute on function public.portal_notify_paid(uuid) to authenticated;
