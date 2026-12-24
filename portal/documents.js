// Quotations and contracts. Only the admin writes and sends them; a client sees the ones sent to their company.
// The wording lives in the database (table doc_templates), never in this public file.
import { pdfFromPages, invoiceRound } from './certificate.js?v=108';
import { drawDocument, docTitle, stagesOf } from './docpdf.js?v=108';
import { makeEmailPick, ONE_OFF } from './emailpick.js?v=108';
import { makeSigning } from './signing.js?v=108';

const STR = {
  en: {
    quote: 'Quotations', contract: 'Contracts', newQuote: 'New quotation', newContract: 'New contract', template: 'Template and wording',
    back: 'Back to the list', number: 'Number', customer: 'Customer', date: 'Date', total: 'Total', status: 'Status', draft: 'Draft', sent: 'Sent',
    open: 'Open', empty: 'Nothing here yet.', pdf: 'Download PDF', edit: 'Edit', duplicate: 'Duplicate', toContract: 'Make a contract from it',
    del: 'Delete', delAsk: 'Delete this for good?', yesDel: 'Yes, delete', no: 'No', save: 'Save', saved: 'Saved', none: 'None',
    failed: 'That did not work. Please try again.', taken: 'That number is already used.',
    oneOff: 'Someone else (no company)', oneOffShort: 'One-off customer', oneOffHint: 'No company is added. Type their name and email.', needName: 'Type their name under "Client name on the document".',
    required: 'Fill in the customer, the number and at least one service with an amount.', pcts: 'Give each payment stage a name and a percentage; together they must make 100%.',
    terms: 'Payment terms', stage: 'Stage name', share: '%', addStage: 'Add a stage', drop: 'Remove', sum: 'Total of the stages', monthly: 'Monthly, paid at the start of each month',
    validUntil: 'Valid until', project: 'Title or project (printed under the heading)', currency: 'Currency', pickProject: 'Fill from one of their projects', filled: 'Filled from this client\u2019s portal record. Change anything before you save; an empty field prints as a blank line.', billTo: 'Client name on the document (leave empty to use the customer name)',
    billEmail: 'Client email (optional)', address: 'Client address (optional)', repName: 'Client representative (optional)', repTitle: 'Their title (optional)',
    days: 'Working days to submit',
    body: 'Scope and terms (change anything for this document)', bodyHint: '"# " starts a heading, "- " a point. [parties], [services], [payments] and [signatures] place those blocks. National ID and signature boxes stay blank.',
    note: 'Notes (printed at the end)', tplLead: 'New documents start from this wording. Saved ones keep theirs.',
    quoteTpl: 'Quotation wording', contractTpl: 'Contract wording', consultant: 'Consultant line on contracts',
    mine: 'Quotations and contracts', view: 'View', close: 'Close', loading: 'Preparing...',
    subject: '{t} {n} from IM Engineering', msgQuote: 'Please find our quotation. It is valid until {d}.', msgContract: 'Please find our agreement for your review and signature.',
    svcTpls: 'Service templates', svcPick: 'Start from a service template', svcNone: 'Blank quotation', svcLead: 'One ready quotation per service. Picking one fills the items, scope and payment terms, and you can change anything.',
    svcNew: 'New service template', svcName: 'Template name', svcGroup: 'Group', saveAsTpl: 'Save as a service template', svcTaken: 'A template already has that name.', svcRequired: 'Fill in the name and at least one item.', wording: 'General wording', service: 'Service', price: 'Price'
  },
  ar: {
    quote: 'عروض الأسعار', contract: 'العقود', newQuote: 'عرض سعر جديد', newContract: 'عقد جديد', template: 'النموذج والصياغة',
    back: 'العودة للقائمة', number: 'الرقم', customer: 'العميل', date: 'التاريخ', total: 'الإجمالي', status: 'الحالة', draft: 'مسودة', sent: 'مرسل',
    open: 'فتح', empty: 'لا يوجد شيء بعد.', pdf: 'تنزيل PDF', edit: 'تعديل', duplicate: 'نسخ', toContract: 'إنشاء عقد منه',
    del: 'حذف', delAsk: 'حذف نهائيا؟', yesDel: 'نعم، احذف', no: 'لا', save: 'حفظ', saved: 'تم الحفظ', none: 'لا يوجد',
    failed: 'لم ينجح ذلك. حاول مرة أخرى.', taken: 'هذا الرقم مستخدم بالفعل.',
    oneOff: 'شخص آخر (بدون شركة)', oneOffShort: 'عميل لمرة واحدة', oneOffHint: 'لن تُضاف شركة. اكتب الاسم والبريد.', needName: 'اكتب اسم المستلم.',
    required: 'أدخل العميل والرقم وخدمة واحدة على الأقل بقيمة.', pcts: 'أدخل اسما ونسبة لكل دفعة، ويجب أن يكون المجموع 100%.',
    terms: 'شروط الدفع', stage: 'اسم الدفعة', share: '%', addStage: 'إضافة دفعة', drop: 'حذف', sum: 'مجموع الدفعات',
    validUntil: 'ساري حتى', project: 'العنوان أو المشروع (يظهر تحت العنوان الرئيسي)', currency: 'العملة', pickProject: 'اختر من مشروعات العميل', filled: 'مملوءة من بيانات العميل في البوابة. عدل ما تريد قبل الحفظ، والخانة الفارغة تطبع سطرا فارغا.', billTo: 'اسم العميل في المستند (اتركه فارغا لاستخدام اسم العميل)',
    billEmail: 'بريد العميل (اختياري)', address: 'عنوان العميل (اختياري)', repName: 'ممثل العميل (اختياري)', repTitle: 'صفته (اختياري)',
    days: 'أيام العمل للتسليم',
    body: 'نطاق العمل والشروط (عدل ما تريد لهذا المستند)', bodyHint: '"# " تبدأ عنوانا و"- " تبدأ نقطة. [parties] و[services] و[payments] و[signatures] تضع هذه الأجزاء. خانات الرقم القومي والتوقيع تبقى فارغة.',
    note: 'ملاحظات (تظهر في النهاية)', tplLead: 'تبدأ المستندات الجديدة من هذه الصياغة، والمحفوظة تحتفظ بصياغتها.',
    quoteTpl: 'صياغة عرض السعر', contractTpl: 'صياغة العقد', consultant: 'سطر الاستشاري في العقود',
    mine: 'عروض الأسعار والعقود', view: 'عرض', close: 'إغلاق', loading: 'جار التجهيز...',
    subject: '{t} {n} from IM Engineering', msgQuote: 'Please find our quotation. It is valid until {d}.', msgContract: 'Please find our agreement for your review and signature.',
    svcTpls: 'نماذج الخدمات', svcPick: 'ابدأ من نموذج خدمة', svcNone: 'عرض فارغ', svcLead: 'عرض سعر جاهز لكل خدمة. اختياره يملأ البنود ونطاق العمل وشروط الدفع، ويمكنك تعديل أي شيء.',
    svcNew: 'نموذج خدمة جديد', svcName: 'اسم النموذج', svcGroup: 'المجموعة', saveAsTpl: 'حفظ كنموذج خدمة', svcTaken: 'يوجد نموذج بهذا الاسم.', svcRequired: 'أدخل الاسم وبندا واحدا على الأقل.', wording: 'الصياغة العامة', service: 'الخدمة', price: 'السعر'
  }
};
const PREFIX = { quote: 'IM-Q-', contract: 'IM-SA-' };

