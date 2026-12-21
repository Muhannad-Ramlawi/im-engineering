// IM Engineering portal: the admin creates and manages sign-in accounts from the portal,
// so nobody needs to open the Supabase website for it.
// Deploy in Supabase: Edge Functions, name "portal-users", with "Verify JWT" turned off
// (the function checks the caller itself). It uses the project's own secret key, which
// Supabase gives every Edge Function; that key is never in this file or in the website.
//
// POST {"action": "create" | "password" | "remove" | "decline", "email": "...", "password": "..."}
// Only an active admin (portal_access role admin) may call those, and create, password and
// remove only for emails that already have access in the portal's Accounts tab.
// POST {"action": "request", ...} needs no sign-in: a new client asks for access (see below).
import postgres from "npm:postgres@3.4.5";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization", "Access-Control-Allow-Methods": "POST, OPTIONS" };

export const cleanEmail = (e: unknown) => (typeof e === "string" ? e.trim().toLowerCase() : "");
// strong: 8 to 72 characters, small and capital letters, and a number or a symbol
export const okPassword = (p: unknown) => typeof p === "string" && p.length >= 8 && p.length <= 72 &&
  /[a-z]/.test(p) && /[A-Z]/.test(p) && /[^A-Za-z]/.test(p);

// deno-lint-ignore no-explicit-any
const D = (globalThis as any).Deno;

// every secret key Supabase gives this function, newest kind first
function secretKeys(): string[] {
  const list: string[] = [];
  try {
    const keys = JSON.parse(D.env.get("SUPABASE_SECRET_KEYS") || "{}");
    for (const v of Object.values(keys || {})) if (typeof v === "string" && v) list.push(v);
  } catch (_e) { /* not set */ }
  const legacy = D.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) list.push(legacy);
  return list;
}

