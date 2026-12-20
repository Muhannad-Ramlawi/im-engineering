// IM Engineering portal: automatic phone check through WhatsApp.
// Deploy in Supabase: Edge Functions, name "portal-whatsapp", with "Verify JWT" turned off,
// because WhatsApp (Meta) calls it without a Supabase sign-in.
//
// Secrets (Supabase > Edge Functions > Secrets), entered by the admin:
//   WA_VERIFY_TOKEN  any word, typed the same in Meta's webhook "Verify token" box
//   WA_APP_SECRET    the Meta app's App secret (App settings > Basic); every message is checked with it
//   WA_TOKEN         optional: a WhatsApp access token, so the portal can reply "Your number is confirmed"
//
// GET  answers Meta's one-time webhook check.
// POST receives WhatsApp messages sent to the company number. When a message holds the 6-digit
//      portal code of a person whose saved phone number is the number it came from, that number is
//      confirmed. Anything else is ignored, and the admin can still confirm by hand in Accounts.
import postgres from "npm:postgres@3.4.5";

const D = (globalThis as any).Deno;
const enc = new TextEncoder();

async function validSignature(raw: string, header: string | null, secret: string) {
  if (!header || !header.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(raw)));
  const hex = Array.from(sig, b => b.toString(16).padStart(2, "0")).join("");
  const got = header.slice(7).toLowerCase();
  if (got.length !== hex.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

async function reply(phoneId: string, to: string, text: string) {
  const token = D.env.get("WA_TOKEN");
  if (!token || !phoneId) return;
  try {
    await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}/messages`, {
      method: "POST",
      headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: text } }),
    });
  } catch (_) { /* the confirmation stands even if the reply fails */ }
}

D.serve(async (req: Request) => {
  const url = new URL(req.url);
  if (req.method === "GET") {
    const want = D.env.get("WA_VERIFY_TOKEN");
    if (want && url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === want) {
      return new Response(url.searchParams.get("hub.challenge") || "", { status: 200 });
    }
    return new Response("forbidden", { status: 403 });
  }
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });

  const secret = D.env.get("WA_APP_SECRET");
  const raw = await req.text();
  if (!secret || !(await validSignature(raw, req.headers.get("x-hub-signature-256"), secret))) {
    return new Response("bad signature", { status: 401 });
  }
  let body: any;
  try { body = JSON.parse(raw); } catch (_) { return new Response("ok"); }

  const found: { from: string; code: string; phoneId: string }[] = [];
  for (const entry of body?.entry || []) {
    for (const change of entry?.changes || []) {
      const v = change?.value || {};
      const phoneId = v?.metadata?.phone_number_id || "";
      for (const m of v?.messages || []) {
        const text = m?.type === "text" ? String(m?.text?.body || "") : "";
        const code = (text.match(/\b(\d{6})\b/) || [])[1];
        const from = String(m?.from || "").replace(/\D/g, "");
        if (code && from) found.push({ from, code, phoneId });
      }
    }
  }
  if (!found.length) return new Response("ok");

  const sql = postgres(D.env.get("SUPABASE_DB_URL"), { prepare: false, max: 1 });
  try {
    for (const f of found) {
      const rows = await sql`
        update public.portal_access
           set phone_verified = true
         where phone_code = ${f.code}
           and phone = ${"+" + f.from}
           and not phone_verified
           and active
        returning email`;
      if (rows.length) {
        await reply(f.phoneId, f.from, "IM Engineering: your phone number is confirmed. You can open the IM Portal now.\nتم تأكيد رقم هاتفك. يمكنك فتح بوابة IM الآن.");
      }
    }
  } catch (e) {
    console.error("whatsapp check failed", e);
  } finally {
    await sql.end({ timeout: 2 });
  }
  return new Response("ok");
});
