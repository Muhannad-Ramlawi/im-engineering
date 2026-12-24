// One Send button for invoices, quotations and contracts: an email with the PDF attached and a portal
// notification that opens the same document. The admin picks who gets what; nothing goes before "Send now".
import { pdfFromPages } from './certificate.js?v=103';
import { makeEmailPick } from './emailpick.js?v=103';

const STR = {
  en: {
    title: 'Send', who: 'Who gets it', email: 'Email with PDF', app: 'App notification', other: 'Another email address (optional)',
    subject: 'Subject', message: 'Message', sendNow: 'Send now', sending: 'Sending...', none: 'Tick at least one person.',
    badTo: 'Check the email address.', noKey: 'Email sending is not set up yet, so only app notifications can be sent.',
    noLogin: 'No portal login', suggested: 'Suggested', emailed: 'Emailed to {a}.', notified: 'App notification sent to {a}.',
    refused: 'The mail service refused the email (code {c}).', pending: 'Email handed to the mail service, not confirmed yet.',
    failed: 'That did not work. Please try again.', nobody: 'There is no email address or portal login for this customer. Add an address below.',
    lead: 'The email shows the details and has the PDF attached. Its "View" button opens it without sign-in, so anyone who has the link can see this one document. The app notification opens it in the portal.',
    linkOn: 'A "View" link is on: anyone who has it can see this document.', linkOff: 'Turn off the link', linkGone: 'The link is off. Sending again makes a new one.'
  },
  ar: {
    title: 'إرسال', who: 'المستلمون', email: 'بريد مع ملف PDF', app: 'إشعار في التطبيق', other: 'عنوان بريد آخر (اختياري)',
    subject: 'العنوان', message: 'الرسالة', sendNow: 'إرسال الآن', sending: 'جار الإرسال...', none: 'اختر مستلما واحدا على الأقل.',
    badTo: 'راجع عنوان البريد.', noKey: 'إرسال البريد غير مفعل بعد، ويمكن إرسال إشعارات التطبيق فقط.',
    noLogin: 'لا يوجد حساب دخول', suggested: 'المقترح', emailed: 'أرسل بالبريد إلى {a}.', notified: 'أرسل إشعار التطبيق إلى {a}.',
    refused: 'رفضت خدمة البريد الرسالة (الرمز {c}).', pending: 'سلمت الرسالة إلى خدمة البريد ولم يتأكد وصولها بعد.',
    failed: 'لم ينجح ذلك. حاول مرة أخرى.', nobody: 'لا يوجد بريد أو حساب دخول لهذا العميل. أضف عنوانا بالأسفل.',
    lead: 'تظهر التفاصيل في البريد ومعه ملف PDF. زر العرض يفتحه دون تسجيل دخول، ولذلك يراه كل من لديه الرابط. إشعار التطبيق يفتحه داخل البوابة.',
    linkOn: 'رابط العرض مفعل: كل من لديه الرابط يرى هذا المستند.', linkOff: 'إيقاف الرابط', linkGone: 'تم إيقاف الرابط. الإرسال من جديد ينشئ رابطا آخر.'
  }
};
const ADDRESS = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/;

