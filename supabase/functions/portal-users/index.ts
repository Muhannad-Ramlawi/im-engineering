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

function secretKey(): string {
  try {
    const keys = JSON.parse(D.env.get("SUPABASE_SECRET_KEYS") || "{}");
    if (keys && typeof keys.default === "string" && keys.default) return keys.default;
  } catch (_e) { /* fall back */ }
  return D.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
}

if (D && D.serve) {
  const URL_ = (D.env.get("SUPABASE_URL") || "").replace(/\/$/, "");
  const sql = postgres(D.env.get("SUPABASE_DB_URL"), { prepare: false, max: 2 });
  const out = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

  const admin = createClient(URL_, secretKey(), { auth: { persistSession: false, autoRefreshToken: false } }).auth;

  D.serve(async (req: Request) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    if (req.method !== "POST") return out({ error: "not_found" }, 404);
    try {
      // who is calling: their own sign-in token, checked by Supabase
      const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
      if (!token) return out({ error: "not_admin" }, 401);
      const who = await admin.getUser(token);
      if (who.error || !who.data || !who.data.user) return out({ error: "not_admin" }, 401);
      const me = cleanEmail(who.data.user.email);
      const adm = await sql`select 1 from public.portal_access where email = ${me} and role = 'admin' and active`;
      if (!me || !adm.length) return out({ error: "not_admin" }, 403);

      const j = await req.json().catch(() => ({}));
      const email = cleanEmail(j.email);
      const action = j.action;
      if (!email) return out({ error: "bad_email" }, 400);
      const has = await sql`select 1 from public.portal_access where email = ${email}`;
      if (!has.length) return out({ error: "no_access" }, 400);
      const found = await sql`select id from auth.users where lower(email) = ${email} limit 1`;
      const id = found.length ? String(found[0].id) : null;

      if (action === "create") {
        if (!okPassword(j.password)) return out({ error: "bad_password" }, 400);
        if (id) return out({ error: "exists" }, 409);
        const r = await admin.admin.createUser({ email, password: j.password, email_confirm: true });
        if (r.error) return out({ error: r.error.status === 422 ? "weak_or_taken" : "failed" }, 400);
        return out({ ok: true });
      }
      if (action === "password") {
        if (!okPassword(j.password)) return out({ error: "bad_password" }, 400);
        if (!id) return out({ error: "no_login" }, 404);
        const r = await admin.admin.updateUserById(id, { password: j.password });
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
    } catch (_e) {
      return out({ error: "failed" }, 500);
    }
  });
}
