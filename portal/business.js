// The admin's Business tab: invoices, quotations and contracts in one place, with an expenses register,
// a money in and out dashboard, profit and loss and a balance sheet. Only the admin can see or change
// the expenses and the statements (the database enforces it). Every figure comes from portal records
// or from an entry the admin typed; nothing is estimated.

const STR = {
  en: {
    tab: 'Business', overview: 'Overview', invoices: 'Invoices', quotes: 'Quotations', contracts: 'Contracts', expenses: 'Expenses',
    balance: 'Balance sheet', owes: 'Who owes', period: 'Period', currency: 'Currency',
    month: 'This month', lastmonth: 'Last month', quarter: 'This quarter', year: 'This year', lastyear: 'Last year', all: 'All time',
    invoiced: 'Invoiced', moneyIn: 'Money in', moneyOut: 'Money out', net: 'Net (in minus out)', owedNow: 'Owed to you now', overdueNow: 'Overdue now',
    chart: 'Money in and out, last 12 months', showTable: 'Show as a table', monthCol: 'Month', byCat: 'Expenses by type', noExpenses: 'No expenses in this period.',
    source: 'Money in is the payments recorded on invoices. Money out is the expenses register. Older Bookipi records are not included.',
    add: 'Add expense', editExp: 'Edit expense', date: 'Date', amount: 'Amount', category: 'Type', newType: 'Add a new type...', typeName: 'New type name',
    payee: 'Pay a person on the portal', notAccount: 'No, something else', tell: 'Tell them they were paid (app notification and email)',
    toldOn: 'They were told on {d}.', notTold: 'Not told yet', told: 'Told {d}', sendsOwn: 'The portal records this and tells them. It moves no money, so send the money yourself.',
    noteSeen: 'They can see these notes.', savedTold: 'Saved. They got a notification and the email was accepted.', savedPending: 'Saved. They got a notification; the email is not confirmed yet.',
    savedNoMail: 'Saved. They got a notification, but the email was not sent.', savedNotTold: 'Saved, but they were not told. Edit it, tick the box and save to try again.',
    r_moderator: 'manager', r_staff: 'team', r_client: 'client',
    paidTo: 'Paid to (shop, person or company)', method: 'How it was paid', note: 'Notes', company: 'For a client (optional)', none: 'None',
    receipt: 'Receipt (picture or PDF, optional)', haveReceipt: 'A receipt is attached. Choose a file only to replace it.',
    save: 'Save', cancel: 'Cancel', saving: 'Saving...', edit: 'Edit', del: 'Delete', open: 'Receipt', deleted: 'Deleted', back: 'Back',
    delAsk: 'Delete this? You can restore it under Deleted.', search: 'Search', allTypes: 'All types', total: 'Total', empty: 'Nothing here yet.',
    csv: 'Download for Excel', print: 'Print or save as PDF', required: 'Fill in the date, the amount and the type.',
    failed: 'That did not work. Please try again.', badFile: 'Choose a PDF, PNG or JPG file up to 10 MB.',
    paidToCol: 'Paid to', methodCol: 'Method', cash: 'Cash', bank: 'Bank transfer', instapay: 'InstaPay', card: 'Card', cheque: 'Check',
    pl: 'Profit and loss', sales: 'Sales invoiced', expensesTotal: 'Total expenses', profit: 'Profit', loss: 'Loss',
    flow: 'Cash in and out', fromClients: 'Received from clients', otherIn: 'Other money in', expPaid: 'Expenses paid', otherOut: 'Other money out', change: 'Change in cash',
    bs: 'Balance sheet', asOf: 'As of', owned: 'What the business has', cashLine: 'Cash', cashFrom: 'from your opening cash of {a} on {d}', cashNoOpen: 'from records only: add your opening cash below',
    receivable: 'Owed by clients', totalOwned: 'Total assets', owedBy: 'What the business owes', totalOwed: 'Total debts', equity: 'Owner\'s equity (assets minus debts)', noDebts: 'No debts entered',
    entries: 'What you enter yourself', entriesLead: 'The portal cannot know these, so add them here: your cash at the start, money in or out that is not a sale or an expense, things the business owns, and debts. Change a value when it changes.',
    addEntry: 'Add entry', editEntry: 'Edit entry', kind: 'What it is', name: 'Name',
    opening: 'Cash at the start', money_in: 'Other money in (your own money, a loan)', money_out: 'Other money out (loan repayment, your drawings, equipment bought)',
    asset: 'Something the business owns (its value)', debt: 'Something the business owes',
    openingHint: 'Cash counted from the start of this date.', entryRequired: 'Choose what it is, give it a name, a date and an amount.',
    expCountNote: 'Expenses count as paid on their date. Figures exclude anything not recorded here.',
    forClient: 'Client', deletedOn: 'Deleted on', printTitle: 'Financial statements'
  },
  ar: {
    tab: 'الأعمال', overview: 'نظرة عامة', invoices: 'الفواتير', quotes: 'عروض الأسعار', contracts: 'العقود', expenses: 'المصروفات',
    balance: 'الميزانية', owes: 'المستحقات', period: 'الفترة', currency: 'العملة',
    month: 'هذا الشهر', lastmonth: 'الشهر الماضي', quarter: 'هذا الربع', year: 'هذه السنة', lastyear: 'السنة الماضية', all: 'كل المدة',
    invoiced: 'إجمالي الفواتير', moneyIn: 'الأموال الداخلة', moneyOut: 'الأموال الخارجة', net: 'الصافي (الداخل ناقص الخارج)', owedNow: 'المستحق لك الآن', overdueNow: 'المتأخر الآن',
    chart: 'الأموال الداخلة والخارجة، آخر 12 شهرًا', showTable: 'عرض كجدول', monthCol: 'الشهر', byCat: 'المصروفات حسب النوع', noExpenses: 'لا توجد مصروفات في هذه الفترة.',
    source: 'الأموال الداخلة هي الدفعات المسجلة على الفواتير، والخارجة من سجل المصروفات. سجلات Bookipi القديمة غير مشمولة.',
    add: 'إضافة مصروف', editExp: 'تعديل مصروف', date: 'التاريخ', amount: 'القيمة', category: 'النوع', newType: 'إضافة نوع جديد...', typeName: 'اسم النوع الجديد',
    payee: 'دفع لشخص على البوابة', notAccount: 'لا، شيء آخر', tell: 'أبلغه بأنه تم الدفع له (إشعار وبريد)',
    toldOn: 'تم إبلاغه في {d}.', notTold: 'لم يبلغ بعد', told: 'أبلغ {d}', sendsOwn: 'البوابة تسجل الدفعة وتبلغه فقط. لا تحول أي مال، فأرسل المبلغ بنفسك.',
    noteSeen: 'يمكنه رؤية هذه الملاحظات.', savedTold: 'تم الحفظ. وصله إشعار وقبلت خدمة البريد الرسالة.', savedPending: 'تم الحفظ. وصله إشعار، ولم يتأكد وصول البريد بعد.',
    savedNoMail: 'تم الحفظ. وصله إشعار لكن البريد لم يرسل.', savedNotTold: 'تم الحفظ لكن لم يتم إبلاغه. عدل الدفعة وضع العلامة واحفظ للمحاولة مرة أخرى.',
    r_moderator: 'مدير', r_staff: 'الفريق', r_client: 'عميل',
    paidTo: 'مدفوع إلى (محل أو شخص أو شركة)', method: 'طريقة الدفع', note: 'ملاحظات', company: 'خاص بعميل (اختياري)', none: 'لا يوجد',
    receipt: 'الإيصال (صورة أو PDF، اختياري)', haveReceipt: 'يوجد إيصال مرفق. اختر ملفًا لاستبداله فقط.',
    save: 'حفظ', cancel: 'إلغاء', saving: 'جار الحفظ...', edit: 'تعديل', del: 'حذف', open: 'الإيصال', deleted: 'المحذوفات', back: 'رجوع',
    delAsk: 'حذف؟ يمكنك الاستعادة من المحذوفات.', search: 'بحث', allTypes: 'كل الأنواع', total: 'الإجمالي', empty: 'لا يوجد شيء بعد.',
    csv: 'تنزيل لـ Excel', print: 'طباعة أو حفظ PDF', required: 'أدخل التاريخ والقيمة والنوع.',
    failed: 'لم ينجح ذلك. حاول مرة أخرى.', badFile: 'اختر ملف PDF أو PNG أو JPG حتى 10 ميجابايت.',
    paidToCol: 'مدفوع إلى', methodCol: 'الطريقة', cash: 'نقدًا', bank: 'تحويل بنكي', instapay: 'إنستاباي', card: 'بطاقة', cheque: 'شيك',
    pl: 'الأرباح والخسائر', sales: 'المبيعات بالفواتير', expensesTotal: 'إجمالي المصروفات', profit: 'الربح', loss: 'الخسارة',
    flow: 'التدفق النقدي', fromClients: 'المحصل من العملاء', otherIn: 'أموال أخرى داخلة', expPaid: 'المصروفات المدفوعة', otherOut: 'أموال أخرى خارجة', change: 'التغير في النقدية',
    bs: 'الميزانية العمومية', asOf: 'حتى تاريخ', owned: 'ما تملكه الشركة', cashLine: 'النقدية', cashFrom: 'بدءًا من رصيدك الافتتاحي {a} في {d}', cashNoOpen: 'من السجلات فقط: أضف رصيدك الافتتاحي بالأسفل',
    receivable: 'مستحق على العملاء', totalOwned: 'إجمالي الأصول', owedBy: 'ما على الشركة', totalOwed: 'إجمالي الديون', equity: 'حقوق المالك (الأصول ناقص الديون)', noDebts: 'لا توجد ديون مسجلة',
    entries: 'ما تدخله بنفسك', entriesLead: 'لا يمكن للبوابة معرفة هذه، فأضفها هنا: رصيدك الافتتاحي، وأي أموال داخلة أو خارجة ليست مبيعات أو مصروفات، وما تملكه الشركة، وديونها. عدّل القيمة عند تغيرها.',
    addEntry: 'إضافة بند', editEntry: 'تعديل بند', kind: 'نوعه', name: 'الاسم',
    opening: 'الرصيد النقدي الافتتاحي', money_in: 'أموال أخرى داخلة (أموالك، قرض)', money_out: 'أموال أخرى خارجة (سداد قرض، مسحوباتك، شراء معدات)',
    asset: 'شيء تملكه الشركة (قيمته)', debt: 'دين على الشركة',
    openingHint: 'تُحسب النقدية من بداية هذا التاريخ.', entryRequired: 'اختر النوع واكتب الاسم والتاريخ والقيمة.',
    expCountNote: 'تُحسب المصروفات مدفوعة في تاريخها. الأرقام لا تشمل ما لم يُسجل هنا.',
    forClient: 'العميل', deletedOn: 'تاريخ الحذف', printTitle: 'القوائم المالية'
  }
};
// Bookipi's expense types, plus salaries and rent
const CATEGORIES = [['Salaries & Freelancers', 'رواتب ومستقلون'], ['Rent', 'إيجار'], ['Travel', 'سفر'], ['Transportation', 'انتقالات'],
  ['Meals & Entertainment', 'وجبات وضيافة'], ['Office Supplies', 'أدوات مكتبية'], ['Telecommunications', 'اتصالات'],
  ['Subscriptions & Software', 'اشتراكات وبرامج'], ['Utilities', 'مرافق'], ['Employee Reimbursements', 'تعويضات الموظفين'],
  ['Marketing & Advertising', 'تسويق وإعلان'], ['Education & Training', 'تعليم وتدريب'], ['Healthcare & Wellness', 'صحة'],
  ['Professional Services', 'خدمات مهنية'], ['Processing Fee', 'رسوم معاملات'], ['Rounding Adjustment', 'تسوية تقريب'], ['Other', 'أخرى']];
