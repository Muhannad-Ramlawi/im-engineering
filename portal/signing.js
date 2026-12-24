// Signing a quotation or contract in the portal, signed copies uploaded as files, and the list of deleted
// documents that can be restored. The database decides who may do what; a signed document stays locked.

const STR = {
  en: {
    signedBy: 'Signed electronically by {n} on {d}', uploadedBy: 'Signed copy uploaded by {n} on {d}', open: 'Open the file',
    remove: 'Remove', removeAsk: 'Remove this uploaded copy?', yes: 'Yes', no: 'No',
    sign: 'Sign this {t}', title: 'Sign the {t}', fullName: 'Your full name', how: 'Signature', draw: 'Draw it', type: 'Type it', clear: 'Clear',
    agree: 'I have read this {t} and I agree to it. My electronic signature counts as my own signature.',
    keeps: 'Your name, email, the time and a locked copy of this document are recorded.', confirm: 'Sign now', signing: 'Signing...',
    needName: 'Write your full name.', needDraw: 'Draw your signature in the box.', needAgree: 'Tick the agreement box.',
    changed: 'This document changed after you opened it. Close it and open it again.', failed: 'That did not work. Please try again.',
    done: 'Signed. Thank you.', upload: 'Upload a signed copy (PDF or picture, up to 10 MB)', uploading: 'Uploading...',
    uploaded: 'The signed copy was saved.', badFile: 'Choose a PDF, PNG or JPG file up to 10 MB.',
    locked: 'This document is signed, so it can no longer be edited. Duplicate it to make a new version.',
    signedPill: 'Signed', warnSigned: '{n} has signed this document. Deleting it also takes the signed record off until you restore it.', warnSent: 'It was already sent. The client may still have the email and PDF, and its View link stops working.', warnPaid: 'It has {c} recorded payment(s), {a} in total. They go with it.', kept: 'It is kept under Deleted, where you can restore it.', editSent: 'This was already sent. After saving, send it again so the client has the new version.',
    quote: 'quotation', contract: 'contract', deleted: 'Deleted', deletedTitle: 'Deleted', deletedLead: 'Deleted items are kept here. Restoring brings them back with their payments or signatures.',
    number: 'Number', customer: 'Customer', total: 'Total', when: 'Deleted on', restore: 'Restore', restored: 'Restored.', none: 'Nothing has been deleted.', back: 'Back',
    taken: 'That number is in use again, so this cannot be restored.', noCo: 'That company no longer exists, so this cannot be restored.'
  },
  ar: {
    signedBy: 'وقعه إلكترونيًا {n} في {d}', uploadedBy: 'رفع {n} نسخة موقعة في {d}', open: 'فتح الملف',
    remove: 'إزالة', removeAsk: 'إزالة هذه النسخة المرفوعة؟', yes: 'نعم', no: 'لا',
    sign: 'توقيع {t}', title: 'توقيع {t}', fullName: 'اسمك الكامل', how: 'التوقيع', draw: 'ارسمه', type: 'اكتبه', clear: 'مسح',
    agree: 'قرأت {t} وأوافق عليه. توقيعي الإلكتروني بمثابة توقيعي.',
    keeps: 'يُسجل اسمك وبريدك والوقت ونسخة مقفلة من هذا المستند.', confirm: 'وقّع الآن', signing: 'جار التوقيع...',
    needName: 'اكتب اسمك الكامل.', needDraw: 'ارسم توقيعك داخل المربع.', needAgree: 'حدد خانة الموافقة.',
    changed: 'تغير المستند بعد فتحه. أغلقه وافتحه من جديد.', failed: 'لم ينجح ذلك. حاول مرة أخرى.',
    done: 'تم التوقيع. شكرًا لك.', upload: 'ارفع نسخة موقعة (PDF أو صورة، حتى 10 ميجابايت)', uploading: 'جار الرفع...',
    uploaded: 'تم حفظ النسخة الموقعة.', badFile: 'اختر ملف PDF أو PNG أو JPG حتى 10 ميجابايت.',
    locked: 'المستند موقع ولا يمكن تعديله. انسخه لإنشاء نسخة جديدة.',
    signedPill: 'موقع', warnSigned: 'وقّع {n} هذا المستند. حذفه يزيل السجل الموقع أيضًا إلى أن تستعيده.', warnSent: 'سبق إرساله. قد يظل لدى العميل البريد وملف PDF، ويتوقف رابط العرض.', warnPaid: 'عليه {c} دفعة مسجلة بإجمالي {a}، وتُحذف معه.', kept: 'يُحفظ في المحذوفات ويمكنك استعادته.', editSent: 'سبق إرساله. بعد الحفظ أرسله مرة أخرى ليصل العميل الإصدار الجديد.',
    quote: 'عرض السعر', contract: 'العقد', deleted: 'المحذوفات', deletedTitle: 'المحذوفات', deletedLead: 'تبقى العناصر المحذوفة هنا. الاستعادة تعيدها مع دفعاتها أو توقيعاتها.',
    number: 'الرقم', customer: 'العميل', total: 'الإجمالي', when: 'تاريخ الحذف', restore: 'استعادة', restored: 'تمت الاستعادة.', none: 'لم يُحذف شيء.', back: 'رجوع',
    taken: 'الرقم مستخدم الآن، لذا لا يمكن الاستعادة.', noCo: 'الشركة لم تعد موجودة، لذا لا يمكن الاستعادة.'
  }
};
const TYPES = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg' };

