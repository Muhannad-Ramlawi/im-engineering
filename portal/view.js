// The page behind an email's "View" button: one invoice, quotation or contract, opened with the long
// random key in the link and no sign-in. The database returns only what is printed on that document.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/+esm';
import { PORTAL_CONFIG } from './config.js';
import { drawCertificate, pdfFromPages } from './certificate.js?v=112';
import { drawDocument } from './docpdf.js?v=112';

export async function show({ win, client }) {
  const doc = win.document;
  const box = doc.getElementById('doc');
  const button = doc.getElementById('pdf');
  const say = text => {
    const p = doc.createElement('p');
    p.className = 'vmsg';
    p.textContent = text;
    box.replaceChildren(p);
    button.hidden = true;
  };
  const token = win.location.hash.slice(1);
  if (!/^[0-9a-f]{64}$/.test(token)) return say('This link is not complete. Please open it again from the email.');
  const { data, error } = await client.rpc('portal_shared_doc', { p_token: token });
  if (error) return say('This did not load. Please try again in a moment.');
  if (!data) return say('This link is no longer active. Please ask IM Engineering for a new one.');
  const logoSrc = '../assets/logo-light.png';
  let pages, name, label;
  if (data.kind === 'invoice') {
    pages = await drawCertificate({ win, inv: data.inv, payments: data.payments || [], client: data.client || {},
      info: data.info || {}, instapay: data.instapay || {}, logoSrc });
    label = `Payment certificate ${data.inv.invoice_no}`;
    name = `Payment-Certificate-${data.inv.invoice_no}`;
  } else {
    pages = await drawDocument({ win, rec: data.signed ? { ...data.rec, signature: { signer_name: data.signed.name, signed_at: data.signed.at, method: 'public' } } : data.rec, logoSrc });
    label = `${data.kind === 'contract' ? 'Services agreement' : 'Quotation'} ${data.rec.doc_no}`;
    name = `${data.kind === 'contract' ? 'Contract' : 'Quotation'}-${data.rec.doc_no}`;
  }
  doc.title = `${label} | IM Engineering`;
  box.replaceChildren(...pages.map((cv, i) => {
    cv.setAttribute('role', 'img');
    cv.setAttribute('aria-label', `${label}, page ${i + 1}`);
    return cv;
  }));
  const pay = pages.flatMap(cv => cv.links || [])[0];
  if (pay) {
    const a = doc.createElement('a');
    a.className = 'vpay';
    a.href = pay.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = 'Pay with InstaPay';
    box.append(a);
  }
  // signing needs the client's own sign-in, so the button leads into the portal
  // someone without a company has no sign-in, so there is nothing to lead them to
  if (data.kind !== 'invoice' && data.id && !data.signed && !(data.rec.data || {}).one_off) {
    const a = doc.createElement('a');
    a.className = 'vpay';
    a.href = `./?doc=${data.kind}-${encodeURIComponent(data.id)}`;
    a.textContent = data.kind === 'contract' ? 'Sign this contract (portal sign-in)' : 'Sign this quotation (portal sign-in)';
    box.append(a);
  }
  button.hidden = false;
  button.onclick = () => {
    const url = win.URL.createObjectURL(pdfFromPages(win, pages));
    const a = doc.createElement('a');
    a.href = url;
    a.download = `${name.replace(/[^A-Za-z0-9._-]+/g, '-')}.pdf`;
    doc.body.append(a);
    a.click();
    a.remove();
    win.setTimeout(() => win.URL.revokeObjectURL(url), 30000);
  };
}

// nothing about the visitor is kept, and the key in the link is never read as a sign-in
const client = createClient(PORTAL_CONFIG.url, PORTAL_CONFIG.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
show({ win: window, client }).catch(() => {
  document.getElementById('doc').textContent = 'This did not load. Please try again in a moment.';
});