const METHODS = [['Cash', 'cash'], ['Bank transfer', 'bank'], ['InstaPay', 'instapay'], ['Card', 'card'], ['Check', 'cheque']];
const KINDS = ['opening', 'money_in', 'money_out', 'asset', 'debt'];
const TYPES = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg' };
const PERIODS = ['month', 'lastmonth', 'quarter', 'year', 'lastyear', 'all'];
const round = n => Math.round((Number(n) || 0) * 100) / 100;
const total = (rows, val = r => r.amount) => round(rows.reduce((a, r) => a + (Number(val(r)) || 0), 0));

// an expense type or payment method, as shown to the person who was paid
export const categoryName = (t, ar) => { const c = CATEGORIES.find(x => x[0] === t); return c ? c[ar ? 1 : 0] : t; };
const METHOD_AR = { Cash: 'نقدا', 'Bank transfer': 'تحويل بنكي', InstaPay: 'InstaPay', Card: 'بطاقة', Check: 'شيك' };
export const methodLabel = (m, ar) => (m ? (ar && METHOD_AR[m]) || m : '-');

// first and last day of a period, as YYYY-MM-DD
export function periodRange(key, today) {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const iso = (yy, mm, dd) => new Date(Date.UTC(yy, mm - 1, dd)).toISOString().slice(0, 10);
  if (key === 'month') return [iso(y, m, 1), iso(y, m + 1, 0)];
  if (key === 'lastmonth') return [iso(y, m - 1, 1), iso(y, m, 0)];
  if (key === 'quarter') { const q = Math.floor((m - 1) / 3) * 3 + 1; return [iso(y, q, 1), iso(y, q + 3, 0)]; }
  if (key === 'year') return [`${y}-01-01`, `${y}-12-31`];
  if (key === 'lastyear') return [`${y - 1}-01-01`, `${y - 1}-12-31`];
  return ['0000-01-01', '9999-12-31'];
}

