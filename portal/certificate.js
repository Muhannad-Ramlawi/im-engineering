// The payment certificate: one drawing used for the screen, the PDF download and the email attachment.
// Drawn on canvas pages (A4 at 150 dpi) so Arabic shapes correctly, then wrapped in a small PDF.

const W = 1240;
const H = 1754;
const M = 90;
const RED = '#D62027';
const INK = '#1f2024';
const SOFT = '#66686e';
const LINE = '#dcdde0';
const AR = /[\u0600-\u06FF]/;
// printed on every certificate
export const TAX_NOTE = 'Prices exclude VAT and any applicable taxes.';
export const TAX_NOTE_AR = 'الأسعار لا تشمل ضريبة القيمة المضافة وأي ضرائب مطبقة.';

export const invoiceRound = n => Math.round((Number(n) || 0) * 100) / 100;
export const lineTotal = l => invoiceRound((Number(l.price) || 0) * (Number(l.qty) || 0) * (1 - (Number(l.disc) || 0) / 100));

// the discount on the whole invoice, in money, for a given subtotal (after any item discounts)
export function invoiceDiscount(kind, value, subtotal) {
  const v = Math.max(0, Number(value) || 0);
  return invoiceRound(kind === 'percent' ? subtotal * Math.min(100, v) / 100 : Math.min(subtotal, v));
}

// the invoice's line items, or one line for invoices saved without any (or whose amount was edited since)
export function invoiceLines(inv) {
  const items = Array.isArray(inv.items) ? inv.items : [];
  const total = invoiceRound(items.reduce((a, l) => a + lineTotal(l), 0));
  // a service template has lines and no saved total
  if (items.length && (inv.amount == null || Math.abs(total - invoiceDiscount(inv.discount_kind, inv.discount_value, total) - Number(inv.amount)) < 0.01)) return items;
  return [{ name: inv.description || `Payment certificate ${inv.invoice_no}`, detail: '', price: Number(inv.amount), qty: 1, disc: 0 }];
}

const num = n => new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n) || 0);
const day = d => {
  if (!d) return '-';
  const t = new Date(`${String(d).slice(0, 10)}T00:00:00`);
  return isNaN(t) ? '-' : t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};
const loadImg = (win, src) => new Promise(ok => {
  if (!src) return ok(null);
  const im = new win.Image();
  // a picture that never arrives must not hold the certificate back
  const late = win.setTimeout(() => ok(null), 8000);
  const done = v => { win.clearTimeout(late); ok(v); };
  im.onload = () => done(im);
  im.onerror = () => done(null);
  im.src = src;
});

