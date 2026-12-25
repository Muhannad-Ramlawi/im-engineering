// The admin's Invoices section, and the certificate view clients open from their own invoices.
// Only the admin can create, change, record, send or notify (the database enforces it).
// Nothing is emailed or notified unless the admin presses the button for it.
import { drawCertificate, pdfFromPages, invoiceLines, lineTotal, invoiceRound, invoiceDiscount } from './certificate.js?v=113';
import { makeSend } from './send.js?v=113';
import { makeEmailPick, ONE_OFF } from './emailpick.js?v=113';
import { makeReceipts } from './receipts.js?v=113';
import { makeSigning } from './signing.js?v=113';

const STR = {
  en: {
    tab: 'Invoices', back: 'All invoices', newInv: 'New invoice', settings: 'Invoice settings', search: 'Search number, customer or item',
    status: 'Status', customer: 'Customer', all: 'All', unpaid: 'Unpaid', number: 'Number', issued: 'Issued', due: 'Due', total: 'Total',
    paid: 'Paid', balance: 'Amount due', overdue: 'Overdue', invoiced: 'Invoiced', empty: 'No invoices match.', open: 'Open',
    pdf: 'Download PDF', edit: 'Edit', duplicate: 'Duplicate', record: 'Record payment',
    cancelInv: 'Cancel invoice', restore: 'Restore invoice', del: 'Delete', delAsk: 'Delete this invoice and its payments?',
    yesDel: 'Yes, delete', no: 'No', cancel: 'Cancel', save: 'Save', saved: 'Saved', remove: 'Remove', removeAsk: 'Remove this payment?',
    payments: 'Payments', noPayments: 'No payments yet.', date: 'Date', method: 'Method', reference: 'Reference', amount: 'Amount',
    currency: 'Currency', project: 'Project (optional)', none: 'None', dueDate: 'Due date (leave empty for none)', issueDate: 'Issue date',
    billTo: 'Bill to (leave empty to use the customer name)', billEmail: 'Customer email (optional)', po: 'PO number (optional)',
    items: 'Items', item: 'Item', detail: 'Description', price: 'Price', qty: 'Quantity', disc: 'Discount %', addLine: 'Add custom item', customItem: 'Custom item (type your own)', oneOff: 'Someone else (no company)', oneOffShort: 'One-off customer', oneOffHint: 'No company is added. Type their name and email.', needName: 'Type their name under "Bill to".',
    note: 'Notes (printed on the certificate)', required: 'Fill in the customer, the number and at least one item with an amount.',
    taken: 'That number is already used for this customer.', failed: 'That did not work. Please try again.',
    to: 'To (separate addresses with commas, up to 5)', subject: 'Subject', message: 'Message', sendNow: 'Send now',
    subjectText: 'Payment Certificate {n} from IM Engineering', thanks: 'Thank you for your business. Amount due: {a}',
    thanksPaid: 'Thank you for your business. This certificate is paid in full.',
    badTo: 'Check the email addresses.', sending: 'Sending...', noKey: 'Email sending is not set up yet, so nothing was sent.',
    sent: 'Sent to {a}', refused: 'The mail service refused it (code {c}). Nothing was marked as sent.',
    pending: 'Handed to the mail service, not confirmed yet.', sentOn: 'Emailed {d}', notifiedOn: 'Notification sent {d}', neverSent: 'Not sent or notified from the portal yet.',
    notifyAsk: 'Send a portal notification about this invoice to: {a}? Phones are alerted too, and email if email sending is on.',
    yesNotify: 'Yes, notify', noLogins: 'This customer has no portal login to notify.', notified: 'Notification sent to {n}.',
    company: 'Your company lines (under the name)', payment: 'Payment instructions (bank or InstaPay details)', footer: 'Closing line',
    setLead: 'These print on every certificate, and customers see them. The InstaPay QR comes from Settings.',
    st: { paid: 'Paid', part: 'Partly paid', overdue: 'Overdue', due: 'Unpaid', cancelled: 'Cancelled' }, view: 'View certificate', close: 'Close',
    bank: 'Bank transfer', cash: 'Cash', check: 'Check', loading: 'Preparing...',
    prices: 'Price list', fromList: 'Add from the price list', choose: 'Choose an item...', section: 'Section (optional)', unit: 'Unit (per month, per drawing...)',
    suggested: 'Suggested price, not confirmed', suggestedTag: 'Suggested', addPrice: 'Add to the price list', noPrices: 'The price list is empty.',
    priceRequired: 'Give the item a name and a price.', priceLead: 'Only you see this list. Items you pick are copied onto the invoice, where you can change them.',
    removeItemAsk: 'Remove this item?', viewOnly: 'View only',
    discount: 'Discount on the whole invoice', discountKind: 'Discount type', percent: 'Percentage (%)', fixed: 'Amount', subtotal: 'Subtotal', discountLine: 'Discount'
  },
  ar: {
    tab: 'الفواتير', back: 'كل الفواتير', newInv: 'فاتورة جديدة', settings: 'إعدادات الفواتير', search: 'ابحث برقم الفاتورة أو العميل أو البند',
    status: 'الحالة', customer: 'العميل', all: 'الكل', unpaid: 'غير مسددة', number: 'الرقم', issued: 'تاريخ الإصدار', due: 'الاستحقاق', total: 'الإجمالي',
    paid: 'المدفوع', balance: 'المستحق', overdue: 'متأخر', invoiced: 'إجمالي الفواتير', empty: 'لا توجد فواتير مطابقة.', open: 'فتح',
    pdf: 'تنزيل PDF', edit: 'تعديل', duplicate: 'نسخ', record: 'تسجيل دفعة',
    cancelInv: 'إلغاء الفاتورة', restore: 'استعادة الفاتورة', del: 'حذف', delAsk: 'حذف هذه الفاتورة ومدفوعاتها؟',
    yesDel: 'نعم، احذف', no: 'لا', cancel: 'إلغاء', save: 'حفظ', saved: 'تم الحفظ', remove: 'إزالة', removeAsk: 'إزالة هذه الدفعة؟',
    payments: 'المدفوعات', noPayments: 'لا توجد مدفوعات بعد.', date: 'التاريخ', method: 'طريقة الدفع', reference: 'المرجع', amount: 'القيمة',
    currency: 'العملة', project: 'المشروع (اختياري)', none: 'لا يوجد', dueDate: 'تاريخ الاستحقاق (اتركه فارغا إن لم يوجد)', issueDate: 'تاريخ الإصدار',
    billTo: 'الفاتورة باسم (اتركه فارغا لاستخدام اسم العميل)', billEmail: 'بريد العميل (اختياري)', po: 'رقم أمر الشراء (اختياري)',
    items: 'البنود', item: 'البند', detail: 'الوصف', price: 'السعر', qty: 'الكمية', disc: 'خصم %', addLine: 'إضافة بند خاص', customItem: 'بند خاص (اكتبه بنفسك)', oneOff: 'شخص آخر (بدون شركة)', oneOffShort: 'عميل لمرة واحدة', oneOffHint: 'لن تُضاف شركة. اكتب الاسم في "الفاتورة باسم" والبريد بالأسفل.', needName: 'اكتب الاسم في "الفاتورة باسم".',
    note: 'ملاحظات (تظهر في المستخلص)', required: 'أدخل العميل والرقم وبندا واحدا على الأقل بقيمة.',
    taken: 'هذا الرقم مستخدم بالفعل لهذا العميل.', failed: 'لم ينجح ذلك. حاول مرة أخرى.',
    to: 'إلى (افصل العناوين بفاصلة، حتى 5)', subject: 'العنوان', message: 'الرسالة', sendNow: 'إرسال الآن',
    subjectText: 'Payment Certificate {n} from IM Engineering', thanks: 'Thank you for your business. Amount due: {a}',
    thanksPaid: 'Thank you for your business. This certificate is paid in full.',
    badTo: 'راجع عناوين البريد.', sending: 'جار الإرسال...', noKey: 'إرسال البريد غير مفعل بعد، ولم يتم إرسال أي شيء.',
    sent: 'تم الإرسال إلى {a}', refused: 'رفضت خدمة البريد الرسالة (الرمز {c}). لم تسجل كمرسلة.',
    pending: 'سلمت إلى خدمة البريد ولم يتأكد وصولها بعد.', sentOn: 'أرسلت بالبريد {d}', notifiedOn: 'أرسل الإشعار {d}', neverSent: 'لم ترسل ولم يرسل إشعار من البوابة بعد.',
    notifyAsk: 'إرسال إشعار في البوابة عن هذه الفاتورة إلى: {a}؟ يصل تنبيه للهاتف أيضا، وبريد إذا كان الإرسال مفعلا.',
    yesNotify: 'نعم، أرسل', noLogins: 'لا يوجد حساب دخول لهذا العميل لإشعاره.', notified: 'أرسل الإشعار إلى {n}.',
    company: 'سطور الشركة (تحت الاسم)', payment: 'تعليمات الدفع (بيانات البنك أو إنستاباي)', footer: 'سطر الختام',
    setLead: 'تظهر هذه في كل مستخلص ويراها العملاء. رمز إنستاباي يؤخذ من الإعدادات.',
    st: { paid: 'مدفوعة', part: 'مدفوعة جزئيا', overdue: 'متأخرة', due: 'غير مسددة', cancelled: 'ملغاة' }, view: 'عرض المستخلص', close: 'إغلاق',
    bank: 'تحويل بنكي', cash: 'نقدا', check: 'شيك', loading: 'جار التجهيز...',
    prices: 'قائمة الأسعار', fromList: 'أضف من قائمة الأسعار', choose: 'اختر بندا...', section: 'القسم (اختياري)', unit: 'الوحدة (شهريا، لكل لوحة...)',
    suggested: 'سعر مقترح لم يتم اعتماده', suggestedTag: 'مقترح', addPrice: 'أضف إلى قائمة الأسعار', noPrices: 'قائمة الأسعار فارغة.',
    priceRequired: 'أدخل اسم البند وسعره.', priceLead: 'هذه القائمة لا يراها غيرك. تنسخ البنود المختارة إلى الفاتورة ويمكنك تعديلها هناك.',
    removeItemAsk: 'إزالة هذا البند؟', viewOnly: 'للعرض فقط',
    discount: 'خصم على الفاتورة كلها', discountKind: 'نوع الخصم', percent: 'نسبة (%)', fixed: 'مبلغ', subtotal: 'الإجمالي قبل الخصم', discountLine: 'الخصم'
  }
};