export function makeSend(ctx) {
  const { win, sb, h, clear, msg, field } = ctx;
  const L = STR[ctx.lang === 'ar' ? 'ar' : 'en'];
  const emails_ = makeEmailPick(ctx);
  const fill = (s, o) => s.replace(/\{(\w)\}/g, (m, k) => (o[k] != null ? o[k] : m));
  const toBase64 = blob => new Promise((ok, bad) => {
    const r = new win.FileReader();
    r.onload = () => ok(String(r.result).split(',')[1]);
    r.onerror = bad;
    r.readAsDataURL(blob);
  });

  function sendBox({ kind, id, clientId, billEmail, subject, message, pages, onSent }) {
    const box = h('div', { class: 'psend' }, h('p', { class: 'note', text: '...' }));
    (async () => {
      const [lr, rr, found] = await Promise.all([
        sb.from('portal_access').select('email').eq('client_id', clientId).eq('role', 'client').eq('active', true),
        sb.rpc('portal_email_ready'),
        emails_.known(clientId).catch(() => ({ list: [] }))]);
      if (lr.error || rr.error) return clear(box).append(h('p', { class: 'pmsg err', text: L.failed }));
      const ready = rr.data === true;
      const logins = (lr.data || []).map(r => r.email.toLowerCase());
      // only the suggested address is ticked for email; the others are one tick away
      const first = (billEmail || (found.list[0] && found.list[0].email) || '').trim().toLowerCase();
      const all = [...new Set([first, ...logins, ...found.list.map(x => x.email)].filter(Boolean))];
      const check = (on, off) => h('input', { type: 'checkbox', checked: on && !off, disabled: off });
      const people = all.map(a => ({ a, email: check(a === first, !ready), app: logins.includes(a) ? check(true, false) : null }));
      const tick = (input, text) => h('label', { class: 'pcheck' }, input, h('span', { text }));
      const list = h('ul', { class: 'psendlist' }, people.map(p => h('li', null, h('b', { dir: 'ltr', text: p.a }),
        p.a === first ? h('span', { class: 'pill approved', text: L.suggested }) : null,
        tick(p.email, L.email), p.app ? tick(p.app, L.app) : h('span', { class: 'note', text: L.noLogin }))));
      const other = h('input', { type: 'email', dir: 'ltr', name: 'other', disabled: !ready });
      const subj = h('input', { name: 'subject', value: subject });
      const body = h('textarea', { name: 'message', rows: '4', value: message });
      const note = h('p', { class: 'pmsg' });
      const send = h('button', { class: 'btn red small', type: 'submit', text: L.sendNow });
      clear(box).append(h('form', { class: 'pform pnodraft', novalidate: true, onsubmit: async e => {
        e.preventDefault();
        const emails = people.filter(p => p.email.checked && !p.email.disabled).map(p => p.a);
        const extra = ready ? other.value.trim().toLowerCase() : '';
        if (extra) { if (!ADDRESS.test(extra)) return msg(note, L.badTo); if (!emails.includes(extra)) emails.push(extra); }
        const notify = people.filter(p => p.app && p.app.checked).map(p => p.a);
        if (!emails.length && !notify.length) return msg(note, L.none);
        send.disabled = true; msg(note, L.sending, true);
        try {
          const pdf = emails.length ? await toBase64(pdfFromPages(win, await pages)) : null;
          const { data: res, error } = await sb.rpc('portal_send', { p_kind: kind, p_id: id, p_email: emails, p_notify: notify,
            p_subject: subj.value.trim(), p_message: body.value.trim(), p_pdf: pdf });
          if (error || !res) { send.disabled = false; return msg(note, L.failed); }
          const said = [];
          if (res.notified) said.push(fill(L.notified, { a: notify.join(', ') }));
          let code = null;
          if (res.request != null) {
            for (let n = 0; n < 8 && code == null; n++) {
              await new Promise(ok => win.setTimeout(ok, 1500));
              const s = await sb.rpc('portal_send_status', { p_kind: kind, p_id: id, p_request: res.request });
              if (!s.error) code = s.data;
            }
            said.push(code == null ? L.pending : code >= 200 && code <= 299 ? fill(L.emailed, { a: emails.join(', ') }) : fill(L.refused, { c: code }));
          } else if (emails.length) said.push(L.noKey);
          const bad = code != null && (code < 200 || code > 299);
          if (bad) send.disabled = false;
          msg(note, said.join(' ') || L.failed, !bad);
          if (onSent) onSent({ emailed: code != null && !bad, notified: !!res.notified });
        } catch (err) { send.disabled = false; msg(note, L.failed); }
      } }, h('h3', { text: L.title }), h('p', { class: 'note', text: L.lead }),
      ready ? null : h('p', { class: 'pmsg err', text: L.noKey }),
      h('p', { class: 'lead', text: all.length ? L.who : L.nobody }), list,
      field(L.other, other), field(L.subject, subj), field(L.message, body), send, note));
    })().catch(() => clear(box).append(h('p', { class: 'pmsg err', text: L.failed })));
    return box;
  }
  // shown on a document once it has a "View" link, so the admin can switch that link off
  function linkControl(kind, id) {
    const box = h('div', { class: 'pnoprint' });
    (async () => {
      const { data, error } = await sb.from('share_links').select('doc_id').eq('kind', kind).eq('doc_id', id);
      if (error || !data || !data.length) return;
      const off = h('button', { class: 'linkbtn danger', type: 'button', text: L.linkOff, onclick: async () => {
        off.disabled = true;
        const r = await sb.from('share_links').delete().eq('kind', kind).eq('doc_id', id);
        if (r.error) { off.disabled = false; return win.alert(L.failed); }
        clear(box).append(h('p', { class: 'note', text: L.linkGone }));
      } });
      clear(box).append(h('p', { class: 'note' }, L.linkOn, ' ', off));
    })().catch(() => {});
    return box;
  }
  return { sendBox, linkControl, label: L.title };
}
