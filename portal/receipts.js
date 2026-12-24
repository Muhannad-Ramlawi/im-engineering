// The payment receipt: when the admin records a payment, the client can get an email with the receipt as a
// PDF and a portal notification, showing what was paid and what is still due. It goes only for a payment
// recorded just now, only if the tick on the form stays on, and only while receipts are on in Settings.
import { pdfFromPages, invoiceRound, TAX_NOTE, TAX_NOTE_AR } from './certificate.js?v=111';
import { makeEmailPick } from './emailpick.js?v=111';

const STR = {
  en: {
    send: 'Send the client a receipt', to: 'Receipt email', note: 'They also get an app notification.',
    old: 'Dated more than two weeks ago, so not ticked. Tick it to send a receipt anyway.',
    bad: 'Check the receipt email address.', sending: 'Payment saved. Sending the receipt...',
    emailed: 'Receipt emailed to {a}.', notified: 'Receipt notification sent.', pending: 'Receipt handed to the mail service, not confirmed yet.',
    failed: 'The payment is saved, but the receipt was not sent.',
    open: 'Receipt', close: 'Close', pdf: 'Download PDF', loading: 'Preparing the receipt...', noShow: 'This receipt did not load. Please try again.'
  },
  ar: {
    send: 'أرسل إيصالاً للعميل', to: 'بريد الإيصال', note: 'ويصله أيضًا إشعار في التطبيق.',
    old: 'تاريخ الدفعة قبل أكثر من أسبوعين، لذا لم يُحدد الخيار. حدده إن أردت إرسال الإيصال.',
    bad: 'راجع بريد الإيصال.', sending: 'تم حفظ الدفعة. جار إرسال الإيصال...',
    emailed: 'أُرسل الإيصال بالبريد إلى {a}.', notified: 'أُرسل إشعار الإيصال.', pending: 'سُلم الإيصال إلى خدمة البريد ولم يتأكد وصوله بعد.',
    failed: 'تم حفظ الدفعة، لكن الإيصال لم يُرسل.',
    open: 'الإيصال', close: 'إغلاق', pdf: 'تنزيل PDF', loading: 'جار تجهيز الإيصال...', noShow: 'لم يُفتح الإيصال. حاول مرة أخرى.'
  }
};
const ADDRESS = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/;
const OLD = 14 * 864e5;

