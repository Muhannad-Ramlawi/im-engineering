// IM Engineering portal: the admin creates and manages sign-in accounts from the portal,
// so nobody needs to open the Supabase website for it.
// Deploy in Supabase: Edge Functions, name "portal-users", with "Verify JWT" turned off
// (the function checks the caller itself). It uses the project's own secret key, which
// Supabase gives every Edge Function; that key is never in this file or in the website.
//
// POST {"action": "create" | "password" | "remove", "email": "...", "password": "..."}
// Only an active admin (portal_access role admin) may call it, and only for emails that
// already have access in the portal's Accounts tab.
import postgres from "npm:postgres@3.4.5";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization", "Access-Control-Allow-Methods": "POST, OPTIONS" };

export const cleanEmail = (e: unknown) => (typeof e === "string" ? e.trim().toLowerCase() : "");
export const okPassword = (p: unknown) => typeof p === "string" && p.length >= 8 && p.length <= 72;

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

  D.serve(async (req: Request) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    if (req.method !== "POST") return out({ error: "not_found" }, 404);
    try {
      // who is calling: their own sign-in token, checked by Supabase
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      const apikey = req.headers.get("apikey") || D.env.get("SUPABASE_ANON_KEY") || "";
      if (!token) return out({ error: "signed_out" }, 401);
      const me = await whoIs(token, apikey);
      if (!me) return out({ error: "signed_out" }, 401);
      const adm = await sql`select 1 from public.portal_access where email = ${me} and role = 'admin' and active`;
      if (!me || !adm.length) return out({ error: "not_admin" }, 403);

      const j = await req.json().catch(() => ({}));
      const email = cleanEmail(j.email);
      const action = j.action;
      if (!email) return out({ error: "bad_email" }, 400);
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
        return out({ ok: true });
      }
      if (action === "password") {
        if (!okPassword(j.password)) return out({ error: "bad_password" }, 400);
        if (!id) return out({ error: "no_login" }, 404);
        const r = await admin.admin.updateUserById(id, { password: j.password });
        if (r.error) console.error("portal-users: password failed:", r.error.status, r.error.message);
        if (r.error) return out({ error: r.error.status === 422 ? "weak_or_taken" : "failed" }, 400);
        return out({ ok: true });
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