if (D && D.serve) {
  const URL_ = (D.env.get("SUPABASE_URL") || "").replace(/\/$/, "");
  const sql = postgres(D.env.get("SUPABASE_DB_URL"), { prepare: false, max: 2 });
  const out = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

  const mk = (k: string) => createClient(URL_, k, { auth: { persistSession: false, autoRefreshToken: false } }).auth;
  // pick the first secret key that the sign-in service accepts, and remember it
  let adminAuth: ReturnType<typeof mk> | null = null;
  const getAdmin = async () => {
    if (adminAuth) return adminAuth;
    for (const k of secretKeys()) {
      const c = mk(k);
      const t = await c.admin.listUsers({ page: 1, perPage: 1 });
      if (!t.error) { adminAuth = c; return c; }
      console.error("portal-users: a secret key was refused:", t.error.status, t.error.message);
    }
    return null;
  };

  // who is calling: ask the sign-in service with the caller's own token and the website's public key
  const whoIs = async (token: string, apikey: string) => {
    const r = await fetch(`${URL_}/auth/v1/user`, { headers: { apikey, Authorization: `Bearer ${token}` } });
    if (!r.ok) { console.error("portal-users: caller token refused:", r.status, (await r.text()).slice(0, 200)); return ""; }
    const u = await r.json().catch(() => ({}));
    return cleanEmail(u && u.email);
  };

  // email the sign-in details to the person, from info@imengineering.net, through Resend
  // (needs the Resend key in Supabase Vault as resend_api_key, and imengineering.net verified in Resend)
  const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
  const sendDetails = async (email: string, password: string, isNew: boolean) => {
    try {
      const k = await sql`select decrypted_secret from vault.decrypted_secrets where name = 'resend_api_key' limit 1`;
      const key = k.length ? String(k[0].decrypted_secret || "") : "";
      if (!key) return "no_email_key";
      const who = await sql`select full_name from public.portal_access where email = ${email} limit 1`;
      const name = who.length && who[0].full_name ? String(who[0].full_name) : "";
      const link = "https://imengineering.net/portal/";
      const linkAr = "https://imengineering.net/ar/portal/";
      const subject = isNew ? "Your IM Engineering Portal sign-in" : "Your new IM Engineering Portal password";
      const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#222">
<p>Hi${name ? " " + esc(name) : ""},</p>
<p>${isNew ? "Your sign-in to the IM Engineering Portal is ready." : "Your IM Engineering Portal password has been changed."}</p>
<p><b>Email:</b> ${esc(email)}<br><b>Password:</b> <span style="font-family:monospace">${esc(password)}</span></p>
<p><a href="${link}" style="color:#D62027;font-weight:bold">Open the IM Engineering Portal</a></p>
<p>Please change your password after you sign in, from Settings.</p>
<p>IM Engineering</p>
<hr style="border:0;border-top:1px solid #ddd;margin:24px 0">
<div dir="rtl" style="text-align:right">
<p>${isNew ? "حساب الدخول إلى بوابة IM Engineering جاهز." : "تم تغيير كلمة مرور بوابة IM Engineering الخاصة بك."}</p>
<p><b>البريد الإلكتروني:</b> <span dir="ltr">${esc(email)}</span><br><b>كلمة المرور:</b> <span dir="ltr" style="font-family:monospace">${esc(password)}</span></p>
<p><a href="${linkAr}" style="color:#D62027;font-weight:bold">افتح بوابة IM Engineering</a></p>
<p>من فضلك غيّر كلمة المرور بعد الدخول من صفحة الإعدادات.</p>
</div></div>`;
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: "IM Engineering <info@imengineering.net>", to: [email], subject, html }),
      });
      if (!r.ok) { console.error("portal-users: email not sent:", r.status, (await r.text()).slice(0, 200)); return "email_failed"; }
      return null;
    } catch (e) {
      console.error("portal-users: email error:", e && (e as Error).message);
      return "email_failed";
    }
  };

  D.serve(async (req: Request) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    if (req.method !== "POST") return out({ error: "not_found" }, 404);
    try {
      const j = await req.json().catch(() => ({}));

      // A new client asks for access from the sign-in page (no sign-in needed). Their login is
      // made now, but it opens nothing until the admin approves the request in Accounts.
      if (j.action === "request") {
        if (j.website) return out({ ok: true }); // a bot filled the hidden field
        const email = cleanEmail(j.email);
        const name = typeof j.full_name === "string" ? j.full_name.trim() : "";
        const company = typeof j.company === "string" ? j.company.trim() : "";
        let phone = typeof j.phone === "string" ? j.phone.replace(/[^0-9+]/g, "") : "";
        if (phone.startsWith("00")) phone = "+" + phone.slice(2);
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) return out({ error: "bad_email" }, 400);
        if (!name || name.length > 120 || !company || company.length > 160) return out({ error: "missing" }, 400);
        if (!/^\+[1-9][0-9]{7,14}$/.test(phone)) return out({ error: "bad_phone" }, 400);
        if (!okPassword(j.password)) return out({ error: "bad_password" }, 400);
        const busy = await sql`select count(*)::int as n from public.access_requests where created_at > now() - interval '1 hour'`;
        if (busy[0].n >= 20) return out({ error: "busy" }, 429);
        const has = await sql`select 1 from public.portal_access where email = ${email}`;
        if (has.length) return out({ error: "has_access" }, 409);
        const asked = await sql`select 1 from public.access_requests where email = ${email}`;
        if (asked.length) return out({ error: "already_asked" }, 409);
        const found = await sql`select 1 from auth.users where lower(email) = ${email} limit 1`;
        if (found.length) return out({ error: "already_asked" }, 409);
        const admin = await getAdmin();
        if (!admin) return out({ error: "key_problem" }, 500);
        const r = await admin.admin.createUser({ email, password: j.password, email_confirm: true });
        if (r.error || !r.data || !r.data.user) {
          console.error("portal-users: request login failed:", r.error && r.error.status, r.error && r.error.message);
          return out({ error: r.error && r.error.status === 422 ? "weak_or_taken" : "failed" }, 400);
        }
        try {
          await sql.begin(async (t) => {
            await t`insert into public.access_requests (email, full_name, company, phone) values (${email}, ${name}, ${company}, ${phone})`;
            await t`select set_config('portal.cid', '', true), set_config('portal.sec', 'accounts', true), set_config('portal.ref', '', true)`;
            await t`select public.portal_email(
              coalesce((select array_agg(email) from public.portal_access where role = 'admin' and active), '{}'),
              'New portal access request', ${name + " from " + company + " asked for a portal sign-in."}, ${email})`;
          });
        } catch (e) {
          console.error("portal-users: request not saved:", e && (e as Error).message);
          await admin.admin.deleteUser(r.data.user.id);
          return out({ error: "failed" }, 500);
        }
        return out({ ok: true });
      }

      // who is calling: their own sign-in token, checked by Supabase
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      const apikey = req.headers.get("apikey") || D.env.get("SUPABASE_ANON_KEY") || "";
      if (!token) return out({ error: "signed_out" }, 401);
      const me = await whoIs(token, apikey);
      if (!me) return out({ error: "signed_out" }, 401);
      const adm = await sql`select 1 from public.portal_access where email = ${me} and role = 'admin' and active`;
      if (!me || !adm.length) return out({ error: "not_admin" }, 403);

      const email = cleanEmail(j.email);
      const action = j.action;
      if (!email) return out({ error: "bad_email" }, 400);

      // the admin turns a request down: its login goes too, unless that email has access
      if (action === "decline") {
        const req_ = await sql`select id from public.access_requests where email = ${email}`;
        if (!req_.length) return out({ error: "no_request" }, 404);
        const access = await sql`select 1 from public.portal_access where email = ${email}`;
        if (!access.length) {
          const admin = await getAdmin();
          if (!admin) return out({ error: "key_problem" }, 500);
          const u = await sql`select id from auth.users where lower(email) = ${email} limit 1`;
          if (u.length) {
            const d = await admin.admin.deleteUser(String(u[0].id));
            if (d.error) return out({ error: "failed" }, 400);
          }
        }
        await sql`delete from public.access_requests where email = ${email}`;
        return out({ ok: true });
      }

      const has = await sql`select 1 from public.portal_access where email = ${email}`;
      if (!has.length) return out({ error: "no_access" }, 400);
      const admin = await getAdmin();
      if (!admin) return out({ error: "key_problem" }, 500);
      const found = await sql`select id from auth.users where lower(email) = ${email} limit 1`;
      const id = found.length ? String(found[0].id) : null;

      if (action === "create") {
        if (!okPassword(j.password)) return out({ error: "bad_password" }, 400);
        if (id) return out({ error: "exists" }, 409);
        const r = await admin.admin.createUser({ email, password: j.password, email_confirm: true });
        if (r.error) { console.error("portal-users: create failed:", r.error.status, r.error.message); return out({ error: r.error.status === 422 ? "weak_or_taken" : "failed" }, 400); }
        // a client chooses their own password at first sign-in
        await sql`update public.portal_access set must_change_pw = true where email = ${email} and role = 'client'`;
        const mailErr = j.send ? await sendDetails(email, j.password, true) : null;
        return out({ ok: true, emailed: !!j.send && !mailErr, email_error: mailErr });
      }
      if (action === "password") {
        if (!okPassword(j.password)) return out({ error: "bad_password" }, 400);
        if (!id) return out({ error: "no_login" }, 404);
        const r = await admin.admin.updateUserById(id, { password: j.password });
        if (r.error) console.error("portal-users: password failed:", r.error.status, r.error.message);
        if (r.error) return out({ error: r.error.status === 422 ? "weak_or_taken" : "failed" }, 400);
        await sql`update public.portal_access set must_change_pw = true where email = ${email} and role = 'client'`;
        const mailErr = j.send ? await sendDetails(email, j.password, false) : null;
        return out({ ok: true, emailed: !!j.send && !mailErr, email_error: mailErr });
      }
      if (action === "remove") {
        if (email === me) return out({ error: "self" }, 400);
        if (!id) return out({ ok: true });
        const r = await admin.admin.deleteUser(id);
        if (r.error) return out({ error: "failed" }, 400);
        return out({ ok: true });
      }
      return out({ error: "bad_action" }, 400);
    } catch (e) {
      console.error("portal-users: error:", e && (e as Error).message);
      return out({ error: "failed" }, 500);
    }
  });
}