// the statements for one currency, from the records
export function statements({ invoices, payments, expenses, entries }, cur, [from, to], asOf) {
  const curOf = new Map(invoices.map(i => [i.id, i.currency || 'EGP']));
  const invs = invoices.filter(i => !i.cancelled && (i.currency || 'EGP') === cur);
  const pays = payments.filter(p => (curOf.get(p.invoice_id) || 'EGP') === cur);
  const exps = expenses.filter(e => (e.currency || 'EGP') === cur);
  const ents = entries.filter(e => (e.currency || 'EGP') === cur);
  const within = d => String(d || '') >= from && String(d || '') <= to;
  const ofKind = (list, k) => list.filter(e => e.kind === k);

  const pExp = exps.filter(e => within(e.spent_on));
  const byType = [...pExp.reduce((m, e) => m.set(e.category, round((m.get(e.category) || 0) + Number(e.amount))), new Map())]
    .sort((a, b) => b[1] - a[1]);
  const sales = total(invs.filter(i => within(i.issue_date)));
  const spent = total(pExp);
  const fromClients = total(pays.filter(p => within(p.paid_on)));
  const otherIn = total(ofKind(ents, 'money_in').filter(e => within(e.entry_date)));
  const otherOut = total(ofKind(ents, 'money_out').filter(e => within(e.entry_date)));

  // the balance sheet on one day
  const upTo = d => String(d || '') <= asOf;
  const opening = ofKind(ents, 'opening').filter(e => upTo(e.entry_date)).sort((a, b) => String(b.entry_date).localeCompare(String(a.entry_date)))[0] || null;
  const since = d => upTo(d) && (!opening || String(d) >= String(opening.entry_date));
  const cash = round((opening ? Number(opening.amount) : 0) + total(pays.filter(p => since(p.paid_on)))
    + total(ofKind(ents, 'money_in').filter(e => since(e.entry_date))) - total(exps.filter(e => since(e.spent_on)))
    - total(ofKind(ents, 'money_out').filter(e => since(e.entry_date))));
  const receivable = round(invs.filter(i => upTo(i.issue_date)).reduce((a, i) =>
    a + Math.max(0, Number(i.amount) - total(pays.filter(p => p.invoice_id === i.id && upTo(p.paid_on)))), 0));
  const assets = ofKind(ents, 'asset').filter(e => upTo(e.entry_date));
  const debts = ofKind(ents, 'debt').filter(e => upTo(e.entry_date));
  const owned = round(cash + receivable + total(assets));
  const owed = total(debts);
  return { sales, byType, spent, profit: round(sales - spent), fromClients, otherIn, otherOut,
    change: round(fromClients + otherIn - spent - otherOut), opening, cash, receivable, assets, debts, owned, owed, equity: round(owned - owed) };
}