export async function drawCertificate({ win, inv, payments, client, info, instapay, logoSrc }) {
  const doc = win.document;
  const [logo, qr] = await Promise.all([loadImg(win, logoSrc), loadImg(win, instapay && instapay.instapay_qr)]);
  if (doc.fonts && doc.fonts.ready) await doc.fonts.ready;
  const pages = [];
  let g;
  let y;
  const newPage = () => {
    const cv = doc.createElement('canvas');
    cv.width = W; cv.height = H;
    g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    g.textBaseline = 'top';
    pages.push(cv);
    y = M;
  };
  const font = (size, weight = 400) => { g.font = `${weight} ${size}px Inter, "Segoe UI", Tahoma, Arial, sans-serif`; };
  // align is the edge of the text at x: 'left' or 'right'
  const text = (s, x, ty, { size = 22, weight = 400, color = INK, align = 'left' } = {}) => {
    font(size, weight); g.fillStyle = color; g.textAlign = align;
    g.direction = AR.test(s) ? 'rtl' : 'ltr';
    g.fillText(s, x, ty);
  };
  const wrap = (s, width, size, weight) => {
    font(size, weight);
    const out = [];
    String(s || '').split(/\r?\n/).forEach(par => {
      let line = '';
      par.split(/\s+/).filter(Boolean).forEach(word => {
        const next = line ? `${line} ${word}` : word;
        if (g.measureText(next).width <= width) { line = next; return; }
        if (line) out.push(line);
        line = word;
        while (g.measureText(line).width > width && line.length > 1) {
          let n = line.length - 1;
          while (n > 1 && g.measureText(line.slice(0, n)).width > width) n--;
          out.push(line.slice(0, n)); line = line.slice(n);
        }
      });
      out.push(line);
    });
    return out;
  };
  const block = (s, x, width, opts = {}) => {
    const size = opts.size || 22;
    wrap(s, width, size, opts.weight || 400).forEach(line => {
      room(size * 1.45);
      text(line, x, y, opts);
      y += size * 1.45;
    });
  };
  const rule = (ty, color = LINE, thick = 2) => { g.fillStyle = color; g.fillRect(M, ty, W - 2 * M, thick); };
  const room = need => { if (y + need > H - M) newPage(); };

  newPage();
  const cur = inv.currency || 'EGP';
  const paid = invoiceRound(payments.reduce((a, p) => a + Number(p.amount || 0), 0));
  const due = inv.cancelled ? 0 : Math.max(0, invoiceRound(Number(inv.amount) - paid));
  const state = inv.cancelled ? 'CANCELLED' : due <= 0 ? 'PAID' : '';

  text('PAYMENT CERTIFICATE', M, y, { size: 46, weight: 800 });
  if (logo) {
    const lw = 300;
    g.drawImage(logo, W - M - lw, M - 4, lw, lw * logo.naturalHeight / logo.naturalWidth);
  }
  y += 100;
  text('IM Engineering', M, y, { size: 26, weight: 700 }); y += 40;
  block(info.company || 'Cairo, Egypt\nhttps://imengineering.net\ninfo@imengineering.net', M, 600, { size: 21, color: SOFT });
  y += 24;
  rule(y, RED, 4); y += 30;

  const top = y;
  text('BILL TO', M, y, { size: 18, weight: 700, color: SOFT }); y += 32;
  block(inv.bill_to || (client && (client.name || client.name_ar)) || '-', M, 560, { size: 26, weight: 700 });
  if (inv.bill_email) block(inv.bill_email, M, 560, { size: 21, color: SOFT });
  const leftEnd = y;
  y = top;
  [['Certificate number', inv.invoice_no], ['Issued', day(inv.issue_date)], ['Due', day(inv.due_date)], ['PO number', inv.po_number]]
    .filter(r => r[1] && r[1] !== '-')
    .forEach(([k, v]) => {
      text(k, 800, y, { size: 21, color: SOFT });
      text(String(v), W - M, y, { size: 21, weight: 700, align: 'right' });
      y += 36;
    });
  y = Math.max(y, leftEnd) + 34;

  // column right edges
  const cPrice = 760, cQty = 855, cDisc = 990, cAmt = W - M;
  const head = () => {
    g.fillStyle = INK; g.fillRect(M, y, W - 2 * M, 50);
    const o = { size: 18, weight: 700, color: '#fff' };
    text('ITEM', M + 16, y + 15, o);
    text('PRICE', cPrice, y + 15, { ...o, align: 'right' });
    text('QTY', cQty, y + 15, { ...o, align: 'right' });
    text('DISCOUNT', cDisc, y + 15, { ...o, align: 'right' });
    text('AMOUNT', cAmt - 16, y + 15, { ...o, align: 'right' });
    y += 66;
  };
  head();
  const lines = invoiceLines(inv);
  lines.forEach(l => {
    const name = wrap(l.name || '-', 520, 22, 700);
    const detail = l.detail ? wrap(l.detail, 520, 19, 400) : [];
    const height = name.length * 31 + detail.length * 27 + 24;
    if (y + Math.min(height, 200) > H - M) { newPage(); head(); }
    const startPage = pages.length;
    const rowTop = y;
    text(num(l.price), cPrice, rowTop, { align: 'right' });
    text(String(Number(l.qty) || 0), cQty, rowTop, { align: 'right' });
    text(l.disc ? `${Number(l.disc)}%` : '-', cDisc, rowTop, { align: 'right' });
    text(num(lineTotal(l)), cAmt - 16, rowTop, { weight: 700, align: 'right' });
    name.forEach(s => { room(31); text(s, M + 16, y, { size: 22, weight: 700 }); y += 31; });
    detail.forEach(s => { room(27); text(s, M + 16, y, { size: 19, color: SOFT }); y += 27; });
    y += 12;
    if (pages.length === startPage) rule(y, LINE, 2);
    y += 14;
  });

  room(230);
  y += 10;
  const gross = invoiceRound(lines.reduce((a, l) => a + (Number(l.price) || 0) * (Number(l.qty) || 0), 0));
  const net = invoiceRound(lines.reduce((a, l) => a + lineTotal(l), 0));
  const off = invoiceRound(gross - net);
  // only when the listed items are the saved ones, so the lines always add up to the total
  const whole = invoiceRound(net - Number(inv.amount)) > 0.004 ? invoiceDiscount(inv.discount_kind, inv.discount_value, net) : 0;
  const sumRow = (k, v, o = {}) => {
    text(k, 700, y, { size: 22, color: SOFT, ...o });
    text(v, W - M - 16, y, { size: 22, weight: 700, align: 'right', ...o, color: o.color || INK });
    y += 40;
  };
  sumRow('Subtotal', num(gross));
  if (off > 0.004) sumRow(whole > 0.004 ? 'Item discounts' : 'Discount', `-${num(off)}`);
  if (whole > 0.004) sumRow(inv.discount_kind === 'percent' ? `Discount (${Number(inv.discount_value)}%)` : 'Discount', `-${num(whole)}`);
  sumRow('Total', `${num(inv.amount)} ${cur}`);
  if (paid > 0) sumRow('Paid', `-${num(paid)} ${cur}`);
  y += 6;
  g.fillStyle = '#fdeaeb'; g.fillRect(680, y, W - M - 680, 62);
  text('Amount Due', 700, y + 18, { size: 25, weight: 800, color: RED });
  text(`${num(due)} ${cur}`, W - M - 16, y + 18, { size: 25, weight: 800, color: RED, align: 'right' });
  y += 86;
  if (state) {
    text(state, M, y - 74, { size: 44, weight: 800, color: state === 'PAID' ? '#14532d' : SOFT });
  }

  if (payments.length) {
    room(80);
    text('PAYMENTS RECEIVED', M, y, { size: 18, weight: 700, color: SOFT }); y += 34;
    payments.slice().sort((a, b) => String(a.paid_on).localeCompare(String(b.paid_on))).forEach(p => {
      room(34);
      text(day(p.paid_on), M, y, { size: 21 });
      text(p.method || '-', M + 220, y, { size: 21 });
      text(`${num(p.amount)} ${cur}`, 700, y, { size: 21, weight: 700, align: 'right' });
      y += 34;
    });
    y += 20;
  }
  if (inv.note) {
    room(70);
    text('NOTES', M, y, { size: 18, weight: 700, color: SOFT }); y += 32;
    block(inv.note, M, W - 2 * M, { size: 21 });
    y += 20;
  }
  // how to pay and the closing line sit at the bottom of the last page, while something is still due
  const address = (instapay && instapay.instapay_address) || '';
  const payUrl = (instapay && instapay.instapay_link) || '';
  const link = /^https:\/\//i.test(payUrl) ? payUrl : '';
  const hasPay = due > 0 && (info.payment || qr || address || link);
  const payLines = hasPay && info.payment ? wrap(info.payment, 700, 21, 400) : [];
  const account = hasPay && address ? wrap(`InstaPay: ${address}`, 700, 23, 700) : [];
  const linkLines = hasPay && link ? wrap(address ? link : `InstaPay: ${link}`, 700, 23, 700) : [];
  const closing = wrap(info.footer || 'Thank you for your business.', W - 2 * M, 22, 700);
  const textHeight = 34 + payLines.length * 31 + (account.length + linkLines.length) * 33;
  const payHeight = hasPay ? 24 + Math.max(textHeight, qr ? 220 : 0) + 16 : 0;
  // in Arabic too when the invoice has Arabic on it
  const arabic = [inv.bill_to, inv.note, client && !inv.bill_to && client.name, info.footer, ...lines.flatMap(l => [l.name, l.detail])]
    .some(v => AR.test(String(v || '')));
  const taxLines = arabic ? [TAX_NOTE, TAX_NOTE_AR] : [TAX_NOTE];
  const bottom = payHeight + taxLines.length * 30 + 10 + closing.length * 32;
  // the foot may use part of the bottom margin
  const floor = H - 50;
  if (y + 14 + bottom > floor) newPage();
  y = Math.max(y + 14, floor - bottom);
  if (hasPay) {
    rule(y, LINE, 2); y += 24;
    const payTop = y;
    text('PAYMENT INSTRUCTION', M, y, { size: 18, weight: 700, color: SOFT }); y += 34;
    payLines.forEach(s => { text(s, M, y, { size: 21 }); y += 31; });
    account.forEach(s => { text(s, M, y, { size: 23, weight: 700 }); y += 33; });
    // the link and the code can be clicked in the PDF
    const links = [];
    linkLines.forEach(s => {
      text(s, M, y, { size: 23, weight: 700, color: RED });
      links.push({ x: M, y, w: g.measureText(s).width, h: 31, url: link });
      y += 33;
    });
    if (qr) {
      const qh = 220 * qr.naturalHeight / qr.naturalWidth;
      g.drawImage(qr, W - M - 220, payTop, 220, qh);
      if (link) links.push({ x: W - M - 220, y: payTop, w: 220, h: qh, url: link });
    }
    pages[pages.length - 1].links = links;
    y = payTop + payHeight - 24;
  }
  taxLines.forEach(s => { text(s, M, y, { size: 20, color: SOFT }); y += 30; });
  y += 10;
  closing.forEach(s => { text(s, M, y, { size: 22, weight: 700 }); y += 32; });
  return pages;
}

