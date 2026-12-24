# Client and team portal: setup

The portal lives at `/portal/` (English) and `/ar/portal/` (Arabic). It runs on a
free Supabase project: Supabase keeps the accounts, the data and the files, and
the rules in `setup.sql` decide who sees what.

## Who sees what

- **Admin** (`muhannad.ramlawi@imengineering.net`): everything, and the Accounts tab.
- **Team**: only emails ending in `@imengineering.net`. Each person sees only the
  companies the admin ticks for them (or all companies), and can only do what the
  admin allows: update work and progress, upload and remove client files,
  answer client requests, use team files. Only the admin adds and changes
  invoices and payments (the Invoices tab). A team member can be allowed to view, never
  change, the invoices of the companies and projects they work on. The admin's price list is
  kept only in the database, and nothing about an invoice is
  emailed or notified until the admin presses the button for it. Emailing needs
  a Resend key saved in Supabase Vault as `resend_api_key`, with the
  imengineering.net domain verified at Resend.
- **Clients**: their own company only. They see work done, fees, invoices,
  payments, contracts, reports and other files, can comment on files, and can
  request new work.

These rules are enforced inside the database and file storage, not only in the page.

## One-time setup

1. Create a free account at supabase.com and a new project (Frankfurt is the
   closest region to Egypt and Saudi Arabia).
2. In the project, open **SQL Editor**, paste all of `setup.sql`, and press **Run**.
   It can be run again safely after changes.
3. **Authentication → Sign In / Providers**: turn off *Allow new users to sign up*.
4. **Authentication → URL Configuration**: set Site URL to
   `https://imengineering.net/portal/` and add redirect URLs
   `https://imengineering.net/portal/` and `https://imengineering.net/ar/portal/`.
5. **Authentication → Users → Add user**: create
   `muhannad.ramlawi@imengineering.net` with a password, and tick auto-confirm.
6. **Project Settings → API Keys**: copy the Project URL and the *publishable*
   key into `portal/config.js`. Never use the secret or service_role key.

## Adding people

1. In the portal's **Accounts** tab, give the email access (role, company,
   permissions).
2. In Supabase, **Authentication → Users → Add user** with the same email and a
   password (auto-confirm), and share the password with them; or send an invite
   once email sending is set up (below).

## Emails (optional)

Supabase's built-in email only sends a few emails an hour and only to project
team members. To send invites and password resets to clients, add a free SMTP
service (for example Brevo or Resend) under **Authentication → Emails → SMTP
Settings**, using an `@imengineering.net` sender.

## Keeping it awake

Free projects pause after 7 days without activity. The workflow
`.github/workflows/portal-keep-awake.yml` calls `ping()` once a day once
`portal/config.js` is filled in.

## Free plan limits

500 MB database, 1 GB files, 50 MB per file, 50,000 monthly active users.

## Quotations, contracts and sending

The last section of `setup.sql` adds the `billing_docs` and `doc_templates` tables (admin only; a client reads what was sent to their company) and `share_links` with `portal_shared_doc` (the no-sign-in page behind the email's View button, `portal/view.html`), and `portal_send`, the one Send for invoices, quotations and contracts: a portal notification to the ticked logins and, when `resend_api_key` is in Vault, an email with the PDF. The wording of quotations and contracts is kept in `doc_templates`, edited in the portal, and is not in this repository.