export function makeDocuments(ctx, inv) {
  const { win, sb, h, clear, table, section, field, select, msg, money, fmtDate, today, pill, safeName, loadingEl,
    getClients, siteLogo, lang, currencies, curLabel } = ctx;
  const L = STR[lang] || STR.en;
  const emails = makeEmailPick(ctx);
  const signing = makeSigning(ctx);
  const fill = (s, o) => s.replace(/\{(\w)\}/g, (m, k) => (o[k] != null ? o[k] : m));
  const btn = (text, onclick, cls = 'btn line small') => h('button', { class: cls, type: 'button', text, onclick });
  const later = (date, days) => { const t = new Date(`${date}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + days); return t.toISOString().slice(0, 10); };

  // the payment stages of one document or template, with the amount of each
  function stageEditor(initial) {
    const box = h('div');
    const sumOut = h('p', { class: 'ptotal' });
    let rows = [];
    let total = 0;
    let curNow = 'EGP';
    const n = x => Number(String(x).replace(/,/g, '')) || 0;
    const draw = () => {
      rows.forEach(r => { r.out.textContent = total > 0 ? money(invoiceRound(total * n(r.pct.value) / 100), curNow) : ''; });
      const sum = invoiceRound(rows.reduce((a, r) => a + n(r.pct.value), 0));
      sumOut.textContent = `${L.sum}: ${sum}%`;
      sumOut.className = sum === 100 ? 'ptotal' : 'ptotal pmsg err';
    };
    const add = s => {
      const r = { label: h('input', { maxlength: '60', value: s.label || '' }),
        pct: h('input', { inputmode: 'decimal', dir: 'ltr', value: s.pct ? String(s.pct) : '' }), out: h('b', { dir: 'ltr' }) };
      const el = h('div', { class: 'pstage' }, field(L.stage, r.label), field(L.share, r.pct), r.out,
        h('button', { class: 'linkbtn danger', type: 'button', text: L.drop, onclick: () => {
          if (rows.length < 2) return;
          rows.splice(rows.indexOf(r), 1); el.remove(); draw();
        } }));
      r.pct.addEventListener('input', draw);
      rows.push(r);
      box.append(el);
    };
    const set = list => { rows = []; clear(box); list.forEach(add); draw(); };
    set(initial);
    return {
      nodes: h('div', null, h('h3', { text: L.terms }), box,
        btn(`+ ${L.addStage}`, () => { if (rows.length < 8) { add({}); draw(); } }), sumOut),
      set,
      setTotal: (amount, currency) => { total = amount; curNow = currency; draw(); },
      // null when a stage is unnamed or empty, or the shares do not make 100
      values: () => {
        const list = rows.map(r => ({ label: r.label.value.trim(), pct: n(r.pct.value) }));
        const ok = list.every(x => x.label && x.pct > 0) && invoiceRound(list.reduce((a, x) => a + x.pct, 0)) === 100;
        return ok ? list : null;
      }
    };
  }
  // the older three figures, kept for wording that names them
  const pctsOf = st => ({ start_pct: st[0].pct, submit_pct: st[1] ? st[1].pct : 0, approve_pct: st.length > 2 ? st[st.length - 1].pct : 0 });

  function preview(rec) {
    const box = h('div', { class: 'pcert' }, h('p', { class: 'note', text: L.loading }));
    const view = { box, pages: null };
    view.redraw = () => {
      const pages = view.pages = drawDocument({ win, rec, logoSrc: siteLogo() });
      pages.then(list => { if (view.pages === pages) clear(box).append(...list.map((cv, i) => {
        cv.setAttribute('role', 'img');
        cv.setAttribute('aria-label', `${docTitle(rec.kind)} ${rec.doc_no}, ${i + 1}`);
        return cv;
      })); }, () => clear(box).append(h('p', { class: 'pmsg err', text: L.failed })));
    };
    view.redraw();
    return view;
  }
  // the signing box under a document; the page is drawn again when a signature appears
  const signBox = (rec, view) => signing.panel(rec, sig => {
    const had = rec.signature || null;
    rec.signature = sig;
    if ((had && had.id) !== (sig && sig.id)) view.redraw();
  });
  const pdfButton = (rec, view) => btn(L.pdf, async e => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      const url = win.URL.createObjectURL(pdfFromPages(win, await view.pages));
      const a = h('a', { href: url, download: `${rec.kind === 'contract' ? 'Contract' : 'Quotation'}-${safeName(rec.doc_no)}.pdf`, hidden: true });
      win.document.body.append(a); a.click(); a.remove();
      win.setTimeout(() => win.URL.revokeObjectURL(url), 30000);
    } catch (err) { win.alert(L.failed); }
    b.disabled = false;
  }, 'btn red small');

  function openDocument(rec) {
    const view = preview(rec);
    const close = () => { wrap.remove(); win.document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    const closeBtn = btn(L.close, close);
    const wrap = h('div', { class: 'pcertover', role: 'dialog', 'aria-modal': 'true', onclick: e => { if (e.target === wrap) close(); } },
      h('div', { class: 'pcertbox' }, h('div', { class: 'pcertbar' }, pdfButton(rec, view), closeBtn), signBox(rec, view), view.box));
    win.document.addEventListener('keydown', onKey);
    win.document.body.append(wrap);
    closeBtn.focus();
  }

  // what a client sees: the documents already sent to their company
  function clientList() {
    const box = h('div');
    (async () => {
      const [{ data, error }, sigs] = await Promise.all([sb.from('billing_docs').select('*').order('doc_date', { ascending: false }),
        sb.from('doc_signatures').select('doc_id')]);
      if (error || !data || !data.length) return;
      const signed = new Set(((sigs && sigs.data) || []).map(x => x.doc_id));
      clear(box).append(section(L.mine, table([L.number, L.date, L.total, ''], data.map(rec => h('tr', null,
        h('td', null, h('b', { dir: 'ltr', text: rec.doc_no }), h('div', { class: 'note', text: rec.project || docTitle(rec.kind) }),
          signed.has(rec.id) ? pill('paid', signing.L.signedPill) : null),
        h('td', { text: fmtDate(rec.doc_date) }),
        h('td', { class: 'num', dir: 'ltr', text: money(rec.amount, rec.currency) }),
        h('td', { class: 'acts' }, btn(L.view, () => openDocument(rec))))), L.empty)));
    })().catch(() => {});
    return box;
  }

  async function tab(panel, kind) {
    let data = null;
    let contract = kind === 'contract';
    async function load() {
      clear(panel).append(loadingEl());
      try {
        const [clients, d, t, pl, cfg, pr, cc, qt, sg] = await Promise.all([getClients(),
          sb.from('billing_docs').select('*').order('doc_date', { ascending: false }),
          sb.from('doc_templates').select('*'),
          sb.from('price_items').select('*').order('sort', { ascending: true }),
          sb.from('portal_config').select('invoice_info').maybeSingle(),
          sb.from('projects').select('*'),
          sb.from('client_contacts').select('*'),
          sb.from('quote_templates').select('*').order('sort', { ascending: true }),
          sb.from('doc_signatures').select('doc_id, signer_name, signed_at')]);
        if (d.error || t.error) throw d.error || t.error;
        data = { clients, docs: d.data || [], tpl: Object.fromEntries((t.data || []).map(x => [x.kind, x.body])),
          prices: (!pl.error && pl.data) || [], info: (!cfg.error && cfg.data && cfg.data.invoice_info) || {},
          projects: (!pr.error && pr.data) || [], contacts: (!cc.error && cc.data) || [], services: (!qt.error && qt.data) || [],
          signed: new Map(((sg && !sg.error && sg.data) || []).map(x => [x.doc_id, x])) };
        return true;
      } catch (e) {
        clear(panel).append(h('p', { class: 'pmsg err', text: L.failed }));
        return false;
      }
    }
    const client = id => data.clients.find(c => c.id === id);
    const nameOf = id => { if (id === ONE_OFF) return L.oneOffShort; const c = client(id) || {}; return (lang === 'ar' && c.name_ar) || c.name || '-'; };
    const whoOf = x => (x.client_id === ONE_OFF && x.bill_to) || nameOf(x.client_id);
    const back = () => btn(`${lang === 'ar' ? '→' : '←'} ${L.back}`, () => list());
    const reloadTo = async id => { if (await load()) { const rec = data.docs.find(x => x.id === id); if (rec) detail(rec); else list(); } };
    const consultant = () => (data.tpl.consultant || 'IM Engineering').trim();
    const projectsOf = cid => data.projects.filter(x => x.client_id === cid);
    const projectLine = x => [x.name, x.location].filter(Boolean).join(', ');
    // what the portal knows about one client; nothing here ever comes from another client's documents
    const factsOf = cid => {
      // someone without a company starts blank: nothing from another outside person is carried over
      if (cid === ONE_OFF) return { billTo: '', address: '', repName: '', repTitle: '', project: '' };
      const c = client(cid) || {};
      const people = data.contacts.filter(x => x.client_id === cid);
      const main = people.find(x => x.is_main) || (people.length === 1 ? people[0] : null);
      const last = data.docs.find(x => x.client_id === cid);
      const ld = (last && last.data) || {};
      const projects = projectsOf(cid);
      return { billTo: c.name || c.name_ar || '',
        address: ld.client_address || '', repName: main ? main.name : ld.rep_name || '',
        repTitle: main ? main.job_title || '' : ld.rep_title || '', project: projects.length === 1 ? projectLine(projects[0]) : '' };
    };

    function list() {
      const rows = data.docs.filter(x => x.kind === kind).map(rec => h('tr', null,
        h('td', null, h('button', { class: 'linkbtn', type: 'button', dir: 'ltr', text: rec.doc_no, onclick: () => detail(rec) })),
        h('td', { text: whoOf(rec) }),
        h('td', { text: fmtDate(rec.doc_date) }),
        h('td', { class: 'num', dir: 'ltr', text: money(rec.amount, rec.currency) }),
        h('td', null, data.signed.has(rec.id) ? pill('paid', signing.L.signedPill) : pill(rec.shared_at ? 'paid' : 'due', rec.shared_at ? L.sent : L.draft)),
        h('td', { class: 'acts' }, btn(L.open, () => detail(rec)))));
      clear(panel).append(
        h('div', { class: 'ptitlebar' }, h('h2', { text: L[kind] }), h('div', { class: 'pcertbar' },
          btn(`+ ${contract ? L.newContract : L.newQuote}`, () => edit(null), 'btn red small'),
          contract ? null : btn(L.svcTpls, () => services()), btn(L.template, () => templates()),
          btn(signing.L.deleted, () => signing.deletedList(panel, kind, { nameOf, back: () => list(), reload: reloadTo })))),
        table([L.number, L.customer, L.date, L.total, L.status, ''], rows, L.empty));
    }

    function detail(rec) {
      const view = preview(rec);
      const extra = h('div', { class: 'pinvextra' });
      const show = (...kids) => { clear(extra).append(...kids); extra.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
      const note = h('p', { class: 'pmsg' });
      const t = docTitle(rec.kind);
      const send = () => show(inv.sender.sendBox({ kind: rec.kind, id: rec.id, clientId: rec.client_id, billEmail: rec.bill_email, pages: view.pages,
        subject: fill(L.subject, { t, n: rec.doc_no }),
        message: contract ? L.msgContract : fill(L.msgQuote, { d: fmtDate(rec.valid_until) }),
        onSent: r => { if (r.emailed || r.notified) rec.shared_at = new Date().toISOString(); } }));
      const signed = data.signed.get(rec.id);
      const warnings = [signed ? signing.L.warnSigned.replace('{n}', signed.signer_name) : null,
        rec.shared_at || rec.sent_at ? signing.L.warnSent : null].filter(Boolean);
      const askDelete = () => show(h('p', { class: 'lead', text: L.delAsk }), warnings.map(w => h('p', { class: 'pmsg err', text: w })),
        h('p', { class: 'note', text: signing.L.kept }), h('div', { class: 'pcertbar' },
        btn(L.yesDel, async () => {
          const { error } = await sb.from('billing_docs').delete().eq('id', rec.id);
          if (error) return msg(note, L.failed);
          if (await load()) list();
        }, 'btn red small'), btn(L.no, () => clear(extra))));
      clear(panel).append(
        h('div', { class: 'ptitlebar' }, h('h2', { dir: 'ltr', text: `${rec.doc_no} · ${money(rec.amount, rec.currency)}` }), back()),
        h('p', { class: 'note' }, pill(rec.shared_at ? 'paid' : 'due', rec.shared_at ? L.sent : L.draft), ' ', whoOf(rec)),
        h('div', { class: 'pcertbar pnoprint' },
          pdfButton(rec, view),
          btn(inv.sender.label, send),
          signed ? null : btn(L.edit, () => edit(rec)),
          btn(L.duplicate, () => edit(rec, true)),
          contract ? null : btn(L.toContract, () => edit(rec, true, 'contract')),
          contract ? null : btn(L.saveAsTpl, () => serviceEdit({ ...rec, id: null, name: (rec.items && rec.items[0] && rec.items[0].name) || '', section: '', ...(rec.data || {}) })),
          btn(L.del, askDelete, 'linkbtn danger')),
        inv.sender.linkControl(rec.kind, rec.id), note, extra, signBox(rec, view), view.box);
    }

    // the next number after the highest one used so far
    const nextNo = k => PREFIX[k] + String(data.docs.filter(x => x.kind === k)
      .reduce((a, x) => Math.max(a, Number((String(x.doc_no).match(/(\d+)$/) || [])[1]) || 0), 0) + 1).padStart(3, '0');

    function edit(source, copy, asKind) {
      const k = asKind || kind;
      const isContract = k === 'contract';
      const rec = source || {};
      const d = rec.data || {};
      const isNew = !source || copy;
      const coPick = select('client_id', [['', L.none], [ONE_OFF, L.oneOff], ...data.clients.map(c => [c.id, nameOf(c.id)])], rec.client_id || '');
      coPick.disabled = !isNew;
      const oneOffHint = h('p', { class: 'note', text: L.oneOffHint });
      const markOneOff = () => { oneOffHint.hidden = coPick.value !== ONE_OFF; };
      coPick.addEventListener('change', markOneOff);
      markOneOff();
      const no = h('input', { name: 'doc_no', dir: 'ltr', maxlength: '40', value: isNew ? nextNo(k) : rec.doc_no });
      const date = h('input', { type: 'date', value: isNew ? today() : rec.doc_date || today() });
      const valid = h('input', { type: 'date', value: !isNew && rec.valid_until ? rec.valid_until : later(today(), 30) });
      const project = h('input', { maxlength: '200', value: rec.project || '' });
      const cur = select('currency', currencies.map(c => [c, curLabel(c)]), rec.currency || 'EGP');
      const billTo = h('input', { maxlength: '200', value: rec.bill_to && source ? rec.bill_to : '' });
      const email = emails.box(L.billEmail, rec.bill_email);
      const address = h('input', { maxlength: '300', value: d.client_address || '' });
      const repName = h('input', { maxlength: '120', value: d.rep_name || '' });
      const repTitle = h('input', { maxlength: '120', value: d.rep_title || '' });
      const terms = stageEditor(stagesOf(d));
      const days = h('input', { inputmode: 'decimal', dir: 'ltr', value: String(d.days != null ? d.days : 15) });
      const body = h('textarea', { rows: '18', maxlength: '20000', value: source && rec.kind === k && d.body ? d.body : data.tpl[k] || '' });
      const noteBox = h('textarea', { rows: '3', maxlength: '2000', value: rec.note || '' });
      const editor = inv.lineEditor({ source: source ? rec : null, cur, prices: data.prices, onChange: terms.setTotal });
      const prBox = h('div');
      const drawProjects = () => {
        const mine = projectsOf(coPick.value);
        if (!mine.length) return clear(prBox);
        const pick = select('from_project', [['', L.none], ...mine.map(x => [x.id, projectLine(x)])], '');
        pick.addEventListener('change', () => { const x = mine.find(m => m.id === pick.value); project.value = x ? projectLine(x) : ''; });
        clear(prBox).append(field(L.pickProject, pick));
      };
      // choosing a client replaces every client detail, so nothing from the last one stays behind
      let chosen = null;
      coPick.addEventListener('change', () => {
        const f = factsOf(coPick.value);
        billTo.value = f.billTo; address.value = f.address;
        repName.value = f.repName; repTitle.value = f.repTitle; project.value = f.project;
        body.value = chosen ? chosen.body : data.tpl[k] || ''; noteBox.value = chosen ? chosen.note || '' : '';
        email.setClient(coPick.value, true);
        drawProjects();
      });
      drawProjects();
      email.setClient(coPick.value, false);
      // a new quotation can start from a service template
      let svcField = null;
      if (!source && !isContract && data.services.length) {
        const svc = select('service_template', [['', L.svcNone]], '');
        [...new Set(data.services.map(x => x.section || ''))].forEach(sec => {
          const opts = data.services.filter(x => (x.section || '') === sec).map(x => h('option', { value: x.id, text: x.name }));
          svc.append(...(sec ? [h('optgroup', { label: sec }, opts)] : opts));
        });
        svc.addEventListener('change', () => {
          chosen = data.services.find(x => x.id === svc.value) || null;
          const x = chosen || {};
          cur.value = x.currency || 'EGP';
          editor.set(x.items, x.discount_kind, x.discount_value);
          body.value = chosen ? x.body : data.tpl[k] || '';
          noteBox.value = x.note || '';
          terms.set(stagesOf(x));
        });
        svcField = field(L.svcPick, svc);
      }
      const note = h('p', { class: 'pmsg' });
      const save = h('button', { class: 'btn red', type: 'submit', text: L.save });
      const filled = h('p', { class: 'note', text: L.filled });
      const markFilled = () => { filled.hidden = coPick.value === ONE_OFF; };
      coPick.addEventListener('change', markFilled);
      markFilled();
      const who = emails.who({ coPick, coField: field(L.customer, coPick), nameField: field(L.billTo, billTo), nameInput: billTo, emailNode: email.node, fixed: !isNew });
      clear(panel).append(
        h('div', { class: 'ptitlebar' }, h('h2', { text: isNew ? (isContract ? L.newContract : L.newQuote) : `${L.edit} ${rec.doc_no}` }), back()),
        !isNew && (rec.shared_at || rec.sent_at) ? h('p', { class: 'pmsg err', text: signing.L.editSent }) : null,
        h('form', { class: 'pform pnodraft', novalidate: true, onsubmit: async e => {
          e.preventDefault();
          const { items, amount, discount_kind, discount_value } = editor.values();
          if (!coPick.value || !no.value.trim() || !items.length || !(amount > 0)) return msg(note, L.required);
          if (coPick.value === ONE_OFF && !billTo.value.trim()) return msg(note, L.needName);
          const n = x => Number(String(x.value).replace(/,/g, '')) || 0;
          const stages = terms.values();
          if (!stages) return msg(note, L.pcts);
          const c = client(coPick.value) || {};
          const sign = consultant();
          const row = { kind: k, doc_no: no.value.trim(), doc_date: date.value || today(), valid_until: isContract ? null : valid.value || null,
            project: project.value.trim() || null, currency: cur.value, items, amount, discount_kind, discount_value,
            bill_to: billTo.value.trim() || c.name || c.name_ar || null, bill_email: email.value() || null,
            note: noteBox.value.trim() || null,
            data: { client_address: address.value.trim(), rep_name: repName.value.trim(), rep_title: repTitle.value.trim(),
              stages, ...pctsOf(stages), days: n(days), body: body.value,
              consultant: sign, company: data.info.company || 'info@imengineering.net · imengineering.net',
              signer: sign.split(',')[0], signer_title: isContract ? 'CEO, trading as IM Engineering' : 'CEO',
              ...(coPick.value === ONE_OFF ? { one_off: true } : {}) } };
          save.disabled = true;
          const q = isNew ? sb.from('billing_docs').insert({ client_id: coPick.value, ...row }) : sb.from('billing_docs').update(row).eq('id', rec.id);
          const { data: saved, error } = await q.select('id').single();
          save.disabled = false;
          if (error || !saved) return msg(note, error && error.code === '23505' ? L.taken : L.failed);
          await email.commit(coPick.value).catch(() => {});
          if (k !== kind) { kind = k; contract = isContract; }
          reloadTo(saved.id);
        } },
          who.bar, h('div', { class: 'row2' }, who.slot, field(L.number, no)), who.mailSlot, oneOffHint, filled, svcField,
          h('div', { class: 'row2' }, field(L.date, date), isContract ? field(L.days, days) : field(L.validUntil, valid)),
          prBox, field(L.project, project),
          field(L.currency, cur), who.emailHome,
          who.nameHome, field(L.address, address),
          h('div', { class: 'row2' }, field(L.repName, repName), field(L.repTitle, repTitle)),
          editor.nodes, terms.nodes,
          field(L.body, body, L.bodyHint), field(L.note, noteBox), save, note));
    }

    function services() {
      const note = h('p', { class: 'pmsg' });
      const rows = data.services.map(x => {
        const cell = h('td', { class: 'acts' });
        const start = () => clear(cell).append(btn(L.edit, () => serviceEdit(x)), ' ', btn(L.del, () => clear(cell).append(
          h('span', { text: L.delAsk }), ' ', btn(L.yesDel, async () => {
            const { error } = await sb.from('quote_templates').delete().eq('id', x.id);
            if (error) return msg(note, L.failed);
            if (await load()) services();
          }, 'linkbtn danger'), ' ', btn(L.no, start, 'linkbtn')), 'linkbtn danger'));
        start();
        const total = (x.items || []).reduce((a, l) => a + (Number(l.price) || 0) * (Number(l.qty) || 0), 0);
        return h('tr', null, h('td', null, h('b', { text: x.name }), x.section ? h('div', { class: 'note', text: x.section }) : null),
          h('td', { class: 'num', dir: 'ltr', text: money(total, x.currency) }), cell);
      });
      clear(panel).append(
        h('div', { class: 'ptitlebar' }, h('h2', { text: L.svcTpls }), h('div', { class: 'pcertbar' },
          btn(`+ ${L.svcNew}`, () => serviceEdit(null), 'btn red small'), back())),
        h('p', { class: 'note', text: L.svcLead }), note, table([L.service, L.price, ''], rows, L.empty));
    }

    function serviceEdit(source) {
      const x = source || {};
      const name = h('input', { maxlength: '200', value: x.name || '' });
      const group = h('input', { maxlength: '80', value: x.section || '' });
      const cur = select('currency', currencies.map(c => [c, curLabel(c)]), x.currency || 'EGP');
      const terms = stageEditor(stagesOf(x));
      const body = h('textarea', { rows: '18', maxlength: '20000', value: x.body || data.tpl.quote || '' });
      const noteBox = h('textarea', { rows: '3', maxlength: '2000', value: x.note || '' });
      const editor = inv.lineEditor({ source: source ? x : null, cur, prices: data.prices, onChange: terms.setTotal });
      const note = h('p', { class: 'pmsg' });
      const save = h('button', { class: 'btn red', type: 'submit', text: L.save });
      clear(panel).append(
        h('div', { class: 'ptitlebar' }, h('h2', { text: x.id ? `${L.edit}: ${x.name}` : L.svcNew }), btn(L.back, () => services())),
        h('form', { class: 'pform pnodraft', novalidate: true, onsubmit: async e => {
          e.preventDefault();
          const { items, discount_kind, discount_value } = editor.values();
          if (!name.value.trim() || !items.length) return msg(note, L.svcRequired);
          const stages = terms.values();
          if (!stages) return msg(note, L.pcts);
          const row = { name: name.value.trim(), section: group.value.trim() || null, currency: cur.value, items, discount_kind, discount_value,
            body: body.value, note: noteBox.value.trim() || null, stages, ...pctsOf(stages) };
          save.disabled = true;
          const { error } = x.id ? await sb.from('quote_templates').update(row).eq('id', x.id)
            : await sb.from('quote_templates').insert({ ...row, sort: data.services.reduce((a, s) => Math.max(a, s.sort || 0), 0) + 1 });
          save.disabled = false;
          if (error) return msg(note, error.code === '23505' ? L.svcTaken : L.failed);
          if (await load()) services();
        } },
          h('div', { class: 'row2' }, field(L.svcName, name), field(L.svcGroup, group)),
          field(L.currency, cur), editor.nodes, terms.nodes,
          field(L.body, body, L.bodyHint), field(L.note, noteBox), save, note));
    }

    function templates() {
      const key = kind;
      const body = h('textarea', { rows: '24', maxlength: '20000', value: data.tpl[key] || '' });
      const who = h('input', { maxlength: '300', value: data.tpl.consultant || '' });
      const note = h('p', { class: 'pmsg' });
      const save = h('button', { class: 'btn red', type: 'submit', text: L.save });
      clear(panel).append(
        h('div', { class: 'ptitlebar' }, h('h2', { text: L.template }), back()),
        h('p', { class: 'note', text: L.tplLead }),
        h('form', { class: 'pform pnodraft', novalidate: true, onsubmit: async e => {
          e.preventDefault();
          save.disabled = true;
          const rows = [{ kind: key, body: body.value }, ...(contract ? [{ kind: 'consultant', body: who.value.trim() }] : [])];
          const { error } = await sb.from('doc_templates').upsert(rows);
          save.disabled = false;
          if (error) return msg(note, L.failed);
          await load();
          templates();
        } },
          contract ? field(L.consultant, who) : null, field(contract ? L.contractTpl : L.quoteTpl, body, L.bodyHint), save, note));
    }

    if (await load()) list();
  }

  return { tab, openDocument, clientList, labels: { quote: L.quote, contract: L.contract } };
}
