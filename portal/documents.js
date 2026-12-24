// Quotations and contracts. Only the admin writes and sends them; a client sees the ones sent to their company.
// The wording lives in the database (table doc_templates), never in this public file.
import { pdfFromPages, invoiceRound } from './certificate.js?v=95';
import { drawDocument, docTitle } from './docpdf.js?v=95';

const STR = {
  en: {
    quote: 'Quotations', contract: 'Contracts', newQuote: 'New quotation', newContract: 'New contract', template: 'Template and wording',
    back: 'Back to the list', number: 'Number', customer: 'Customer', date: 'Date', total: 'Total', status: 'Status', draft: 'Draft', sent: 'Sent',
    open: 'Open', empty: 'Nothing here yet.', pdf: 'Download PDF', edit: 'Edit', duplicate: 'Duplicate', toContract: 'Make a contract from it',
    del: 'Delete', delAsk: 'Delete this for good?', yesDel: 'Yes, delete', no: 'No', save: 'Save', saved: 'Saved', none: 'None',
    failed: 'That did not work. Please try again.', taken: 'That number is already used.',
    required: 'Fill in the customer, the number and at least one service with an amount.', pcts: 'The three payments must add up to 100%.',
    validUntil: 'Valid until', project: 'Title or project (printed under the heading)', currency: 'Currency', pickProject: 'Fill from one of their projects', filled: 'Filled from this client\u2019s portal record. Change anything before you save; an empty field prints as a blank line.', billTo: 'Client name on the document (leave empty to use the customer name)',
    billEmail: 'Client email (optional)', address: 'Client address (optional)', repName: 'Client representative (optional)', repTitle: 'Their title (optional)',
    start: '% to start', submit: '% on submittal', approve: '% on approval', days: 'Working days to submit',
    body: 'Scope and terms (change anything for this document)', bodyHint: '"# " starts a heading, "- " a point. [parties], [services], [payments] and [signatures] place those blocks. National ID and signature boxes stay blank.',
    note: 'Notes (printed at the end)', tplLead: 'New documents start from this wording. Saved ones keep theirs.',
    quoteTpl: 'Quotation wording', contractTpl: 'Contract wording', consultant: 'Consultant line on contracts',
    mine: 'Quotations and contracts', view: 'View', close: 'Close', loading: 'Preparing...',
    subject: '{t} {n} from IM Engineering', msgQuote: 'Please find our quotation. It is valid until {d}.', msgContract: 'Please find our agreement for your review and signature.'
  },
  ar: {
    quote: 'عروض الأسعار', contract: 'العقود', newQuote: 'عرض سعر جديد', newContract: 'عقد جديد', template: 'النموذج والصياغة',
    back: 'العودة للقائمة', number: 'الرقم', customer: 'العميل', date: 'التاريخ', total: 'الإجمالي', status: 'الحالة', draft: 'مسودة', sent: 'مرسل',
    open: 'فتح', empty: 'لا يوجد شيء بعد.', pdf: 'تنزيل PDF', edit: 'تعديل', duplicate: 'نسخ', toContract: 'إنشاء عقد منه',
    del: 'حذف', delAsk: 'حذف نهائيا؟', yesDel: 'نعم، احذف', no: 'لا', save: 'حفظ', saved: 'تم الحفظ', none: 'لا يوجد',
    failed: 'لم ينجح ذلك. حاول مرة أخرى.', taken: 'هذا الرقم مستخدم بالفعل.',
    required: 'أدخل العميل والرقم وخدمة واحدة على الأقل بقيمة.', pcts: 'يجب أن يكون مجموع الدفعات الثلاث 100%.',
    validUntil: 'ساري حتى', project: 'العنوان أو المشروع (يظهر تحت العنوان الرئيسي)', currency: 'العملة', pickProject: 'اختر من مشروعات العميل', filled: 'مملوءة من بيانات العميل في البوابة. عدل ما تريد قبل الحفظ، والخانة الفارغة تطبع سطرا فارغا.', billTo: 'اسم العميل في المستند (اتركه فارغا لاستخدام اسم العميل)',
    billEmail: 'بريد العميل (اختياري)', address: 'عنوان العميل (اختياري)', repName: 'ممثل العميل (اختياري)', repTitle: 'صفته (اختياري)',
    start: '% للبدء', submit: '% عند التسليم', approve: '% عند الاعتماد', days: 'أيام العمل للتسليم',
    body: 'نطاق العمل والشروط (عدل ما تريد لهذا المستند)', bodyHint: '"# " تبدأ عنوانا و"- " تبدأ نقطة. [parties] و[services] و[payments] و[signatures] تضع هذه الأجزاء. خانات الرقم القومي والتوقيع تبقى فارغة.',
    note: 'ملاحظات (تظهر في النهاية)', tplLead: 'تبدأ المستندات الجديدة من هذه الصياغة، والمحفوظة تحتفظ بصياغتها.',
    quoteTpl: 'صياغة عرض السعر', contractTpl: 'صياغة العقد', consultant: 'سطر الاستشاري في العقود',
    mine: 'عروض الأسعار والعقود', view: 'عرض', close: 'إغلاق', loading: 'جار التجهيز...',
    subject: '{t} {n} from IM Engineering', msgQuote: 'Please find our quotation. It is valid until {d}.', msgContract: 'Please find our agreement for your review and signature.'
  }
};
const PREFIX = { quote: 'IM-Q-', contract: 'IM-SA-' };

