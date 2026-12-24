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
//      confirmed. A right code from another number (or with no number, as with WhatsApp usernames)
//      is never confirmed: the admin gets a notification saying why, and can confirm by hand.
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

// A code that could not confirm anyone: say why, to the log and to the admin.
async function tellAdmin(sql: any, f: { from: string; code: string }) {
  const waiting = await sql`
    select email, full_name, phone from public.portal_access
     where phone_code = ${f.code} and phone is not null and not phone_verified and active`;
  if (!waiting.length) {
    console.log("whatsapp check: no account is waiting for this code");
    return;
  }
  for (const w of waiting) {
    const who = w.full_name || w.email;
    console.log(f.from
      ? `whatsapp check: right code, other number (sender ends ${f.from.slice(-4)}, saved ends ${w.phone.slice(-4)})`
      : "whatsapp check: right code, but WhatsApp sent no phone number");
    const why = f.from
      ? `${who} sent the code from +${f.from}, but typed ${w.phone} in the portal.`
      : `${who} sent the code, but WhatsApp hid the number (username), so ${w.phone} could not be checked.`;
    await sql.begin(async (tx: any) => {
      await tx`select set_config('portal.noemail', 'on', true), set_config('portal.cid', '', true),
                      set_config('portal.sec', 'accounts', true)`;
      await tx`select public.portal_email(
        (select array_agg(email) from public.portal_access where role = 'admin' and active),
        'Phone number not confirmed', ${why}, ${why})`;
    });
  }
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
        // digits typed on an Arabic keyboard count the same as 0-9
        const plain = text.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (d: string) => String(d.charCodeAt(0) % 16));
        const code = (plain.match(/\b(\d{6})\b/) || [])[1];
        const from = String(m?.from || "").replace(/\D/g, "");
        if (code) found.push({ from, code, phoneId });
        else console.log(`whatsapp check: a ${m?.type || "unknown"} message without a 6-digit code`);
      }
    }
  }
  if (!found.length) return new Response("ok");

  const sql = postgres(D.env.get("SUPABASE_DB_URL"), { prepare: false, max: 1 });
  try {
    for (const f of found) {
      const rows = !f.from ? [] : await sql`
        update public.portal_access
           set phone_verified = true
         where phone_code = ${f.code}
           and phone = ${"+" + f.from}
           and not phone_verified
           and active
        returning email`;
      if (rows.length) {
        console.log("whatsapp check: number confirmed");
        await reply(f.phoneId, f.from, "IM Engineering: your phone number is confirmed. You can open the IM Portal now.\nتم تأكيد رقم هاتفك. يمكنك فتح بوابة IM الآن.");
        continue;
      }
      await tellAdmin(sql, f);
    }
  } catch (e) {
    console.error("whatsapp check failed", e);
  } finally {
    await sql.end({ timeout: 2 });
  }
  return new Response("ok");
});
