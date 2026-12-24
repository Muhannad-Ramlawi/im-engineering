// The suggested email for a company, on invoices, quotations, contracts and the Send box.
// Order: the address the admin chose to keep, the main contact, the last one used, then other known ones.
// documents for someone who is not a company are filed under this one hidden record
export const ONE_OFF = '00000000-0000-4000-8000-0000000000ff';

const STR = {
  en: { typeIt: 'Type the email to send to.', kept: 'your default', main: 'main contact', used: 'used last time', login: 'portal login', contact: 'contact',
    hint: 'Suggested: {e} ({w}). Change it if you like.', none: 'No email is saved for this customer yet.',
    keep: 'Always suggest this email for this customer', who: 'Who is it for?', whoCompany: 'A company in the portal', whoOther: 'Anyone else (name and email)' },
  ar: { typeIt: 'اكتب البريد الذي سترسل إليه.', kept: 'العنوان الافتراضي', main: 'المسؤول الرئيسي', used: 'آخر عنوان مستخدم', login: 'حساب دخول', contact: 'جهة اتصال',
    hint: 'المقترح: {e} ({w}). يمكنك تغييره.', none: 'لا يوجد بريد محفوظ لهذا العميل بعد.',
    keep: 'اقترح هذا البريد دائما لهذا العميل', who: 'لمن المستند؟', whoCompany: 'شركة في البوابة', whoOther: 'أي شخص آخر (اسم وبريد)' }
};
const ADDRESS = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/;
const clean = e => String(e || '').trim().toLowerCase();

export function makeEmailPick(ctx) {
  const { sb, h, clear, field } = ctx;
  const L = STR[ctx.lang === 'ar' ? 'ar' : 'en'];
  let seq = 0;

  // every address the portal knows for one company, best first
  async function known(cid) {
    // never suggest one outside person's address on another's document
    if (!cid || cid === ONE_OFF) return { list: [], kept: '' };
    const [kept, people, logins, invs, docs] = await Promise.all([
      sb.from('client_billing').select('email').eq('client_id', cid).maybeSingle(),
      sb.from('client_contacts').select('name, email, is_main').eq('client_id', cid),
      sb.from('portal_access').select('email').eq('client_id', cid).eq('role', 'client').eq('active', true),
      sb.from('invoices').select('bill_email, created_at').eq('client_id', cid).order('created_at', { ascending: false }),
      sb.from('billing_docs').select('bill_email, created_at').eq('client_id', cid).order('created_at', { ascending: false })]);
    const rows = r => (r && !r.error && r.data) || [];
    const saved = clean(kept && !kept.error && kept.data && kept.data.email);
    const lastUsed = [...rows(invs), ...rows(docs)].filter(x => x.bill_email)
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    const all = [
      ...(saved ? [{ email: saved, why: L.kept }] : []),
      ...rows(people).filter(x => x.is_main).map(x => ({ email: x.email, why: L.main, name: x.name })),
      ...lastUsed.slice(0, 1).map(x => ({ email: x.bill_email, why: L.used })),
      ...rows(logins).map(x => ({ email: x.email, why: L.login })),
      ...rows(people).filter(x => !x.is_main).map(x => ({ email: x.email, why: L.contact, name: x.name }))];
    const seen = new Set();
    const list = all.map(x => ({ ...x, email: clean(x.email) }))
      .filter(x => ADDRESS.test(x.email) && !seen.has(x.email) && seen.add(x.email));
    return { list, kept: saved };
  }

  // an email box that fills itself in for the chosen company
  function box(label, value) {
    const id = `pemails-${++seq}`;
    const input = h('input', { type: 'email', dir: 'ltr', maxlength: '200', value: value || '', list: id });
    const options = h('datalist', { id });
    const hint = h('p', { class: 'note' });
    const keep = h('input', { type: 'checkbox' });
    const keepRow = h('label', { class: 'pcheck', hidden: true }, keep, h('span', { text: L.keep }));
    let data = { list: [], kept: '' };
    let turn = 0;
    const tickIfKept = () => { keep.checked = !!data.kept && clean(input.value) === data.kept; };
    input.addEventListener('input', tickIfKept);
    async function setClient(cid, replace) {
      const mine = ++turn;
      if (replace) input.value = '';
      keepRow.hidden = !cid || cid === ONE_OFF;
      hint.textContent = '';
      clear(options);
      data = { list: [], kept: '' };
      tickIfKept();
      if (!cid) return;
      if (cid === ONE_OFF) { hint.textContent = L.typeIt; return; }
      const found = await known(cid).catch(() => ({ list: [], kept: '' }));
      if (mine !== turn) return;
      data = found;
      options.append(...data.list.map(x => h('option', { value: x.email, label: [x.name, x.why].filter(Boolean).join(' · ') })));
      const best = data.list[0];
      if (best && !input.value.trim()) input.value = best.email;
      tickIfKept();
      hint.textContent = best ? L.hint.replace('{e}', best.email).replace('{w}', [best.name, best.why].filter(Boolean).join(', ')) : L.none;
    }
    // keeps or forgets the company's default, as the tick says
    async function commit(cid) {
      const e = clean(input.value);
      if (!cid || cid === ONE_OFF || !ADDRESS.test(e)) return;
      if (keep.checked && e !== data.kept) await sb.from('client_billing').upsert({ client_id: cid, email: e });
      else if (!keep.checked && data.kept && e === data.kept) await sb.from('client_billing').delete().eq('client_id', cid);
    }
    const node = h('div', null, field(label, input), options, hint, keepRow);
    return { node, input, setClient, commit, value: () => input.value.trim() };
  }
  // the first choice on a new document: a company in the portal, or anyone else by name and email.
  // For anyone else, the name and email boxes move up to where the company was.
  function who({ coPick, coField, nameField, nameInput, emailNode, fixed }) {
    const slot = h('div'), mailSlot = h('div'), nameHome = h('div'), emailHome = h('div');
    const buttons = [false, true].map(other => h('button', { type: 'button', text: other ? L.whoOther : L.whoCompany, onclick: () => {
      if ((coPick.value === ONE_OFF) === other) return;
      nameInput.value = '';
      coPick.value = other ? ONE_OFF : '';
      coPick.dispatchEvent(new coPick.ownerDocument.defaultView.Event('change'));
    } }));
    const bar = fixed ? null : h('div', { class: 'pdocfor', role: 'group', 'aria-label': L.who }, h('span', { text: L.who }), ...buttons);
    const draw = () => {
      const other = !fixed && coPick.value === ONE_OFF;
      buttons.forEach((b, i) => b.setAttribute('aria-pressed', String((coPick.value === ONE_OFF) === !!i)));
      slot.replaceChildren(other ? nameField : coField);
      if (other) mailSlot.replaceChildren(emailNode);
      else { nameHome.replaceChildren(nameField); emailHome.replaceChildren(emailNode); mailSlot.replaceChildren(); }
    };
    coPick.addEventListener('change', draw);
    draw();
    return { bar, slot, mailSlot, nameHome, emailHome };
  }
  return { known, box, who };
}