export function makeBusiness(ctx, parts) {
  const { win, sb, h, clear, table, section, field, select, msg, money, fmtDate, today, pill, getClients,
    invoiceState, lang, currencies, curLabel, printHead } = ctx;
  const doc = win.document;
  const AR = lang === 'ar';
  const L = STR[lang] || STR.en;
  const fill = (s, o) => s.replace(/\{(\w)\}/g, (m, k) => (o[k] != null ? o[k] : m));
  const btn = (text, onclick, cls = 'btn line small') => h('button', { class: cls, type: 'button', text, onclick });
  const typeName = t => { const c = CATEGORIES.find(x => x[0] === t); return c ? c[AR ? 1 : 0] : t; };
  const methodName = m => { const x = METHODS.find(k => k[0] === m); return x ? L[x[1]] : m || ''; };
  const compact = n => new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
  const store = k => { try { return win.sessionStorage.getItem(k); } catch (e) { return null; } };
  const keep = (k, v) => { try { win.sessionStorage.setItem(k, v); } catch (e) { /* the choice is only remembered */ } };
  const state = { period: 'year', cur: 'EGP', asOf: '', type: '', q: '' };

  async function load() {
    const [inv, pay, exp, ent, clients, people, ready] = await Promise.all([sb.from('invoices').select('*'), sb.from('payments').select('*'),
      sb.from('expenses').select('*').order('spent_on', { ascending: false }), sb.from('balance_entries').select('*').order('entry_date', { ascending: false }),
      getClients().catch(() => []),
      sb.from('portal_access').select('email, full_name, role').eq('active', true).neq('role', 'admin').order('full_name'),
      sb.rpc('my_payments_received')]);
    const bad = [inv, pay, exp, ent].find(r => r.error);
    if (bad) throw bad.error;
    // the choice to pay a person shows only once the database knows about it
    const accounts = ready && !ready.error && people && !people.error ? people.data || [] : [];
    return { invoices: inv.data || [], payments: pay.data || [], expenses: exp.data || [], entries: ent.data || [], clients: clients || [], accounts };
  }
  const nameOfIn = data => id => { const c = data.clients.find(x => x.id === id) || {}; return (AR && c.name_ar) || c.name || '-'; };
  const curList = data => {
    const set = new Set(['EGP', ...data.invoices.map(i => i.currency || 'EGP'), ...data.expenses.map(e => e.currency || 'EGP'), ...data.entries.map(e => e.currency || 'EGP')]);
    return [...set];
  };

  // the period and currency pickers above the figures
  function pickers(data, redraw, extra) {
    const period = select('period', PERIODS.map(k => [k, L[k]]), state.period);
    period.addEventListener('change', () => { state.period = period.value; redraw(); });
    const curs = curList(data);
    if (!curs.includes(state.cur)) state.cur = 'EGP';
    const cur = select('currency', curs.map(c => [c, curLabel(c)]), state.cur);
    cur.addEventListener('change', () => { state.cur = cur.value; redraw(); });
    return h('div', { class: 'pinvfilters pnoprint' }, field(L.period, period), curs.length > 1 ? field(L.currency, cur) : null, extra);
  }
  const tiles = list => h('div', { class: 'pstats' }, list.map(([k, v, red]) => h('div', { class: red ? 'due' : null }, h('span', { text: k }), h('b', { dir: 'ltr', text: v }))));

  // ---- the dashboard ----------------------------------------------------------
  function monthlyChart(data) {
    const curOf = new Map(data.invoices.map(i => [i.id, i.currency || 'EGP']));
    const y = Number(today().slice(0, 4));
    const m = Number(today().slice(5, 7));
    const months = Array.from({ length: 12 }, (x, i) => new Date(Date.UTC(y, m - 12 + i, 1)));
    const rows = months.map(d => {
      const key = d.toISOString().slice(0, 7);
      return { key, short: d.toLocaleDateString(AR ? 'ar-EG' : 'en-GB', { month: 'short', timeZone: 'UTC' }),
        long: d.toLocaleDateString(AR ? 'ar-EG' : 'en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
        in: total(data.payments.filter(p => String(p.paid_on).slice(0, 7) === key && (curOf.get(p.invoice_id) || 'EGP') === state.cur)),
        out: total(data.expenses.filter(e => String(e.spent_on).slice(0, 7) === key && (e.currency || 'EGP') === state.cur)) };
    });
    const top = Math.max(1, ...rows.map(r => Math.max(r.in, r.out)));
    const step = 10 ** Math.floor(Math.log10(top));
    const max = Math.ceil(top / step) * step;
    const tip = h('div', { class: 'pchtip', hidden: true });
    const show = r => {
      tip.hidden = false;
      clear(tip).append(h('b', { text: r.long }), h('span', { text: `${L.moneyIn}: ${money(r.in, state.cur)}` }), h('span', { text: `${L.moneyOut}: ${money(r.out, state.cur)}` }));
    };
    const bar = (value, cls) => h('i', { class: cls, style: `height:${value > 0 ? Math.max(1.5, value / max * 100) : 0}%` });
    const cols = rows.map(r => {
      const col = h('div', { class: 'pchcol', tabindex: '0', 'aria-label': `${r.long}: ${L.moneyIn} ${money(r.in, state.cur)}, ${L.moneyOut} ${money(r.out, state.cur)}` },
        h('div', { class: 'pchbars' }, bar(r.in, 'in'), bar(r.out, 'out')), h('small', { text: r.short }));
      col.addEventListener('pointerenter', () => show(r));
      col.addEventListener('focus', () => show(r));
      col.addEventListener('click', () => show(r));
      return col;
    });
    const key = (cls, text) => h('span', null, h('i', { class: cls }), text);
    const plot = h('div', { class: 'pchart', dir: 'ltr' },
      h('div', { class: 'pchaxis' }, h('span', { text: compact(max) }), h('span', { text: compact(max / 2) }), h('span', { text: '0' })),
      h('div', { class: 'pchplot' }, cols));
    plot.addEventListener('pointerleave', () => { tip.hidden = true; });
    return h('section', { class: 'psec' }, h('h2', { text: L.chart }),
      h('div', { class: 'pchkey' }, key('in', L.moneyIn), key('out', L.moneyOut), h('span', { class: 'note', text: curLabel(state.cur) })),
      plot, tip,
      h('details', { class: 'pchtable' }, h('summary', { text: L.showTable }),
        table([L.monthCol, L.moneyIn, L.moneyOut], rows.map(r => h('tr', null, h('td', { text: r.long }),
          h('td', { class: 'num', dir: 'ltr', text: money(r.in, state.cur) }), h('td', { class: 'num', dir: 'ltr', text: money(r.out, state.cur) }))), L.empty)));
  }

  function overview(body, data) {
    const redraw = () => overview(body, data);
    const range = periodRange(state.period, today());
    const s = statements(data, state.cur, range, today());
    const open = data.invoices.filter(i => !i.cancelled && (i.currency || 'EGP') === state.cur);
    const paidOn = i => total(data.payments.filter(p => p.invoice_id === i.id));
    const bal = i => Math.max(0, round(Number(i.amount) - paidOn(i)));
    const owed = total(open, bal);
    const late = total(open.filter(i => invoiceState(i, paidOn(i)) === 'overdue'), bal);
    const top = s.byType.length ? s.byType[0][1] : 0;
    clear(body).append(pickers(data, redraw),
      tiles([[L.invoiced, money(s.sales, state.cur)], [L.moneyIn, money(s.fromClients, state.cur)], [L.moneyOut, money(s.spent, state.cur), s.spent > 0],
        [L.net, money(round(s.fromClients - s.spent), state.cur), s.fromClients < s.spent]]),
      tiles([[L.owedNow, money(owed, state.cur), owed > 0], [L.overdueNow, money(late, state.cur), late > 0]]),
      monthlyChart(data),
      section(L.byCat, s.byType.length ? h('ul', { class: 'pcats' }, s.byType.map(([t, v]) => h('li', null, h('span', { text: typeName(t) }),
        h('i', null, h('b', { style: `width:${Math.max(2, v / top * 100)}%` })), h('em', { dir: 'ltr', text: money(v, state.cur) })))) : h('p', { class: 'pempty', text: L.noExpenses })),
      h('p', { class: 'note', text: L.source }));
  }

  // ---- downloads --------------------------------------------------------------
  function download(name, rows) {
    const cell = v => {
      let s = String(v == null ? '' : v);
      if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`; // a spreadsheet must not run it
      return `"${s.replace(/"/g, '""')}"`;
    };
    const blob = new win.Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = win.URL.createObjectURL(blob);
    const a = h('a', { href: url, download: name });
    doc.body.append(a); a.click(); a.remove();
    win.setTimeout(() => win.URL.revokeObjectURL(url), 30000);
  }

  async function openFile(path, note) {
    const w = win.open('', '_blank');
    const { data, error } = await sb.storage.from('portal').createSignedUrl(path, 300);
    if (error || !data) { if (w) w.close(); return msg(note, L.failed); }
    if (w) w.location = data.signedUrl; else win.location.assign(data.signedUrl);
  }

  const delButton = (tbl, id, reload, note) => {
    const holder = h('span');
    const start = () => clear(holder).append(btn(L.del, () => clear(holder).append(h('span', { class: 'note', text: L.delAsk }), ' ',
      btn(L.del, async () => {
        const { error } = await sb.from(tbl).delete().eq('id', id);
        if (error) return msg(note, L.failed);
        reload();
      }, 'linkbtn danger'), ' ', btn(L.cancel, start, 'linkbtn')), 'linkbtn danger'));
    start();
    return holder;
  };

  // ---- the expenses register --------------------------------------------------
  function expenseForm(data, row, done, cancel) {
    const known = [...CATEGORIES.map(c => c[0]), ...data.expenses.map(e => e.category)];
    const types = [...new Set(known)];
    const date = h('input', { type: 'date', name: 'spent_on', value: row ? row.spent_on : today(), required: true });
    const amount = h('input', { name: 'amount', inputmode: 'decimal', value: row ? String(row.amount) : '', dir: 'ltr', required: true });
    const cur = select('currency', currencies.map(c => [c, curLabel(c)]), row ? row.currency : 'EGP');
    const type = select('category', [['', '-'], ...types.map(t => [t, typeName(t)]), ['__new', L.newType]], row ? row.category : '');
    const custom = h('input', { name: 'custom', maxlength: '60' });
    const customBox = field(L.typeName, custom);
    customBox.hidden = true;
    type.addEventListener('change', () => { customBox.hidden = type.value !== '__new'; });
    const vendor = h('input', { name: 'vendor', maxlength: '120', value: (row && row.vendor) || '' });
    const method = select('method', [['', '-'], ...METHODS.map(([k, l]) => [k, L[l]])], (row && row.method) || '');
    const noteBox = h('textarea', { name: 'note', rows: '2', maxlength: '1000', value: (row && row.note) || '' });
    const company = select('client_id', [['', L.none], ...data.clients.map(c => [c.id, (AR && c.name_ar) || c.name])], (row && row.client_id) || '');
    const file = h('input', { type: 'file', name: 'receipt', accept: Object.keys(TYPES).join(',') });
    const out = h('p', { class: 'pmsg' });
    const go = h('button', { class: 'btn red small', type: 'submit', text: L.save });
    // paying a person: the tick decides whether they hear about this payment
    const was = (row && row.paid_to) || '';
    // the address is shown too, since two accounts can carry the same name
    const people = data.accounts.map(a => [a.email, `${a.full_name ? `${a.full_name} · ${a.email}` : a.email} (${L['r_' + a.role] || a.role})`]);
    if (was && !people.some(p => p[0] === was)) people.push([was, was]);
    const payee = select('paid_to', [['', L.notAccount], ...people], was);
    const tell = h('input', { type: 'checkbox', name: 'tell' });
    const tellRow = h('label', { class: 'pcheck' }, tell, h('span', { text: L.tell }));
    const toldLine = h('p', { class: 'note', text: row && row.notified_at ? fill(L.toldOn, { d: fmtDate(row.notified_at.slice(0, 10)) }) : '' });
    const ownMoney = h('p', { class: 'note', text: L.sendsOwn });
    const seen = h('p', { class: 'note', text: L.noteSeen });
    let chose = false;
    let autoName = '';
    const sync = () => {
      const on = !!payee.value;
      const already = !!(row && row.notified_at && payee.value === was);
      tellRow.hidden = !on || already;
      toldLine.hidden = !(on && already);
      ownMoney.hidden = seen.hidden = !on;
      // ticked for a new payment made today; an older one entered by hand starts unticked
      if (!chose) tell.checked = on && !row && date.value === today();
    };
    tell.addEventListener('change', () => { chose = true; });
    date.addEventListener('change', sync);
    payee.addEventListener('change', () => {
      const a = data.accounts.find(x => x.email === payee.value);
      if (!vendor.value.trim() || vendor.value === autoName) vendor.value = autoName = a ? a.full_name || a.email : '';
      if (a && a.role !== 'client' && !type.value) type.value = 'Salaries & Freelancers';
      sync();
    });
    sync();
    return h('form', { class: 'pform pnodraft', novalidate: true, onsubmit: async e => {
      e.preventDefault();
      const value = Number(amount.value.replace(/,/g, '').trim());
      const category = type.value === '__new' ? custom.value.trim() : type.value;
      if (!date.value || !(value > 0) || !category) return msg(out, L.required);
      const f = file.files && file.files[0];
      if (f && (!TYPES[f.type] || f.size > 10 * 1024 * 1024)) return msg(out, L.badFile);
      go.disabled = true; msg(out, L.saving, true);
      const rec = { spent_on: date.value, amount: round(value), currency: cur.value, category, vendor: vendor.value.trim() || null,
        method: method.value || null, note: noteBox.value.trim() || null, client_id: company.value || null };
      if (payee.value || was) rec.paid_to = payee.value || null;
      if (was && payee.value !== was) rec.notified_at = null;
      const wanted = !!payee.value && !tellRow.hidden && tell.checked;
      if (f) {
        const path = `business/receipts/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${TYPES[f.type]}`;
        const up = await sb.storage.from('portal').upload(path, f, { contentType: f.type, upsert: false });
        if (up.error) { go.disabled = false; return msg(out, L.failed); }
        rec.receipt_path = path;
      }
      const q = row ? sb.from('expenses').update(rec).eq('id', row.id) : sb.from('expenses').insert(rec);
      const r = await q.select('id').single();
      if (r.error || !r.data) { go.disabled = false; return msg(out, L.failed); }
      done(wanted ? await notifyPaid(r.data.id) : null);
    } }, h('h3', { text: row ? L.editExp : L.add }), field(L.date, date), field(L.amount, amount), field(L.currency, cur), field(L.category, type), customBox,
      data.accounts.length || was ? field(L.payee, payee) : null, ownMoney,
      field(L.paidTo, vendor), field(L.method, method), field(L.company, company), field(L.note, noteBox), seen, tellRow, toldLine,
      field(L.receipt, file, row && row.receipt_path ? L.haveReceipt : null),
      h('div', { class: 'pcertbar' }, go, btn(L.cancel, cancel)), out);
  }

  // app notification and email to the person paid; answers with the line to show
  async function notifyPaid(id) {
    const { data: res, error } = await sb.rpc('portal_notify_paid', { p_expense: id });
    if (error || !res) return { text: L.savedNotTold, ok: false };
    if (res.request == null) return { text: L.savedNoMail, ok: false };
    let code = null;
    for (let n = 0; n < 6 && code == null; n++) {
      await new Promise(ok => win.setTimeout(ok, 1500));
      const s = await sb.rpc('portal_send_status', { p_kind: 'pay', p_id: id, p_request: res.request });
      if (!s.error) code = s.data;
    }
    if (code == null) return { text: L.savedPending, ok: true };
    return code >= 200 && code <= 299 ? { text: L.savedTold, ok: true } : { text: L.savedNoMail, ok: false };
  }

  function expensesView(body, data) {
    const reload = said => { state.said = said && said.text ? said : null; show(body, 'expenses'); };
    const nameOf = nameOfIn(data);
    const slot = h('div');
    const note = h('p', { class: 'pmsg' });
    const listBox = h('div');
    const openForm = row => {
      clear(slot).append(expenseForm(data, row, reload, () => clear(slot)));
      if (slot.scrollIntoView) slot.scrollIntoView({ block: 'nearest' });
    };
    let found = [];
    const draw = () => {
      const range = periodRange(state.period, today());
      const q = state.q.trim().toLowerCase();
      found = data.expenses.filter(e => e.spent_on >= range[0] && e.spent_on <= range[1] && (!state.type || e.category === state.type)
        && (!q || [e.vendor, e.note, e.category, typeName(e.category), e.method].some(v => String(v || '').toLowerCase().includes(q))));
      const sums = new Map();
      found.forEach(e => sums.set(e.currency, round((sums.get(e.currency) || 0) + Number(e.amount))));
      const rows = found.map(e => h('tr', null,
        h('td', { text: fmtDate(e.spent_on) }),
        h('td', null, h('b', { text: typeName(e.category) })),
        h('td', null, e.vendor || '-', e.paid_to ? h('div', { class: 'note', text: e.notified_at ? fill(L.told, { d: fmtDate(e.notified_at.slice(0, 10)) }) : L.notTold }) : null,
          e.note ? h('div', { class: 'note', text: e.note }) : null, e.client_id ? h('div', { class: 'note', text: nameOf(e.client_id) }) : null),
        h('td', { text: methodName(e.method) || '-' }),
        h('td', { class: 'num', dir: 'ltr', text: money(e.amount, e.currency) }),
        h('td', { class: 'acts' }, e.receipt_path ? btn(L.open, () => openFile(e.receipt_path, note), 'linkbtn') : null, ' ',
          btn(L.edit, () => openForm(e), 'linkbtn'), ' ', delButton('expenses', e.id, reload, note))));
      clear(listBox).append(
        h('p', { class: 'ptotal' }, h('span', { text: `${L.total}: ` }), h('b', { dir: 'ltr', text: sums.size ? [...sums].map(([c, v]) => money(v, c)).join(' + ') : money(0) })),
        table([L.date, L.category, L.paidToCol, L.methodCol, L.amount, ''], rows, L.empty));
    };
    const period = select('period', PERIODS.map(k => [k, L[k]]), state.period);
    period.addEventListener('change', () => { state.period = period.value; draw(); });
    const types = [...new Set(data.expenses.map(e => e.category))];
    if (!types.includes(state.type)) state.type = '';
    const type = select('type', [['', L.allTypes], ...types.map(t => [t, typeName(t)])], state.type);
    type.addEventListener('change', () => { state.type = type.value; draw(); });
    const search = h('input', { type: 'search', value: state.q, oninput: e => { state.q = e.target.value; draw(); } });
    clear(body).append(printHead(L.expenses, null),
      h('div', { class: 'ptitlebar' }, h('h2', { text: L.expenses }), h('div', { class: 'pcertbar' },
        btn(`+ ${L.add}`, () => openForm(null), 'btn red small'),
        btn(L.csv, () => download('expenses.csv', [[L.date, L.category, L.paidToCol, L.methodCol, L.amount, L.currency, L.note],
          ...found.map(e => [e.spent_on, typeName(e.category), e.vendor || '', methodName(e.method), e.amount, e.currency, e.note || ''])])),
        btn(L.print, () => win.print()),
        btn(L.deleted, () => parts.signing.deletedList(body, 'expense', { nameOf, back: reload, reload, heads: [L.paidToCol, L.forClient] })))),
      slot, note, h('div', { class: 'pinvfilters pnoprint' }, field(L.period, period), field(L.category, type), field(L.search, search)), listBox);
    if (state.said) { msg(note, state.said.text, state.said.ok); state.said = null; }
    draw();
  }

  // ---- profit and loss, cash, balance sheet -----------------------------------
  function entryForm(row, done, cancel) {
    const kind = select('kind', [['', '-'], ...KINDS.map(k => [k, L[k]])], row ? row.kind : '');
    const name = h('input', { name: 'name', maxlength: '120', value: row ? row.name : '' });
    const date = h('input', { type: 'date', name: 'entry_date', value: row ? row.entry_date : today() });
    const amount = h('input', { name: 'amount', inputmode: 'decimal', value: row ? String(row.amount) : '', dir: 'ltr' });
    const cur = select('currency', currencies.map(c => [c, curLabel(c)]), row ? row.currency : 'EGP');
    const hint = h('p', { class: 'note', text: L.openingHint });
    hint.hidden = kind.value !== 'opening';
    kind.addEventListener('change', () => {
      hint.hidden = kind.value !== 'opening';
      if (kind.value === 'opening' && !name.value) name.value = L.opening;
    });
    const out = h('p', { class: 'pmsg' });
    const go = h('button', { class: 'btn red small', type: 'submit', text: L.save });
    return h('form', { class: 'pform pnodraft', novalidate: true, onsubmit: async e => {
      e.preventDefault();
      const raw = amount.value.replace(/,/g, '').trim();
      const value = Number(raw);
      if (!kind.value || !name.value.trim() || !date.value || !raw || !(value >= 0)) return msg(out, L.entryRequired);
      go.disabled = true;
      const rec = { kind: kind.value, name: name.value.trim(), entry_date: date.value, amount: round(value), currency: cur.value };
      const r = row ? await sb.from('balance_entries').update(rec).eq('id', row.id) : await sb.from('balance_entries').insert(rec);
      if (r.error) { go.disabled = false; return msg(out, L.failed); }
      done();
    } }, h('h3', { text: row ? L.editEntry : L.addEntry }), field(L.kind, kind), hint, field(L.name, name), field(L.date, date), field(L.amount, amount),
      field(L.currency, cur), h('div', { class: 'pcertbar' }, go, btn(L.cancel, cancel)), out);
  }

  function balanceView(body, data) {
    const reload = () => show(body, 'balance');
    const redraw = () => balanceView(body, data);
    if (!state.asOf) state.asOf = today();
    const asOfInput = h('input', { type: 'date', name: 'as_of', value: state.asOf });
    asOfInput.addEventListener('change', () => { state.asOf = asOfInput.value || today(); redraw(); });
    const top = pickers(data, redraw, field(L.asOf, asOfInput));
    const range = periodRange(state.period, today());
    const s = statements(data, state.cur, range, state.asOf);
    const m = v => money(v, state.cur);
    // one line of a statement: label, amount, and how strongly it is set
    const profitName = s.profit < 0 ? L.loss : L.profit;
    const cashNote = s.opening ? fill(L.cashFrom, { a: m(s.opening.amount), d: fmtDate(s.opening.entry_date) }) : L.cashNoOpen;
    const blocks = [
      [L.pl, L[state.period], [[L.sales, s.sales], ...s.byType.map(([t, v]) => [typeName(t), -v, 'in']), [L.expensesTotal, -s.spent], [profitName, s.profit, 'sum']]],
      [L.flow, L[state.period], [[L.fromClients, s.fromClients], [L.otherIn, s.otherIn], [L.expPaid, -s.spent], [L.otherOut, -s.otherOut], [L.change, s.change, 'sum']]],
      [L.bs, `${L.asOf} ${fmtDate(state.asOf)}`, [[L.owned, null, 'head'], [L.cashLine, s.cash, 'in', cashNote], [L.receivable, s.receivable, 'in'],
        ...s.assets.map(a => [a.name, Number(a.amount), 'in']), [L.totalOwned, s.owned, 'sum'],
        [L.owedBy, null, 'head'], ...(s.debts.length ? s.debts.map(a => [a.name, Number(a.amount), 'in']) : [[L.noDebts, 0, 'in']]), [L.totalOwed, s.owed, 'sum'],
        [L.equity, s.equity, 'sum']]]
    ];
    const statement = ([title, when, lines]) => h('section', { class: 'psec pstatement' }, h('h2', { text: title }), h('p', { class: 'pwhen', text: `${when} · ${curLabel(state.cur)}` }),
      h('table', null, h('tbody', null, lines.map(([label, value, how, sub]) => h('tr', { class: how || '' },
        h('th', null, label, sub ? h('small', { text: sub }) : null), h('td', { dir: 'ltr', text: value == null ? '' : m(value) }))))));
    const slot = h('div');
    const note = h('p', { class: 'pmsg' });
    const openForm = row => {
      clear(slot).append(entryForm(row, reload, () => clear(slot)));
      if (slot.scrollIntoView) slot.scrollIntoView({ block: 'nearest' });
    };
    const rows = data.entries.map(e => h('tr', null,
      h('td', { text: fmtDate(e.entry_date) }),
      h('td', null, h('b', { text: e.name }), h('div', { class: 'note', text: L[e.kind] })),
      h('td', { class: 'num', dir: 'ltr', text: money(e.amount, e.currency) }),
      h('td', { class: 'acts' }, btn(L.edit, () => openForm(e), 'linkbtn'), ' ', delButton('balance_entries', e.id, reload, note))));
    clear(body).append(printHead(L.printTitle, null),
      h('div', { class: 'ptitlebar' }, h('h2', { text: L.balance }), h('div', { class: 'pcertbar' },
        btn(L.print, () => win.print()),
        btn(L.csv, () => download('statements.csv', blocks.flatMap(([title, when, lines]) =>
          [[title, when, state.cur], ...lines.map(([label, value]) => [label, value == null ? '' : value]), []]))))),
      top, ...blocks.map(statement), h('p', { class: 'note', text: `${L.expCountNote} ${L.source}` }),
      h('section', { class: 'psec pnoprint' }, h('h2', { text: L.entries }), h('p', { class: 'lead', text: L.entriesLead }),
        h('div', { class: 'pcertbar' }, btn(`+ ${L.addEntry}`, () => openForm(null), 'btn red small'),
          btn(L.deleted, () => parts.signing.deletedList(body, 'entry', { nameOf: () => '', back: reload, reload, heads: [L.name, ''] }))),
        slot, note, table([L.date, L.name, L.amount, ''], rows, L.empty)));
  }

  // ---- the sub-tabs -----------------------------------------------------------
  const SUBS = ['overview', 'invoices', 'quotes', 'contracts', 'expenses', 'balance', 'owes'];
  async function show(body, key) {
    if (key === 'invoices') return parts.invoices(body);
    if (key === 'quotes') return parts.documents(body, 'quote');
    if (key === 'contracts') return parts.documents(body, 'contract');
    if (key === 'owes') return parts.owes(body);
    clear(body).append(ctx.loadingEl());
    let data;
    try { data = await load(); } catch (e) { return clear(body).append(h('p', { class: 'pmsg err', text: L.failed })); }
    if (key === 'expenses') return expensesView(body, data);
    if (key === 'balance') return balanceView(body, data);
    return overview(body, data);
  }

  // the Business tab; `open` picks a part of it, e.g. from a notification
  function tab(panel, open) {
    let current = open || store('pb') || 'overview';
    if (!SUBS.includes(current)) current = 'overview';
    const bar = h('div', { class: 'ptabs psubtabs pnoprint', role: 'tablist' });
    const holder = h('div');
    const draw = () => {
      keep('pb', current);
      clear(bar).append(...SUBS.map(k => h('button', { type: 'button', role: 'tab', 'aria-selected': k === current ? 'true' : 'false',
        text: L[k], onclick: () => { current = k; draw(); } })));
      // each part gets its own box, so a slow load cannot draw over the next one
      const body = h('div');
      clear(holder).append(body);
      show(body, current);
    };
    clear(panel).append(bar, holder);
    draw();
  }

  return { tab, label: L.tab, parts: SUBS };
}
