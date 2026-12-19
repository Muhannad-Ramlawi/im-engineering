// IM Engineering portal: phone and computer notifications (Web Push).
// Deploy in Supabase: Edge Functions, name "portal-push", with "Verify JWT" turned off.
// GET  returns the public key that devices use to turn notifications on.
// POST {"ids": [...]} sends the portal notifications with those ids that were not sent yet.
// It only sends notifications already saved in the database, so a stranger calling it can't send anything new.
// The signing key is made on first use and kept in the database (table push_keys), never in this file.
import postgres from "npm:postgres@3.4.5";

const CONTACT = "mailto:info@imengineering.net";
const enc = new TextEncoder();

export const b64u = (buf: ArrayBuffer | Uint8Array) => {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export const unb64u = (s: string) => {
  const t = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  return Uint8Array.from(atob(t), c => c.charCodeAt(0));
};
const cat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};
async function hmac(key: Uint8Array, data: Uint8Array) {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}

// a new signing key pair: private as JWK text, public as the raw point in base64url
export async function newKeys() {
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
  const priv = await crypto.subtle.exportKey("jwk", kp.privateKey);
  return { public_key: b64u(pub), private_jwk: JSON.stringify(priv) };
}

async function vapidHeader(endpoint: string, keys: { public_key: string; private_jwk: string }) {
  const aud = new URL(endpoint).origin;
  const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: CONTACT })));
  const key = await crypto.subtle.importKey("jwk", JSON.parse(keys.private_jwk), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(head + "." + body));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${keys.public_key}`;
}

// RFC 8291 message encryption (aes128gcm), one record
export async function encrypt(text: string, p256dh: string, auth: string) {
  const uaPub = unb64u(p256dh);
  const authSecret = unb64u(auth);
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, eph.privateKey, 256));
  const prkKey = await hmac(authSecret, shared);
  const ikm = await hmac(prkKey, cat(enc.encode("WebPush: info\0"), uaPub, asPub, new Uint8Array([1])));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(enc.encode("Content-Encoding: aes128gcm\0"), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(enc.encode("Content-Encoding: nonce\0"), new Uint8Array([1])))).slice(0, 12);
  const aes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, aes, cat(enc.encode(text), new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return cat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}

export async function pushOne(sub: { endpoint: string; p256dh: string; auth: string }, payload: unknown,
  keys: { public_key: string; private_jwk: string }, fetcher = fetch) {
  const body = await encrypt(JSON.stringify(payload), sub.p256dh, sub.auth);
  const res = await fetcher(sub.endpoint, {
    method: "POST",
    headers: {
      Authorization: await vapidHeader(sub.endpoint, keys),
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      TTL: "86400",
      Urgency: "normal",
    },
    body,
  });
  return res.status;
}

// deno-lint-ignore no-explicit-any
export async function getKeys(sql: any) {
  let rows = await sql`select public_key, private_jwk from public.push_keys where id = 1`;
  if (!rows.length) {
    const k = await newKeys();
    await sql`insert into public.push_keys (id, public_key, private_jwk) values (1, ${k.public_key}, ${k.private_jwk})
              on conflict (id) do nothing`;
    rows = await sql`select public_key, private_jwk from public.push_keys where id = 1`;
  }
  return rows[0];
}

// deno-lint-ignore no-explicit-any
export async function sendIds(sql: any, ids: number[], fetcher = fetch) {
  const clean = [...new Set((ids || []).map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 200);
  if (!clean.length) return { sent: 0 };
  // take the notifications once, so two calls never send the same one twice
  const notes = await sql`update public.portal_notifications set pushed_at = now()
    where id = any(${clean}) and pushed_at is null and created_at > now() - interval '1 day'
    returning id, email, title, body, section, client_id`;
  if (!notes.length) return { sent: 0 };
  const keys = await getKeys(sql);
  const emails = [...new Set(notes.map((n: { email: string }) => n.email))];
  const subs = await sql`select endpoint, email, p256dh, auth, lang from public.push_subscriptions where email = any(${emails})`;
  let sent = 0;
  for (const n of notes) {
    for (const s of subs.filter((x: { email: string }) => x.email === n.email)) {
      const url = (s.lang === "ar" ? "/ar/portal/" : "/portal/") + "?open=notes&n=" + n.id;
      try {
        const status = await pushOne(s, { title: n.title, body: n.body || "", url, tag: "im-" + n.id }, keys, fetcher);
        if (status === 404 || status === 410) await sql`delete from public.push_subscriptions where endpoint = ${s.endpoint}`;
        else if (status < 300) sent++;
      } catch (_e) { /* one device failing doesn't stop the rest */ }
    }
  }
  return { sent };
}

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "content-type, apikey, authorization", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };

// deno-lint-ignore no-explicit-any
const D = (globalThis as any).Deno;
if (D && D.serve) {
  const sql = postgres(D.env.get("SUPABASE_DB_URL"), { prepare: false, max: 2 });
  D.serve(async (req: Request) => {
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    try {
      if (req.method === "GET") {
        const k = await getKeys(sql);
        return Response.json({ publicKey: k.public_key }, { headers: CORS });
      }
      if (req.method === "POST") {
        const j = await req.json().catch(() => ({}));
        return Response.json(await sendIds(sql, j.ids), { headers: CORS });
      }
      return new Response("Not found", { status: 404, headers: CORS });
    } catch (_e) {
      return Response.json({ error: "failed" }, { status: 500, headers: CORS });
    }
  });
}
