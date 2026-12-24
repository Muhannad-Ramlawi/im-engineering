// Quotations and contracts: one drawing for the screen, the PDF download and the email attachment.
// The wording comes from a template kept in the database. A line starting "# " is a heading, "- " a point,
// and [parties], [services], [payments] and [signatures] stand for those blocks.
import { invoiceRound, invoiceLines, lineTotal, invoiceDiscount, TAX_NOTE, TAX_NOTE_AR } from './certificate.js?v=112';

const W = 1240;
const H = 1754;
const M = 90;
const FOOT = 130;
const RED = '#D62027';
const INK = '#1f2024';
const SOFT = '#66686e';
const LINE = '#dcdde0';
const PALE = '#f6f6f6';
const TINT = '#fbeaea';
const AR = /[\u0600-\u06FF]/;
const BLANK = '______________________';

export const docTitle = kind => (kind === 'contract' ? 'Services Agreement' : 'Quotation');
const num = n => new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n) || 0);
const day = d => {
  if (!d) return '';
  const t = new Date(`${String(d).slice(0, 10)}T00:00:00`);
  return isNaN(t) ? '' : t.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
};
const loadImg = (win, src) => new Promise(ok => {
  if (!src) return ok(null);
  const im = new win.Image();
  const late = win.setTimeout(() => ok(null), 8000);
  const done = v => { win.clearTimeout(late); ok(v); };
  im.onload = () => done(im);
  im.onerror = () => done(null);
  im.src = src;
});

// the payment stages of a document or template: named shares that add up to 100%
export function stagesOf(d) {
  const x = d || {};
  if (Array.isArray(x.stages) && x.stages.length) return x.stages.map(s => ({ label: String(s.label || ''), pct: Number(s.pct) || 0 }));
  const had = x.start_pct != null;
  return [['Down payment', had ? x.start_pct : 50], ['On submission', had ? x.submit_pct : 45], ['Retention', had ? x.approve_pct : 5]]
    .map(([label, pct]) => ({ label, pct: Number(pct) || 0 })).filter(s => s.pct > 0);
}

// each service's share of the total (after any discount), split into the payment stages
export function paymentRows(rec) {
  const lines = invoiceLines(rec);
  const net = invoiceRound(lines.reduce((a, l) => a + lineTotal(l), 0));
  const total = Number(rec.amount) || 0;
  const d = rec.data || {};
  const stages = stagesOf(d);
  const pcts = stages.map(s => s.pct);
  const split = value => {
    const parts = pcts.map(p => invoiceRound(value * p / 100));
    // any rounding difference goes on the last payment that has a share
    const last = pcts.reduce((a, p, i) => (p > 0 ? i : a), 0);
    parts[last] = invoiceRound(parts[last] + value - parts.reduce((a, x) => a + x, 0));
    return parts;
  };
  let left = total;
  const rows = lines.map((l, i) => {
    const value = i === lines.length - 1 ? invoiceRound(left) : invoiceRound(net ? lineTotal(l) * total / net : 0);
    left -= value;
    return { name: l.name, value, parts: split(value) };
  });
  return { stages, pcts, rows, total, totals: split(total) };
}