export function makeSigning(ctx) {
  const { win, sb, h, clear, msg, field, money, table } = ctx;
  const lang = ctx.lang === 'ar' ? 'ar' : 'en';
  const L = STR[lang];
  const fill = (s, o) => s.replace(/\{(\w)\}/g, (m, k) => (o[k] != null ? o[k] : m));
  const when = d => new Date(d).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Cairo' });
  const btn = (text, onclick, cls = 'btn line small') => h('button', { class: cls, type: 'button', text, onclick });
  const eSignature = list => (list || []).find(s => s.method !== 'upload') || null;

  // a box to draw in with a finger or the mouse
  function pad() {
    const cv = h('canvas', { class: 'psigpad', width: '600', height: '200' });
    const g = cv.getContext('2d');
    let down = false;
    let strokes = 0;
    const at = e => {
      const r = cv.getBoundingClientRect();
      return [(e.clientX - r.left) * cv.width / (r.width || cv.width), (e.clientY - r.top) * cv.height / (r.height || cv.height)];
    };
    cv.addEventListener('pointerdown', e => {
      e.preventDefault(); down = true;
      try { cv.setPointerCapture(e.pointerId); } catch { /* the stroke still draws without it */ }
      g.lineWidth = 3.2; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#1f2024';
      g.beginPath(); g.moveTo(...at(e));
    });
    cv.addEventListener('pointermove', e => { if (!down) return; g.lineTo(...at(e)); g.stroke(); strokes++; });
    const up = () => { down = false; };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    return { cv, empty: () => strokes < 5, clear: () => { g.clearRect(0, 0, cv.width, cv.height); strokes = 0; }, data: () => cv.toDataURL('image/png') };
  }

  // the signatures on one document, and what this person may do. onState gets the electronic signature, if any.
  function panel(rec, onState) {
    const box = h('div', { class: 'psign pnoprint' });
    const note = h('p', { class: 'pmsg' });
    const word = L[rec.kind];
    let said = '';
    async function load() {
      const { data: st, error } = await sb.rpc('portal_sign_state', { p_doc: rec.id });
      if (error || !st) return clear(box);
      draw(st);
      if (onState) onState(eSignature(st.signatures), st);
    }
    async function openFile(path) {
      const w = win.open('', '_blank');
      const { data, error } = await sb.storage.from('portal').createSignedUrl(path, 300);
      if (error || !data) { if (w) w.close(); return msg(note, L.failed); }
      if (w) w.location = data.signedUrl; else win.location.assign(data.signedUrl);
    }
    function copyRow(s, st) {
      const actions = h('span');
      const start = () => clear(actions).append(s.file_path ? btn(L.open, () => openFile(s.file_path), 'linkbtn') : null, ' ',
        st.admin && s.method === 'upload' ? btn(L.remove, () => clear(actions).append(h('span', { text: L.removeAsk }), ' ',
          btn(L.yes, async () => {
            const r = await sb.rpc('portal_remove_signed_copy', { p_id: s.id });
            if (r.error) return msg(note, L.failed);
            load();
          }, 'linkbtn danger'), ' ', btn(L.no, start, 'linkbtn')), 'linkbtn danger') : null);
      start();
      return h('li', null, h('b', { text: fill(s.method === 'upload' ? L.uploadedBy : L.signedBy, { n: s.signer_name, d: when(s.signed_at) }) }),
        ' ', h('span', { class: 'note', dir: 'ltr', text: s.signer_email }), ' ', actions);
    }
    function signForm(st) {
      const name = h('input', { maxlength: '120', value: st.name || '' });
      const sheet = pad();
      const typed = h('p', { class: 'psigtyped', hidden: true, text: name.value });
      let method = 'drawn';
      const drawBox = h('div', null, sheet.cv, btn(L.clear, () => sheet.clear(), 'linkbtn'));
      const pick = value => {
        method = value;
        drawBox.hidden = value !== 'drawn';
        typed.hidden = value !== 'typed';
      };
      name.addEventListener('input', () => { typed.textContent = name.value; });
      const radio = (value, text) => h('label', { class: 'pcheck' },
        h('input', { type: 'radio', name: `sigm-${rec.id}`, value, checked: value === 'drawn', onchange: () => pick(value) }), h('span', { text }));
      const agree = h('input', { type: 'checkbox' });
      const go = h('button', { class: 'btn red small', type: 'submit', text: L.confirm });
      const out = h('p', { class: 'pmsg' });
      return h('form', { class: 'pform pnodraft', novalidate: true, onsubmit: async e => {
        e.preventDefault();
        if (name.value.trim().length < 3) return msg(out, L.needName);
        if (method === 'drawn' && sheet.empty()) return msg(out, L.needDraw);
        if (!agree.checked) return msg(out, L.needAgree);
        go.disabled = true; msg(out, L.signing, true);
        const r = await sb.rpc('portal_sign_document', { p_doc: rec.id, p_revision: st.revision, p_name: name.value.trim(), p_method: method,
          p_image: method === 'drawn' ? sheet.data() : null, p_consent: true });
        if (r.error) { go.disabled = false; return msg(out, /changed/i.test(r.error.message || '') ? L.changed : L.failed); }
        said = L.done;
        load();
      } }, h('h3', { text: fill(L.title, { t: word }) }), field(L.fullName, name),
        h('p', { class: 'lead', text: L.how }), radio('drawn', L.draw), radio('typed', L.type), drawBox, typed,
        h('label', { class: 'pcheck' }, agree, h('span', { text: fill(L.agree, { t: word }) })),
        h('p', { class: 'note', text: L.keeps }), go, out);
    }
    function draw(st) {
      const slot = h('div');
      const file = h('input', { type: 'file', accept: Object.keys(TYPES).join(',') });
      file.addEventListener('change', async () => {
        const f = file.files && file.files[0];
        if (!f) return;
        if (!TYPES[f.type] || f.size > 10 * 1024 * 1024) return msg(note, L.badFile);
        msg(note, L.uploading, true);
        const path = `clients/${st.client_id}/signed/${rec.id}-${Date.now()}.${TYPES[f.type]}`;
        const up = await sb.storage.from('portal').upload(path, f, { contentType: f.type, upsert: false });
        if (up.error) return msg(note, L.failed);
        const r = await sb.rpc('portal_add_signed_copy', { p_doc: rec.id, p_path: path });
        if (r.error) return msg(note, L.failed);
        said = L.uploaded;
        load();
      });
      clear(box).append(
        st.signatures.length ? h('ul', { class: 'psignlist' }, st.signatures.map(s => copyRow(s, st))) : null,
        st.signatures.length && st.admin ? h('p', { class: 'note', text: L.locked }) : null,
        st.can_sign ? h('div', null, btn(fill(L.sign, { t: word }), () => clear(slot).append(signForm(st)), 'btn red small')) : null,
        slot, st.can_upload ? field(L.upload, file) : null, note);
      if (said) { msg(note, said, true); said = ''; }
    }
    load().catch(() => clear(box));
    return box;
  }

  // the deleted items of one kind, each with a way back
  async function deletedList(panelEl, kind, { nameOf, back, reload, heads }) {
    const note = h('p', { class: 'pmsg' });
    const { data, error } = await sb.from('deleted_records').select('*').eq('kind', kind).order('deleted_at', { ascending: false });
    const rows = (data || []).map(x => {
      const b = btn(L.restore, async () => {
        b.disabled = true;
        const r = await sb.rpc('portal_restore_deleted', { p_id: x.id });
        if (r.error) {
          b.disabled = false;
          return msg(note, r.error.code === '23505' ? L.taken : /no longer exists/.test(r.error.message || '') ? L.noCo : L.failed);
        }
        await reload(x.doc_id);
      });
      return h('tr', null, h('td', null, h('b', { dir: 'ltr', text: x.label || '-' })), h('td', { text: nameOf(x.client_id) }),
        h('td', { class: 'num', dir: 'ltr', text: money(x.amount, x.currency) }), h('td', { text: when(x.deleted_at) }), h('td', { class: 'acts' }, b));
    });
    clear(panelEl).append(
      h('div', { class: 'ptitlebar' }, h('h2', { text: L.deletedTitle }), btn(`${lang === 'ar' ? '→' : '←'} ${L.back}`, back)),
      h('p', { class: 'note', text: L.deletedLead }), error ? h('p', { class: 'pmsg err', text: L.failed }) : note,
      table([...(heads || [L.number, L.customer]), L.total, L.when, ''], rows, L.none));
  }

  return { panel, deletedList, eSignature, L, when };
}