export function makeInvoices(ctx) {
  const { win, sb, h, clear, table, section, field, select, msg, money, fmtDate, today, pill, safeName, loadingEl,
    getClients, siteLogo, invoiceState, sums, showSums, lang, currencies, curLabel } = ctx;
  const L = STR[lang] || STR.en;
  const fill = (s, o) => s.replace(/\{(\w)\}/g, (m, k) => (o[k] != null ? o[k] : m));
  const paidOn = (pays, inv) => invoiceRound(pays.filter(p => p.invoice_id === inv.id).reduce((a, p) => a + Number(p.amount || 0), 0));
  const balanceOf = (pays, inv) => (inv.cancelled ? 0 : Math.max(0, invoiceRound(Number(inv.amount) - paidOn(pays, inv))));
  const btn = (text, onclick, cls = 'btn line small') => h('button', { class: cls, type: 'button', text, onclick });
  const sender = makeSend(ctx);
  const emails = makeEmailPick(ctx);
  const receipts = makeReceipts(ctx);
  const signing = makeSigning(ctx);

  async function invoiceInfo() {
    const { data, error } = await sb.from('portal_config').select('invoice_info').maybeSingle();
    return (!error && data && data.invoice_info) || {};
  }

  async function pagesFor(inv, pays, client) {
    const { data } = await sb.from('portal_config').select('invoice_info, instapay_link, instapay_address, instapay_qr').maybeSingle();
    const cfg = data || {};
    return drawCertificate({ win, inv, payments: pays.filter(p => p.invoice_id === inv.id), client, info: cfg.invoice_info || {}, instapay: cfg, logoSrc: siteLogo() });
  }
  const fileName = inv => `Payment-Certificate-${safeName(inv.invoice_no)}.pdf`;
  function downloadBlob(blob, name) {
    const url = win.URL.createObjectURL(blob);
    const a = h('a', { href: url, download: name, hidden: true });
    win.document.body.append(a);
    a.click();
    a.remove();
    win.setTimeout(() => win.URL.revokeObjectURL(url), 30000);
  }
  // the certificate on screen; returns the box and a promise of its pages
  function preview(inv, pays, client) {
    const box = h('div', { class: 'pcert' }, h('p', { class: 'note', text: L.loading }));
    const pages = pagesFor(inv, pays, client);
    pages.then(list => {
      clear(box).append(...list.map(cv => {
        cv.setAttribute('role', 'img');
        cv.setAttribute('aria-label', `Payment certificate ${inv.invoice_no}, ${money(inv.amount, inv.currency)}`);
        return cv;
      }));
      const pay = list.flatMap(cv => cv.links || [])[0];
      if (pay) box.append(h('a', { class: 'btn small pnoprint', href: pay.url, target: '_blank', rel: 'noopener noreferrer', text: 'Pay with InstaPay' }));
    }, () => clear(box).append(h('p', { class: 'pmsg err', text: L.failed })));
    return { box, pages };
  }
  const pdfButton = (inv, pages) => btn(L.pdf, async e => {
    const b = e.currentTarget;
    b.disabled = true;
    try { downloadBlob(pdfFromPages(win, await pages), fileName(inv)); } catch (err) { win.alert(L.failed); }
    b.disabled = false;
  }, 'btn red small');

  // over the page, for "View certificate" on any invoice row
  function openCertificate(inv, pays, client) {
    const view = preview(inv, pays, client);
    const close = () => { wrap.remove(); win.document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    const closeBtn = btn(L.close, close);
    const wrap = h('div', { class: 'pcertover', role: 'dialog', 'aria-modal': 'true', onclick: e => { if (e.target === wrap) close(); } },
      h('div', { class: 'pcertbox' }, h('div', { class: 'pcertbar' }, pdfButton(inv, view.pages), closeBtn), view.box));
    win.document.addEventListener('keydown', onKey);
    win.document.body.append(wrap);
    closeBtn.focus();
  }

  // line items, the price list picker and the discount on the whole document
  function lineEditor({ source, cur, prices, onChange }) {
    const inv = source || {};
    const linesBox = h('div', { class: 'plines' });
    const totalOut = h('b', { dir: 'ltr' });
    const subOut = h('p', { class: 'note', hidden: true });
    const discValue = h('input', { name: 'discount_value', inputmode: 'decimal', dir: 'ltr', value: Number(inv.discount_value) > 0 ? String(Number(inv.discount_value)) : '' });
    const discKind = select('discount_kind', [['percent', L.percent], ['amount', L.fixed]], inv.discount_kind || 'percent');
    const discountNow = () => Number(String(discValue.value).replace(/,/g, '')) || 0;
    const rows = [];
    const read = () => rows.map(r => ({ name: r.name.value.trim(), detail: r.detail.value.trim(),
      price: Number(String(r.price.value).replace(/,/g, '')) || 0, qty: Number(r.qty.value) || 0,
      disc: Math.min(100, Math.max(0, Number(r.disc.value) || 0)) }));
    const sum = () => invoiceRound(read().reduce((a, l) => a + lineTotal(l), 0));
    const recalc = () => {
      const s = sum();
      const off = invoiceDiscount(discKind.value, discountNow(), s);
      subOut.hidden = !(off > 0);
      subOut.textContent = off > 0 ? `${L.subtotal}: ${money(s, cur.value)} · ${L.discountLine}: -${money(off, cur.value)}` : '';
      totalOut.textContent = money(invoiceRound(s - off), cur.value);
      if (onChange) onChange(invoiceRound(s - off), cur.value);
    };
    discValue.addEventListener('input', recalc);
    discKind.addEventListener('change', recalc);
    const addRow = l => {
      const r = {
        name: h('input', { value: l.name || '', maxlength: '200' }),
        detail: h('textarea', { rows: '2', maxlength: '1000', value: l.detail || '' }),
        price: h('input', { inputmode: 'decimal', dir: 'ltr', value: l.price ? String(l.price) : '' }),
        qty: h('input', { inputmode: 'decimal', dir: 'ltr', value: String(l.qty || 1) }),
        disc: h('input', { inputmode: 'decimal', dir: 'ltr', value: l.disc ? String(l.disc) : '' })
      };
      const el = h('div', { class: 'pline' }, field(L.item, r.name), field(L.detail, r.detail),
        h('div', { class: 'plinenums' }, field(L.price, r.price), field(L.qty, r.qty), field(L.disc, r.disc)),
        h('button', { class: 'linkbtn danger', type: 'button', text: L.remove, onclick: () => {
          if (rows.length < 2) return;
          rows.splice(rows.indexOf(r), 1); el.remove(); recalc();
        } }));
      el.addEventListener('input', recalc);
      rows.push(r);
      linesBox.append(el);
    };
    (source ? invoiceLines(inv) : [{ qty: 1 }]).forEach(addRow);
    // an empty line to type your own item in; an untouched one is used before adding another
    const ownLine = () => {
      let r = rows[rows.length - 1];
      if (!r || r.name.value.trim() || r.price.value.trim()) { addRow({ qty: 1 }); r = rows[rows.length - 1]; recalc(); }
      r.name.focus();
    };
    // pick from the price list, in the document's currency
    const pickBox = h('div');
    const drawPick = () => {
      const list = prices.filter(x => x.currency === cur.value);
      if (!list.length) return clear(pickBox);
      const pick = h('select', { name: 'from_list' }, h('option', { value: '', text: L.choose }), h('option', { value: '__own', text: L.customItem }));
      [...new Set(list.map(x => x.section || ''))].forEach(sec => {
        const opts = list.filter(x => (x.section || '') === sec).map(x => h('option', { value: x.id,
          text: `${x.name} · ${money(x.price, x.currency)}${x.unit ? ` ${x.unit}` : ''}${x.suggested ? ` (${L.suggestedTag})` : ''}` }));
        pick.append(...(sec ? [h('optgroup', { label: sec }, opts)] : opts));
      });
      pick.addEventListener('change', () => {
        if (pick.value === '__own') { pick.value = ''; return ownLine(); }
        const x = list.find(p => p.id === pick.value);
        if (!x) return;
        // an untouched empty line makes way for the picked one
        const blank = rows.length === 1 && !rows[0].name.value.trim() && !rows[0].price.value.trim() ? rows.pop() : null;
        if (blank) linesBox.firstChild.remove();
        addRow({ name: x.name, detail: x.unit || '', price: Number(x.price), qty: 1 });
        pick.value = '';
        recalc();
      });
      clear(pickBox).append(field(L.fromList, pick));
    };
    cur.addEventListener('change', () => { recalc(); drawPick(); });
    drawPick();
    recalc();
    const values = () => {
      const items = read().filter(l => l.name || l.price);
      const subtotal = invoiceRound(items.reduce((a, l) => a + lineTotal(l), 0));
      const off = invoiceDiscount(discKind.value, discountNow(), subtotal);
      return { items, amount: invoiceRound(subtotal - off), discount_kind: discKind.value, discount_value: off > 0 ? discountNow() : 0 };
    };
    const nodes = h('div', null, h('h3', { text: L.items }), pickBox, linesBox,
      btn(`+ ${L.addLine}`, ownLine),
      h('div', { class: 'row2' }, field(L.discount, discValue), field(L.discountKind, discKind)),
      subOut, h('p', { class: 'ptotal' }, `${L.total}: `, totalOut));
    const set = (items, kind, value) => {
      rows.length = 0;
      clear(linesBox);
      (items && items.length ? items : [{ qty: 1 }]).forEach(addRow);
      discKind.value = kind || 'percent';
      discValue.value = Number(value) > 0 ? String(Number(value)) : '';
      recalc();
      drawPick();
    };
    return { nodes, values, set };
  }

  async function tab(panel, { readOnly = false } = {}) {
    let data = null;
    const filter = { q: '', st: '', cid: '' };

    async function load() {
      clear(panel).append(loadingEl());
      try {
        const [clients, i, p, pr, pl] = await Promise.all([getClients(),
          sb.from('invoices').select('*').order('issue_date', { ascending: false }),
          sb.from('payments').select('*'),
          sb.from('projects').select('*'),
          readOnly ? Promise.resolve({ data: [] }) : sb.from('price_items').select('*').order('sort', { ascending: true })]);
        if (i.error || p.error) throw i.error || p.error;
        data = { clients, invoices: i.data || [], payments: p.data || [], projects: (!pr.error && pr.data) || [], prices: (!pl.error && pl.data) || [] };
        return true;
      } catch (e) {
        clear(panel).append(h('p', { class: 'pmsg err', text: L.failed }));
        return false;
      }
    }
    const client = id => data.clients.find(c => c.id === id);
    const nameOf = id => { if (id === ONE_OFF) return L.oneOffShort; const c = client(id) || {}; return (lang === 'ar' && c.name_ar) || c.name || '-'; };
    const whoOf = x => (x.client_id === ONE_OFF && x.bill_to) || nameOf(x.client_id);
    const stateOf = inv => invoiceState(inv, paidOn(data.payments, inv));
    const back = () => btn(`${lang === 'ar' ? '→' : '←'} ${L.back}`, () => list());
    const reloadTo = async id => { if (await load()) { const inv = data.invoices.find(x => x.id === id); if (inv) detail(inv); else list(); } };

    function list() {
      const stats = h('div', { class: 'pstats' });
      const rowsBox = h('div');
      const draw = () => {
        const q = filter.q.trim().toLowerCase();
        const found = data.invoices.filter(inv => {
          if (filter.cid && inv.client_id !== filter.cid) return false;
          const st = stateOf(inv);
          if (filter.st === 'unpaid' ? !['due', 'part', 'overdue'].includes(st) : filter.st && st !== filter.st) return false;
          if (!q) return true;
          return [inv.invoice_no, nameOf(inv.client_id), inv.bill_to, inv.description, ...invoiceLines(inv).map(l => l.name)]
            .some(v => String(v || '').toLowerCase().includes(q));
        });
        const live = found.filter(x => !x.cancelled);
        const bal = x => balanceOf(data.payments, x);
        const late = live.filter(x => stateOf(x) === 'overdue');
        clear(stats).append([[L.invoiced, showSums(sums(live, x => x.amount))], [L.paid, showSums(sums(live, x => paidOn(data.payments, x)))],
          [L.balance, showSums(sums(live, bal)), live.some(x => bal(x) > 0)], [L.overdue, showSums(sums(late, bal)), late.length > 0]]
          .map(([k, v, red]) => h('div', { class: red ? 'due' : null }, h('span', { text: k }), h('b', { dir: 'ltr', text: v }))));
        const rows = found.map(inv => h('tr', null,
          h('td', null, h('button', { class: 'linkbtn', type: 'button', dir: 'ltr', text: inv.invoice_no, onclick: () => detail(inv) })),
          h('td', { text: whoOf(inv) }),
          h('td', { text: fmtDate(inv.issue_date) }),
          h('td', { text: fmtDate(inv.due_date) }),
          h('td', { class: 'num', dir: 'ltr', text: money(inv.amount, inv.currency) }),
          h('td', { class: 'num', dir: 'ltr', text: money(balanceOf(data.payments, inv), inv.currency) }),
          h('td', null, pill(stateOf(inv), L.st[stateOf(inv)])),
          h('td', { class: 'acts' }, btn(L.open, () => detail(inv)))));
        clear(rowsBox).append(table([L.number, L.customer, L.issued, L.due, L.total, L.balance, L.status, ''], rows, L.empty));
      };
      const search = h('input', { type: 'search', value: filter.q, placeholder: L.search, oninput: e => { filter.q = e.target.value; draw(); } });
      const stPick = select('st', [['', L.all], ['unpaid', L.unpaid], ...['overdue', 'part', 'paid', 'cancelled'].map(s => [s, L.st[s]])], filter.st);
      stPick.addEventListener('change', () => { filter.st = stPick.value; draw(); });
      const coPick = select('cid', [['', L.all], ...data.clients.map(c => [c.id, nameOf(c.id)]),
        ...(data.invoices.some(x => x.client_id === ONE_OFF) ? [[ONE_OFF, L.oneOffShort]] : [])], filter.cid);
      coPick.addEventListener('change', () => { filter.cid = coPick.value; draw(); });
      clear(panel).append(
        h('div', { class: 'ptitlebar' }, h('h2', { text: L.tab }), readOnly ? pill('due', L.viewOnly) : h('div', { class: 'pcertbar' },
          btn(`+ ${L.newInv}`, () => edit(null), 'btn red small'), btn(L.prices, () => priceList()), btn(L.settings, () => settings()),
          btn(signing.L.deleted, () => signing.deletedList(panel, 'invoice', { nameOf, back: () => list(), reload: reloadTo })))),
        stats,
        h('div', { class: 'pinvfilters' }, field(L.search, search), field(L.status, stPick), field(L.customer, coPick)),
        rowsBox);
      draw();
    }

    function detail(inv) {
      const pays = data.payments.filter(p => p.invoice_id === inv.id).sort((a, b) => String(a.paid_on).localeCompare(String(b.paid_on)));
      const view = preview(inv, data.payments, client(inv.client_id));
      const extra = h('div', { class: 'pinvextra' });
      const show = (...kids) => { clear(extra).append(...kids); extra.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
      const note = h('p', { class: 'pmsg' });
      const bal = balanceOf(data.payments, inv);

      const history = [inv.sent_at ? fill(L.sentOn, { d: fmtDate(inv.sent_at) }) : null,
        inv.notified_at ? fill(L.notifiedOn, { d: fmtDate(inv.notified_at) }) : null].filter(Boolean).join(' · ') || L.neverSent;

      const setCancelled = async on => {
        const { error } = await sb.from('invoices').update({ cancelled: on }).eq('id', inv.id);
        if (error) return msg(note, L.failed);
        reloadTo(inv.id);
      };
      const warnings = [pays.length ? signing.L.warnPaid.replace('{c}', pays.length).replace('{a}', money(pays.reduce((a, p) => a + Number(p.amount), 0), inv.currency)) : null,
        inv.sent_at || inv.notified_at ? signing.L.warnSent : null].filter(Boolean);
      const askDelete = () => show(h('p', { class: 'lead', text: L.delAsk }), warnings.map(w => h('p', { class: 'pmsg err', text: w })),
        h('p', { class: 'note', text: signing.L.kept }), h('div', { class: 'pcertbar' },
        btn(L.yesDel, async () => {
          const { error } = await sb.from('invoices').delete().eq('id', inv.id);
          if (error) return msg(note, L.failed);
          if (await load()) list();
        }, 'btn red small'), btn(L.no, () => clear(extra))));

      const payRows = pays.map(p => {
        const cell = h('td', { class: 'acts' });
        const start = () => clear(cell).append(h('button', { class: 'linkbtn danger', type: 'button', text: L.remove, onclick: () => clear(cell).append(
          h('span', { text: L.removeAsk }), ' ',
          h('button', { class: 'linkbtn danger', type: 'button', text: L.yesDel, onclick: async () => {
            const { error } = await sb.from('payments').delete().eq('id', p.id);
            if (error) return msg(note, L.failed);
            reloadTo(inv.id);
          } }), ' ', h('button', { class: 'linkbtn', type: 'button', text: L.no, onclick: start })) }));
        if (!readOnly) start();
        return h('tr', null, h('td', { text: fmtDate(p.paid_on) }), h('td', { class: 'num', dir: 'ltr', text: money(p.amount, inv.currency) }),
          h('td', { text: p.method || '-' }), h('td', null, h('span', { dir: 'ltr', text: p.reference || '-' })), cell);
      });

      clear(panel).append(
        h('div', { class: 'ptitlebar' }, h('h2', { dir: 'ltr', text: `${inv.invoice_no} · ${money(inv.amount, inv.currency)}` }), back()),
        h('p', { class: 'note' }, pill(stateOf(inv), L.st[stateOf(inv)]), ' ', whoOf(inv), ' · ', history),
        h('div', { class: 'pcertbar pnoprint' },
          pdfButton(inv, view.pages),
          readOnly ? null : [
          btn(L.edit, () => edit(inv)),
          btn(L.duplicate, () => edit(inv, true)),
          inv.cancelled || !(bal > 0) ? null : btn(L.record, () => payForm(inv, bal, show)),
          inv.cancelled ? null : btn(sender.label, () => sendForm(inv, view.pages, show)),
          btn(inv.cancelled ? L.restore : L.cancelInv, () => setCancelled(!inv.cancelled)),
          btn(L.del, askDelete, 'linkbtn danger')]),
        readOnly ? null : sender.linkControl('invoice', inv.id),
        note, extra,
        section(L.payments, table([L.date, L.amount, L.method, L.reference, ''], payRows, L.noPayments)),
        view.box);
    }

    function payForm(inv, bal, show) {
      const amount = h('input', { name: 'amount', inputmode: 'decimal', dir: 'ltr', value: String(bal) });
      const date = h('input', { name: 'paid_on', type: 'date', value: today() });
      const method = select('method', [L.bank, L.cash, L.check, 'InstaPay'].map(x => [x, x]), L.bank);
      const ref = h('input', { name: 'reference', dir: 'ltr' });
      const note = h('p', { class: 'pmsg' });
      const save = h('button', { class: 'btn red small', type: 'submit', text: L.save });
      const receipt = receipts.control();
      receipt.setInvoice(inv);
      date.addEventListener('change', () => receipt.setDate(date.value));
      show(h('form', { class: 'pform pnodraft', novalidate: true, onsubmit: async e => {
        e.preventDefault();
        const a = Number(String(amount.value).replace(/,/g, ''));
        if (!(a > 0)) return msg(note, L.failed);
        const bad = receipt.problem();
        if (bad) return msg(note, bad);
        save.disabled = true;
        const { data: saved, error } = await sb.from('payments').insert({ client_id: inv.client_id, invoice_id: inv.id, amount: a,
          paid_on: date.value || today(), method: method.value, reference: ref.value.trim() || null }).select('*').single();
        if (error) { save.disabled = false; return msg(note, L.failed); }
        await receipt.after(saved, note);
        reloadTo(inv.id);
      } }, h('h3', { text: L.record }),
      h('div', { class: 'row2' }, field(L.amount, amount), field(L.date, date)),
      h('div', { class: 'row2' }, field(L.method, method), field(L.reference, ref)), receipt.node, save, note));
    }

    function sendForm(inv, pages, show) {
      const bal = balanceOf(data.payments, inv);
      show(sender.sendBox({ kind: 'invoice', id: inv.id, clientId: inv.client_id, billEmail: inv.bill_email, pages,
        subject: fill(L.subjectText, { n: inv.invoice_no }),
        message: bal > 0 ? fill(L.thanks, { a: money(bal, inv.currency) }) : L.thanksPaid,
        onSent: r => { if (r.emailed) inv.sent_at = new Date().toISOString(); if (r.notified) inv.notified_at = new Date().toISOString(); } }));
    }

    // the next number after the highest one used so far
    const nextNo = () => String(data.invoices.reduce((a, x) => (/^\d+$/.test(x.invoice_no) ? Math.max(a, Number(x.invoice_no)) : a), 0) + 1);

    function edit(source, copy) {
      const inv = source || {};
      const isNew = !source || copy;
      const coPick = select('client_id', [['', L.none], [ONE_OFF, L.oneOff], ...data.clients.map(c => [c.id, nameOf(c.id)])], inv.client_id || filter.cid || '');
      coPick.disabled = !isNew;
      const oneOffHint = h('p', { class: 'note', text: L.oneOffHint });
      const markOneOff = () => { oneOffHint.hidden = coPick.value !== ONE_OFF; };
      coPick.addEventListener('change', markOneOff);
      markOneOff();
      const no = h('input', { name: 'invoice_no', dir: 'ltr', value: isNew ? nextNo() : inv.invoice_no });
      const prBox = h('div');
      const drawProjects = () => {
        const list = data.projects.filter(p => p.client_id === coPick.value);
        clear(prBox).append(list.length ? field(L.project, select('project_id',
          [['', L.none], ...list.map(p => [p.id, (lang === 'ar' && p.name_ar) || p.name])], inv.project_id || '')) : null);
      };
      const email = emails.box(L.billEmail, inv.bill_email);
      coPick.addEventListener('change', () => { drawProjects(); if (isNew) email.setClient(coPick.value, true); });
      email.setClient(coPick.value, false);
      drawProjects();
      const issued = h('input', { type: 'date', value: isNew ? today() : inv.issue_date || today() });
      const due = h('input', { type: 'date', value: isNew ? '' : inv.due_date || '' });
      const cur = select('currency', currencies.map(c => [c, curLabel(c)]), inv.currency || 'EGP');
      const billTo = h('input', { maxlength: '200', value: inv.bill_to || '' });
      const po = h('input', { dir: 'ltr', maxlength: '80', value: inv.po_number || '' });
      const noteBox = h('textarea', { rows: '3', maxlength: '2000', value: inv.note || '' });
      const editor = lineEditor({ source: source ? inv : null, cur, prices: data.prices });
      const note = h('p', { class: 'pmsg' });
      const save = h('button', { class: 'btn red', type: 'submit', text: L.save });
      const who = emails.who({ coPick, coField: field(L.customer, coPick), nameField: field(L.billTo, billTo), nameInput: billTo, emailNode: email.node, fixed: !isNew });
      clear(panel).append(
        h('div', { class: 'ptitlebar' }, h('h2', { text: isNew ? L.newInv : `${L.edit} ${inv.invoice_no}` }), back()),
        h('form', { class: 'pform pnodraft', novalidate: true, onsubmit: async e => {
          e.preventDefault();
          const { items, amount, discount_kind, discount_value } = editor.values();
          if (!coPick.value || !no.value.trim() || !items.length || !(amount > 0)) return msg(note, L.required);
          if (coPick.value === ONE_OFF && !billTo.value.trim()) return msg(note, L.needName);
          const pick = prBox.querySelector('select');
          const rec = { invoice_no: no.value.trim(), issue_date: issued.value || today(), due_date: due.value || null,
            amount, currency: cur.value, items, discount_kind, discount_value, description: items.map(l => l.name).filter(Boolean).join(', ').slice(0, 300) || null,
            bill_to: billTo.value.trim() || null, bill_email: email.value() || null, po_number: po.value.trim() || null,
            note: noteBox.value.trim() || null, project_id: pick ? pick.value || null : (isNew ? null : inv.project_id || null) };
          save.disabled = true;
          const q = isNew ? sb.from('invoices').insert({ client_id: coPick.value, ...rec }) : sb.from('invoices').update(rec).eq('id', inv.id);
          const { data: row, error } = await q.select('id').single();
          save.disabled = false;
          if (error || !row) return msg(note, error && error.code === '23505' ? L.taken : L.failed);
          await email.commit(coPick.value || inv.client_id).catch(() => {});
          reloadTo(row.id);
        } },
          who.bar, h('div', { class: 'row2' }, who.slot, field(L.number, no)), who.mailSlot, oneOffHint, prBox,
          h('div', { class: 'row2' }, field(L.issueDate, issued), field(L.dueDate, due)),
          h('div', { class: 'row2' }, field(L.currency, cur), field(L.po, po)),
          who.nameHome, who.emailHome,
          editor.nodes,
          field(L.note, noteBox), save, note));
    }

    function priceList(editing) {
      const x = editing || {};
      const section_ = h('input', { maxlength: '80', value: x.section || '' });
      const name = h('input', { maxlength: '200', value: x.name || '' });
      const unit = h('input', { maxlength: '80', value: x.unit || '' });
      const price = h('input', { inputmode: 'decimal', dir: 'ltr', value: x.price != null ? String(Number(x.price)) : '' });
      const cur = select('currency', currencies.map(c => [c, curLabel(c)]), x.currency || 'EGP');
      const suggested = h('input', { type: 'checkbox', checked: x.suggested ? true : null });
      const note = h('p', { class: 'pmsg' });
      const save = h('button', { class: 'btn red small', type: 'submit', text: editing ? L.save : L.addPrice });
      const redraw = async () => { if (await load()) priceList(); };
      const rows = data.prices.map(p => {
        const cell = h('td', { class: 'acts' });
        const start = () => clear(cell).append(btn(L.edit, () => priceList(p)), ' ',
          h('button', { class: 'linkbtn danger', type: 'button', text: L.remove, onclick: () => clear(cell).append(
            h('span', { text: L.removeItemAsk }), ' ',
            h('button', { class: 'linkbtn danger', type: 'button', text: L.yesDel, onclick: async () => {
              const { error } = await sb.from('price_items').delete().eq('id', p.id);
              if (error) return msg(note, L.failed);
              redraw();
            } }), ' ', h('button', { class: 'linkbtn', type: 'button', text: L.no, onclick: start })) }));
        start();
        return h('tr', null, h('td', null, h('b', { text: p.name }), p.section ? h('small', { text: p.section }) : null),
          h('td', { text: p.unit || '-' }),
          h('td', { class: 'num', dir: 'ltr', text: money(p.price, p.currency) }),
          h('td', null, p.suggested ? pill('due', L.suggestedTag) : null), cell);
      });
      clear(panel).append(
        h('div', { class: 'ptitlebar' }, h('h2', { text: L.prices }), back()),
        h('p', { class: 'note', text: L.priceLead }),
        h('form', { class: 'pform pnodraft', novalidate: true, onsubmit: async e => {
          e.preventDefault();
          const value = Number(String(price.value).replace(/,/g, ''));
          if (!name.value.trim() || !price.value.trim() || !(value >= 0)) return msg(note, L.priceRequired);
          const rec = { section: section_.value.trim() || null, name: name.value.trim(), unit: unit.value.trim() || null,
            price: value, currency: cur.value, suggested: suggested.checked };
          save.disabled = true;
          const { error } = editing ? await sb.from('price_items').update(rec).eq('id', x.id)
            : await sb.from('price_items').insert({ ...rec, sort: data.prices.reduce((a, p) => Math.max(a, p.sort || 0), 0) + 1 });
          save.disabled = false;
          if (error) return msg(note, L.failed);
          redraw();
        } },
          h('div', { class: 'row2' }, field(L.item, name), field(L.section, section_)),
          h('div', { class: 'row2' }, field(L.price, price), field(L.currency, cur)),
          field(L.unit, unit), h('label', { class: 'pcheck' }, suggested, L.suggested), save, note),
        table([L.item, L.unit, L.price, '', ''], rows, L.noPrices));
      if (editing) panel.scrollIntoView({ block: 'start' });
    }

    async function settings() {
      const info = await invoiceInfo();
      const company = h('textarea', { rows: '4', maxlength: '500', dir: 'ltr', value: info.company || 'Cairo, Egypt\nhttps://imengineering.net\ninfo@imengineering.net' });
      const payment = h('textarea', { rows: '5', maxlength: '1000', dir: 'ltr', value: info.payment || '' });
      const footer = h('input', { maxlength: '200', dir: 'ltr', value: info.footer || 'Thank you for your business.' });
      const note = h('p', { class: 'pmsg' });
      const save = h('button', { class: 'btn red small', type: 'submit', text: L.save });
      clear(panel).append(
        h('div', { class: 'ptitlebar' }, h('h2', { text: L.settings }), back()),
        h('form', { class: 'pform pnodraft', novalidate: true, onsubmit: async e => {
          e.preventDefault();
          save.disabled = true;
          const { error } = await sb.rpc('portal_set_invoice_info', { p_info: { company: company.value.trim(), payment: payment.value.trim(), footer: footer.value.trim() } });
          save.disabled = false;
          msg(note, error ? L.failed : L.saved, !error);
        } }, h('p', { class: 'note', text: L.setLead }), field(L.company, company), field(L.payment, payment), field(L.footer, footer), save, note));
    }

    if (await load()) list();
  }

  return { tab, openCertificate, label: L.tab, viewLabel: L.view, lineEditor, sender };
}