export function makeDocuments(ctx, inv) {
  const { win, sb, h, clear, table, section, field, select, msg, money, fmtDate, today, pill, safeName, loadingEl,
    getClients, siteLogo, lang, currencies, curLabel } = ctx;
  const L = STR[lang] || STR.en;
  const fill = (s, o) => s.replace(/\{(\w)\}/g, (m, k) => (o[k] != null ? o[k] : m));
  const btn = (text, onclick, cls = 'btn line small') => h('button', { class: cls, type: 'button', text, onclick });
  const later = (date, days) => { const t = new Date(`${date}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + days); return t.toISOString().slice(0, 10); };

  function preview(rec) {
    const box = h('div', { class: 'pcert' }, h('p', { class: 'note', text: L.loading }));
    const pages = drawDocument({ win, rec, logoSrc: siteLogo() });
    pages.then(list => clear(box).append(...list.map((cv, i) => {
      cv.setAttribute('role', 'img');
      cv.setAttribute('aria-label', `${docTitle(rec.kind)} ${rec.doc_no}, ${i + 1}`);
      return cv;
    })), () => clear(box).append(h('p', { class: 'pmsg err', text: L.failed })));
    return { box, pages };
  }
  const pdfButton = (rec, pages) => btn(L.pdf, async e => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      const url = win.URL.createObjectURL(pdfFromPages(win, await pages));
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
      h('div', { class: 'pcertbox' }, h('div', { class: 'pcertbar' }, pdfButton(rec, view.pages), closeBtn), view.box));
    win.document.addEventListener('keydown', onKey);
    win.document.body.append(wrap);
    closeBtn.focus();
  }

  // what a client sees: the documents already sent to their company
  function clientList() {
    const box = h('div');
    (async () => {
      const { data, error } = await sb.from('billing_docs').select('*').order('doc_date', { ascending: false });
      if (error || !data || !data.length) return;
      clear(box).append(section(L.mine, table([L.number, L.date, L.total, ''], data.map(rec => h('tr', null,
        h('td', null, h('b', { dir: 'ltr', text: rec.doc_no }), h('div', { class: 'note', text: rec.project || docTitle(rec.kind) })),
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
        const [clients, d, t, pl, cfg, pr, cc] = await Promise.all([getClients(),
          sb.from('billing_docs').select('*').order('doc_date', { ascending: false }),
          sb.from('doc_templates').select('*'),
          sb.from('price_items').select('*').order('sort', { ascending: true }),
          sb.from('portal_config').select('invoice_info').maybeSingle(),
          sb.from('projects').select('*'),
          sb.from('client_contacts').select('*')]);
        if (d.error || t.error) throw d.error || t.error;
        data = { clients, docs: d.data || [], tpl: Object.fromEntries((t.data || []).map(x => [x.kind, x.body])),
          prices: (!pl.error && pl.data) || [], info: (!cfg.error && cfg.data && cfg.data.invoice_info) || {},
          projects: (!pr.error && pr.data) || [], contacts: (!cc.error && cc.data) || [] };
        return true;
      } catch (e) {
        clear(panel).append(h('p', { class: 'pmsg err', text: L.failed }));
        return false;
      }
    }
    const client = id => data.clients.find(c => c.id === id);
    const nameOf = id => { const c = client(id) || {}; return (lang === 'ar' && c.name_ar) || c.name || '-'; };
    const back = () => btn(`${lang === 'ar' ? '→' : '←'} ${L.back}`, () => list());
    const reloadTo = async id => { if (await load()) { const rec = data.docs.find(x => x.id === id); if (rec) detail(rec); else list(); } };
    const consultant = () => (data.tpl.consultant || 'IM Engineering').trim();
    const projectsOf = cid => data.projects.filter(x => x.client_id === cid);
    const projectLine = x => [x.name, x.location].filter(Boolean).join(', ');
    // what the portal knows about one client; nothing here ever comes from another client's documents
    const factsOf = cid => {
      const c = client(cid) || {};
      const people = data.contacts.filter(x => x.client_id === cid);
      const main = people.find(x => x.is_main) || (people.length === 1 ? people[0] : null);
      const last = data.docs.find(x => x.client_id === cid);
      const ld = (last && last.data) || {};
      const projects = projectsOf(cid);
      return { billTo: c.name || c.name_ar || '', email: (main && main.email) || (last && last.bill_email) || '',
        address: ld.client_address || '', repName: main ? main.name : ld.rep_name || '',
        repTitle: main ? main.job_title || '' : ld.rep_title || '', project: projects.length === 1 ? projectLine(projects[0]) : '' };
    };

    function list() {
      const rows = data.docs.filter(x => x.kind === kind).map(rec => h('tr', null,
        h('td', null, h('button', { class: 'linkbtn', type: 'button', dir: 'ltr', text: rec.doc_no, onclick: () => detail(rec) })),
        h('td', { text: nameOf(rec.client_id) }),
        h('td', { text: fmtDate(rec.doc_date) }),
        h('td', { class: 'num', dir: 'ltr', text: money(rec.amount, rec.currency) }),
        h('td', null, pill(rec.shared_at ? 'paid' : 'due', rec.shared_at ? L.sent : L.draft)),
        h('td', { class: 'acts' }, btn(L.open, () => detail(rec)))));
      clear(panel).append(
        h('div', { class: 'ptitlebar' }, h('h2', { text: L[kind] }), h('div', { class: 'pcertbar' },
          btn(`+ ${contract ? L.newContract : L.newQuote}`, () => edit(null), 'btn red small'), btn(L.template, () => templates()))),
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
      const askDelete = () => show(h('p', { class: 'lead', text: L.delAsk }), h('div', { class: 'pcertbar' },
        btn(L.yesDel, async () => {
          const { error } = await sb.from('billing_docs').delete().eq('id', rec.id);
          if (error) return msg(note, L.failed);
          if (await load()) list();
        }, 'btn red small'), btn(L.no, () => clear(extra))));
      clear(panel).append(
        h('div', { class: 'ptitlebar' }, h('h2', { dir: 'ltr', text: `${rec.doc_no} · ${money(rec.amount, rec.currency)}` }), back()),
        h('p', { class: 'note' }, pill(rec.shared_at ? 'paid' : 'due', rec.shared_at ? L.sent : L.draft), ' ', nameOf(rec.client_id)),
        h('div', { class: 'pcertbar pnoprint' },
          pdfButton(rec, view.pages),
          btn(inv.sender.label, send),
          btn(L.edit, () => edit(rec)),
          btn(L.duplicate, () => edit(rec, true)),
          contract ? null : btn(L.toContract, () => edit(rec, true, 'contract')),
          btn(L.del, askDelete, 'linkbtn danger')),
        inv.sender.linkControl(rec.kind, rec.id), note, extra, view.box);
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
      const coPick = select('client_id', [['', L.none], ...data.clients.map(c => [c.id, nameOf(c.id)])], rec.client_id || '');
      coPick.disabled = !isNew;
      const no = h('input', { name: 'doc_no', dir: 'ltr', maxlength: '40', value: isNew ? nextNo(k) : rec.doc_no });
      const date = h('input', { type: 'date', value: isNew ? today() : rec.doc_date || today() });
      const valid = h('input', { type: 'date', value: !isNew && rec.valid_until ? rec.valid_until : later(today(), 30) });
      const project = h('input', { maxlength: '200', value: rec.project || '' });
      const cur = select('currency', currencies.map(c => [c, curLabel(c)]), rec.currency || 'EGP');
      const billTo = h('input', { maxlength: '200', value: rec.bill_to && source ? rec.bill_to : '' });
      const billEmail = h('input', { type: 'email', dir: 'ltr', maxlength: '200', value: rec.bill_email || '' });
      const address = h('input', { maxlength: '300', value: d.client_address || '' });
      const repName = h('input', { maxlength: '120', value: d.rep_name || '' });
      const repTitle = h('input', { maxlength: '120', value: d.rep_title || '' });
      const pct = (v, def) => h('input', { inputmode: 'decimal', dir: 'ltr', value: String(v != null ? v : def) });
      const start = pct(d.start_pct, 50), submit = pct(d.submit_pct, 45), approve = pct(d.approve_pct, 5), days = pct(d.days, 15);
      const body = h('textarea', { rows: '18', maxlength: '20000', value: source && rec.kind === k && d.body ? d.body : data.tpl[k] || '' });
      const noteBox = h('textarea', { rows: '3', maxlength: '2000', value: rec.note || '' });
      const editor = inv.lineEditor({ source: source ? rec : null, cur, prices: data.prices });
      const prBox = h('div');
      const drawProjects = () => {
        const mine = projectsOf(coPick.value);
        if (!mine.length) return clear(prBox);
        const pick = select('from_project', [['', L.none], ...mine.map(x => [x.id, projectLine(x)])], '');
        pick.addEventListener('change', () => { const x = mine.find(m => m.id === pick.value); project.value = x ? projectLine(x) : ''; });
        clear(prBox).append(field(L.pickProject, pick));
      };
      // choosing a client replaces every client detail, so nothing from the last one stays behind
      coPick.addEventListener('change', () => {
        const f = factsOf(coPick.value);
        billTo.value = f.billTo; billEmail.value = f.email; address.value = f.address;
        repName.value = f.repName; repTitle.value = f.repTitle; project.value = f.project;
        body.value = data.tpl[k] || ''; noteBox.value = '';
        drawProjects();
      });
      drawProjects();
      const note = h('p', { class: 'pmsg' });
      const save = h('button', { class: 'btn red', type: 'submit', text: L.save });
      clear(panel).append(
        h('div', { class: 'ptitlebar' }, h('h2', { text: isNew ? (isContract ? L.newContract : L.newQuote) : `${L.edit} ${rec.doc_no}` }), back()),
        h('form', { class: 'pform pnodraft', novalidate: true, onsubmit: async e => {
          e.preventDefault();
          const { items, amount, discount_kind, discount_value } = editor.values();
          if (!coPick.value || !no.value.trim() || !items.length || !(amount > 0)) return msg(note, L.required);
          const n = x => Number(String(x.value).replace(/,/g, '')) || 0;
          if (invoiceRound(n(start) + n(submit) + n(approve)) !== 100) return msg(note, L.pcts);
          const c = client(coPick.value) || {};
          const who = consultant();
          const row = { kind: k, doc_no: no.value.trim(), doc_date: date.value || today(), valid_until: isContract ? null : valid.value || null,
            project: project.value.trim() || null, currency: cur.value, items, amount, discount_kind, discount_value,
            bill_to: billTo.value.trim() || c.name || c.name_ar || null, bill_email: billEmail.value.trim() || null,
            note: noteBox.value.trim() || null,
            data: { client_address: address.value.trim(), rep_name: repName.value.trim(), rep_title: repTitle.value.trim(),
              start_pct: n(start), submit_pct: n(submit), approve_pct: n(approve), days: n(days), body: body.value,
              consultant: who, company: data.info.company || 'info@imengineering.net · imengineering.net',
              signer: who.split(',')[0], signer_title: isContract ? 'CEO, trading as IM Engineering' : 'CEO' } };
          save.disabled = true;
          const q = isNew ? sb.from('billing_docs').insert({ client_id: coPick.value, ...row }) : sb.from('billing_docs').update(row).eq('id', rec.id);
          const { data: saved, error } = await q.select('id').single();
          save.disabled = false;
          if (error || !saved) return msg(note, error && error.code === '23505' ? L.taken : L.failed);
          if (k !== kind) { kind = k; contract = isContract; }
          reloadTo(saved.id);
        } },
          h('div', { class: 'row2' }, field(L.customer, coPick), field(L.number, no)),
          h('p', { class: 'note', text: L.filled }),
          h('div', { class: 'row2' }, field(L.date, date), isContract ? field(L.days, days) : field(L.validUntil, valid)),
          prBox, field(L.project, project),
          h('div', { class: 'row2' }, field(L.currency, cur), field(L.billEmail, billEmail)),
          field(L.billTo, billTo), field(L.address, address),
          h('div', { class: 'row2' }, field(L.repName, repName), field(L.repTitle, repTitle)),
          editor.nodes,
          h('div', { class: 'row2' }, field(L.start, start), field(L.submit, submit)), field(L.approve, approve),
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