export function pdfFromPages(win, pages) {
  const enc = new win.TextEncoder();
  const parts = [];
  const offs = [];
  let len = 0;
  const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, body) => { offs[n] = len; put(`${n} 0 obj\n`); body(); put('\nendobj\n'); };
  put('%PDF-1.4\n');
  const count = pages.length;
  obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => put(`<< /Type /Pages /Count ${count} /Kids [${pages.map((c, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`));
  pages.forEach((cv, i) => {
    const p = 3 + i * 3;
    const data = win.atob(cv.toDataURL('image/jpeg', 0.88).split(',')[1]);
    const bytes = Uint8Array.from(data, ch => ch.charCodeAt(0));
    const draw = 'q 595.28 0 0 841.89 0 0 cm /I Do Q';
    const kx = 595.28 / cv.width, ky = 841.89 / cv.height;
    const annots = (cv.links || []).map(l => {
      const url = (/^[\x21-\x7e]+$/.test(l.url) ? l.url : encodeURI(l.url)).replace(/[\\()]/g, '\\$&');
      const rect = [l.x * kx, 841.89 - (l.y + l.h) * ky, (l.x + l.w) * kx, 841.89 - l.y * ky].map(n => n.toFixed(2)).join(' ');
      return `<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${rect}] /A << /S /URI /URI (${url}) >> >>`;
    }).join(' ');
    obj(p, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /I ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R${annots ? ` /Annots [${annots}]` : ''} >>`));
    obj(p + 1, () => put(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
    obj(p + 2, () => {
      put(`<< /Type /XObject /Subtype /Image /Width ${cv.width} /Height ${cv.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>\nstream\n`);
      put(bytes);
      put('\nendstream');
    });
  });
  const xref = len;
  const size = 3 + count * 3;
  put(`xref\n0 ${size}\n0000000000 65535 f \n`);
  for (let n = 1; n < size; n++) put(`${String(offs[n]).padStart(10, '0')} 00000 n \n`);
  put(`trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new win.Blob(parts, { type: 'application/pdf' });
}
