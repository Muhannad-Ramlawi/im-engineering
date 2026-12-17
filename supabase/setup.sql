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
alter table public.portal_access add column if not exists can_money boolean not null default true;
alter table public.portal_access add column if not exists outside_email boolean not null default false;
alter table public.portal_access drop constraint if exists staff_use_company_domain;
alter table public.portal_access add constraint staff_use_company_domain
  check (role = 'client' or email like '%@imengineering.net' or (role = 'staff' and outside_email));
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
    and (a.role = 'client' or lower(u.email) like '%@imengineering.net' or (a.role = 'staff' and a.outside_email))
$$;

create or replace function public.portal_role()
returns text language sql stable security definer set search_path = ''
as $$ select role from public.my_access() $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select role = 'admin' from public.my_access()), false) $$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select role in ('admin', 'staff') from public.my_access()), false) $$;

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
      when a.role = 'admin' then exists (select 1 from public.clients c where c.id::text = cid)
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
as $$ select coalesce((select role = 'admin' or (role = 'staff' and can_internal) from public.my_access()), false) $$;

-- What the page shows after sign-in: role, name, company and permissions.
drop function if exists public.portal_me();
create or replace function public.portal_me()
returns table (email text, full_name text, role text, client_id uuid, client_name text, client_name_ar text,
               all_clients boolean, can_work boolean, can_files boolean, can_finance boolean,
               can_requests boolean, can_internal boolean, can_money boolean, can_contacts boolean)
language sql stable security definer set search_path = ''
as $$
  select a.email, a.full_name, a.role, a.client_id, c.name, c.name_ar,
         a.role = 'admin' or a.all_clients,
         a.role = 'admin' or a.can_work, a.role = 'admin' or a.can_files,
         a.role = 'admin' or (a.can_finance and a.can_money), a.role = 'admin' or a.can_requests,
         a.role = 'admin' or a.can_internal, a.role <> 'staff' or a.can_money,
         a.role = 'admin' or (a.role = 'staff' and a.can_contacts)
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

revoke all on function public.my_access(), public.portal_role(), public.is_admin(), public.is_staff(),
  public.my_client_id(), public.staff_can(text, text), public.staff_internal(), public.portal_me(),
  public.portal_access_list() from public, anon;
grant execute on function public.my_access(), public.portal_role(), public.is_admin(), public.is_staff(),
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
-- a client may add files only to answer one of its own data requests that is still open
create policy docs_insert_client on public.documents for insert to authenticated
  with check (area = 'client' and client_id = public.my_client_id() and request_id is not null
              and storage_path like 'clients/' || client_id::text || '/requests/%'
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
  using (public.is_admin() or author_email = (select email from public.my_access()));

-- a client asks for new work; the team answers if allowed
create policy requests_read on public.client_requests for select to authenticated
  using (public.staff_can(client_id::text, 'view') or client_id = public.my_client_id());
create policy requests_insert on public.client_requests for insert to authenticated
  with check (client_id = public.my_client_id() or public.staff_can(client_id::text, 'requests'));
create policy requests_update on public.client_requests for update to authenticated
  using (public.staff_can(client_id::text, 'requests'))
  with check (public.staff_can(client_id::text, 'requests'));
create policy requests_delete on public.client_requests for delete to authenticated
  using (public.is_admin());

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
    when 'clients'  then case when (storage.foldername(name))[3] = 'invoices'
                           then public.staff_can((storage.foldername(name))[2], 'money')
                           else public.staff_can((storage.foldername(name))[2], 'view') end
                         or (storage.foldername(name))[2] = public.my_client_id()::text
    else false end);
create policy portal_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'portal' and case (storage.foldername(name))[1]
    when 'internal' then public.staff_internal()
    when 'clients'  then case when (storage.foldername(name))[3] = 'invoices'
                           then public.staff_can((storage.foldername(name))[2], 'finance')
                           else public.staff_can((storage.foldername(name))[2], 'files')
                                or ((storage.foldername(name))[2] = public.my_client_id()::text
                                    and (storage.foldername(name))[3] = 'requests') end
    else false end);
create policy portal_files_update on storage.objects for update to authenticated
  using (bucket_id = 'portal' and case (storage.foldername(name))[1]
    when 'internal' then public.staff_internal()
    when 'clients'  then case when (storage.foldername(name))[3] = 'invoices'
                           then public.staff_can((storage.foldername(name))[2], 'finance')
                           else public.staff_can((storage.foldername(name))[2], 'files') end
    else false end);
create policy portal_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'portal' and case (storage.foldername(name))[1]
    when 'internal' then public.staff_internal()
    when 'clients'  then case when (storage.foldername(name))[3] = 'invoices'
                           then public.staff_can((storage.foldername(name))[2], 'finance')
                           else public.staff_can((storage.foldername(name))[2], 'files') end
    else false end);

-- 5. First admin -----------------------------------------------------------------
-- The company owner's work email. Their login is created in Authentication, Users.

insert into public.portal_access (email, full_name, role)
values ('muhannad.ramlawi@imengineering.net', 'Muhannad El Ramlawi', 'admin')
on conflict (email) do nothing;