export async function drawDocument({ win, rec, logoSrc }) {
  const doc = win.document;
  // the client's electronic signature, when there is one
  const sig = rec.signature || null;
  const signedOn = sig ? `${new Date(sig.signed_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' })} (Cairo)` : '';
  const logo = await loadImg(win, logoSrc);
  const drawn = sig && sig.image ? await loadImg(win, sig.image) : null;
  if (doc.fonts && doc.fonts.ready) await doc.fonts.ready;
  const d = rec.data || {};
  const contract = rec.kind === 'contract';
  const cur = rec.currency || 'EGP';
  const client = rec.bill_to || '-';
  const pages = [];
  let g;
  let y;
  const newPage = () => {
    const cv = doc.createElement('canvas');
    cv.width = W; cv.height = H;
    g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    g.fillStyle = RED; g.fillRect(0, 0, W, 12);
    g.textBaseline = 'top';
    pages.push(cv);
    y = M;
  };
  const font = (size, weight = 400) => { g.font = `${weight} ${size}px Inter, "Segoe UI", Tahoma, Arial, sans-serif`; };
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
  const room = need => { if (y + need > H - FOOT) newPage(); };
  const para = (s, { x = M, width = W - 2 * M, size = 22, weight = 400, color = INK } = {}) => {
    const rtl = AR.test(s);
    wrap(s, width, size, weight).forEach(line => {
      room(size * 1.45);
      text(line, rtl ? x + width : x, y, { size, weight, color, align: rtl ? 'right' : 'left' });
      y += size * 1.45;
    });
  };

  // a table: cols are {w, head, right}; rows are arrays of strings; the last row can be a total
  const grid = (cols, rows, { total = false, heights = [], bold = [] } = {}) => {
    const head = () => {
      if (!cols.some(c => c.head)) return;
      const heads = cols.map(c => wrap(c.head || '', c.w - 28, 18, 700));
      const tall = Math.max(...heads.map(l => l.length)) * 24 + 24;
      g.fillStyle = INK; g.fillRect(M, y, W - 2 * M, tall);
      let x = M;
      cols.forEach((c, k) => {
        heads[k].forEach((s, n) => text(s, c.right ? x + c.w - 14 : x + 14, y + 14 + n * 24, { size: 18, weight: 700, color: '#fff', align: c.right ? 'right' : 'left' }));
        x += c.w;
      });
      y += tall;
      g.fillStyle = RED; g.fillRect(M, y, W - 2 * M, 3); y += 3;
    };
    room(140);
    head();
    rows.forEach((row, i) => {
      const isTotal = total && i === rows.length - 1;
      const cells = cols.map((c, k) => wrap(row[k] || '', c.w - 28, 20, isTotal || bold.includes(k) ? 700 : 400));
      const height = Math.max(heights[i] || 0, Math.max(...cells.map(c => c.length)) * 28 + 20);
      // a total never starts a page on its own
      if (y + height + (total && i === rows.length - 2 ? 50 : 0) > H - FOOT) { newPage(); head(); }
      if (isTotal) { g.fillStyle = TINT; g.fillRect(M, y, W - 2 * M, height); }
      else if (i % 2 === 1) { g.fillStyle = PALE; g.fillRect(M, y, W - 2 * M, height); }
      let x = M;
      cols.forEach((c, k) => {
        cells[k].forEach((s, n) => {
          const rtl = AR.test(s);
          text(s, c.right || rtl ? x + c.w - 14 : x + 14, y + 11 + n * 28,
            { size: 20, weight: isTotal || bold.includes(k) ? 700 : 400, align: c.right || rtl ? 'right' : 'left' });
        });
        x += c.w;
      });
      y += height;
      g.fillStyle = isTotal ? RED : LINE; g.fillRect(M, y, W - 2 * M, 1);
    });
    y += 18;
  };

  const lines = invoiceLines(rec);
  const net = invoiceRound(lines.reduce((a, l) => a + lineTotal(l), 0));
  const off = invoiceRound(net - Number(rec.amount)) > 0.004 ? invoiceDiscount(rec.discount_kind, rec.discount_value, net) : 0;

  const services = () => {
    const full = W - 2 * M;
    const itemDisc = lines.some(l => Number(l.disc) > 0);
    const cols = [{ w: 60, head: '#' }, { w: full - 60 - 190 - 90 - (itemDisc ? 140 : 0) - 210, head: 'SERVICE' },
      { w: 190, head: 'PRICE', right: true }, { w: 90, head: 'QTY', right: true },
      ...(itemDisc ? [{ w: 140, head: 'DISCOUNT', right: true }] : []), { w: 210, head: `AMOUNT (${cur})`, right: true }];
    const rows = lines.map((l, i) => [String(i + 1), l.detail ? `${l.name}\n${l.detail}` : l.name, num(l.price), String(Number(l.qty) || 0),
      ...(itemDisc ? [l.disc ? `${Number(l.disc)}%` : '-'] : []), num(lineTotal(l))]);
    const extra = (k, v) => cols.map((c, i) => (i === 1 ? k : i === cols.length - 1 ? v : ''));
    if (off > 0.004) {
      rows.push(extra('Subtotal', num(net)));
      rows.push(extra(rec.discount_kind === 'percent' ? `Discount (${Number(rec.discount_value)}%)` : 'Discount', `-${num(off)}`));
    }
    rows.push(extra('Total', num(rec.amount)));
    grid(cols, rows, { total: true });
    y -= 6;
    const arabic = lines.some(l => AR.test(`${l.name}${l.detail}`)) || AR.test(client);
    para(TAX_NOTE, { size: 20, color: SOFT });
    if (arabic) para(TAX_NOTE_AR, { size: 20, color: SOFT });
    y += 12;
  };

  const payments = () => {
    const p = paymentRows(rec);
    const used = p.stages.map((s, i) => i).filter(i => p.pcts[i] > 0);
    if (!used.length) return;
    const full = W - 2 * M;
    const cw = 210;
    // one stage, or four and more, read better as a list of stages
    if (used.length === 1 || used.length > 3) {
      const list = used.map(i => [p.stages[i].label, `${p.pcts[i]}%`, num(p.totals[i])]);
      list.push(['Total', '100%', num(p.total)]);
      grid([{ w: full - 150 - 260, head: 'PAYMENT STAGE' }, { w: 150, head: 'SHARE', right: true }, { w: 260, head: `AMOUNT (${cur})`, right: true }], list, { total: true });
      return;
    }
    const cols = [{ w: full - cw * (used.length + 1), head: `SERVICE (${cur})` },
      ...used.map(i => ({ w: cw, head: `${p.stages[i].label.toUpperCase()} ${p.pcts[i]}%`, right: true })), { w: cw, head: 'TOTAL', right: true }];
    const rows = p.rows.map(r => [r.name, ...used.map(i => num(r.parts[i])), num(r.value)]);
    if (p.rows.length > 1) rows.push(['All services', ...used.map(i => num(p.totals[i])), num(p.total)]);
    grid(cols, rows, { total: p.rows.length > 1 });
  };

  const parties = () => {
    const half = (W - 2 * M - 24) / 2;
    const left = contract
      ? ['THE CONSULTANT', d.consultant || 'IM Engineering', [d.company || '', `National ID no. ${BLANK}`]]
      : ['FROM', 'IM Engineering (IMES)', [d.company || '']];
    const right = contract
      ? ['THE CLIENT', client, [`Address: ${d.client_address || BLANK}`, `Represented by: ${d.rep_name || BLANK}`,
        `National ID no. ${BLANK}`, rec.bill_email || '']]
      : ['PREPARED FOR', client, [d.client_address || '', rec.bill_email || '', rec.project ? `Project: ${rec.project}` : '']];
    const lay = ([label, name, rest]) => [{ s: label, size: 17, weight: 700, color: RED, gap: 30 },
      ...wrap(name, half - 48, 23, 700).map(s => ({ s, size: 23, weight: 700, color: INK, gap: 33 })),
      ...rest.filter(Boolean).flatMap(t => wrap(t, half - 48, 19, 400)).map(s => ({ s, size: 19, weight: 400, color: SOFT, gap: 30 }))];
    const boxes = [lay(left), lay(right)];
    const height = Math.max(...boxes.map(b => b.reduce((a, l) => a + l.gap, 0))) + 40;
    room(height);
    boxes.forEach((b, i) => {
      const x = M + i * (half + 24);
      g.fillStyle = PALE; g.fillRect(x, y, half, height);
      g.fillStyle = RED; g.fillRect(x, y, 6, height);
      let ty = y + 22;
      b.forEach(l => { text(l.s, AR.test(l.s) ? x + half - 24 : x + 30, ty, { ...l, align: AR.test(l.s) ? 'right' : 'left' }); ty += l.gap; });
    });
    y += height + 22;
  };

  const signatures = () => {
    const w = (W - 2 * M - 220) / 2;
    const cols = [{ w: 220, head: '' }, { w, head: 'FOR IM ENGINEERING' }, { w, head: AR.test(client) ? 'FOR THE CLIENT' : `FOR ${client.toUpperCase()}`.slice(0, 40) }];
    const rows = [['Name', d.signer || '', sig ? sig.signer_name : d.rep_name || ''], ['Title', d.signer_title || 'CEO', d.rep_title || ''],
      ...(contract ? [['National ID no.', '', '']] : []), ['Signature', '', sig ? 'Signed electronically, see below' : ''],
      ...(contract ? [['Company stamp', '', '']] : []), ['Date', '', sig ? signedOn : '']];
    const heights = rows.map(r => (r[0] === 'Signature' || r[0] === 'Company stamp' ? 100 : 56));
    room(heights.reduce((a, b) => a + b, 70));
    grid(cols, rows, { heights, bold: [0] });
  };

  newPage();
  if (logo) {
    const lw = 340;
    g.drawImage(logo, M, y, lw, lw * logo.naturalHeight / logo.naturalWidth);
  }
  let ry = y;
  text(docTitle(rec.kind).toUpperCase(), W - M, ry, { size: 40, weight: 800, color: RED, align: 'right' }); ry += 58;
  [['No.', rec.doc_no], ['Date', day(rec.doc_date)], ['Valid until', contract ? '' : day(rec.valid_until)]]
    .filter(r => r[1]).forEach(([k, v]) => { text(`${k} ${v}`, W - M, ry, { size: 21, align: 'right' }); ry += 32; });
  y = Math.max(ry, y + 110) + 26;
  if (rec.project) { para(rec.project, { size: 27, weight: 700 }); y += 14; }

  const fill = {
    no: rec.doc_no, date: day(rec.doc_date), valid_until: day(rec.valid_until), client, project: rec.project || BLANK,
    consultant: d.consultant || 'IM Engineering', total: `${cur} ${num(rec.amount)}`, currency: cur,
    address: d.client_address || BLANK, email: rec.bill_email || BLANK,
    first_pct: String(stagesOf(d)[0] ? stagesOf(d)[0].pct : 0),
    start_pct: String(Number(d.start_pct) || 0), submit_pct: String(Number(d.submit_pct) || 0), approve_pct: String(Number(d.approve_pct) || 0),
    days: String(Number(d.days) || 0)
  };
  const source = String(d.body || '[parties]\n# Price\n[services]\n[signatures]').replace(/\{(\w+)\}/g, (m, k) => (fill[k] != null ? fill[k] : m));
  let clause = 0;
  const all = source.split(/\r?\n/).map(x => x.trim());
  all.forEach((line, at) => {
    if (!line) { y += 10; return; }
    if (line === '[parties]') return parties();
    if (line === '[services]') return services();
    if (line === '[payments]') return payments();
    if (line === '[signatures]') return signatures();
    if (line.startsWith('# ')) {
      // the signature table starts on the same page as its heading
      const signs = all.slice(at + 1).filter(Boolean).slice(0, 3).includes('[signatures]');
      room(signs ? (contract ? 700 : 520) : 150);
      y += 16;
      clause++;
      para(contract ? `${clause}.  ${line.slice(2)}` : line.slice(2), { size: 27, weight: 800 });
      g.fillStyle = RED; g.fillRect(M, y, 80, 4); y += 18;
      return;
    }
    if (line.startsWith('- ')) {
      room(32);
      g.fillStyle = RED; g.fillRect(M + 6, y + 9, 9, 9);
      para(line.slice(2), { x: M + 34, width: W - 2 * M - 34 });
      y += 6;
      return;
    }
    para(line);
    y += 6;
  });
  if (rec.note) { y += 14; room(80); text('NOTES', M, y, { size: 18, weight: 700, color: SOFT }); y += 32; para(rec.note, { size: 21 }); }
  if (sig) {
    y += 24; room(380);
    g.fillStyle = RED; g.fillRect(M, y, W - 2 * M, 4); y += 24;
    text('ELECTRONIC SIGNATURE', M, y, { size: 20, weight: 800, color: RED }); y += 36;
    para(`Signed by ${sig.signer_name}${sig.signer_email ? ` (${sig.signer_email})` : ''} on ${signedOn}.`, { size: 21 });
    y += 8;
    if (drawn) { const h0 = 150; g.drawImage(drawn, M, y, h0 * drawn.naturalWidth / drawn.naturalHeight, h0); y += h0 + 8; }
    else if (sig.method === 'typed') { g.font = 'italic 600 54px "Segoe Script", "Brush Script MT", cursive'; g.fillStyle = INK; g.textAlign = 'left'; g.direction = AR.test(sig.signer_name) ? 'rtl' : 'ltr'; g.fillText(sig.signer_name, M, y + 8); y += 84; }
    if (sig.consent) para(sig.consent, { size: 18 });
    if (sig.fingerprint) para(`Document fingerprint: ${sig.fingerprint.slice(0, 32)}`, { size: 17 });
  }

  pages.forEach((cv, i) => {
    g = cv.getContext('2d');
    g.textBaseline = 'top';
    g.fillStyle = LINE; g.fillRect(M, H - 96, W - 2 * M, 2);
    text('IM Engineering  ·  imengineering.net  ·  info@imengineering.net', M, H - 76, { size: 18, color: SOFT });
    text(`${docTitle(rec.kind)} ${rec.doc_no}  ·  Page ${i + 1} of ${pages.length}`, W - M, H - 76, { size: 18, color: SOFT, align: 'right' });
    if (contract && !sig) text('Initials:  IM Engineering ________      Client ________', W / 2, H - 46, { size: 18, color: SOFT, align: 'center' });
    if (contract && sig) text(`Signed electronically by the client on ${signedOn}`, W / 2, H - 46, { size: 18, color: SOFT, align: 'center' });
  });
  return pages;
}