const W = 1240;
const H = 1754;
const M = 90;
const RED = '#D62027';
const INK = '#1f2024';
const SOFT = '#66686e';
const LINE = '#dcdde0';
const RTL = /[\u0600-\u06FF]/;
const amountText = n => new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n) || 0);
const dayText = d => {
  const t = new Date(`${String(d || '').slice(0, 10)}T00:00:00`);
  return isNaN(t) ? '-' : t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

// the figures of one payment: what had been paid before it, and what is left after it
export function receiptFigures(inv, payment, payments) {
  const order = [...payments].sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
  const at = order.findIndex(p => p.id === payment.id);
  const total = invoiceRound(order.reduce((a, p) => a + Number(p.amount || 0), 0));
  const before = invoiceRound(total - Number(payment.amount || 0));
  return { number: `R-${inv.invoice_no}-${at < 0 ? order.length + 1 : at + 1}`, amount: invoiceRound(payment.amount),
    before, total, due: Math.max(0, invoiceRound(Number(inv.amount) - total)) };
}

const loadImg = (win, src) => new Promise(ok => {
  if (!src) return ok(null);
  const im = new win.Image();
  const late = win.setTimeout(() => ok(null), 8000);
  const done = v => { win.clearTimeout(late); ok(v); };
  im.onload = () => done(im);
  im.onerror = () => done(null);
  im.src = src;
});

export async function drawReceipt({ win, inv, payment, payments, client, info, logoSrc }) {
  const doc = win.document;
  const logo = await loadImg(win, logoSrc);
  if (doc.fonts && doc.fonts.ready) await doc.fonts.ready;
  const cv = doc.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.textBaseline = 'top';
  let y = M;
  const font = (size, weight = 400) => { g.font = `${weight} ${size}px Inter, "Segoe UI", Tahoma, Arial, sans-serif`; };
  const text = (s, x, ty, { size = 22, weight = 400, color = INK, align = 'left' } = {}) => {
    font(size, weight); g.fillStyle = color; g.textAlign = align;
    g.direction = RTL.test(s) ? 'rtl' : 'ltr';
    g.fillText(s, x, ty);
  };
  // wraps words to the width, and draws them one line under another
  const block = (s, x, width, opts = {}) => {
    const size = opts.size || 22;
    font(size, opts.weight || 400);
    String(s || '').split(/\r?\n/).forEach(par => {
      let line = '';
      const out = [];
      par.split(/\s+/).filter(Boolean).forEach(word => {
        const next = line ? `${line} ${word}` : word;
        font(size, opts.weight || 400);
        if (!line || g.measureText(next).width <= width) { line = next; return; }
        out.push(line); line = word;
      });
      out.push(line);
      out.forEach(l => { text(l, x, y, opts); y += size * 1.45; });
    });
  };
  const rule = (ty, color = LINE, thick = 2) => { g.fillStyle = color; g.fillRect(M, ty, W - 2 * M, thick); };
  const cur = inv.currency || 'EGP';
  const f = receiptFigures(inv, payment, payments);

  text('PAYMENT RECEIPT', M, y, { size: 46, weight: 800 });
  if (logo) g.drawImage(logo, W - M - 300, M - 4, 300, 300 * logo.naturalHeight / logo.naturalWidth);
  y += 100;
  text('IM Engineering', M, y, { size: 26, weight: 700 }); y += 40;
  block(info.company || 'Cairo, Egypt\nhttps://imengineering.net\ninfo@imengineering.net', M, 600, { size: 21, color: SOFT });
  y += 24;
  rule(y, RED, 4); y += 30;

  const top = y;
  text('RECEIVED FROM', M, y, { size: 18, weight: 700, color: SOFT }); y += 32;
  block(inv.bill_to || (client && (client.name || client.name_ar)) || '-', M, 560, { size: 26, weight: 700 });
  const leftEnd = y;
  y = top;
  [['Receipt number', f.number], ['Date received', dayText(payment.paid_on)], ['Method', payment.method], ['Reference', payment.reference],
    ['Payment certificate', inv.invoice_no]].filter(r => r[1]).forEach(([k, v]) => {
    text(k, 700, y, { size: 21, color: SOFT });
    text(String(v).slice(0, 34), W - M, y, { size: 21, weight: 700, align: 'right' });
    y += 36;
  });
  y = Math.max(y, leftEnd) + 40;

  g.fillStyle = '#f4f5f6'; g.fillRect(M, y, W - 2 * M, 170);
  text('Amount received', M + 36, y + 34, { size: 24, color: SOFT });
  text(`${amountText(f.amount)} ${cur}`, M + 36, y + 78, { size: 56, weight: 800 });
  y += 220;

  const row = (k, v, o = {}) => {
    text(k, M + 16, y, { size: 23, color: SOFT, ...o });
    text(v, W - M - 16, y, { size: 23, weight: 700, align: 'right', ...o, color: o.color || INK });
    y += 46;
    rule(y - 12);
  };
  row('Certificate total', `${amountText(inv.amount)} ${cur}`);
  if (f.before > 0) row('Paid before', `${amountText(f.before)} ${cur}`);
  row('This payment', `${amountText(f.amount)} ${cur}`);
  row('Total paid', `${amountText(f.total)} ${cur}`);
  y += 14;
  g.fillStyle = f.due > 0 ? '#fdeaeb' : '#e8f4ec'; g.fillRect(M, y, W - 2 * M, 76);
  const tone = f.due > 0 ? RED : '#14532d';
  text(f.due > 0 ? 'Remaining amount due' : 'Paid in full', M + 20, y + 24, { size: 28, weight: 800, color: tone });
  text(`${amountText(f.due)} ${cur}`, W - M - 20, y + 24, { size: 28, weight: 800, color: tone, align: 'right' });

  const arabic = [inv.bill_to, client && !inv.bill_to && client.name, info.footer].some(v => RTL.test(String(v || '')));
  y = H - 210;
  [TAX_NOTE, arabic ? TAX_NOTE_AR : null].filter(Boolean).forEach(s => { text(s, M, y, { size: 20, color: SOFT }); y += 30; });
  y += 10;
  block(info.footer || 'Thank you for your business.', M, W - 2 * M, { size: 22, weight: 700 });
  return [cv];
}

export function makeReceipts(ctx) {
  const { win, sb, h, clear, field, msg, siteLogo } = ctx;
  const L = STR[ctx.lang === 'ar' ? 'ar' : 'en'];
  const emails = makeEmailPick(ctx);
  const toBase64 = blob => new Promise((ok, bad) => {
    const r = new win.FileReader();
    r.onload = () => ok(String(r.result).split(',')[1]);
    r.onerror = bad;
    r.readAsDataURL(blob);
  });

  // the tick and the address shown on a "record payment" form
  function control() {
    const tick = h('input', { type: 'checkbox', name: 'send_receipt', checked: true });
    const to = h('input', { type: 'email', dir: 'ltr', name: 'receipt_email', maxlength: '200' });
    const hint = h('p', { class: 'note', text: L.note });
    const node = h('div', { class: 'preceipt', hidden: true }, h('label', { class: 'pcheck' }, tick, h('span', { text: L.send })),
      field(L.to, to), hint);
    let on = false;
    let inv = null;
    let chosen = false;
    let turn = 0;
    tick.addEventListener('change', () => { chosen = true; });
    const ready = sb.from('portal_config').select('payment_receipts').maybeSingle()
      .then(r => { on = !!(r && !r.error && r.data && r.data.payment_receipts !== false); }, () => {});
    async function setInvoice(row) {
      const mine = ++turn;
      inv = row || null;
      to.value = '';
      await ready;
      if (mine !== turn) return;
      node.hidden = !on || !inv;
      if (!on || !inv) return;
      const found = await emails.known(inv.client_id).catch(() => ({ list: [] }));
      if (mine !== turn || to.value.trim()) return;
      to.value = inv.bill_email || (found.list[0] && found.list[0].email) || '';
    }
    // an old payment typed in by hand should not surprise the client, so its tick starts off
    function setDate(value) {
      if (chosen) return;
      const t = value ? new Date(`${value}T00:00:00`).getTime() : NaN;
      const old = Date.now() - t > OLD;
      tick.checked = !old;
      hint.textContent = old ? L.old : L.note;
    }
    const wanted = () => on && !!inv && tick.checked;
    const problem = () => (wanted() && to.value.trim() && !ADDRESS.test(to.value.trim()) ? L.bad : '');

    // after the payment is saved. note is where progress shows; resolves when the form may close
    async function after(payment, note) {
      const yes = wanted();
      const address = to.value.trim().toLowerCase();
      chosen = false;
      if (!yes || !payment) return;
      msg(note, L.sending, true);
      let said = '';
      try {
        const [ir, pr, cr, gr] = await Promise.all([
          sb.from('invoices').select('*').eq('id', payment.invoice_id).maybeSingle(),
          sb.from('payments').select('*').eq('invoice_id', payment.invoice_id),
          sb.from('clients').select('name, name_ar').eq('id', payment.client_id).maybeSingle(),
          sb.from('portal_config').select('invoice_info').maybeSingle()]);
        if (ir.error || !ir.data || pr.error) throw new Error('not loaded');
        const pages = await drawReceipt({ win, inv: ir.data, payment, payments: pr.data || [payment], client: (cr && cr.data) || {},
          info: (gr && gr.data && gr.data.invoice_info) || {}, logoSrc: siteLogo() });
        const pdf = address ? await toBase64(pdfFromPages(win, pages)) : null;
        const { data: res, error } = await sb.rpc('portal_send_receipt', { p_payment: payment.id, p_email: address ? [address] : [], p_pdf: pdf });
        if (error || !res) throw new Error('refused');
        const parts = [];
        let code = null;
        if (res.request != null) {
          for (let n = 0; n < 8 && code == null; n++) {
            await new Promise(ok => win.setTimeout(ok, 1500));
            const s = await sb.rpc('portal_send_status', { p_kind: 'receipt', p_id: payment.id, p_request: res.request });
            if (!s.error) code = s.data;
          }
          if (code != null && (code < 200 || code > 299)) throw new Error('mail');
          parts.push(code == null ? L.pending : L.emailed.replace('{a}', address));
        } else if (res.notified) parts.push(L.notified);
        if (!parts.length) throw new Error('nothing');
        said = parts.join(' ');
      } catch (e) {
        msg(note, L.failed);
        win.alert(L.failed);
        return;
      }
      msg(note, said, true);
      await new Promise(ok => win.setTimeout(ok, 2500));
    }
    return { node, setInvoice, setDate, problem, after };
  }
  // one payment's receipt on screen, drawn from the records the signed-in person may read
  function view(payment, inv, payments) {
    const box = h('div', { class: 'pcert' }, h('p', { class: 'note', text: L.loading }));
    const pages = (async () => {
      const [cr, gr] = await Promise.all([
        sb.from('clients').select('name, name_ar').eq('id', payment.client_id).maybeSingle(),
        sb.from('portal_config').select('invoice_info').maybeSingle()]);
      return drawReceipt({ win, inv, payment, payments, client: (cr && cr.data) || {},
        info: (gr && gr.data && gr.data.invoice_info) || {}, logoSrc: siteLogo() });
    })();
    pages.then(list => clear(box).append(...list), () => clear(box).append(h('p', { class: 'pmsg err', text: L.noShow })));
    const close = () => { wrap.remove(); win.document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    const save = h('button', { class: 'btn red small', type: 'button', text: L.pdf, onclick: async () => {
      try {
        const url = win.URL.createObjectURL(pdfFromPages(win, await pages));
        const a = h('a', { href: url, download: `Receipt-${String(inv.invoice_no || '').replace(/[^A-Za-z0-9._-]+/g, '-')}.pdf`, hidden: true });
        win.document.body.append(a); a.click(); a.remove();
        win.setTimeout(() => win.URL.revokeObjectURL(url), 30000);
      } catch (e) { win.alert(L.noShow); }
    } });
    const closeBtn = h('button', { class: 'btn line small', type: 'button', text: L.close, onclick: close });
    const wrap = h('div', { class: 'pcertover', role: 'dialog', 'aria-modal': 'true', onclick: e => { if (e.target === wrap) close(); } },
      h('div', { class: 'pcertbox' }, h('div', { class: 'pcertbar' }, save, closeBtn), box));
    win.document.addEventListener('keydown', onKey);
    win.document.body.append(wrap);
    closeBtn.focus();
  }
  return { control, view, viewLabel: L.open };
}
