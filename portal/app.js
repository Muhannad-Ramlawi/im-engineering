// IM Engineering client and team portal.
// All access rules live in the database (supabase/setup.sql). This page only shows
// what the database lets the signed-in person read, so hiding a button here is never
// the thing that keeps data safe.
import { STR } from './strings.js?v=113';
import { makeInvoices } from './invoices.js?v=113';
import { makeReceipts } from './receipts.js?v=113';
import { makeDocuments } from './documents.js?v=113';
import { makeBusiness, categoryName, methodLabel } from './business.js?v=113';
import { makeSigning } from './signing.js?v=113';
import { ONE_OFF } from './emailpick.js?v=113';

const BUCKET = 'portal';
const MAX_FILE = 50 * 1024 * 1024;
const CATS = ['report', 'baseline', 'update', 'invoice', 'contract', 'drawing', 'data', 'other'];
const STATUSES = ['planned', 'in_progress', 'submitted', 'approved', 'on_hold'];
const CURRENCIES = ['EGP', 'SAR', 'USD'];
const REQ = ['new', 'accepted', 'in_progress', 'done', 'declined'];

export function start({ createClient, cfg, root, lang = 'en', win = window }) {
  const doc = root.ownerDocument;
  // Keep the tab bars in view and the chosen tab easy to see (sticky bars sit just under the site header)
  // what pulling down at the top of the app reloads: the page being looked at
  let refreshView = null;
  // in the installed app (and on touch phones), pull down at the top to refresh, like Facebook
  (function pullToRefresh() {
    const isApp = () => doc.documentElement.classList.contains('inapp');
    if (!('ontouchstart' in win)) return;
    const ind = doc.createElement('div');
    ind.className = 'pptr';
    ind.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5"/></svg>';
    doc.body.append(ind);
    const MAX = 110, GO = 72;
    let y0 = null, pull = 0, busy = false;
    const scrolledInside = el => { for (let n = el; n && n !== doc.body; n = n.parentElement) if (n.scrollTop > 0) return true; return false; };
    const set = (d, anim) => {
      ind.style.transition = anim ? 'transform .25s ease, opacity .25s ease' : 'none';
      ind.style.transform = `translate(-50%, ${Math.min(d, MAX) - 48}px) rotate(${d * 3}deg)`;
      ind.style.opacity = String(Math.min(1, d / GO));
      ind.classList.toggle('ready', d >= GO);
    };
    win.addEventListener('touchstart', e => {
      if (busy || !refreshView || !isApp() || win.scrollY > 0 || doc.documentElement.classList.contains('pmsheet-open') || scrolledInside(e.target)) { y0 = null; return; }
      y0 = e.touches[0].clientY; pull = 0;
    }, { passive: true });
    win.addEventListener('touchmove', e => {
      if (y0 == null) return;
      const d = e.touches[0].clientY - y0;
      if (d <= 0 || win.scrollY > 0) { if (pull) set(0, true); pull = 0; return; }
      pull = d * 0.5; // a little resistance, like the phone apps
      set(pull, false);
    }, { passive: true });
    win.addEventListener('touchend', async () => {
      if (y0 == null) return;
      y0 = null;
      if (pull < GO || !refreshView) { set(0, true); pull = 0; return; }
      busy = true; ind.classList.add('spin'); set(GO, true);
      if (navigator.vibrate) try { navigator.vibrate(10); } catch (e) { /* ignore */ }
      const started = Date.now();
      try { await refreshView(); } catch (e) { /* the page shows its own error */ }
      await new Promise(r => win.setTimeout(r, Math.max(0, 600 - (Date.now() - started))));
      ind.classList.remove('spin'); set(0, true); pull = 0; busy = false;
    });
  })();

  // phones: while typing in a chat, hide the bottom bar and fit the chat above the keyboard
  (function chatKeyboard() {
    const vv = win.visualViewport;
    // iPhone keeps the page full height and slides it up under the keyboard, so pin the chat to the visible area itself
    const setH = () => {
      if (!vv) return;
      const st = doc.documentElement.style;
      st.setProperty('--pvvh', `${Math.round(vv.height)}px`);
      st.setProperty('--pvvtop', `${Math.round(vv.offsetTop)}px`);
      if (doc.documentElement.classList.contains('pkbd')) { const box = root.querySelector('.pchatpage .pchat'); if (box) box.scrollTop = box.scrollHeight; }
    };
    if (vv) { vv.addEventListener('resize', setH); vv.addEventListener('scroll', setH); setH(); }
    const typing = on => {
      doc.documentElement.classList.toggle('pkbd', on);
      setH();
      if (on) [100, 300, 600].forEach(ms => win.setTimeout(setH, ms));
    };
    root.addEventListener('focusin', e => { if (e.target.closest && e.target.closest('.pchatform')) typing(true); });
    root.addEventListener('focusout', e => { if (e.target.closest && e.target.closest('.pchatform')) win.setTimeout(() => { if (!root.querySelector('.pchatform :focus')) typing(false); }, 150); });
  })();

  // chat boxes: grow with the text; Enter (the keyboard's Send key on phones) sends, Shift+Enter starts a new line
  (function chatBoxes() {
    const grow = t => { t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight + 2, 160)}px`; };
    root.addEventListener('input', e => { const t = e.target; if (t.tagName === 'TEXTAREA' && t.closest('.pchatform')) grow(t); });
    root.addEventListener('focusin', e => { const t = e.target; if (t.tagName === 'TEXTAREA' && t.closest('.pchatform')) t.setAttribute('enterkeyhint', 'send'); });
    root.addEventListener('keydown', e => {
      const t = e.target;
      if (t.tagName !== 'TEXTAREA' || !t.closest('.pchatform') || e.key !== 'Enter' || e.shiftKey || e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      if (!t.value.trim()) return;
      t.closest('form').requestSubmit();
    });
  })();

  (function keepTabsInView() {
    const header = doc.querySelector('body > header');
    const setTop = () => {
      const hh = header ? header.getBoundingClientRect().height : 0;
      const main = root.querySelector('.ptabs:not(.psubtabs)');
      root.style.setProperty('--ptop', `${Math.round(hh)}px`);
      root.style.setProperty('--ptabh', `${main ? Math.round(main.getBoundingClientRect().height) : 0}px`);
      const pb = root.querySelector('.pbar');
      root.style.setProperty('--pbarh', `${pb ? Math.round(pb.getBoundingClientRect().height) : 0}px`);
      // where the company tab row sticks: right under the top bar, wherever the bar itself sticks
      const barTop = pb ? (parseFloat(win.getComputedStyle(pb).top) || 0) : 0;
      root.style.setProperty('--psubtop', `${Math.round(barTop + (pb ? pb.getBoundingClientRect().height : 0))}px`);
    };
    let queued = false;
    // an eye button on every password box, to show or hide what is typed
    const EYE = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
    const EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" d="M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17.4 17.4 0 0 0 2 12s3.6 7 10 7a9.9 9.9 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
    const addEyes = () => {
      for (const inp of root.querySelectorAll('input[type=password]:not([data-pw])')) {
        inp.dataset.pw = '1';
        const wrap = doc.createElement('span'); wrap.className = 'ppw';
        const btn = doc.createElement('button');
        btn.type = 'button'; btn.className = 'ppweye'; btn.innerHTML = EYE;
        btn.setAttribute('aria-label', T.showPass); btn.setAttribute('aria-pressed', 'false');
        btn.addEventListener('click', () => {
          const show = inp.type === 'password';
          inp.type = show ? 'text' : 'password';
          btn.innerHTML = show ? EYE_OFF : EYE;
          btn.setAttribute('aria-label', show ? T.hidePass : T.showPass); btn.setAttribute('aria-pressed', String(show));
          inp.focus();
        });
        // hide it again when the form is sent, so the browser saves it as a password
        if (inp.form) inp.form.addEventListener('submit', () => { if (inp.type === 'text') btn.click(); }, true);
        inp.replaceWith(wrap); wrap.append(inp, btn);
      }
    };
    const centre = () => {
      queued = false; setTop(); addEyes();
      for (const bar of root.querySelectorAll('.ptabs')) {
        const on = bar.querySelector('[aria-selected=true]');
        if (!on || bar.dataset.on === on.textContent) continue;
        bar.dataset.on = on.textContent;
        const b = bar.getBoundingClientRect(); const r = on.getBoundingClientRect();
        if (r.left < b.left || r.right > b.right) bar.scrollLeft += (r.left + r.width / 2) - (b.left + b.width / 2);
      }
    };
    const queue = () => { if (!queued) { queued = true; win.requestAnimationFrame(centre); } };
    if (win.MutationObserver) new win.MutationObserver(queue).observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-selected'] });
    win.addEventListener('resize', queue);
    queue();
  })();
  const T = STR[lang] || STR.en;
  const AR = lang === 'ar';
  const today = () => new Date().toISOString().slice(0, 10);

  // --- small helpers -------------------------------------------------------
  const h = (tag, props, ...kids) => {
    const el = doc.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof win.Node ? c : String(c));
    return el;
  };
  // clear(el).append(...) empties el, then adds the parts, skipping empty ones (never prints "null")
  const clear = el => {
    while (el.firstChild) el.removeChild(el.firstChild);
    return { append: (...kids) => { for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c); } };
  };
  const fmtNum = n => new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Number(n) || 0);
  const curLabel = c => (AR && c === 'EGP' ? 'ج.م' : AR && c === 'SAR' ? 'ر.س' : c);
  const money = (n, c = 'EGP') => `${fmtNum(n)} ${curLabel(c)}`;
  const fmtDate = d => {
    if (!d) return '-';
    const dt = new Date(String(d).length === 10 ? d + 'T00:00:00' : d);
    return isNaN(dt) ? '-' : dt.toLocaleDateString(AR ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  };
  const fmtSize = b => (!b ? '-' : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
  // sums per currency, shown as "20,000 EGP + 5,000 SAR"
  const sums = (rows, val, cur = r => r.currency || 'EGP') => {
    const m = new Map();
    rows.forEach(r => m.set(cur(r), (m.get(cur(r)) || 0) + (Number(val(r)) || 0)));
    return m;
  };
  const showSums = m => (m.size ? [...m].map(([c, v]) => money(v, c)).join(' + ') : money(0));
  const msg = (el, text, ok) => { el.textContent = text || ''; el.className = 'pmsg' + (ok ? ' ok' : text ? ' err' : ''); };
  const field = (label, input, hint) => h('label', null, label, input, hint ? h('span', { class: 'hint' }, hint) : null);
  const select = (name, options, value) => h('select', { name },
    options.map(([v, t]) => { const o = h('option', { value: v, text: t }); if (v === value) o.selected = true; return o; }));
  // Each cell gets its column name as data-label, so phones can show rows as cards.
  const table = (heads, rows, empty) => {
    if (!rows.length) return h('p', { class: 'pempty', text: empty });
    const body = h('tbody', null, rows);
    for (const tr of body.children) {
      if (tr.classList.contains('pcomrow')) continue;
      [...tr.children].forEach((td, i) => {
        if (!heads[i]) return;
        td.setAttribute('data-label', heads[i]);
        if (td.childNodes.length > 1) td.append(h('div', { class: 'pcell' }, [...td.childNodes]));
      });
    }
    return h('div', { class: 'tablewrap' }, h('table', { class: 'ptable' },
      h('thead', null, h('tr', null, heads.map(x => h('th', { text: x })))), body));
  };
  const section = (title, ...kids) => h('section', { class: 'psec' }, h('h2', { text: title }), kids);
  // a form tucked behind one button, so the page stays short
  const opener = (label, form) => h('details', { class: 'pnew pnoprint' },
    h('summary', { class: 'btn red' }, h('span', { class: 'pnewopen', text: label }), h('span', { class: 'pnewclose', text: `\u2715 ${T.cancel}` })), form);
  const pill = (kind, text) => h('span', { class: `pill ${kind}`, text });
  const pct = n => Math.min(100, Math.max(0, Math.round(Number(n) || 0)));
  const barLine = (n, big) => h('div', { class: 'pbarline' + (big ? ' big' : ''), role: 'progressbar',
    'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct(n)) }, h('i', { style: `width:${pct(n)}%` }));
  // turn a Supabase password error into words people understand
  const passErr = err => {
    const c = String((err && (err.code || err.error_code)) || '');
    const m = String((err && err.message) || '').toLowerCase();
    if (c === 'same_password' || m.includes('different from the old')) return T.passSame;
    if (c === 'weak_password' || m.includes('weak') || m.includes('should contain') || m.includes('at least')) return T.passWeak;
    if ((err && err.name === 'AuthSessionMissingError') || m.includes('session')) return T.linkBad;
    return T.passFail;
  };
  // the admin or a moderator
  const isManager = me => !!me && (me.role === 'admin' || me.role === 'moderator');
  const firstName = me => {
    const n = String(me.full_name || '').trim().split(/\s+/)[0];
    if (n) return n;
    const e = String(me.email || '').split('@')[0].split(/[._-]/)[0];
    return e.charAt(0).toUpperCase() + e.slice(1);
  };
  const greeting = me => h('h2', { class: 'phi', text: `${T.hi} ${firstName(me)}` });
  // small line icons for the side menu, one per tab
  const ICON_PATHS = {
    dash: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
    clients: 'M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M8 7h4M8 11h4M8 15h4M2 21h20',
    mypay: 'M3 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12v3M17 13.5h.01',
    teamchat: 'M17 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM21 20v-1a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
    search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
    internal: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    business: 'M3 8h18v12H3zM9 8V5h6v3M3 13h18M10 13v2h4v-2',
    money: 'M3 7h18v12H3zM3 11h18M7 15h3',
    invoices: 'M6 2h9l5 5v15H6zM14 2v6h6M9 13h8M9 17h8M9 9h2',
    quotes: 'M6 2h9l5 5v15H6zM14 2v6h6M9 12h8M9 16h5',
    contracts: 'M6 2h9l5 5v15H6zM14 2v6h6M9 17c2-4 3 1 5-1s2-1 3 0M9 11h7',
    enquiries: 'M4 4h16v12H5.2L4 17.2zM8 9h8M8 12h5',
    accounts: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
    storage: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
    activity: 'M22 12h-4l-3 9L9 3l-3 9H2',
    notes: 'M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
    support: 'M12 22a10 10 0 1 0-8.7-5l-1.3 5 5.1-1.3A10 10 0 0 0 12 22zM9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4M12 17.5h.01',
    settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
    work: 'M3 12l3 3 6-6M3 19h18M14 9h7M14 14h7',
    updates: 'M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    submittals: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M9 15l2 2 4-4',
    rfis: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01',
    variations: 'M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4',
    snags: 'M12 3l10 18H2zM12 10v4M12 17.5h.01',
    data: 'M12 3v12M7 10l5 5 5-5M4 21h16',
    contract: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5',
    files: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6',
    jobs: 'M12 5v14M5 12h14',
    pay: 'M2 7h20v12H2zM2 11h20M6 15h4',
    chat: 'M21 12a8 8 0 0 1-11.8 7L3 21l2-6.2A8 8 0 1 1 21 12z'
  };
  function tabIcon(k) {
    const i = doc.createElement('span');
    i.className = 'ptabicon';
    i.setAttribute('aria-hidden', 'true');
    i.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="${ICON_PATHS[k] || ICON_PATHS.files}"/></svg>`;
    return i;
  }
  // the menu, grouped so each role finds things by what they want to do ('' has no heading, '-' only a gap)
  const CLIENT_MENU = [['', ['dash', 'notes', 'search']], ['grpProject', ['work', 'updates', 'snags']], ['grpReview', ['submittals', 'variations', 'rfis', 'data']],
    ['grpMoney', ['invoices', 'pay', 'mypay']], ['grpDocs', ['contract', 'files']], ['grpContact', ['chat', 'teamchat', 'jobs', 'support']], ['-', ['settings']]];
  const TEAM_MENU = [['', ['dash', 'notes', 'search']], ['grpWork', ['clients', 'teamchat', 'internal', 'enquiries']],
    ['grpMoney', ['business', 'money', 'invoices', 'mypay']], ['grpManage', ['accounts', 'storage', 'activity']], ['-', ['settings']]];
  const menuGroups = (tabs, plan) => {
    const known = plan.flatMap(g => g[1]);
    const groups = plan.map(([g, keys]) => [g, keys.map(k => tabs.find(t => t[0] === k)).filter(Boolean)]);
    groups.push(['-', tabs.filter(t => !known.includes(t[0]))]);
    return groups.filter(([, list]) => list.length);
  };
  const groupHead = g => (g === '' ? null : h('div', { class: g === '-' ? 'pgroupgap' : 'pgrouphead', role: 'presentation', text: g === '-' ? '' : T[g] }));
  const drawMenu = (tabBar, tabs, plan, button) => clear(tabBar).append(...menuGroups(tabs, plan).flatMap(([g, list]) => [groupHead(g), ...list.map(button)]));
  // phones: a bar fixed at the bottom with the main tabs and More; More opens every other tab
  const MORE_ICON = 'M4 6h16M4 12h16M4 18h16';
  function drawMobileNav(holder, tabs, current, labelOf, pick, primary, plan) {
    const main = primary.filter(k => tabs.some(t => t[0] === k)).slice(0, 4);
    // Search and Notifications are always in the top bar, so More leaves them out
    const rest = tabs.filter(t => !main.includes(t[0]) && t[0] !== 'search' && t[0] !== 'notes');
    const restOn = rest.some(t => t[0] === current);
    const dot = label => /\(\d+\)$/.test(label);
    const short = label => label.replace(/\s*\(\d+\)$/, '');
    const sheet = h('div', { class: 'pmsheet', hidden: true, role: 'dialog', 'aria-label': T.navMore });
    const close = () => { sheet.hidden = true; doc.documentElement.classList.remove('pmsheet-open'); };
    const open = () => { sheet.hidden = false; doc.documentElement.classList.add('pmsheet-open'); };
    const go = k => { close(); toTop(); smooth(() => pick(k)); };
    clear(sheet).append(h('div', { class: 'pmsheetbg', onclick: close }),
      h('div', { class: 'pmsheetbox' },
        h('div', { class: 'pmsheethead' }, h('b', { text: T.navMore }), h('button', { class: 'linkbtn', type: 'button', text: T.cancel, onclick: close })),
        menuGroups(rest, plan).map(([g, list]) => [groupHead(g), h('div', { class: 'pmsheetgrid' }, list.map(([k, t]) => {
          const label = labelOf(k, t);
          return h('button', { type: 'button', class: 'pmtile' + (k === current ? ' on' : ''), onclick: () => go(k) },
            tabIcon(k), h('span', { text: short(label) }), dot(label) ? h('i', { class: 'pmdot', text: label.match(/\((\d+)\)$/)[1] }) : null);
        }))]),
        h('button', { class: 'btn line pmsignout', type: 'button', text: T.signOut, onclick: () => { close(); signOut(); } })));
    const bar = h('nav', { class: 'pmnav pnoprint', 'aria-label': T.navMain },
      ...main.map(k => {
        const t = tabs.find(x => x[0] === k)[1]; const label = labelOf(k, t);
        return h('button', { type: 'button', class: k === current ? 'on' : '', 'aria-current': k === current ? 'page' : null, onclick: () => go(k) },
          tabIcon(k), h('span', { text: short(label) }), dot(label) ? h('i', { class: 'pmdot', text: label.match(/\((\d+)\)$/)[1] }) : null);
      }),
      h('button', { type: 'button', class: restOn ? 'on' : '', onclick: open },
        (() => { const i = tabIcon('x'); i.querySelector('path').setAttribute('d', MORE_ICON); return i; })(),
        h('span', { text: T.navMore }), rest.some(([k, t]) => dot(labelOf(k, t))) ? h('i', { class: 'pmdot', text: '' }) : null));
    clear(holder).append(bar, sheet);
  }
  // a grey outline of the page that shimmers while it loads, in place of "Loading..."
  function loadingEl() {
    const bar = w => h('i', { style: `width:${w}%` });
    return h('div', { class: 'pskel', role: 'status', 'aria-label': T.loading },
      h('div', { class: 'pskelcard' }, bar(40), bar(90), bar(75)),
      h('div', { class: 'pskelcard' }, bar(55), bar(85), bar(65)),
      h('div', { class: 'pskelcard' }, bar(35), bar(80)));
  }
  // switching pages cross-fades the old page into the new one where the browser can, like the phone apps
  const smooth = fn => {
    // a cross-fade is only a fade, so it stays on even when the phone asks for less motion
    if (doc.startViewTransition) {
      try {
        const vt = doc.startViewTransition(() => { fn(); });
        // a fade that gets cut short (the window resized, say) is no error
        [vt.ready, vt.finished, vt.updateCallbackDone].forEach(pr => pr && pr.catch(() => {}));
        return;
      } catch (e) { /* fall through */ }
    }
    fn();
  };
  const toTop = () => { if (win.scrollY > 120) win.scrollTo({ top: 0, behavior: 'smooth' }); };
  const tabBtn = (k, label, on, go) => h('button', { type: 'button', role: 'tab', 'aria-selected': on ? 'true' : 'false', onclick: () => { toTop(); smooth(go); } },
    tabIcon(k), h('span', { class: 'ptablabel', text: label }));
  // the IM Engineering logo already in the page header, for printouts
  const siteLogo = () => { const i = doc.querySelector('header .brand img'); return i ? i.getAttribute('src') : null; };

  const invoiceState = (inv, paid) => {
    if (inv.cancelled) return 'cancelled';
    const bal = Number(inv.amount) - paid;
    if (bal <= 0.004) return 'paid';
    if (inv.due_date && inv.due_date < today()) return 'overdue';
    return paid > 0 ? 'part' : 'due';
  };

  // --- install as an app ----------------------------------------------------
  // A strip above the portal offers the app: a button where the browser can install it,
  // and the Share steps on iPhone and iPad. It stays hidden inside the app and after "Not now".
  function installStrip() {
    const nav = win.navigator || {};
    const inApp = (win.matchMedia && win.matchMedia('(display-mode: standalone)').matches) || nav.standalone === true;
    let hidden = false;
    try { hidden = win.localStorage.getItem('im-install-hide') === '1'; } catch (e) { /* ignore */ }
    if (inApp || hidden || !root.parentNode || doc.querySelector('.pinstall')) return;
    const ios = /iphone|ipad|ipod/i.test(nav.userAgent || '') || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
    const text = h('span', { text: T.appLead });
    const action = h('span', { class: 'pinstall-act' });
    const box = h('div', { class: 'pinstall pnoprint', hidden: true }, h('div', { class: 'wrap' },
      h('img', { src: (siteLogo() || '').replace(/assets\/logo-light\.png.*$/, 'portal/icons/icon-192.png'), alt: '', width: '40', height: '40' }),
      text, action,
      h('button', { class: 'linkbtn', type: 'button', text: T.notNow, onclick: () => {
        box.hidden = true;
        try { win.localStorage.setItem('im-install-hide', '1'); } catch (e) { /* ignore */ }
      } })));
    const offer = () => {
      if (!win.__imInstall) return;
      clear(action).append(h('button', { class: 'btn red small', type: 'button', text: T.installApp, onclick: async () => {
        const ev = win.__imInstall; win.__imInstall = null;
        ev.prompt();
        try { await ev.userChoice; } catch (e) { /* ignore */ }
        box.hidden = true;
      } }));
      box.hidden = false;
    };
    if (ios) { action.append(h('small', { text: T.appIos })); box.hidden = false; }
    else { offer(); win.addEventListener('im-install-ready', offer); }
    win.addEventListener('appinstalled', () => { box.hidden = true; });
    const at = doc.querySelector('main .pagehead') || root;
    at.parentNode.insertBefore(box, at);
  }

  // --- not set up yet ------------------------------------------------------
  if (!cfg || !cfg.url || !cfg.key) {
    clear(root).append(h('section', { class: 'band' }, h('div', { class: 'wrap' }, h('p', { class: 'lead', text: T.notReady }))));
    return null;
  }

  installStrip();

  // read what a sign-in, invite or reset link put in the address before the library clears it
  const hash = new URLSearchParams((win.location.hash || '').replace(/^#/, ''));
  let linkType = hash.get('type');
  let linkError = hash.get('error_description') || hash.get('error');
  // which sign-in card was picked (team or partner); a wrong pick signs straight back out
  let doorPick = null, doorError = null, deletedNote = false;
  let mode = linkType === 'invite' || linkType === 'recovery' ? 'setpass' : null;

  const sb = createClient(cfg.url, cfg.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' }
  });

  // --- unsaved typing ----------------------------------------------------------
  // A phone or browser can reload the page while it is in the background. Whatever was typed
  // into a form and not yet saved is kept on this device and put back when the form shows again.
  // It is cleared when the form is sent, after a day, and when the person signs out.
  const DRAFT_KEY = 'im-portal-drafts';
  const DRAFT_DAY = 24 * 3600 * 1000;
  const draftSkip = el => !el.name || el.disabled || (el.dataset && el.dataset.pw) || ['password', 'file', 'hidden', 'submit', 'button'].includes(el.type);
  const readDrafts = () => {
    try {
      const all = JSON.parse(win.localStorage.getItem(DRAFT_KEY) || '{}');
      const now = Date.now();
      for (const k of Object.keys(all)) if (!all[k] || now - all[k].t > DRAFT_DAY) delete all[k];
      return all;
    } catch (e) { return {}; }
  };
  const writeDrafts = all => {
    try {
      if (Object.keys(all).length) win.localStorage.setItem(DRAFT_KEY, JSON.stringify(all));
      else win.localStorage.removeItem(DRAFT_KEY);
    } catch (e) { /* ignore */ }
  };
  const draftForm = el => {
    const f = el && el.closest ? el.closest('form') : null;
    return f && root.contains(f) && curSession && !f.classList.contains('pinline') && !f.closest('.pnodraft') ? f : null;
  };
  const draftKey = f => {
    const tabs = [...root.querySelectorAll('.ptabs button[aria-selected=true]')].map(b => b.textContent.replace(/\s*\(\d+\)$/, ''));
    const picks = [...root.querySelectorAll('.ppick select')].map(x => x.value);
    const names = [...f.elements].filter(e => !draftSkip(e)).map(e => e.name);
    const sig = names.join(',');
    const same = [...root.querySelectorAll('form')].filter(x => !x.classList.contains('pinline')
      && [...x.elements].filter(e => !draftSkip(e)).map(e => e.name).join(',') === sig);
    const who = (curSession && curSession.user && curSession.user.id) || '';
    return [who, lang, tabs.join('/'), picks.join('/'), sig, same.indexOf(f)].join('|');
  };
  const saveDraft = f => {
    const vals = {};
    let any = false;
    for (const e of f.elements) {
      if (draftSkip(e)) continue;
      if (e.type === 'checkbox' || e.type === 'radio') { if (e.checked !== e.defaultChecked) { vals[e.name + (e.type === 'radio' ? '=' + e.value : '')] = e.checked; any = true; } }
      else if (e.value !== (e.tagName === 'SELECT' ? (e.dataset.d0 ?? e.value) : e.defaultValue)) { vals[e.name] = e.value; any = true; }
    }
    const all = readDrafts();
    const k = draftKey(f);
    if (any) all[k] = { t: Date.now(), v: vals }; else delete all[k];
    writeDrafts(all);
  };
  const restoreDrafts = () => {
    if (!curSession) return;
    let all = null;
    for (const f of root.querySelectorAll('form')) {
      if (f.dataset.drafted || f.classList.contains('pinline') || f.closest('.pnodraft')) continue;
      f.dataset.drafted = '1';
      for (const e of f.elements) if (e.tagName === 'SELECT' && e.dataset.d0 == null) e.dataset.d0 = e.value;
      if (!all) all = readDrafts();
      const d = all[draftKey(f)];
      if (!d) continue;
      let opened = false;
      for (const e of f.elements) {
        if (draftSkip(e)) continue;
        const rk = e.type === 'radio' ? e.name + '=' + e.value : e.name;
        if (!(rk in d.v)) continue;
        if (e.type === 'checkbox' || e.type === 'radio') e.checked = !!d.v[rk];
        else e.value = d.v[rk];
        e.dispatchEvent(new win.Event('change', { bubbles: true }));
        opened = true;
      }
      // a form tucked inside a closed "Add ..." panel opens so the kept typing is seen
      const det = opened && f.closest('details');
      if (det) det.open = true;
    }
  };
  root.addEventListener('input', e => { const f = draftForm(e.target); if (f) saveDraft(f); });
  root.addEventListener('change', e => { if (!e.isTrusted) return; const f = draftForm(e.target); if (f) saveDraft(f); });
  root.addEventListener('submit', e => {
    const f = draftForm(e.target);
    if (!f) return;
    const all = readDrafts(); delete all[draftKey(f)]; writeDrafts(all);
  }, true);
  if (win.MutationObserver) {
    let queued = false;
    new win.MutationObserver(() => {
      if (queued) return;
      queued = true;
      win.setTimeout(() => { queued = false; restoreDrafts(); }, 0);
    }).observe(root, { childList: true, subtree: true });
  }

  let routeId = 0;
  let curSession = null;
  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') mode = 'setpass';
    // Coming back to the tab makes the library report SIGNED_IN again for the same person.
    // Redrawing then would wipe anything typed but not saved, so only keep the fresh session.
    if (event === 'SIGNED_IN' && session && curSession && session.user && curSession.user
      && session.user.id === curSession.user.id && mode !== 'setpass') { curSession = session; return; }
    if (event === 'TOKEN_REFRESHED' && session) { curSession = session; return; }
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'PASSWORD_RECOVERY') {
      // let the library finish before calling it again
      win.setTimeout(() => route(session), 0);
    }
  });
  sb.auth.getSession().then(({ data }) => route(data && data.session));

  async function route(session) {
    curSession = session || null;
    const id = ++routeId;
    if (!session) { bellGo = null; bellCount = null; setBell(0); return viewSignIn(); }
    if (mode === 'setpass') return viewSetPass();
    clear(root).append(h('section', { class: 'band' }, h('div', { class: 'wrap' }, loadingEl())));
    const { data, error } = await sb.rpc('portal_me');
    if (id !== routeId) return;
    if (error) return viewError();
    const me = Array.isArray(data) ? data[0] : data;
    if (!me || !me.role) { doorPick = null; return viewNoAccess(session); }
    if (doorPick) {
      const d = doorPick; doorPick = null;
      const isClient = me.role === 'client';
      if (d === 'team' ? isClient : !isClient) {
        doorError = d === 'team' ? T.doorNotTeam : T.doorNotPartner;
        try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { /* ignore */ }
        return route(null);
      }
    }
    if (askPhone(me)) return viewPhone(me);
    if (me.must_change_pw) return viewMustChange(me);
    MY_PROJECTS = new Set(me.project_ids || []);
    if (me.role === 'client') return viewClient(me);
    return viewStaff(me);
  }

  // Fingerprint or face sign-in (passkeys). Shown only where the browser supports it.
  const canPasskey = () => !!(win.PublicKeyCredential && sb.auth.registerPasskey && sb.auth.signInWithPasskey);
  // This device is remembered once Biometric Sign-in is on here, so the setup button stops showing.
  const PK_KEY = 'im-pk-device';
  const pkDeviceOn = () => { try { return win.localStorage.getItem(PK_KEY) === '1'; } catch (e) { return false; } };
  const pkRemember = () => { try { win.localStorage.setItem(PK_KEY, '1'); } catch (e) { /* ignore */ } };
  const signedInWithPasskey = () => {
    try {
      const tok = curSession && curSession.access_token;
      if (!tok) return false;
      const claims = JSON.parse(atob(tok.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return (claims.amr || []).some(a => /passkey|webauthn/i.test(typeof a === 'string' ? a : (a && a.method) || ''));
    } catch (e) { return false; }
  };
  const pkAlreadyThere = err => {
    const code = String((err && (err.code || err.error_code)) || '');
    const text = `${(err && err.name) || ''} ${(err && err.message) || ''}`;
    return code === 'webauthn_credential_exists' || /InvalidStateError|already (been )?registered|already exists|excludeCredentials/i.test(text);
  };
  const initials = me => {
    const n = String(me.full_name || '').trim();
    const parts = n ? n.split(/\s+/) : [String(me.email || '?').split('@')[0]];
    return (parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : parts[0].slice(0, 2)).toUpperCase();
  };
  const bar = me => {
    const note = h('p', { class: 'pmsg ppknote' });
    if (signedInWithPasskey()) pkRemember();
    const pk = canPasskey() && !pkDeviceOn() ? h('button', { class: 'btn line small pkbtn', type: 'button', text: T.pkSetup, onclick: async e => {
      const b = e.currentTarget; b.disabled = true; msg(note, T.pkWaiting, true);
      let error;
      try { ({ error } = await sb.auth.registerPasskey()); } catch (err) { error = err; }
      b.disabled = false;
      if (!error) { pkRemember(); b.remove(); return msg(note, T.pkOn, true); }
      if (pkAlreadyThere(error)) { pkRemember(); b.remove(); return msg(note, T.pkExists, true); }
      if (/NotAllowedError|AbortError/.test(`${error.name || ''} ${error.message || ''}`)) return msg(note, '');
      msg(note, T.pkSetupFail);
    } }) : null;
    return h('div', { class: 'pbar' },
      h('span', { class: 'pwho' }, h('span', { class: 'pavatar', 'aria-hidden': 'true', text: initials(me) }),
        h('span', null, h('b', { class: 'pbarname', text: me.full_name || firstName(me) }),
          h('b', { class: 'pbarorg', text: me.role === 'client' ? ((AR && me.client_name_ar) || me.client_name || '') : 'IM Engineering' }),
          h('small', null, h('span', { dir: 'ltr', text: me.email }), ` · ${T.roles[me.role] || ''}`))),
      h('span', { class: 'pbarbtns' }, searchButton(), bellButton(), pk, inAppNow() ? langLink() : null,
        h('button', { class: 'btn line small', type: 'button', onclick: signOut, text: T.signOut })),
      note);
  };

  // --- phone check ---------------------------------------------------------
  // Everyone adds a phone number and confirms it by WhatsApp, unless they are the admin or
  // the admin marked them "No phone check". New logins must do it before using the portal.
  // Logins made before the check started are asked too, and can do it later.
  // ('phone_verified' only comes back once the database has the phone columns.)
  const needsPhone = me => !!me && ('phone_verified' in me) && !me.phone_verified && !me.phone_skip;
  const PHONE_REQUIRED_FROM = Date.parse('2026-12-24T17:20:00Z');
  const mayLater = () => {
    const made = Date.parse((curSession && curSession.user && curSession.user.created_at) || '');
    return made < PHONE_REQUIRED_FROM;
  };
  // "Do this later" holds until the portal is opened again
  const laterKey = me => `im-phone-later:${me.email || ''}`;
  const PHONE_LATER = new Set();
  const putOff = me => { if (PHONE_LATER.has(me.email)) return true; try { return win.sessionStorage.getItem(laterKey(me)) === '1'; } catch (e) { return false; } };
  const askPhone = me => needsPhone(me) && !(mayLater() && putOff(me));
  // a strong password: 8 or more characters, small and capital letters, and a number or a symbol
  const strongPw = p => typeof p === 'string' && p.length >= 8 && p.length <= 72 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /[^A-Za-z]/.test(p);
  const phoneErr = error => (/bad phone/i.test((error && error.message) || '') ? T.phBad : T.failed);
  const meAgain = async () => { const { data, error } = await sb.rpc('portal_me'); return error ? null : (Array.isArray(data) ? data[0] : data); };
  // a phone box with the country code picked from a list; .value gives the full number like +201001234567
  const COUNTRIES = [['EG', '+20', 'Egypt', 'مصر'], ['SA', '+966', 'Saudi Arabia', 'السعودية'], ['AE', '+971', 'United Arab Emirates', 'الإمارات'],
    ['KW', '+965', 'Kuwait', 'الكويت'], ['QA', '+974', 'Qatar', 'قطر'], ['BH', '+973', 'Bahrain', 'البحرين'], ['OM', '+968', 'Oman', 'عُمان'],
    ['JO', '+962', 'Jordan', 'الأردن'], ['LB', '+961', 'Lebanon', 'لبنان'], ['PS', '+970', 'Palestine', 'فلسطين'], ['IQ', '+964', 'Iraq', 'العراق'],
    ['SY', '+963', 'Syria', 'سوريا'], ['YE', '+967', 'Yemen', 'اليمن'], ['SD', '+249', 'Sudan', 'السودان'], ['LY', '+218', 'Libya', 'ليبيا'],
    ['TN', '+216', 'Tunisia', 'تونس'], ['DZ', '+213', 'Algeria', 'الجزائر'], ['MA', '+212', 'Morocco', 'المغرب'], ['TR', '+90', 'Turkey', 'تركيا'],
    ['GB', '+44', 'United Kingdom', 'المملكة المتحدة'], ['US', '+1', 'United States / Canada', 'الولايات المتحدة / كندا'],
    ['DE', '+49', 'Germany', 'ألمانيا'], ['FR', '+33', 'France', 'فرنسا'], ['IT', '+39', 'Italy', 'إيطاليا'], ['ES', '+34', 'Spain', 'إسبانيا'],
    ['IN', '+91', 'India', 'الهند'], ['PK', '+92', 'Pakistan', 'باكستان'], ['CN', '+86', 'China', 'الصين']];
  const flagOf = iso => String.fromCodePoint(...[...iso].map(c => 0x1F1E6 + c.charCodeAt(0) - 65));
  const phoneInput = value => {
    const sel = h('select', { class: 'pccode', 'aria-label': T.phCountry },
      ...COUNTRIES.map(([iso, code, en, ar]) => h('option', { value: code, text: `${flagOf(iso)} ${AR ? ar : en} (${code})` })),
      h('option', { value: '', text: T.phOther }));
    const num = h('input', { type: 'tel', name: 'phone', inputmode: 'tel', autocomplete: 'tel-national', dir: 'ltr', maxlength: '20', placeholder: '100 123 4567' });
    const byLength = COUNTRIES.map(c => c[1]).sort((x, y) => y.length - x.length);
    const put = v => {
      v = String(v || '').replace(/[^0-9+]/g, '').replace(/^00/, '+');
      const code = v.startsWith('+') ? byLength.find(c => v.startsWith(c)) : null;
      if (v.startsWith('+') && !code) { sel.value = ''; num.value = v; }
      else { sel.value = code || '+20'; num.value = code ? v.slice(code.length) : v; }
      num.placeholder = sel.value ? '100 123 4567' : '+44 20 1234 5678';
    };
    put(value);
    sel.addEventListener('change', () => { num.placeholder = sel.value ? '100 123 4567' : '+44 20 1234 5678'; num.focus(); });
    const wrap = h('span', { class: 'pphonefield' }, sel, num);
    Object.defineProperty(wrap, 'value', {
      get() {
        // digits typed on an Arabic keyboard count the same as 0-9
        const typed = num.value.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) % 16)).trim();
        // a full number typed with its own + or 00 wins over the list
        if (!sel.value || /^(\+|00)/.test(typed)) return typed.replace(/[^0-9+]/g, '').replace(/^00/, '+');
        let n = typed.replace(/[^0-9]/g, '').replace(/^0+/, '');
        // the country code typed again without the + (20 100 ...) would never match the sender
        const cc = sel.value.slice(1);
        if (n.length >= 11 && n.startsWith(cc) && n.length - cc.length >= 8) n = n.slice(cc.length).replace(/^0+/, '');
        return n ? sel.value + n : '';
      },
      set(v) { put(v); } });
    wrap.focus = () => num.focus();
    return wrap;
  };

  function viewPhone(me) {
    const card = h('div', { class: 'pcard pphone' });
    const head = h('div', { class: 'pbar' },
      h('span', { class: 'pwho' }, h('span', { class: 'pavatar', 'aria-hidden': 'true', text: initials(me) }),
        h('span', null, h('b', { class: 'pbarname', text: me.full_name || firstName(me) }),
          h('small', null, h('span', { dir: 'ltr', text: me.email })))),
      h('span', { class: 'pbarbtns' }, h('button', { class: 'btn line small', type: 'button', onclick: signOut, text: T.signOut })));
    const later = mayLater() ? h('div', { class: 'pphonebtns' }, h('button', { class: 'btn line small', type: 'button', text: T.phLater,
      onclick: () => {
        try { win.sessionStorage.setItem(laterKey(me), '1'); } catch (e) { /* ignore */ }
        // if the browser can't remember the choice, open the portal without asking again
        if (!putOff(me)) PHONE_LATER.add(me.email);
        route(curSession);
      } })) : null;
    clear(root).append(h('section', { class: 'band' }, h('div', { class: 'wrap' }, head, card, later)));
    let step = !me.phone ? 'enter' : (me.phone_sent_at ? 'wait' : 'send');
    const refresh = async quiet => {
      const m = await meAgain();
      if (!card.isConnected) return;
      if (m && !needsPhone(m)) return route(curSession);
      if (m) me = m;
      if (!quiet) draw(T.phNotYet);
    };
    const onVis = () => { if (!card.isConnected) return doc.removeEventListener('visibilitychange', onVis); if (doc.visibilityState === 'visible' && step === 'wait') refresh(true); };
    doc.addEventListener('visibilitychange', onVis);
    const change = h('button', { class: 'linkbtn', type: 'button', text: T.phChange, onclick: () => { step = 'enter'; draw(); } });
    function draw(flash) {
      const note = h('p', { class: 'pmsg' });
      if (step === 'enter') {
        const inp = phoneInput(me.phone ? me.phone : '');
        const btn = h('button', { class: 'btn red', type: 'submit', text: T.phNext });
        const form = h('form', { class: 'pform pnodraft', novalidate: true, onsubmit: async e => {
          e.preventDefault(); msg(note, '');
          if (!/[0-9]{6,}/.test(inp.value.replace(/[^0-9]/g, ''))) return msg(note, T.phBad);
          btn.disabled = true;
          const { error } = await sb.rpc('portal_set_phone', { p_phone: inp.value });
          if (error) { btn.disabled = false; return msg(note, phoneErr(error)); }
          const m = await meAgain();
          if (m && !needsPhone(m)) return route(curSession);
          if (m) me = m;
          step = 'send'; draw();
        } }, h('label', null, T.phLabel, inp), btn, note);
        clear(card).append(h('h2', { text: T.phTitle }), h('p', { class: 'lead', text: mayLater() ? T.phLeadLater : T.phLead }), form);
        win.setTimeout(() => { try { inp.focus(); const v = inp.value; inp.setSelectionRange(v.length, v.length); } catch (e) { /* ignore */ } }, 50);
        return;
      }
      const phone = h('b', { dir: 'ltr', text: me.phone || '' });
      const lead = (txt) => { const [a, b] = txt.split('{p}'); return h('p', { class: 'lead' }, a, phone, b || ''); };
      const sent = async () => { await sb.rpc('portal_phone_sent'); me.phone_sent_at = new Date().toISOString(); step = 'wait'; draw(); };
      const codeBox = h('p', { class: 'pphonecode' }, h('small', { text: T.phCode }), h('b', { dir: 'ltr', text: me.phone_code || '' }));
      const waText = T.phWaText.replace('{c}', me.phone_code || '').replace('{e}', me.email || '');
      const waBtn = me.company_whatsapp
        ? h('a', { class: 'btn small pwa', href: `https://wa.me/${encodeURIComponent(me.company_whatsapp)}?text=${encodeURIComponent(waText)}`,
            target: '_blank', rel: 'noopener', text: T.phSendWa, onclick: () => { win.setTimeout(sent, 400); } })
        : null;
      if (step === 'send') {
        clear(card).append(h('h2', { text: T.phSendTitle }),
          me.company_whatsapp ? lead(T.phSendLead) : h('p', { class: 'lead', text: T.phNoWa }), codeBox,
          h('div', { class: 'pphonebtns' }, waBtn || h('button', { class: 'btn red', type: 'button', text: T.phNext, onclick: sent }), change), note);
        return;
      }
      clear(card).append(h('h2', { text: T.phWaitTitle }), lead(T.phWaitLead), codeBox,
        h('div', { class: 'pphonebtns' },
          h('button', { class: 'btn red small', type: 'button', text: T.phCheck, onclick: e => { e.currentTarget.disabled = true; refresh(false); } }),
          me.company_whatsapp ? h('button', { class: 'btn line small', type: 'button', text: T.phResend, onclick: () => { step = 'send'; draw(); } }) : null,
          change), note);
      if (flash) msg(note, flash);
    }
    draw();
    // the message is confirmed on its own, so look for it for five minutes while the screen waits
    let looks = 60;
    const poll = win.setInterval(() => {
      if (!card.isConnected || looks <= 0) return win.clearInterval(poll);
      if (step === 'wait' && doc.visibilityState === 'visible') { looks -= 1; refresh(true); }
    }, 5000);
  }

  // Settings: see and change your own number
  function phoneBlock(me) {
    if (!('phone_verified' in me)) return null;
    const note = h('p', { class: 'pmsg' });
    const status = me.phone_skip && !me.phone ? T.phStatusSkip : !me.phone ? T.phStatusNone : me.phone_verified ? T.phStatusOk : T.phStatusWait;
    const kind = me.phone_verified && me.phone ? 'paid' : (me.phone ? 'due' : 'on_hold');
    const inp = phoneInput(me.phone || '');
    const btn = h('button', { class: 'btn line small', type: 'submit', text: T.phSave });
    const form = h('form', { class: 'pform pnodraft pphoneform', novalidate: true, onsubmit: async e => {
      e.preventDefault(); msg(note, '');
      btn.disabled = true;
      const { error } = await sb.rpc('portal_set_phone', { p_phone: inp.value });
      btn.disabled = false;
      if (error) return msg(note, phoneErr(error));
      const m = await meAgain();
      if (m && needsPhone(m)) return viewPhone(m);
      if (m) Object.assign(me, m);
      msg(note, T.waSaved, true);
    } }, h('label', null, T.phLabel, inp), btn, note);
    return h('div', { class: 'psetblock' }, h('h3', { text: T.phSetTitle }),
      h('p', null, me.phone ? h('b', { dir: 'ltr', text: me.phone }) : null, me.phone ? ' ' : null, pill(kind, status)),
      needsPhone(me) && me.phone ? h('div', { class: 'pphonebtns' }, h('button', { class: 'btn small', type: 'button', text: T.phVerify, onclick: () => viewPhone(me) })) : null,
      me.role === 'admin' ? null : h('p', { class: 'note', text: T.phChangeHint }), form);
  }

  // Settings (admin): the company WhatsApp number people send their code to
  // Settings (admin): InstaPay details that clients see on unpaid invoices
  // automatic messages to clients: payment reminders and the Sunday summary (admin only)
  function autoBlock(me) {
    if (me.role !== 'admin') return null;
    const note = h('p', { class: 'pmsg' });
    const rem = h('input', { type: 'checkbox', name: 'pay_reminders', disabled: true });
    const wk = h('input', { type: 'checkbox', name: 'weekly_summary', disabled: true });
    const save = async () => {
      rem.disabled = wk.disabled = true; msg(note, '');
      const { error } = await sb.rpc('portal_set_auto', { p_reminders: rem.checked, p_weekly: wk.checked });
      rem.disabled = wk.disabled = false;
      msg(note, error ? T.setFail : T.saved, !error);
    };
    rem.addEventListener('change', save); wk.addEventListener('change', save);
    sb.from('portal_config').select('pay_reminders, weekly_summary').maybeSingle().then(c => {
      if (c && !c.error && c.data) {
        rem.checked = c.data.pay_reminders !== false; wk.checked = c.data.weekly_summary !== false;
        rem.disabled = wk.disabled = false;
      }
    }, () => {});
    return h('div', { class: 'psetblock' }, h('h3', { text: T.autoTitle }), h('p', { class: 'note', text: T.autoLead }),
      h('label', { class: 'pcheck' }, rem, T.autoRem), h('label', { class: 'pcheck' }, wk, T.autoWeek), note);
  }

  function receiptBlock(me) {
    if (me.role !== 'admin') return null;
    const note = h('p', { class: 'pmsg' });
    const box = h('input', { type: 'checkbox', name: 'payment_receipts', disabled: true });
    box.addEventListener('change', async () => {
      box.disabled = true; msg(note, '');
      const { error } = await sb.rpc('portal_set_receipts', { p_on: box.checked });
      box.disabled = false;
      if (error) { box.checked = !box.checked; return msg(note, T.setFail); }
      msg(note, T.saved, true);
    });
    sb.from('portal_config').select('payment_receipts').maybeSingle().then(c => {
      if (c && !c.error && c.data) { box.checked = c.data.payment_receipts !== false; box.disabled = false; }
    }, () => {});
    return h('div', { class: 'psetblock' }, h('h3', { text: T.rcTitle }), h('p', { class: 'note', text: T.rcLead }),
      h('label', { class: 'pcheck' }, box, T.rcBox), note);
  }

  function instapayBlock(me) {
    if (me.role !== 'admin') return null;
    const note = h('p', { class: 'pmsg' });
    const link = h('input', { type: 'url', name: 'instapay_link', dir: 'ltr', placeholder: 'https://ipn.eg/S/...', maxlength: '500' });
    const addr = h('input', { name: 'instapay_address', dir: 'ltr', placeholder: 'name@instapay', maxlength: '120' });
    const pick = h('input', { type: 'file', accept: 'image/*', name: 'instapay_qr' });
    const prev = h('img', { class: 'pqr', alt: '', width: '160', height: '160', hidden: true });
    let qr = '';
    const showQr = () => { prev.hidden = !qr; if (qr) prev.src = qr; rmQr.hidden = !qr; };
    const rmQr = h('button', { class: 'linkbtn danger', type: 'button', text: T.ipQrRemove, hidden: true, onclick: () => { qr = ''; pick.value = ''; showQr(); } });
    pick.addEventListener('change', async () => {
      const f = pick.files && pick.files[0];
      if (!f) return;
      try {
        const img = await new Promise((ok, bad) => { const im = new Image(); im.onload = () => ok(im); im.onerror = bad; im.src = URL.createObjectURL(f); });
        const side = Math.min(480, Math.max(img.naturalWidth, img.naturalHeight));
        const k = side / Math.max(img.naturalWidth, img.naturalHeight);
        const cv = doc.createElement('canvas'); cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
        const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(img, 0, 0, cv.width, cv.height);
        qr = cv.toDataURL('image/png'); showQr();
      } catch (e) { msg(note, T.failed); }
    });
    instapay().then(c => { link.value = c.instapay_link || ''; addr.value = c.instapay_address || ''; qr = c.instapay_qr || ''; showQr(); }, () => {});
    const btn = h('button', { class: 'btn line small', type: 'submit', text: T.waSave });
    return h('div', { class: 'psetblock' }, h('h3', { text: T.ipTitle }), h('p', { class: 'note', text: T.ipLead }),
      h('form', { class: 'pform pnodraft', novalidate: true, onsubmit: async e => {
        e.preventDefault(); msg(note, '');
        if (link.value.trim() && !/^https:\/\/\S+$/.test(link.value.trim())) return msg(note, T.ipBadLink);
        btn.disabled = true;
        const { error } = await sb.rpc('portal_set_instapay', { p_link: link.value.trim(), p_address: addr.value.trim(), p_qr: qr });
        btn.disabled = false;
        if (error) return msg(note, /bad link/.test(error.message || '') ? T.ipBadLink : T.failed);
        instapayCfg = null;
        msg(note, T.waSaved, true);
      } }, field(T.ipLink, link), field(T.ipAddr, addr), field(T.ipQr, pick), prev, rmQr, btn, note));
  }

  function whatsappBlock(me) {
    if (me.role !== 'admin' || !('company_whatsapp' in me)) return null;
    const note = h('p', { class: 'pmsg' });
    const inp = phoneInput(me.company_whatsapp ? `+${me.company_whatsapp}` : '');
    const btn = h('button', { class: 'btn line small', type: 'submit', text: T.waSave });
    // phone check on or off for everyone (off until the WhatsApp check works)
    const pcNote = h('p', { class: 'pmsg' });
    const pcBox = h('input', { type: 'checkbox', name: 'phone_check', disabled: true });
    pcBox.addEventListener('change', async () => {
      pcBox.disabled = true; msg(pcNote, '');
      const { error } = await sb.rpc('portal_set_phone_check', { p_on: pcBox.checked });
      pcBox.disabled = false;
      if (error) { pcBox.checked = !pcBox.checked; return msg(pcNote, T.setFail); }
      msg(pcNote, pcBox.checked ? T.pcOn : T.pcOff, true);
    });
    sb.from('portal_config').select('phone_check').maybeSingle().then(c => {
      if (c && !c.error && c.data) { pcBox.checked = c.data.phone_check === true; pcBox.disabled = false; }
    }, () => {});
    return h('div', { class: 'psetblock' }, h('h3', { text: T.waTitle }),
      h('label', { class: 'pcheck' }, pcBox, T.pcBox), pcNote,
      h('p', { class: 'note', text: T.waLead }),
      h('form', { class: 'pform pnodraft pphoneform', novalidate: true, onsubmit: async e => {
        e.preventDefault(); msg(note, ''); btn.disabled = true;
        const { error } = await sb.rpc('portal_set_whatsapp', { p_number: inp.value });
        btn.disabled = false;
        if (error) return msg(note, phoneErr(error));
        me.company_whatsapp = inp.value.replace(/[^0-9]/g, '').replace(/^00/, '');
        msg(note, T.waSaved, true);
      } }, h('label', null, T.phLabel, inp), btn, note));
  }

  async function signOut() {
    mode = null;
    try { win.localStorage.removeItem(DRAFT_KEY); } catch (e) { /* ignore */ }
    try { Object.keys(win.localStorage).filter(k => k.startsWith('im-portal-where:')).forEach(k => win.localStorage.removeItem(k)); } catch (e) { /* ignore */ }
    // notifications stay on for this device after signing out; only Settings turns them off
    try { win.sessionStorage.removeItem(PUSH_ASKED); } catch (e) { /* ignore */ }
    doc.querySelectorAll('.pask').forEach(n => n.remove());
    // sign out on this device only, so other phones and computers stay signed in
    await sb.auth.signOut({ scope: 'local' });
  }

  // --- notifications -----------------------------------------------------------
  const PUSH_URL = `${cfg.url}/functions/v1/portal-push`;
  // sign-in accounts, made by the admin from the portal (Supabase Edge Function portal-users)
  const USERS_URL = `${cfg.url}/functions/v1/portal-users`;
  const usersCall = async (body, resOut) => {
    try {
      let { data } = await sb.auth.getSession();
      if (data && data.session && data.session.expires_at && data.session.expires_at * 1000 < Date.now() + 60000) ({ data } = await sb.auth.refreshSession());
      const tok = data && data.session && data.session.access_token;
      const res = await win.fetch(USERS_URL, { method: 'POST', body: JSON.stringify(body),
        headers: { 'Content-Type': 'application/json', apikey: cfg.key, Authorization: `Bearer ${tok}` } });
      const j = await res.json().catch(() => ({}));
      if (res.ok && j.ok) { if (resOut) Object.assign(resOut, j); return null; }
      // an ended sign-in: try a fresh one once before giving up
      if (j.error === 'signed_out' && !body._retried) {
        const r2 = await sb.auth.refreshSession();
        if (!r2.error && r2.data && r2.data.session) return usersCall(Object.assign({}, body, { _retried: true }), resOut);
      }
      return j.error || (res.status === 404 ? 'not_set_up' : 'failed');
    } catch (e) { return 'not_set_up'; }
  };
  const usersErr = code => ({ not_set_up: T.luNotReady, bad_password: T.passWeak, weak_or_taken: T.luWeak, exists: T.luExists, signed_out: T.luSignedOut, not_admin: T.luNotAdmin, key_problem: T.luKey, no_login: T.luNoLogin }[code] || T.failed);
  const makePassword = () => {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
    for (;;) {
      const r = new Uint32Array(12); win.crypto.getRandomValues(r);
      const p = Array.from(r, x => abc[x % abc.length]).join('');
      if (strongPw(p)) return p;
    }
  };
  const nav = win.navigator || {};
  const pushSupported = () => !!(nav.serviceWorker && win.PushManager && win.Notification);
  const isIos = () => /iPhone|iPad|iPod/.test(nav.userAgent || '') && !win.MSStream;
  const isStandalone = () => !!((win.matchMedia && win.matchMedia('(display-mode: standalone)').matches) || nav.standalone);
  const pushSub = async () => {
    if (!pushSupported()) return null;
    const reg = await nav.serviceWorker.getRegistration();
    return reg && reg.pushManager ? reg.pushManager.getSubscription() : null;
  };
  // Notifications are on all the time unless the person turned them off in Settings on this device.
  // Each sign-in checks this device is still set to get them, for whoever is signed in now.
  const PUSH_OFF = 'im-portal-push-off';
  const PUSH_ASKED = 'im-portal-push-asked';
  const pushOffHere = () => { try { return win.localStorage.getItem(PUSH_OFF) === '1'; } catch (e) { return false; } };
  const pushResume = async () => {
    try {
      try { win.localStorage.removeItem('im-portal-push-owner'); } catch (e) { /* older versions */ }
      if (pushOffHere() || !pushSupported() || win.Notification.permission !== 'granted') return;
      const reg = await nav.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const res = await win.fetch(PUSH_URL);
        const { publicKey } = await res.json();
        if (!publicKey) return;
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
      }
      const j = sub.toJSON();
      await sb.rpc('portal_push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_lang: AR ? 'ar' : 'en' });
    } catch (e) { /* the person can still turn them on in Settings */ }
  };
  const keyBytes = b64 => {
    const pad = '='.repeat((4 - (b64.length % 4)) % 4);
    const raw = win.atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, c => c.charCodeAt(0));
  };
  const setBadge = n => { try { if (nav.setAppBadge) (n ? nav.setAppBadge(n) : nav.clearAppBadge()).catch(() => {}); } catch (e) { /* ignore */ } };
  // the bell: a red dot in the portal bar, on the website's Sign in link and on the app icon
  const UNREAD_KEY = 'im-portal-unread';
  let bellGo = null;
  let searchGo = null;
  // a search button in the top bar, next to the bell
  const searchButton = () => {
    const b = h('button', { class: 'pbell psearchbtn', type: 'button', 'aria-label': T.tabSearch, title: T.tabSearch, onclick: () => { if (searchGo) searchGo(); } });
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3"/></svg>';
    return b;
  };
  let bellCount = null;
  const storedUnread = () => { try { return +win.localStorage.getItem(UNREAD_KEY) || 0; } catch (e) { return 0; } };
  const paintBell = n => {
    root.querySelectorAll('.pbell').forEach(b => {
      b.classList.toggle('on', n > 0);
      const d = b.querySelector('.pdot'); if (d) d.textContent = n > 99 ? '99+' : n ? String(n) : '';
      b.setAttribute('aria-label', n ? `${T.tabNotes} (${n})` : T.tabNotes);
      b.title = b.getAttribute('aria-label');
    });
    win.document.querySelectorAll('header nav a[href]:not(.lang)').forEach(a => {
      let path = ''; try { path = new URL(a.href, win.location.href).pathname; } catch (e) { /* ignore */ }
      if (/\/portal\/$/.test(path)) a.classList.toggle('hasnote', n > 0);
    });
  };
  const setBell = n => {
    n = Math.max(0, +n || 0);
    try { if (n) win.localStorage.setItem(UNREAD_KEY, String(n)); else win.localStorage.removeItem(UNREAD_KEY); } catch (e) { /* ignore */ }
    setBadge(n); paintBell(n);
  };
  const bellButton = () => {
    const b = h('button', { class: 'pbell', type: 'button', onclick: () => { if (bellGo) bellGo(); } });
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.84V3.5a1.5 1.5 0 0 0-3 0v.66A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2Z" fill="currentColor"/></svg><span class="pdot"></span>';
    const n = storedUnread();
    b.classList.toggle('on', n > 0);
    b.querySelector('.pdot').textContent = n > 99 ? '99+' : n ? String(n) : '';
    b.setAttribute('aria-label', n ? `${T.tabNotes} (${n})` : T.tabNotes); b.title = b.getAttribute('aria-label');
    return b;
  };
  // look for new notifications when the person comes back to the portal, and every two minutes while it is open
  const bellRefresh = () => { if (bellCount && curSession && win.document.visibilityState !== 'hidden') unreadCount().then(n => { if (bellCount) bellCount(n); }, () => {}); };
  win.document.addEventListener('visibilitychange', bellRefresh);
  win.setInterval(bellRefresh, 120000);
  paintBell(storedUnread());
  const unreadCount = async () => {
    const r = await sb.from('portal_notifications').select('id', { count: 'exact', head: true }).is('read_at', null);
    return r && !r.error ? r.count || 0 : 0;
  };
  const fmtWhen = d => {
    const dt = new Date(d);
    return isNaN(dt) ? '-' : dt.toLocaleString(AR ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  };

  // a small card asking to turn on notifications on this device, until they are on or put off
  const pushNudge = async (slot, canKeepOff = false) => {
    try {
      if (pushSupported()) {
        if (win.Notification.permission === 'denied') return;
        const sub = await pushSub();
        if (pushOffHere()) return;
        if (sub && win.Notification.permission === 'granted') return;
      } else if (!(isIos() && !isStandalone())) return;
      const card = h('div', { class: 'pnudge pnoprint' },
        h('b', { text: T.nudgeTitle }), h('p', { class: 'note', text: T.nudgeText }), pushControls(false, () => setTimeout(() => card.remove(), 2500)),
        canKeepOff && pushSupported() ? h('div', null, h('button', { class: 'linkbtn', type: 'button', text: T.pushKeepOff, onclick: () => {
          try { win.localStorage.setItem(PUSH_OFF, '1'); } catch (e) { /* ignore */ }
          card.remove();
        } })) : null);
      clear(slot).append(card);
    } catch (e) { /* the Settings tab still has the switch */ }
  };

  // Client accounts are asked to allow notifications at each sign-in, until they allow them or turn them off.
  // The browser only shows its own question after a tap, so this box carries the button.
  const pushAsk = () => {
    try {
      if (!pushSupported() || pushOffHere() || win.Notification.permission !== 'default') return;
      if (win.sessionStorage.getItem(PUSH_ASKED) || doc.querySelector('.pask')) return;
      win.sessionStorage.setItem(PUSH_ASKED, '1');
      let wrap = null;
      const onKey = e => { if (e.key === 'Escape') close(); };
      const close = () => { wrap.remove(); doc.removeEventListener('keydown', onKey); };
      const allowed = () => { doc.querySelectorAll('.pnudge').forEach(n => n.remove()); win.setTimeout(close, 1500); };
      wrap = h('div', { class: 'ptour pask pnoprint', onclick: e => { if (e.target === wrap) close(); } },
        h('div', { class: 'ptourcard', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'pasktitle' },
          h('h2', { id: 'pasktitle', text: T.askTitle }), h('p', { text: T.askText }), pushControls(false, allowed),
          h('div', { class: 'ptourbtns' }, h('button', { class: 'linkbtn', type: 'button', text: T.nudgeLater, onclick: close }))));
      doc.addEventListener('keydown', onKey);
      doc.body.append(wrap);
    } catch (e) { /* the card on the page and Settings still offer it */ }
  };

  // only Settings offers Turn off; elsewhere the button only turns notifications on
  function pushControls(canTurnOff = true, onTurnedOn = null) {
    const note = h('p', { class: 'pmsg' });
    const wrap = h('div', { class: 'ppush pnoprint' });
    if (!pushSupported()) {
      wrap.append(h('p', { class: 'note', text: isIos() && !isStandalone() ? T.pushIos : T.pushNone }));
      return wrap;
    }
    // in Settings it's a modern on/off switch; elsewhere (the reminder card) a single Turn on button
    const sw = canTurnOff;
    const btn = sw ? h('button', { class: 'pswitch', type: 'button', role: 'switch', 'aria-checked': 'false', 'aria-label': T.setDevice }, h('span', { class: 'pknob' }))
      : h('button', { class: 'btn red small', type: 'button', text: T.pushOn });
    const state = h('small', { class: 'pswitchstate' });
    const draw = async () => {
      let sub = null;
      try { sub = await pushSub(); } catch (e) { sub = null; }
      const on = !!sub && win.Notification.permission === 'granted' && !pushOffHere();
      if (sw) { btn.setAttribute('aria-checked', on ? 'true' : 'false'); state.textContent = on ? T.swOn : T.swOff; }
      else btn.textContent = on ? T.pushOff : T.pushOn;
      btn.onclick = on ? turnOff : turnOn;
      btn.hidden = on && !canTurnOff;
      if (on && onTurnedOn) onTurnedOn();
    };
    async function turnOn() {
      btn.disabled = true; msg(note, T.pushWaiting, true);
      try {
        const perm = await win.Notification.requestPermission();
        if (perm !== 'granted') { btn.disabled = false; return msg(note, T.pushDenied); }
        const reg = await nav.serviceWorker.ready;
        const res = await win.fetch(PUSH_URL);
        const { publicKey } = await res.json();
        if (!publicKey) throw new Error('no key');
        let sub = await reg.pushManager.getSubscription();
        if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
        const j = sub.toJSON();
        const { error } = await sb.rpc('portal_push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_lang: AR ? 'ar' : 'en' });
        if (error) { await sub.unsubscribe(); throw error; }
        try { win.localStorage.removeItem(PUSH_OFF); } catch (e) { /* ignore */ }
        msg(note, T.pushDone, true);
      } catch (e) { msg(note, T.pushFail); }
      btn.disabled = false; draw();
    }
    async function turnOff() {
      btn.disabled = true;
      try {
        const sub = await pushSub();
        if (sub) { await sb.rpc('portal_push_unsubscribe', { p_endpoint: sub.endpoint }); await sub.unsubscribe(); }
        try { win.localStorage.setItem(PUSH_OFF, '1'); } catch (e) { /* ignore */ }
        msg(note, T.pushStopped, true);
      } catch (e) { msg(note, T.pushFail); }
      btn.disabled = false; draw();
    }
    if (win.Notification.permission === 'denied') msg(note, T.pushDenied);
    if (sw) wrap.append(h('div', { class: 'pswitchrow' }, h('span', { class: 'pswitchtext' }, h('b', { text: T.swPhone }), state), btn), note);
    else wrap.append(btn, note);
    draw();
    return wrap;
  }

  // The Notifications tab: everything new for this person, newest first. Opening it marks all as read.
  async function tabNotes(panel, open, onCount, companyName, openSettings) {
    clear(panel).append(loadingEl());
    const r = await sb.from('portal_notifications').select('*').order('created_at', { ascending: false }).limit(100);
    if (r.error) return clear(panel).append(h('p', { class: 'pmsg err', text: T.loadFail }));
    const rows = r.data || [];
    // app-style rows: an icon for what it is about, the text, and the whole row opens it
    const noteIcon = n => {
      const k = n.section === 'teamchat' || n.section === 'chat' ? 'chat' : ICON_PATHS[n.section] ? n.section : 'notes';
      const i = tabIcon(k); i.className = 'pnoteicon'; return i;
    };
    const chev = () => { const c = doc.createElement('span'); c.className = 'pnotechev'; c.setAttribute('aria-hidden', 'true');
      c.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M9 6l6 6-6 6"/></svg>'; return c; };
    const list = rows.length ? h('ul', { class: 'pnotes papp' }, rows.map(n => {
      const inner = [noteIcon(n),
        h('span', { class: 'pnotetext' },
          h('b', { text: n.title }),
          n.body ? h('p', { text: n.body }) : null,
          h('span', { class: 'pnotemeta' }, companyName && n.client_id && companyName(n.client_id) ? `${companyName(n.client_id)} · ` : '', fmtWhen(n.created_at))),
        n.read_at ? null : h('span', { class: 'pnotedot', title: T.notesNew }),
        n.section ? chev() : null];
      return h('li', { class: n.read_at ? '' : 'unread' }, n.section
        ? h('button', { class: 'pnoterow', type: 'button', 'aria-label': `${T.notesOpen}: ${n.title}`, onclick: () => open(n) }, ...inner)
        : h('div', { class: 'pnoterow' }, ...inner));
    }))
      : h('p', { class: 'pempty', text: T.notesEmpty });
    clear(panel).append(section(T.tabNotes, h('p', { class: 'note', text: T.notesLead }),
      openSettings ? h('p', { class: 'pnoprint' }, h('button', { class: 'linkbtn', type: 'button', text: T.notesSettings, onclick: openSettings })) : null,
      list));
    if (rows.some(n => !n.read_at)) {
      await sb.from('portal_notifications').update({ read_at: new Date().toISOString() }).is('read_at', null);
    }
    onCount(0);
  }
  // Admin: send an alert (title and message) to chosen people, a company or everyone. It lands in
  // their Notifications tab and on their phones where notifications are on.
  function alertBlock() {
    const wrap = h('div', { class: 'psetblock palert pnoprint' }, h('h3', { text: T.alTitle }), h('p', { class: 'note', text: T.alLead }), loadingEl());
    (async () => {
      const [pr, lr] = await Promise.all([sb.rpc('portal_access_list'), sb.rpc('portal_alerts_list')]);
      if (pr.error) return clear(wrap).append(h('h3', { text: T.alTitle }), h('p', { class: 'pmsg err', text: T.loadFail }));
      const people = (pr.data || []).filter(p => p.active);
      const coName = p => p.role === 'client' ? (p.client_name || '-') : T.alTeam;
      const groups = new Map();
      people.slice().sort((a, b) => (a.role === 'client') - (b.role === 'client') || coName(a).localeCompare(coName(b)) || String(a.full_name || a.email).localeCompare(String(b.full_name || b.email)))
        .forEach(p => { const k = p.role === 'client' ? `c:${p.client_id}` : 'team'; if (!groups.has(k)) groups.set(k, { name: coName(p), list: [] }); groups.get(k).list.push(p); });
      const mode = select('al_mode', [['people', T.alModePeople], ['company', T.alModeCompany], ['all', T.alModeAll]], 'people');
      const coPick = select('al_co', [...groups.entries()].map(([k, g]) => [k, `${g.name} (${g.list.length})`]), [...groups.keys()][0] || '');
      const picked = new Set();
      const boxes = [];
      const peopleBox = h('div', { class: 'palpeople' }, [...groups.values()].map(g => h('fieldset', null, h('legend', { text: g.name }),
        g.list.map(p => {
          const b = h('input', { type: 'checkbox', value: p.email });
          b.addEventListener('change', () => { if (b.checked) picked.add(p.email); else picked.delete(p.email); count(); });
          boxes.push(b);
          return h('label', { class: 'pcheck' }, b, h('span', null, p.full_name || p.email, ' ', h('small', { dir: 'ltr', text: p.email })));
        }))));
      const coRow = field(T.alCompany, coPick);
      const title = h('input', { name: 'al_title', maxlength: '120', required: true });
      const body = h('textarea', { name: 'al_body', rows: '4', maxlength: '2000' });
      // ready-made alerts, in English and Arabic together; each opens the right tab for clients
      const kinds = T.alKinds;
      const kind = select('al_kind', kinds.map(k => [k.id, k.label]), 'custom');
      kind.addEventListener('change', () => {
        const k = kinds.find(x => x.id === kind.value) || kinds[0];
        title.value = k.title || ''; body.value = k.body || '';
      });
      const btn = h('button', { class: 'btn red small', type: 'submit' });
      const note = h('p', { class: 'pmsg' });
      const targets = () => mode.value === 'all' ? people.map(p => p.email)
        : mode.value === 'company' ? ((groups.get(coPick.value) || { list: [] }).list.map(p => p.email)) : [...picked];
      const label = () => mode.value === 'all' ? T.alModeAll : mode.value === 'company' ? (groups.get(coPick.value) || {}).name || '' : T.alModePeople;
      function count() {
        const n = targets().length;
        btn.textContent = n ? T.alSendN(n) : T.alSend;
        btn.disabled = !n;
      }
      const showMode = () => { peopleBox.hidden = mode.value !== 'people'; coRow.hidden = mode.value !== 'company'; count(); };
      mode.addEventListener('change', showMode); coPick.addEventListener('change', count);
      const logBox = h('div');
      const drawLog = rows => clear(logBox).append(h('h4', { text: T.alSent }), rows.length
        ? h('ul', { class: 'pnotes' }, rows.map(a => h('li', null, h('div', { class: 'pnotetext' }, h('b', { text: a.title }), a.body ? h('p', { text: a.body }) : null,
            h('span', { class: 'pnotemeta' }, `${a.target || ''} · ${T.alPeople(a.recipients.length)} · ${fmtWhen(a.created_at)}`)))))
        : h('p', { class: 'pempty', text: T.alNone }));
      drawLog(lr.error ? [] : lr.data || []);
      const form = h('form', { class: 'pform pnodraft', novalidate: true, onsubmit: async e => {
        e.preventDefault();
        const list = targets();
        if (!list.length) return msg(note, T.alNeedPeople);
        if (!title.value.trim()) return msg(note, T.alNeedTitle);
        btn.disabled = true;
        const k = kinds.find(x => x.id === kind.value) || kinds[0];
        const { data, error } = await sb.rpc('portal_send_alert', { p_emails: list, p_title: title.value.trim(), p_body: body.value.trim() || null, p_target: label(), p_section: k.section || null });
        btn.disabled = false;
        if (error) return msg(note, T.alFail);
        title.value = ''; body.value = ''; kind.value = 'custom'; picked.clear(); boxes.forEach(b => { b.checked = false; }); count();
        msg(note, T.alDone(data || list.length), true);
        const again = await sb.rpc('portal_alerts_list');
        if (!again.error) drawLog(again.data || []);
      } }, field(T.alTo, mode), coRow, peopleBox, field(T.alKind, kind, T.alKindHint), field(T.alTitleField, title), field(T.alBody, body), btn, note);
      clear(wrap).append(h('h3', { text: T.alTitle }), h('p', { class: 'note', text: T.alLead }), form, logBox);
      showMode();
    })();
    return wrap;
  }
  // inside the installed app the website's header is hidden, so the language switch sits in the portal's own bar
  const inAppNow = () => doc.documentElement.classList.contains('inapp');
  const langLink = cls => h('a', { class: cls || 'btn line small plang', href: AR ? '/portal/' : '/ar/portal/', hreflang: AR ? 'en' : 'ar', lang: AR ? 'en' : 'ar', dir: AR ? 'ltr' : 'rtl', text: AR ? 'English' : 'عربي' });
  // the privacy policy, reachable inside the installed app too, where the site footer is hidden
  const privacyUrl = () => (AR ? '/ar/privacy.html' : '/privacy.html');
  function privacyBlock() {
    return h('div', { class: 'psetblock' }, h('h3', { text: T.pvTitle }), h('p', { class: 'note', text: T.pvLead }),
      h('a', { class: 'btn line small', href: privacyUrl(), target: '_blank', rel: 'noopener', text: T.pvOpen }));
  }
  // Delete my account: anyone but the admin can delete their own sign-in from Settings
  function deleteBlock() {
    const note = h('p', { class: 'pmsg' });
    const word = T.delWord;
    const box = h('input', { name: 'del_confirm', autocomplete: 'off', dir: 'auto' });
    const go = h('button', { class: 'btn red small', type: 'submit', text: T.delGo });
    const form = h('form', { class: 'pform pnodraft', novalidate: true, hidden: true, onsubmit: async e => {
      e.preventDefault();
      if (box.value.trim().toLowerCase() !== word.toLowerCase()) return msg(note, T.delTypeWord);
      go.disabled = true; msg(note, T.delWorking, true);
      const { error } = await sb.rpc('portal_delete_me');
      if (error) { go.disabled = false; return msg(note, T.delFail); }
      try { win.localStorage.removeItem('im-portal-push-off'); } catch (err) { /* ignore */ }
      deletedNote = true;
      await signOut();
    } }, h('p', { class: 'note', text: T.delWarn }), field(T.delType, box), go, note);
    const open = h('button', { class: 'btn line small', type: 'button', text: T.delOpen, onclick: () => { form.hidden = false; open.hidden = true; box.focus(); } });
    return h('div', { class: 'psetblock pdel' }, h('h3', { text: T.delTitle }), h('p', { class: 'note', text: T.delLead }), open, form);
  }
  // The Settings tab: email alerts on or off, notifications on this device, Biometric Sign-in on this device.
  function passBlock() {
    const note = h('p', { class: 'pmsg' });
    const p0 = h('input', { type: 'password', name: 'pw_current', autocomplete: 'current-password', dir: 'ltr' });
    const p1 = h('input', { type: 'password', name: 'pw_new', autocomplete: 'new-password', minlength: '8', dir: 'ltr' });
    const p2 = h('input', { type: 'password', name: 'pw_again', autocomplete: 'new-password', minlength: '8', dir: 'ltr' });
    const btn = h('button', { class: 'btn line small', type: 'submit', text: T.savePass });
    return h('div', { class: 'psetblock' }, h('h3', { text: T.setPwTitle }), h('p', { class: 'note', text: T.setPwLead }),
      h('form', { class: 'pform pnodraft', novalidate: true, onsubmit: async e => {
        e.preventDefault();
        if (!p0.value) return msg(note, T.passNeedCurrent);
        if (!strongPw(p1.value)) return msg(note, T.passWeak);
        if (p1.value !== p2.value) return msg(note, T.passMismatch);
        if (p1.value === p0.value) return msg(note, T.passSame);
        btn.disabled = true;
        // the current password has to be right before it can be changed
        const email = (curSession && curSession.user && curSession.user.email) || '';
        const check = await sb.auth.signInWithPassword({ email, password: p0.value });
        if (check.error) { btn.disabled = false; return msg(note, T.passWrongCurrent); }
        const { error } = await sb.auth.updateUser({ password: p1.value });
        btn.disabled = false;
        if (error) return msg(note, passErr(error));
        p0.value = ''; p1.value = ''; p2.value = '';
        msg(note, T.passSaved, true);
      } }, field(T.curPass, p0), field(T.newPass, p1), field(T.newPass2, p2), btn, note));
  }

  // --- welcome tour: a few short cards on someone's first sign-in on a device -----------
  const tourKey = me => `im-portal-tour:${me.email}`;
  function showTour(me, after = () => {}) {
    const steps = me.role === 'client' ? T.tourClient : isManager(me) ? [...T.tourTeam, ...T.tourAdmin] : T.tourTeam;
    const old = doc.querySelector('.ptour');
    if (old) old.remove();
    let i = 0;
    const done = () => { try { win.localStorage.setItem(tourKey(me), '1'); } catch (e) { /* ignore */ } wrap.remove(); doc.removeEventListener('keydown', onKey); after(); };
    const onKey = e => { if (e.key === 'Escape') done(); };
    const card = h('div', { class: 'ptourcard', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ptourtitle' });
    const wrap = h('div', { class: 'ptour pnoprint', onclick: e => { if (e.target === wrap) done(); } }, card);
    const draw = () => {
      const [title, text] = steps[i];
      const last = i === steps.length - 1;
      clear(card).append(
        h('span', { class: 'kicker', text: `${i + 1} / ${steps.length}` }),
        h('h2', { id: 'ptourtitle', text: i === 0 ? `${title} ${firstName(me)}` : title }),
        h('p', { text }),
        h('div', { class: 'ptourdots', 'aria-hidden': 'true' }, steps.map((_, k) => h('i', { class: k === i ? 'on' : null }))),
        h('div', { class: 'ptourbtns' },
          h('button', { class: 'linkbtn', type: 'button', text: T.tourSkip, onclick: done }),
          h('span', null,
            i ? h('button', { class: 'btn line small', type: 'button', text: T.tourBack, onclick: () => { i--; draw(); } }) : null,
            h('button', { class: 'btn red small', type: 'button', text: last ? T.tourDone : T.tourNext, onclick: () => { if (last) done(); else { i++; draw(); } } }))));
      const b = card.querySelector('.btn.red');
      if (b) b.focus();
    };
    doc.addEventListener('keydown', onKey);
    doc.body.append(wrap);
    draw();
  }
  // the tour shows on someone's first sign-in only: remembered on this device and on their account
  async function maybeTour(me, after = () => {}) {
    let seen = false;
    try { seen = !!win.localStorage.getItem(tourKey(me)); } catch (e) { seen = true; }
    if (seen) return after();
    try {
      const r = await sb.from('portal_prefs').select('tour_seen').maybeSingle();
      if (r.error || (r.data && r.data.tour_seen)) { try { win.localStorage.setItem(tourKey(me), '1'); } catch (e) { /* ignore */ } return after(); }
    } catch (e) { return after(); }
    try { win.localStorage.setItem(tourKey(me), '1'); } catch (e) { /* ignore */ }
    sb.rpc('portal_tour_seen').then(() => {}, () => {});
    win.setTimeout(() => showTour(me, after), 600);
  }

  // Admin only: how many people visit the public website (the site's own anonymous daily totals)
  function visitsBlock() {
    const wrap = h('div', { class: 'pstorecard pvisits pnoprint', hidden: true });
    sb.rpc('site_visit_stats').then(({ data, error }) => {
      if (error || !data) return;
      const top = Math.max(1, ...(data.days || []).map(d => Number(d.visitors) || 0));
      const pageName = p => (p === '/' ? T.visHome : p === '/ar/' ? T.visHomeAr : p);
      const tile = (k, v) => h('div', null, h('span', { text: k }), h('b', { dir: 'ltr', text: fmtNum(v) }));
      clear(wrap).append(h('h3', { text: T.visTitle }),
        h('p', { class: 'note', text: data.since ? T.visSince.replace('{d}', fmtDate(data.since)) : T.visNone }),
        h('div', { class: 'pvisnums' }, tile(T.visToday, data.today), tile(T.visWeek, data.week), tile(T.visMonth, data.month), tile(T.visViews, data.views)),
        data.since ? h('div', { class: 'pviscols' },
          h('div', null, h('h4', { text: T.visDays }), (data.days || []).filter(d => d.day >= data.since).map(d => h('div', { class: 'pstore' },
            h('div', { class: 'pdline' }, h('span', { text: fmtDate(d.day) }), h('b', { dir: 'ltr', text: fmtNum(d.visitors) })),
            barLine((Number(d.visitors) || 0) / top * 100)))),
          h('div', null, h('h4', { text: T.visPages }), h('ul', { class: 'pvispages' }, (data.pages || []).map(p =>
            h('li', null, h('span', { dir: 'auto', text: pageName(p.path) }), h('b', { dir: 'ltr', text: fmtNum(p.views) })))))) : null);
      wrap.hidden = false;
    }, () => {});
    return wrap;
  }

  // the admin's view of how much of the free plan is in use
  // Admin only: how full the free Supabase plan is (files 1 GB, database 500 MB), with a warning from 80%
  function storageBlock(onDash) {
    const wrap = h('div', { class: onDash ? 'psetblock pstorecard pnoprint' : 'psetblock', hidden: true });
    sb.rpc('portal_storage_used').then(({ data, error }) => {
      const r = Array.isArray(data) ? data[0] : data;
      if (error || !r) return;
      const parts = [[T.storeFiles, Number(r.files_bytes) || 0, 1024 * 1024 * 1024], [T.storeDb, Number(r.db_bytes) || 0, 500 * 1024 * 1024]];
      const top = Math.max(...parts.map(([, u, c]) => Math.round((u / c) * 100)));
      const level = p => (p >= 90 ? 'full' : p >= 70 ? 'warn' : 'ok');
      const line = (label, used, cap) => {
        const p = Math.min(100, Math.round((used / cap) * 100));
        const bar = barLine(p); bar.classList.add(level(p));
        return h('div', { class: 'pstore' }, h('div', { class: 'pdline' }, h('span', { text: label }),
          h('b', { dir: 'ltr', text: `${fmtSize(used || 1)} / ${fmtSize(cap)} · ${p}%` })), bar);
      };
      clear(wrap).append(h('h3', { text: T.storeTitle }), h('p', { class: 'note', text: T.storeLead }),
        ...parts.map(([l, u, c]) => line(l, u, c)),
        top >= 80 ? h('p', { class: 'pmsg err', text: T.storeWarn.replace('{p}', String(Math.min(100, top))) }) : null);
      wrap.hidden = false;
    }, () => {});
    return wrap;
  }

  // Admin only: one switch for every portal email, and whether email is set up at all
  function emailSwitchBlock() {
    const note = h('p', { class: 'pmsg' });
    const box = h('input', { type: 'checkbox', name: 'all_email', disabled: true });
    const state = h('p', { class: 'note' });
    box.addEventListener('change', async () => {
      box.disabled = true; msg(note, '');
      const { error } = await sb.rpc('portal_set_config', { p_email_alerts: box.checked });
      box.disabled = false;
      if (error) { box.checked = !box.checked; return msg(note, T.setFail); }
      msg(note, box.checked ? T.allEmailOn : T.allEmailOff, true);
      paint();
    });
    const steps = h('ol', { class: 'psteps', hidden: true }, T.emailSteps.map(t => h('li', { text: t })));
    let keySaved = null; // null: could not be checked
    const paint = () => {
      state.textContent = keySaved === null ? T.emailUnknown : !keySaved ? T.emailNotReady : box.checked ? T.emailReady : T.emailReadyOff;
      steps.hidden = keySaved !== false;
    };
    Promise.all([sb.from('portal_config').select('email_alerts').maybeSingle(), sb.rpc('portal_email_ready')]).then(([c, ready]) => {
      const known = c && !c.error && c.data;
      if (known) { box.checked = c.data.email_alerts !== false; box.disabled = false; }
      if (known && ready && !ready.error && typeof ready.data === 'boolean') keySaved = ready.data;
      paint();
    }, () => paint());
    return h('div', { class: 'psetblock' }, h('h3', { text: T.allEmailTitle }), h('p', { class: 'note', text: T.allEmailLead }),
      h('label', { class: 'pcheck' }, box, T.allEmailBox), note, state, steps);
  }

  // a new display name, asked for here and approved by the admin in Accounts
  function nameBlock(me) {
    const box = h('div', { class: 'psetblock' }, h('h3', { text: T.nrTitle }), loadingEl());
    const draw = async () => {
      const { data, error } = await sb.from('name_requests').select('*').eq('email', (me.email || '').toLowerCase())
        .order('created_at', { ascending: false }).limit(1);
      const last = !error && data && data[0];
      const note = h('p', { class: 'pmsg' });
      const current = h('p', null, `${T.nrCurrent}: `, h('b', { text: me.full_name || '-' }));
      if (last && last.status === 'pending') {
        return clear(box).append(h('h3', { text: T.nrTitle }), current,
          h('p', { class: 'note' }, `${T.nrWaiting}: `, h('b', { text: last.new_name })),
          h('button', { class: 'btn line small', type: 'button', text: T.nrCancel, onclick: async () => {
            const r = await sb.from('name_requests').update({ status: 'cancelled' }).eq('id', last.id);
            if (r.error) return msg(note, T.failed);
            draw();
          } }), note);
      }
      const inp = h('input', { name: 'new_name', maxlength: '80', placeholder: T.nrPh });
      const form = h('form', { class: 'pform pnodraft', novalidate: true, onsubmit: async e => {
        e.preventDefault();
        const v = inp.value.trim();
        if (v.length < 2) return msg(note, T.required);
        if (v === (me.full_name || '')) return msg(note, T.nrSame);
        const r = await sb.from('name_requests').insert({ new_name: v });
        if (r.error) return msg(note, T.failed);
        draw();
      } }, h('label', null, T.nrNew, inp), h('button', { class: 'btn red small', type: 'submit', text: T.nrSend }), note);
      clear(box).append(h('h3', { text: T.nrTitle }), h('p', { class: 'note', text: T.nrLead }), current,
        last && last.status === 'approved' ? h('p', { class: 'pmsg ok', text: `${T.nrApproved}: ${last.new_name}` }) : null,
        last && last.status === 'rejected' ? h('p', { class: 'pmsg err', text: `${T.nrRejected}: ${last.new_name}` }) : null,
        form);
    };
    draw();
    return box;
  }

  async function tabSettings(panel, me) {
    const emailNote = h('p', { class: 'pmsg' });
    const box = h('input', { type: 'checkbox', name: 'email_alerts', disabled: true });
    box.checked = true;
    box.addEventListener('change', async () => {
      box.disabled = true; msg(emailNote, '');
      const { error } = await sb.rpc('portal_set_email_alerts', { p_on: box.checked });
      box.disabled = false;
      if (error) { box.checked = !box.checked; return msg(emailNote, T.setFail); }
      msg(emailNote, box.checked ? T.setEmailOn : T.setEmailOff, true);
    });
    const pkNote = h('p', { class: 'pmsg' });
    let pkPart;
    if (!canPasskey()) pkPart = h('p', { class: 'note', text: T.setBioNone });
    else if (pkDeviceOn() || signedInWithPasskey()) { pkRemember(); pkPart = h('p', { class: 'note', text: T.pkOn }); }
    else {
      pkPart = h('div', null, h('button', { class: 'btn line small', type: 'button', text: T.pkSetup, onclick: async e => {
        const b = e.currentTarget; b.disabled = true; msg(pkNote, T.pkWaiting, true);
        let error;
        try { ({ error } = await sb.auth.registerPasskey()); } catch (err) { error = err; }
        b.disabled = false;
        if (!error || pkAlreadyThere(error)) { pkRemember(); b.remove(); const pb = root.querySelector('.pbarbtns .pkbtn'); if (pb) pb.remove(); return msg(pkNote, error ? T.pkExists : T.pkOn, true); }
        if (/NotAllowedError|AbortError/.test(`${error.name || ''} ${error.message || ''}`)) return msg(pkNote, '');
        msg(pkNote, T.pkSetupFail);
      } }), pkNote);
    }
    const pages = [['account', T.stAccount, [nameBlock(me), phoneBlock(me), passBlock(), h('div', { class: 'psetblock' }, h('h3', { text: T.setBio }), pkPart),
        h('div', { class: 'psetblock' }, h('h3', { text: T.tourTitle }), h('p', { class: 'note', text: T.tourLead }),
          h('button', { class: 'btn line small', type: 'button', text: T.tourAgain, onclick: () => showTour(me) })),
        me.role !== 'admin' ? deleteBlock() : null, privacyBlock()]],
      ['alerts', T.setNotesTitle, [me.role === 'client' ? h('div', { class: 'psetblock' }, h('h3', { text: T.setNotesTitle }),
          h('p', { class: 'note', text: T.setNotesClient.replace('{e}', me.email) })) : h('div', { class: 'psetblock' }, h('h3', { text: T.setNotesTitle }),
          h('p', { class: 'note', text: T.setNotesLead }),
          h('label', { class: 'pswitchrow' }, h('span', { class: 'pswitchtext' }, h('b', { text: T.swEmail }), h('small', { dir: 'ltr', text: me.email })), (box.classList.add('pswitchbox'), box.setAttribute('role', 'switch'), box)),
          h('p', { class: 'note', text: T.setEmailHint }), emailNote),
        h('div', { class: 'psetblock' }, h('h3', { text: T.setDevice }),
          h('p', { class: 'note', text: T.setDeviceLead }), pushControls())]],
      ['company', T.stCompany, [me.role === 'admin' ? alertBlock() : null, whatsappBlock(me), instapayBlock(me), autoBlock(me), receiptBlock(me),
        isManager(me) ? emailSwitchBlock() : null, isManager(me) ? storageBlock() : null]]]
      .map(([k, t, blocks]) => [k, t, blocks.filter(Boolean)]).filter(x => x[2].length);
    let cur = sessionStorageGet('st') || 'account';
    if (!pages.some(x => x[0] === cur)) cur = 'account';
    const bodies = pages.map(([k, , blocks]) => h('div', { 'data-st': k }, blocks));
    const pills = h('div', { class: 'ptabs psubtabs pnoprint', role: 'tablist' });
    const drawPills = () => {
      clear(pills).append(...pages.map(([k, t]) => h('button', { type: 'button', role: 'tab', 'aria-selected': k === cur ? 'true' : 'false', text: t,
        onclick: () => { cur = k; sessionStorageSet('st', k); drawPills(); } })));
      bodies.forEach(b => { b.hidden = b.dataset.st !== cur; });
    };
    drawPills();
    clear(panel).append(section(T.tabSettings, pills, ...bodies));
    const r = await sb.from('portal_prefs').select('email_alerts').maybeSingle();
    if (r && !r.error && r.data) box.checked = r.data.email_alerts !== false;
    box.disabled = !!(r && r.error);
    if (r && r.error) msg(emailNote, T.setFail);
  }

  // ?open=notes, from a tapped notification, opens the Notifications tab once;
  // with &n=<id> it opens that notification's own place (like the chat with who wrote)
  let pendingNote = 0;
  const wantNotes = () => {
    try {
      const u = new URL(win.location.href);
      if (u.searchParams.get('open') !== 'notes') return false;
      pendingNote = Number(u.searchParams.get('n')) || 0;
      u.searchParams.delete('open'); u.searchParams.delete('n');
      win.history.replaceState(null, '', u.pathname + u.search + u.hash);
      return !pendingNote;
    } catch (e) { return false; }
  };
  const openPending = async openIt => {
    const id = pendingNote; pendingNote = 0;
    if (!id) return;
    const r = await sb.from('portal_notifications').select('*').eq('id', id).maybeSingle();
    if (r.error || !r.data) return;
    sb.from('portal_notifications').update({ read_at: new Date().toISOString() }).eq('id', id).is('read_at', null).then(() => {}, () => {});
    openIt(r.data);
  };

  function viewError() {
    clear(root).append(h('section', { class: 'band' }, h('div', { class: 'wrap' }, h('p', { class: 'pmsg err', text: T.loadFail }))));
  }

  // --- sign in -------------------------------------------------------------
  const FINGERPRINT = 'M17.81 4.47c-.08 0-.16-.02-.23-.06C15.66 3.42 14 3 12.01 3c-1.98 0-3.86.47-5.57 1.41-.24.13-.54.04-.68-.2-.13-.24-.04-.55.2-.68C7.82 2.52 9.86 2 12.01 2c2.13 0 3.99.47 6.03 1.52.25.13.34.43.21.67-.09.18-.26.28-.44.28zM3.5 9.72c-.1 0-.2-.03-.29-.09-.23-.16-.28-.47-.12-.7.99-1.4 2.25-2.5 3.75-3.27C9.98 4.04 14 4.03 17.15 5.65c1.5.77 2.76 1.86 3.75 3.25.16.22.11.54-.12.7-.23.16-.54.11-.7-.12-.9-1.26-2.04-2.25-3.39-2.94-2.87-1.47-6.54-1.47-9.4.01-1.36.7-2.5 1.7-3.4 2.96-.08.14-.23.21-.39.21zm6.25 12.07c-.13 0-.26-.05-.35-.15-.87-.87-1.34-1.43-2.01-2.64-.69-1.23-1.05-2.73-1.05-4.34 0-2.97 2.54-5.39 5.66-5.39s5.66 2.42 5.66 5.39c0 .28-.22.5-.5.5s-.5-.22-.5-.5c0-2.42-2.09-4.39-4.66-4.39-2.57 0-4.66 1.97-4.66 4.39 0 1.44.32 2.77.93 3.85.64 1.15 1.08 1.64 1.85 2.42.19.2.19.51 0 .71-.11.1-.24.15-.37.15zm7.17-1.85c-1.19 0-2.24-.3-3.1-.89-1.49-1.01-2.38-2.65-2.38-4.39 0-.28.22-.5.5-.5s.5.22.5.5c0 1.41.72 2.74 1.94 3.56.71.48 1.54.71 2.54.71.24 0 .64-.03 1.04-.1.27-.05.53.13.58.41.05.27-.13.53-.41.58-.57.11-1.07.12-1.21.12zM14.91 22c-.04 0-.09-.01-.13-.02-1.59-.44-2.63-1.03-3.72-2.1-1.4-1.39-2.17-3.24-2.17-5.22 0-1.62 1.38-2.94 3.08-2.94 1.7 0 3.08 1.32 3.08 2.94 0 1.07.93 1.94 2.08 1.94s2.08-.87 2.08-1.94c0-3.77-3.25-6.83-7.25-6.83-2.84 0-5.44 1.58-6.61 4.03-.39.81-.59 1.76-.59 2.8 0 .78.07 2.01.67 3.61.1.26-.03.55-.29.64-.26.1-.55-.04-.64-.29-.49-1.31-.73-2.61-.73-3.96 0-1.2.23-2.29.68-3.24 1.33-2.79 4.28-4.6 7.51-4.6 4.55 0 8.25 3.51 8.25 7.83 0 1.62-1.38 2.94-3.08 2.94s-3.08-1.32-3.08-2.94c0-1.07-.93-1.94-2.08-1.94s-2.08.87-2.08 1.94c0 1.71.66 3.31 1.87 4.51.95.94 1.86 1.46 3.27 1.85.27.07.42.35.35.61-.05.23-.26.38-.47.38z';
  function viewSignIn() {
    refreshView = null;
    doc.documentElement.classList.remove('psigned', 'pteamview');
    const note = h('p', { class: 'pmsg' });
    const email = h('input', { type: 'email', name: 'email', autocomplete: 'username', required: true, dir: 'ltr' });
    const pass = h('input', { type: 'password', name: 'password', autocomplete: 'current-password', required: true, dir: 'ltr' });
    const btn = h('button', { class: 'btn red', type: 'submit', text: T.signIn });
    if (linkError) { msg(note, T.linkBad); linkError = null; }
    if (doorError) msg(note, doorError);
    if (deletedNote) { msg(note, T.delDone, true); deletedNote = false; }
    // Biometric Sign-in sits as a fingerprint button beside Sign in.
    let pkBtn = null;
    if (canPasskey()) {
      pkBtn = h('button', { class: 'btn line ppk', type: 'button', title: T.pkSignIn, 'aria-label': T.pkSignIn, onclick: async e => {
        if (!doorPick) return msg(note, T.doorPickFirst);
        doorError = null;
        const b = e.currentTarget; b.disabled = true; msg(note, T.pkWaiting, true);
        let error;
        try { ({ error } = await sb.auth.signInWithPasskey()); } catch (err) { error = err; }
        b.disabled = false;
        if (error) msg(note, T.pkSignInFail); else { pkRemember(); msg(note, ''); }
      } });
      const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
      const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', FINGERPRINT); svg.append(path); pkBtn.append(svg);
    }
    const form = h('form', { class: 'pform', novalidate: true, onsubmit: async e => {
      e.preventDefault();
      if (!doorPick) return msg(note, T.doorPickFirst);
      if (!email.value.trim() || !pass.value) return msg(note, T.fillBoth);
      doorError = null;
      btn.disabled = true; msg(note, T.signingIn, true);
      const { error } = await sb.auth.signInWithPassword({ email: email.value.trim().toLowerCase(), password: pass.value });
      btn.disabled = false;
      if (error) msg(note, T.badLogin);
    } },
      field(T.email, email), field(T.password, pass), h('div', { class: 'psignrow' }, btn, pkBtn),
      h('button', { class: 'linkbtn', type: 'button', text: T.forgot, onclick: async () => {
        if (!email.value.trim()) return msg(note, T.enterEmail);
        const { error } = await sb.auth.resetPasswordForEmail(email.value.trim().toLowerCase(),
          { redirectTo: win.location.origin + win.location.pathname });
        msg(note, error ? T.resetFail : T.resetSent, !error);
      } }),
      note);
    const askLink = h('p', { class: 'praask' }, h('button', { class: 'linkbtn', type: 'button', text: T.raLink, onclick: () => viewRequest() }));
    // Two doors in: the team and partners use the same form; the choice only shapes the email hint.
    form.hidden = !note.textContent;
    const pick = (who, b) => {
      doorPick = who; doorError = null;
      for (const x of doors) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); }
      email.placeholder = who === 'team' ? 'name@imengineering.net' : '';
      form.hidden = false; email.focus();
    };
    // a partner icon: two buildings, in the company red
    const partnerIcon = () => {
      const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 48 48'); svg.setAttribute('aria-hidden', 'true');
      const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', 'M6 42V14l14-6v34H6zm4-24v4h3v-4h-3zm0 8v4h3v-4h-3zm0 8v4h3v-4h-3zm5-16v4h3v-4h-3zm0 8v4h3v-4h-3zm0 8v4h3v-4h-3zM24 42V20h18v22H24zm4-18v4h3v-4h-3zm6 0v4h3v-4h-3zm-6 8v4h3v-4h-3zm6 0v4h3v-4h-3zM4 44h40v2H4z');
      svg.append(path); return svg;
    };
    const door = (who, title, line, art) => h('button', { class: 'pdoor', type: 'button', 'aria-pressed': 'false', onclick: e => pick(who, e.currentTarget) },
      h('span', { class: 'pdoorart' }, art), h('b', { text: title }), h('span', { class: 'pdoorline', text: line }));
    const doors = [
      door('team', T.asTeam, T.asTeamLine, h('img', { src: '/assets/logo-dark.png', alt: '', width: '600', height: '127' })),
      door('partner', T.asPartner, T.asPartnerLine, partnerIcon())];
    clear(root).append(h('section', { class: 'band contact' }, h('div', { class: 'wrap' },
      h('div', null,
        h('h2', { text: T.signInTitle }),
        h('div', { class: 'btns pdoors' }, ...doors), askLink,
        h('p', { class: 'ppvlink' }, h('a', { href: privacyUrl(), target: '_blank', rel: 'noopener', text: T.pvLink }), inAppNow() ? ' · ' : null, inAppNow() ? langLink('plangtxt') : null)),
      form)));
  }

  // --- a new client asks for access (the admin approves it in Accounts) -------
  function viewRequest() {
    refreshView = null;
    doc.documentElement.classList.remove('psigned', 'pteamview');
    const note = h('p', { class: 'pmsg' });
    const name = h('input', { name: 'full_name', autocomplete: 'name', maxlength: '120', required: true });
    const company = h('input', { name: 'company', autocomplete: 'organization', maxlength: '160', required: true });
    const phone = phoneInput('');
    const email = h('input', { type: 'email', name: 'email', autocomplete: 'email', required: true, dir: 'ltr', maxlength: '200' });
    const p1 = h('input', { type: 'password', name: 'password', autocomplete: 'new-password', minlength: '8', dir: 'ltr' });
    const p2 = h('input', { type: 'password', autocomplete: 'new-password', minlength: '8', dir: 'ltr' });
    // hidden from people; a bot that fills it is ignored
    const trap = h('input', { name: 'website', tabindex: '-1', autocomplete: 'off' });
    const btn = h('button', { class: 'btn red', type: 'submit', text: T.raSend });
    const back = h('button', { class: 'linkbtn', type: 'button', text: T.raBack, onclick: () => viewSignIn() });
    const errs = { bad_email: T.raErrEmail, missing: T.raErrMissing, bad_phone: T.raErrPhone, bad_password: T.passWeak,
      has_access: T.raErrExists, already_asked: T.raErrAsked, weak_or_taken: T.raErrAsked, busy: T.raErrBusy };
    const form = h('form', { class: 'pform pnodraft', novalidate: true, onsubmit: async e => {
      e.preventDefault(); msg(note, '');
      if (!name.value.trim() || !company.value.trim() || !email.value.trim()) return msg(note, T.raErrMissing);
      const ph = phone.value.replace(/[^0-9+]/g, '').replace(/^00/, '+');
      if (!/^\+[1-9][0-9]{7,14}$/.test(ph)) return msg(note, T.raErrPhone);
      if (!strongPw(p1.value)) return msg(note, T.passWeak);
      if (p1.value !== p2.value) return msg(note, T.passMismatch);
      btn.disabled = true; msg(note, T.raSending, true);
      let code = 'failed';
      try {
        const res = await win.fetch(USERS_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.key },
          body: JSON.stringify({ action: 'request', full_name: name.value.trim(), company: company.value.trim(), phone: ph,
            email: email.value.trim().toLowerCase(), password: p1.value, website: trap.value }) });
        const j = await res.json().catch(() => ({}));
        code = res.ok && j.ok ? null : (j.error || 'failed');
      } catch (err) { code = 'failed'; }
      btn.disabled = false;
      if (code) return msg(note, errs[code] || T.failed);
      clear(form).append(h('p', { class: 'pmsg ok', text: T.raDone }), back);
    } },
      field(T.raName, name), field(T.raCompany, company), field(T.raPhone, phone, T.raPhoneNote), field(T.raEmail, email),
      field(T.raPass, p1, T.passRule), field(T.raPass2, p2),
      h('div', { class: 'phide', 'aria-hidden': 'true' }, h('label', null, 'Website', trap)),
      btn, note, back);
    clear(root).append(h('section', { class: 'band contact' }, h('div', { class: 'wrap' },
      h('div', null, h('h2', { text: T.raTitle }), h('p', { class: 'lead', text: T.raLead })), form)));
    name.focus();
  }

  // --- a new client login: choose your own strong password before going on ---
  function viewMustChange(me) {
    refreshView = null;
    doc.documentElement.classList.remove('psigned', 'pteamview');
    const note = h('p', { class: 'pmsg' });
    const p1 = h('input', { type: 'password', autocomplete: 'new-password', minlength: '8', maxlength: '72', dir: 'ltr' });
    const p2 = h('input', { type: 'password', autocomplete: 'new-password', minlength: '8', maxlength: '72', dir: 'ltr' });
    const btn = h('button', { class: 'btn red', type: 'submit', text: T.savePass });
    const form = h('form', { class: 'pform pnodraft', novalidate: true, onsubmit: async e => {
      e.preventDefault(); msg(note, '');
      if (!strongPw(p1.value)) return msg(note, T.passWeak);
      if (p1.value !== p2.value) return msg(note, T.passMismatch);
      btn.disabled = true; msg(note, T.pcSaving, true);
      const { error } = await sb.auth.updateUser({ password: p1.value });
      if (error && !/same|different/i.test(error.message || '')) { btn.disabled = false; return msg(note, passErr(error)); }
      if (error) { btn.disabled = false; return msg(note, T.pcSame); }
      const r = await sb.rpc('portal_pw_changed');
      btn.disabled = false;
      if (r.error) return msg(note, T.failed);
      msg(note, T.pcDone, true);
      win.setTimeout(() => route(curSession), 700);
    } }, field(T.newPass, p1, T.passRule), field(T.newPass2, p2), btn, note,
      h('button', { class: 'linkbtn', type: 'button', text: T.signOut, onclick: () => signOut() }));
    clear(root).append(h('section', { class: 'band contact' }, h('div', { class: 'wrap' },
      h('div', null, h('h2', { text: T.pcTitle }), h('p', { class: 'lead', text: T.pcLead.replace('{n}', me.full_name ? (AR ? ' ' : ', ') + me.full_name : '') })), form)));
    p1.focus();
  }

  // --- set a password after an invite or reset link ------------------------
  function viewSetPass() {
    const note = h('p', { class: 'pmsg' });
    const p1 = h('input', { type: 'password', autocomplete: 'new-password', minlength: '8', dir: 'ltr' });
    const p2 = h('input', { type: 'password', autocomplete: 'new-password', minlength: '8', dir: 'ltr' });
    const btn = h('button', { class: 'btn red', type: 'submit', text: T.savePass });
    const goOn = h('button', { class: 'btn line', type: 'button', text: T.passGoOn, onclick: async () => {
      mode = null; win.history.replaceState(null, '', win.location.pathname);
      const { data } = await sb.auth.getSession(); route(data && data.session);
    } });
    const form = h('form', { class: 'pform', novalidate: true, onsubmit: async e => {
      e.preventDefault();
      if (!strongPw(p1.value)) return msg(note, T.passWeak);
      if (p1.value !== p2.value) return msg(note, T.passMismatch);
      btn.disabled = true;
      const { error } = await sb.auth.updateUser({ password: p1.value });
      btn.disabled = false;
      if (error) {
        msg(note, passErr(error));
        // already the password on the account: the link signed them in, so let them carry on
        if (passErr(error) === T.passSame && !goOn.isConnected) note.after(goOn);
        return;
      }
      msg(note, T.passSaved, true);
      mode = null;
      win.history.replaceState(null, '', win.location.pathname);
      const { data } = await sb.auth.getSession();
      win.setTimeout(() => route(data && data.session), 900);
    } }, field(T.newPass, p1), field(T.newPass2, p2), btn, note);
    clear(root).append(h('section', { class: 'band contact' }, h('div', { class: 'wrap' },
      h('div', null, h('h2', { text: T.setPassTitle }), h('p', { class: 'lead', text: T.setPassLead })), form)));
  }

  function viewNoAccess(session) {
    const email = (session.user && session.user.email) || '';
    const card = h('div', { class: 'pcard' }, h('h2', { text: T.noAccessTitle }), h('p', { class: 'lead', text: T.noAccessP }));
    clear(root).append(h('section', { class: 'band' }, h('div', { class: 'wrap' }, bar({ email, role: '' }), card)));
    // someone who asked for access sees that their request is waiting
    sb.rpc('portal_my_request').then(({ data, error }) => {
      const r = !error && (Array.isArray(data) ? data[0] : data);
      if (r) clear(card).append(h('h2', { text: T.raWaitTitle }), h('p', { class: 'lead', text: T.raWaitP.replace('{c}', r.company) }));
    }, () => {});
  }

  // --- data ------------------------------------------------------------------
  async function loadClientData(clientId) {
    const by = q => (clientId ? q.eq('client_id', clientId) : q);
    const [work, inv, pay, docs, com, req, dr, su, sm, vo, sn, wl, pn, pr, ms, rf, mg] = await Promise.all([
      by(sb.from('work_items').select('*')).order('created_at', { ascending: true }),
      by(sb.from('invoices').select('*')).order('issue_date', { ascending: false }),
      by(sb.from('payments').select('*')).order('paid_on', { ascending: false }),
      by(sb.from('documents').select('*').eq('area', 'client')).order('created_at', { ascending: false }),
      by(sb.from('document_comments').select('*')).order('created_at', { ascending: true }),
      by(sb.from('client_requests').select('*')).order('created_at', { ascending: false }),
      by(sb.from('data_requests').select('*')).order('created_at', { ascending: false }),
      by(sb.from('site_updates').select('*')).order('taken_on', { ascending: false }).order('created_at', { ascending: false }),
      by(sb.from('submittals').select('*')).order('created_at', { ascending: false }),
      by(sb.from('variations').select('*')).order('created_at', { ascending: false }),
      by(sb.from('snags').select('*')).order('created_at', { ascending: false }),
      sb.from('rfis').select('work_item_id').limit(1),
      by(sb.from('payment_notices').select('*')).order('created_at', { ascending: false }),
      by(sb.from('projects').select('*')).order('created_at', { ascending: true }),
      by(sb.from('milestones').select('*')).order('due_date', { ascending: true, nullsFirst: false }).order('created_at', { ascending: true }),
      by(sb.from('rfis').select('*')).order('created_at', { ascending: false }),
      by(sb.from('messages').select('*')).order('created_at', { ascending: false }).limit(1000)]);
    const err = work.error || inv.error || pay.error || docs.error || com.error || req.error;
    if (err) throw err;
    WORK_DB = !wl.error;
    return { milestones: (ms && !ms.error && ms.data) || [], work: work.data || [], invoices: inv.data || [], payments: pay.data || [], docs: docs.data || [],
      comments: com.data || [], requests: req.data || [], dataRequests: (dr && !dr.error && dr.data) || [],
      updates: (su && !su.error && su.data) || [], submittals: (sm && !sm.error && sm.data) || [],
      projects: (pr && !pr.error && pr.data) || [], rfis: (rf && !rf.error && rf.data) || [],
      variations: (vo && !vo.error && vo.data) || [], snags: (sn && !sn.error && sn.data) || [],
      messages: ((mg && !mg.error && mg.data) || []).reverse(), payNotices: (pn && !pn.error && pn.data) || [] };
  }

  // --- projects: a company can have several; the page shows one or all of them ---------
  const PROJ = { list: [], cur: '' };
  // projects the signed-in person is limited to (empty: whole companies)
  let MY_PROJECTS = new Set();
  const projLimited = () => PROJ.list.some(p => MY_PROJECTS.has(p.id));
  const projName = p => (p ? (AR && p.name_ar) || p.name : '');
  const projById = id => PROJ.list.find(p => p.id === id);
  function setProjects(list, key) {
    PROJ.list = list || [];
    const saved = sessionStorageGet(key) || '';
    PROJ.cur = PROJ.list.some(p => p.id === saved) ? saved : '';
  }
  // a project box for a form; value undefined means "the project being viewed"
  function projField(value) {
    if (!PROJ.list.length) return null;
    let v = value === undefined ? PROJ.cur : (value || '');
    // someone limited to some projects must file things under one of them
    const limited = projLimited();
    if (limited && !v) v = PROJ.list[0].id;
    return field(T.projField, select('project_id', [...(limited ? [] : [['', T.projNone]]), ...PROJ.list.map(p => [p.id, projName(p)])], v));
  }
  const projRec = f => (f.elements.project_id ? { project_id: val(f, 'project_id') || null } : {});
  // the project's name next to an item, shown only while viewing all projects
  const projTag = id => {
    if (PROJ.cur || !id) return null;
    const p = projById(id);
    return p ? h('small', { class: 'pprojtag', text: projName(p) }) : null;
  };
  // --- a submittal, RFI or snag can sit under one work item, or under General -----------
  // a work item box for a form: open work items, plus the one already chosen
  // stays hidden until the database has the work item link
  let WORK_DB = false;
  function workField(list, value) {
    if (!WORK_DB) return null;
    const open = (list || []).filter(w => w.status !== 'approved' || w.id === value);
    if (!open.length) return null;
    return field(T.workField, select('work_item_id', [['', T.workGeneral], ...open.map(w => [w.id, w.title])], value || ''), T.workFieldHint);
  }
  const workRec = f => (f.elements.work_item_id ? { work_item_id: val(f, 'work_item_id') || null } : {});
  // the list split into one group per work item, then General; no headings while nothing is linked
  function byWork(items, work, render) {
    const ids = new Set((work || []).map(w => w.id));
    if (!items.some(x => x.work_item_id && ids.has(x.work_item_id))) return h('div', { class: 'pdrlist' }, render(items));
    const groups = (work || []).map(w => [w, items.filter(x => x.work_item_id === w.id)]).filter(([, l]) => l.length)
      .map(([w, l]) => h('div', { class: 'pwgroup' }, h('h3', { class: 'pwghead' }, h('span', { text: w.title }), h('small', { text: ` · ${l.length}` }), pill(w.status, T.status[w.status] || w.status)),
        h('div', { class: 'pdrlist' }, render(l))));
    const rest = items.filter(x => !x.work_item_id || !ids.has(x.work_item_id));
    if (rest.length) groups.push(h('div', { class: 'pwgroup' }, h('h3', { class: 'pwghead' }, h('span', { text: T.workGeneral }), h('small', { text: ` · ${rest.length}` })),
      h('div', { class: 'pdrlist' }, render(rest))));
    return h('div', { class: 'pwgroups' }, groups);
  }
  // under a work item: how many submittals, RFIs and snags are filed there
  function workLinks(data, id) {
    const n = (l, open) => (l || []).filter(x => x.work_item_id === id && open(x)).length;
    const parts = [
      [n(data.submittals, () => true), T.tabSubmittals],
      [n(data.rfis, x => x.status !== 'closed'), T.workOpenRfis],
      [n(data.snags, x => x.status !== 'closed'), T.workOpenSnags]].filter(([c]) => c > 0);
    return parts.length ? h('small', { class: 'pworklinks', text: parts.map(([c, t]) => `${t}: ${c}`).join(' · ') }) : null;
  }
  function scopeData(data, pid) {
    if (!pid) return data;
    const mine = x => x.project_id === pid;
    const invoices = data.invoices.filter(mine);
    const ids = new Set(invoices.map(i => i.id));
    return Object.assign({}, data, { work: data.work.filter(mine), invoices, payments: data.payments.filter(x => ids.has(x.invoice_id)),
      docs: data.docs.filter(mine), requests: data.requests.filter(mine), dataRequests: data.dataRequests.filter(mine),
      updates: data.updates.filter(mine), submittals: data.submittals.filter(mine), milestones: data.milestones.filter(mine),
      rfis: data.rfis.filter(mine), variations: data.variations.filter(mine), snags: data.snags.filter(mine), messages: data.messages.filter(x => x.kind !== 'chat' || !x.project_id || mine(x)) });
  }
  function projPicker(key, onchange) {
    if (!PROJ.list.length) return null;
    const pick = select('project', [['', T.projAll], ...PROJ.list.map(p => [p.id,
      p.status === 'active' ? projName(p) : `${projName(p)} (${T.projStatus[p.status]})`])], PROJ.cur);
    pick.addEventListener('change', () => { PROJ.cur = pick.value; sessionStorageSet(key, pick.value); onchange(); });
    return h('div', { class: 'ppick pnoprint' }, field(T.projPick, pick));
  }
  function projectsSection(cid, canEdit, reload) {
    const rows = PROJ.list.map(p => {
      const row = h('tr', null,
        h('td', null, p.cover_path ? signedImg(p.cover_path, 'pcoverthumb', projName(p)) : null,
          h('b', { text: p.name }), p.name_ar ? h('small', { dir: 'rtl', text: p.name_ar }) : null),
        h('td', { text: p.location || '-' }),
        h('td', null, pill(p.status === 'active' ? 'in_progress' : p.status === 'completed' ? 'approved' : 'on_hold', T.projStatus[p.status])),
        canEdit ? h('td', { class: 'acts' }, editBtn(() => inlineEdit(row, 4, projFields(p), async (f, note) => {
          if (!val(f, 'name')) return msg(note, T.required);
          const cover = f.elements.cover && f.elements.cover.files[0];
          if (cover) { msg(note, T.uploading, true); const err = await saveCover(p, cover); if (err) return msg(note, err); }
          await saveEdit('projects', p.id, projRecord(f), note, reload);
        })), h('button', { class: 'linkbtn danger', type: 'button', text: T.remove, onclick: async () => {
          if (!win.confirm(T.projConfirmRemove)) return;
          const { error } = await sb.from('projects').delete().eq('id', p.id);
          if (error) return win.alert(T.failed);
          reload();
        } })) : null);
      return row;
    });
    return h('section', { class: 'psec pnoprint' }, h('h2', { text: T.projTitle }), h('p', { class: 'note', text: T.projLead }),
      canEdit ? opener(`+ ${T.projAdd}`, simpleForm(T.projAdd, projFields({}), async (f, note) => {
        if (!val(f, 'name')) return msg(note, T.required);
        const { data: made, error } = await sb.from('projects').insert(Object.assign({ client_id: cid }, projRecord(f))).select('*').single();
        if (error || !made) return msg(note, T.failed);
        const cover = f.elements.cover && f.elements.cover.files[0];
        if (cover) { msg(note, T.uploading, true); const err = await saveCover(made, cover); if (err) { msg(note, err); return false; } }
        reload(); return true;
      })) : null,
      table([T.projName, T.projLocation, T.colStatus, canEdit ? '' : null].filter(x => x !== null), rows, T.projEmpty));
  }
  const projFields = p => [
    field(T.projName, h('input', { name: 'name', required: true, maxlength: '200', value: p.name || '' })),
    field(T.projNameAr, h('input', { name: 'name_ar', dir: 'rtl', maxlength: '200', value: p.name_ar || '' })),
    field(T.projLocation, h('input', { name: 'location', maxlength: '200', value: p.location || '' })),
    field(T.colStatus, select('status', ['active', 'on_hold', 'completed'].map(k => [k, T.projStatus[k]]), p.status || 'active')),
    field(p.cover_path ? T.coverChange : T.coverAdd, h('input', { type: 'file', name: 'cover', accept: 'image/*' }), T.coverHint)
  ];
  // a project's cover photo, made lighter first; returns an error text or null
  async function saveCover(p, f) {
    if (!PHOTO_TYPES.test(f.type || '') && !/\.(jpe?g|png|webp|heic|heif)$/i.test(f.name || '')) return T.updPhotoBad;
    const blob = await shrinkPhoto(f, 1920, 0.82);
    const path = `clients/${p.client_id}/projects/${p.id}-${Date.now()}.jpg`;
    const up = await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false });
    if (up.error) return T.failed;
    const { error } = await sb.from('projects').update({ cover_path: path }).eq('id', p.id);
    if (error) { await sb.storage.from(BUCKET).remove([path]); return T.failed; }
    if (p.cover_path) await sb.storage.from(BUCKET).remove([p.cover_path]);
    return null;
  }
  // the banner at the top of a company page: the project's cover photo with the names over it
  function coverBanner(company, logoPath) {
    const p = projById(PROJ.cur) || (PROJ.list.length === 1 ? PROJ.list[0] : null);
    if (!p || !p.cover_path) return null;
    return h('div', { class: 'pcover pnoprint' }, signedImg(p.cover_path, 'pcoverimg', projName(p)),
      h('div', { class: 'pcovertext' }, logoImg(logoPath, company),
        h('div', null, h('span', { text: company }), h('b', { text: projName(p) }), p.location ? h('small', { text: p.location }) : null)));
  }
  const projRecord = f => ({ name: val(f, 'name'), name_ar: val(f, 'name_ar') || null, location: val(f, 'location') || null, status: val(f, 'status') });

  async function download(d, btn) {
    btn.disabled = true;
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(d.storage_path, 120, { download: d.file_name || true });
    btn.disabled = false;
    if (error || !data) return win.alert(T.failed);
    win.location.assign(data.signedUrl);
  }

  // company logos live in the private bucket, so each one is shown through a short-lived link
  const logoLinks = new Map();
  function logoImg(path, alt) {
    if (!path) return null;
    const img = h('img', { class: 'plogo', alt: alt || '', hidden: true });
    if (!logoLinks.has(path)) logoLinks.set(path, sb.storage.from(BUCKET).createSignedUrl(path, 3600).then(r => (r.data && r.data.signedUrl) || null, () => null));
    logoLinks.get(path).then(u => { if (u) { img.src = u; img.hidden = false; } });
    return img;
  }

  function signedImg(path, cls, alt) {
    const img = logoImg(path, alt);
    if (img) img.className = cls;
    return img;
  }

  // admin only: store a company logo and point the company at it; returns an error text or null
  const LOGO_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg' };
  async function saveLogo(clientId, f, oldPath) {
    const ext = LOGO_TYPES[f.type];
    if (!ext || f.size > 2 * 1024 * 1024) return T.logoBad;
    const path = `clients/${clientId}/logo-${Date.now()}.${ext}`;
    const up = await sb.storage.from(BUCKET).upload(path, f, { contentType: f.type, upsert: false });
    if (up.error) return T.failed;
    const { error } = await sb.from('clients').update({ logo_path: path }).eq('id', clientId);
    if (error) { await sb.storage.from(BUCKET).remove([path]); return T.failed; }
    if (oldPath) await sb.storage.from(BUCKET).remove([oldPath]);
    return null;
  }

  // a heading that only shows on paper, and the button that prints
  const printHead = (company, logoPath, heading) => h('div', { class: 'pprinthead' },
    h('div', { class: 'pplogos' }, siteLogo() ? h('img', { src: siteLogo(), alt: 'IM Engineering' }) : null, logoImg(logoPath, company)),
    h('div', null, h('b', { text: heading || T.summaryTitle }), company ? h('span', { text: company }) : null,
      h('small', { text: `${T.printedOn} ${fmtDate(new Date().toISOString())}` })));
  const printBtn = () => h('button', { class: 'btn line small pnoprint', type: 'button', text: T.printSummary, onclick: () => win.print() });

  // --- project timeline: dated milestones with a progress bar --------------------------
  const msState = m => (m.done_on ? 'done' : m.due_date && m.due_date < today() ? 'late' : 'next');
  // Each task (work item) has its own timeline of dated steps; steps with no task sit under "General".
  function timelineSection(data, canEdit, cid, reload) {
    const list = data.milestones || [];
    if (!list.length && !canEdit) return null;
    const work = data.work || [];
    const toggle = async (m, b) => {
      b.disabled = true;
      const { error } = await sb.from('milestones').update({ done_on: m.done_on ? null : today() }).eq('id', m.id);
      if (error) { b.disabled = false; return win.alert(T.failed); }
      reload();
    };
    const msEdit = (li, m) => {
      const before = [...li.childNodes];
      const note = h('small', { class: 'pmsg' });
      const f = h('form', { class: 'pform pinline', novalidate: true }, h('div', { class: 'pinlinegrid' }, msFields(m, work)),
        h('div', { class: 'pcrow acts' }, h('button', { class: 'btn small', type: 'submit', text: T.save }),
          h('button', { class: 'linkbtn', type: 'button', text: T.cancel, onclick: () => clear(li).append(...before) }), note));
      f.addEventListener('submit', async e => {
        e.preventDefault();
        if (!val(f, 'title')) return msg(note, T.required);
        await saveEdit('milestones', m.id, msRecord(f, work), note, reload);
      });
      clear(li).append(f);
    };
    const item = m => {
      const st = msState(m);
      const li = h('li', { class: `pms ${st}` },
        h('span', { class: 'pmsdot', 'aria-hidden': 'true' }),
        h('div', { class: 'pmsbody' },
          h('div', { class: 'pmshead' }, h('b', { text: m.title }), m.work_item_id ? null : projTag(m.project_id)),
          h('small', { text: st === 'done' ? `${T.msDoneOn} ${fmtDate(m.done_on)}` : m.due_date ? `${T.msDue} ${fmtDate(m.due_date)}` : T.msNoDate }),
          st === 'late' ? pill('overdue', T.msLate) : st === 'done' ? pill('approved', T.msDone) : null),
        canEdit ? h('div', { class: 'acts pnoprint' },
          h('button', { class: 'btn line small', type: 'button', text: m.done_on ? T.msUndo : T.msMarkDone, onclick: e => toggle(m, e.currentTarget) }),
          editBtn(() => msEdit(li, m)),
          h('button', { class: 'linkbtn danger', type: 'button', text: T.remove, onclick: async () => {
            if (!win.confirm(T.confirmRemove)) return;
            const { error } = await sb.from('milestones').delete().eq('id', m.id);
            if (error) return win.alert(T.failed);
            reload();
          } })) : null);
      return li;
    };
    // one card per task that has steps, then the steps with no task
    const groups = work.filter(w => list.some(m => m.work_item_id === w.id)).map(w => [w, list.filter(m => m.work_item_id === w.id)]);
    const loose = list.filter(m => !m.work_item_id || !work.some(w => w.id === m.work_item_id));
    if (loose.length) groups.push([null, loose]);
    const card = (w, ms) => {
      const done = ms.filter(m => m.done_on).length;
      const p = Math.round((done / ms.length) * 100);
      const nextOne = ms.find(m => !m.done_on);
      return h('div', { class: 'ptltask' },
        h('div', { class: 'pdline' }, h('h3', null, w ? w.title : T.msGeneral, w ? projTag(w.project_id) : null),
          h('b', { dir: 'ltr', text: `${done} / ${ms.length} · ${p}%` })),
        barLine(p),
        nextOne ? h('p', { class: 'note', text: `${T.msNext}: ${nextOne.title}${nextOne.due_date ? ` · ${fmtDate(nextOne.due_date)}` : ''}` }) : h('p', { class: 'note', text: T.msAllDone }),
        h('ol', { class: 'pmslist' }, ms.map(item)));
    };
    return h('section', { class: 'psec' },
      h('h2', { text: T.msTitle }), h('p', { class: 'note', text: T.msLeadTasks }),
      canEdit ? opener(`+ ${T.msAdd}`, simpleForm(T.msAdd, msFields({}, work), async (f, note) => {
        if (!val(f, 'title')) return msg(note, T.required);
        const { error } = await sb.from('milestones').insert(Object.assign({ client_id: cid }, msRecord(f, work)));
        if (error) return msg(note, T.failed);
        reload(); return true;
      })) : null,
      groups.length ? h('div', { class: 'ptltasks' }, groups.map(([w, ms]) => card(w, ms))) : h('p', { class: 'pempty', text: T.msEmpty }));
  }
  const msFields = (m, work) => [
    (work || []).length ? field(T.msTask, select('work_item_id', [['', T.msGeneral], ...work.map(w => [w.id, w.title])], m.work_item_id || '')) : null,
    field(T.msName, h('input', { name: 'title', required: true, maxlength: '200', value: m.title || '' })),
    field(T.msDue, h('input', { type: 'date', name: 'due_date', value: m.due_date || '' })),
    m.id ? field(T.msDoneOn, h('input', { type: 'date', name: 'done_on', value: m.done_on || '' })) : null,
    projField(m.id ? (m.project_id || '') : undefined)
  ];
  // a step on a task takes the task's project
  const msRecord = (f, work) => {
    const wid = f.elements.work_item_id ? val(f, 'work_item_id') || null : undefined;
    const w = wid ? (work || []).find(x => x.id === wid) : null;
    return Object.assign({ title: val(f, 'title'), due_date: val(f, 'due_date') || null },
      f.elements.done_on ? { done_on: val(f, 'done_on') || null } : {}, projRec(f),
      wid !== undefined ? { work_item_id: wid } : {}, w ? { project_id: w.project_id || null } : {});
  };

  // --- statement of account: invoices and payments in date order with a running balance ----
  // One table per currency. Cancelled invoices are left out. Opens in place of the tab, ready to print.
  function statementView(panelEl, data, company, logoPath, back) {
    const live = data.invoices.filter(i => !i.cancelled);
    const curOf = i => i.currency || 'EGP';
    const invById = new Map(data.invoices.map(i => [i.id, i]));
    const currencies = [...new Set(live.map(curOf))];
    const blocks = currencies.map(c => {
      const lines = [];
      live.filter(i => curOf(i) === c).forEach(i => lines.push({ d: i.issue_date, k: 0, inv: i, amt: Number(i.amount) }));
      data.payments.filter(pm => { const i = invById.get(pm.invoice_id); return i && !i.cancelled && curOf(i) === c; })
        .forEach(pm => lines.push({ d: pm.paid_on, k: 1, pay: pm, inv: invById.get(pm.invoice_id), amt: Number(pm.amount) }));
      lines.sort((a, b) => String(a.d).localeCompare(String(b.d)) || a.k - b.k);
      let bal = 0, inSum = 0, paySum = 0;
      const rows = lines.map(l => {
        if (l.k === 0) { bal += l.amt; inSum += l.amt; } else { bal -= l.amt; paySum += l.amt; }
        const desc = l.k === 0
          ? `${T.stInvoice} ${l.inv.invoice_no}${l.inv.description ? ` · ${l.inv.description}` : ''}${l.inv.due_date ? ` (${T.colDue} ${fmtDate(l.inv.due_date)})` : ''}`
          : `${T.stPayment} · ${T.stForInvoice} ${l.inv.invoice_no}${l.pay.method ? ` · ${l.pay.method}` : ''}${l.pay.reference ? ` · ${l.pay.reference}` : ''}`;
        return h('tr', null, h('td', { text: fmtDate(l.d) }), h('td', { text: desc }),
          h('td', { class: 'num', dir: 'ltr', text: l.k === 0 ? fmtNum(l.amt) : '' }),
          h('td', { class: 'num', dir: 'ltr', text: l.k === 1 ? fmtNum(l.amt) : '' }),
          h('td', { class: 'num', dir: 'ltr', text: fmtNum(bal) }));
      });
      const overdue = live.filter(i => curOf(i) === c).filter(i => {
        const paid = data.payments.filter(pm => pm.invoice_id === i.id).reduce((a, pm) => a + Number(pm.amount), 0);
        return invoiceState(i, paid) === 'overdue';
      });
      return h('div', { class: 'pstmtblock' },
        currencies.length > 1 ? h('h3', { text: `${T.stCurrency}: ${curLabel(c)}` }) : null,
        table([T.colDate, T.stDetails, `${T.stInvoiced} (${curLabel(c)})`, `${T.stPaid} (${curLabel(c)})`, `${T.stBalance} (${curLabel(c)})`], rows, T.invEmpty),
        h('div', { class: 'pstats pstmttotals' },
          [[T.sumInvoiced, money(inSum, c)], [T.sumPaid, money(paySum, c)], [T.sumDue, money(bal, c), bal > 0.004]]
            .map(([k, v, red]) => h('div', { class: red ? 'due' : null }, h('span', { text: k }), h('b', { dir: 'ltr', text: v })))),
        overdue.length ? h('p', { class: 'pmsg err', text: `${T.stOverdue}: ${overdue.map(i => i.invoice_no).join(', ')}` }) : null);
    });
    const pname = projName(projById(PROJ.cur));
    clear(panelEl).append(
      printHead(pname ? `${company} · ${pname}` : company, logoPath, T.stTitle),
      h('div', { class: 'ptitlebar pnoprint' }, h('h2', null, T.stTitle, h('small', { class: 'pprojname', text: pname ? `${company} · ${pname}` : company })),
        h('div', { class: 'acts' },
          h('button', { class: 'btn red small', type: 'button', text: T.stPrint, onclick: () => win.print() }),
          h('button', { class: 'btn line small', type: 'button', text: T.stBack, onclick: back }))),
      h('p', { class: 'note', text: `${T.stAsOf} ${fmtDate(today())}` }),
      ...(currencies.length ? blocks : [h('p', { class: 'pempty', text: T.invEmpty })]));
    win.scrollTo(0, 0);
  }
  const statementBtn = onclick => h('button', { class: 'btn line small pnoprint', type: 'button', text: T.stOpen, onclick });

  // progress for a set of work items: average of everything that is not on hold
  function progressOf(work) {
    const live = work.filter(w => w.status !== 'on_hold');
    const avg = live.length ? live.reduce((a, w) => a + (w.status === 'approved' ? 100 : pct(w.progress)), 0) / live.length : 0;
    const count = s => work.filter(w => w.status === s).length;
    return { avg: Math.round(avg), total: work.length, active: work.filter(w => w.status !== 'approved').length,
      byStatus: STATUSES.map(s => [s, count(s)]).filter(([, n]) => n) };
  }

  // the work dashboard: overall progress, how many items are where, and each open item with its bar
  function workDashboard(work, opts = {}) {
    const p = progressOf(work);
    if (!work.length) return h('p', { class: 'pempty', text: T.workEmpty });
    const open = work.filter(w => w.status !== 'approved')
      .sort((a, b) => (a.status === 'on_hold') - (b.status === 'on_hold') || pct(b.progress) - pct(a.progress));
    const items = (opts.limit ? open.slice(0, opts.limit) : open).map(w => h('li', null,
      h('div', { class: 'pdline' }, h('b', { text: w.title }), pill(w.status, T.status[w.status] || w.status)),
      h('div', { class: 'pdline' }, barLine(w.progress), h('span', { class: 'pdpct', dir: 'ltr', text: `${pct(w.progress)}%` }))));
    return h('div', { class: 'pdash' },
      h('div', { class: 'pdprog' },
        h('span', { class: 'plabel', text: T.overallProgress }),
        h('b', { class: 'pbig', dir: 'ltr', text: `${p.avg}%` }), barLine(p.avg, true),
        h('p', { class: 'pdcounts' }, p.byStatus.map(([s, n]) => pill(s, `${T.status[s]}: ${n}`)))),
      h('div', { class: 'pdlist' },
        h('span', { class: 'plabel', text: `${T.activeWork} (${open.length})` }),
        items.length ? h('ul', null, items) : h('p', { class: 'pempty', text: T.allDone }),
        opts.limit && open.length > opts.limit ? h('small', { class: 'pmore', text: T.moreItems.replace('{n}', open.length - opts.limit) }) : null));
  }

  // the parts a client sees, also used read-only by the team
  function summary(data) {
    const live = data.invoices.filter(i => !i.cancelled);
    const fees = sums(data.work, w => w.fee || 0);
    const invoiced = sums(live, i => i.amount);
    const paid = sums(data.payments, p => p.amount, p => (data.invoices.find(i => i.id === p.invoice_id) || {}).currency || 'EGP');
    const due = new Map(invoiced);
    paid.forEach((v, c) => due.set(c, (due.get(c) || 0) - v));
    const hasDue = [...due.values()].some(v => v > 0.004);
    return h('div', { class: 'pstats' },
      [[T.sumFees, showSums(fees)], [T.sumInvoiced, showSums(invoiced)], [T.sumPaid, showSums(paid)], [T.sumDue, showSums(due), hasDue]]
        .map(([k, v, red]) => h('div', { class: red ? 'due' : null }, h('span', { text: k }), h('b', { dir: 'ltr', text: v }))));
  }

  // Edit a saved row in place: the row turns into a small form with Save and Cancel.
  function inlineEdit(row, colspan, fields, onsave) {
    const before = [...row.childNodes];
    const restore = () => clear(row).append(...before);
    const note = h('small', { class: 'pmsg' });
    const btn = h('button', { class: 'btn small', type: 'submit', text: T.save });
    const f = h('form', { class: 'pform pinline', novalidate: true }, h('div', { class: 'pinlinegrid' }, fields),
      h('div', { class: 'pcrow acts' }, btn, h('button', { class: 'linkbtn', type: 'button', text: T.cancel, onclick: restore }), note));
    f.addEventListener('submit', async e => {
      e.preventDefault();
      btn.disabled = true;
      await onsave(f, note);
      btn.disabled = false;
    });
    clear(row).append(h('td', { colspan: String(colspan), class: 'pinlinecell' }, f));
    const first = f.querySelector('input,select,textarea');
    if (first) first.focus();
  }
  const editBtn = onclick => h('button', { class: 'btn line small pedit', type: 'button', text: T.edit, onclick });

  const workFields = (w, hideFee) => [
    field(T.workName, h('input', { name: 'title', required: true, value: w.title || '' })),
    field(T.workDetails, h('input', { name: 'details', value: w.details || '' })),
    hideFee ? null : h('div', { class: 'row2' },
      field(T.fee, h('input', { name: 'fee', inputmode: 'decimal', dir: 'ltr', value: w.fee != null ? String(w.fee) : '' })),
      field(T.currency, select('currency', CURRENCIES.map(c => [c, curLabel(c)]), w.currency || 'EGP'))),
    field(T.startDate, h('input', { name: 'start_date', type: 'date', value: w.start_date || '' })),
    projField(w.id ? (w.project_id || '') : undefined)
  ];
  const workRecord = (f, hideFee) => {
    const rec = Object.assign({ title: val(f, 'title'), details: val(f, 'details') || null, start_date: val(f, 'start_date') || null }, projRec(f));
    if (!hideFee) { rec.fee = val(f, 'fee') ? num(val(f, 'fee')) : null; rec.currency = val(f, 'currency'); }
    return rec;
  };
  const invoiceFields = (i, data) => [
    h('div', { class: 'row2' },
      field(T.invNo, h('input', { name: 'invoice_no', required: true, dir: 'ltr', value: i.invoice_no || '' })),
      field(T.forWork, select('work_item_id', [['', T.none], ...data.work.map(w => [w.id, w.title])], i.work_item_id || ''))),
    field(T.colDesc, h('input', { name: 'description', value: i.description || '' })),
    h('div', { class: 'row2' },
      field(T.issueDate, h('input', { name: 'issue_date', type: 'date', value: i.issue_date || today() })),
      field(T.dueDate, h('input', { name: 'due_date', type: 'date', value: i.due_date || '' }))),
    projField(i.project_id || ''),
    h('div', { class: 'row2' },
      field(T.amount, h('input', { name: 'amount', inputmode: 'decimal', required: true, dir: 'ltr', value: i.amount != null ? String(i.amount) : '' })),
      field(T.currency, select('currency', CURRENCIES.map(c => [c, curLabel(c)]), i.currency || 'EGP')))
  ];
  const invoiceRecord = f => ({ invoice_no: val(f, 'invoice_no'), work_item_id: val(f, 'work_item_id') || null,
    description: val(f, 'description') || null, issue_date: val(f, 'issue_date') || today(),
    due_date: val(f, 'due_date') || null, amount: num(val(f, 'amount')), currency: val(f, 'currency'), ...projRec(f) });
  const paymentFields = (p, data) => [
    field(T.forInvoice, select('invoice_id', data.invoices.filter(i => !i.cancelled || i.id === p.invoice_id)
      .map(i => [i.id, `${i.invoice_no} · ${money(i.amount, i.currency)}`]), p.invoice_id || '')),
    h('div', { class: 'row2' },
      field(T.amount, h('input', { name: 'amount', inputmode: 'decimal', required: true, dir: 'ltr', value: p.amount != null ? String(p.amount) : '' })),
      field(T.paidOn, h('input', { name: 'paid_on', type: 'date', value: p.paid_on || today() }))),
    h('div', { class: 'row2' },
      field(T.method, h('input', { name: 'method', placeholder: AR ? 'تحويل بنكي' : 'Bank transfer', value: p.method || '' })),
      field(T.reference, h('input', { name: 'reference', dir: 'ltr', value: p.reference || '' })))
  ];
  const paymentRecord = f => ({ invoice_id: val(f, 'invoice_id'), amount: num(val(f, 'amount')),
    paid_on: val(f, 'paid_on') || today(), method: val(f, 'method') || null, reference: val(f, 'reference') || null });
  const saveEdit = async (table, id, rec, note, reload) => {
    const { error } = await sb.from(table).update(rec).eq('id', id);
    if (error) return msg(note, T.failed);
    reload();
  };

  function workRows(data, editable, reload, hideFee) {
    return data.work.map(w => {
      const cells = [
        h('td', null, h('b', { text: w.title }), w.details ? h('small', { text: w.details }) : null, projTag(w.project_id), workLinks(data, w.id)),
        h('td', null, editable ? null : pill(w.status, T.status[w.status] || w.status)),
        h('td', { class: 'ptdprog' }, h('div', { class: 'pbarline' }, h('i', { style: `width:${w.progress || 0}%` })), h('small', { text: `${w.progress || 0}%` })),
        hideFee ? null : h('td', { class: 'num', dir: 'ltr', text: w.fee != null ? money(w.fee, w.currency) : '-' }),
        h('td', { text: fmtDate(w.submitted_on) }),
        h('td', { text: fmtDate(w.approved_on) })
      ];
      let row = null;
      if (editable) {
        const st = select('status', STATUSES.map(s => [s, T.status[s]]), w.status);
        const pr = h('input', { type: 'number', min: '0', max: '100', step: '5', value: String(w.progress || 0), class: 'pnum' });
        cells[1].append(st);
        cells[2].prepend(pr);
        cells.push(h('td', { class: 'acts' },
          h('button', { class: 'btn line small', type: 'button', text: T.save, onclick: async () => {
            const patch = { status: st.value, progress: Math.min(100, Math.max(0, parseInt(pr.value, 10) || 0)), updated_at: new Date().toISOString() };
            if (st.value === 'submitted' && !w.submitted_on) patch.submitted_on = today();
            if (st.value === 'approved') { if (!w.approved_on) patch.approved_on = today(); if (!w.submitted_on) patch.submitted_on = today(); patch.progress = 100; }
            const { error } = await sb.from('work_items').update(patch).eq('id', w.id);
            if (error) return win.alert(T.failed);
            reload();
          } }),
          editBtn(() => inlineEdit(row, cells.filter(Boolean).length, workFields(w, hideFee), async (f, note) => {
            const rec = workRecord(f, hideFee);
            if (!rec.title || Number.isNaN(rec.fee)) return msg(note, T.required);
            await saveEdit('work_items', w.id, Object.assign(rec, { updated_at: new Date().toISOString() }), note, reload);
          })),
          h('button', { class: 'linkbtn danger', type: 'button', text: T.remove, onclick: async () => {
            if (!win.confirm(T.confirmRemove)) return;
            const { error } = await sb.from('work_items').delete().eq('id', w.id);
            if (error) return win.alert(T.failed);
            reload();
          } })));
      }
      row = h('tr', null, cells);
      return row;
    });
  }

  // optional copy of an invoice (PDF or picture), kept in clients/<company>/invoices/
  const INV_TYPES = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg' };
  const invFileOk = f => !!INV_TYPES[f.type] && f.size <= 20 * 1024 * 1024;
  async function saveInvoiceFile(inv, raw) {
    if (!invFileOk(raw)) return T.invFileBad;
    const f = await lighter(raw);
    const path = `clients/${inv.client_id}/invoices/${inv.id}-${Date.now()}.${INV_TYPES[f.type]}`;
    const up = await sb.storage.from(BUCKET).upload(path, f, { contentType: f.type, upsert: false });
    if (up.error) return T.failed;
    const { error } = await sb.from('invoices').update({ file_path: path }).eq('id', inv.id);
    if (error) { await sb.storage.from(BUCKET).remove([path]); return T.failed; }
    if (inv.file_path) await sb.storage.from(BUCKET).remove([inv.file_path]);
    return null;
  }
  const invFileName = i => `${safeName(i.invoice_no)}.${(i.file_path || '').split('.').pop() || 'pdf'}`;

  let invoicing = null;
  let documenting = null;
  let receipting = null;
  const billingCtx = () => ({ win, sb, h, clear, table, section, field, select, msg, money, fmtDate, today, pill,
    safeName, loadingEl, getClients, instapay, siteLogo, invoiceState, sums, showSums, lang, currencies: CURRENCIES, curLabel, printHead });
  const invoices = () => invoicing || (invoicing = makeInvoices(billingCtx()));
  const documents = () => documenting || (documenting = makeDocuments(billingCtx(), invoices()));
  const receipts = () => receipting || (receipting = makeReceipts(billingCtx()));
  let trading = null;
  let tradingGo = () => {}; // moves to another tab; set each time the team view is drawn
  // the admin's Business tab holds invoices, quotations, contracts, expenses and the statements
  const business = () => trading || (trading = makeBusiness(billingCtx(), {
    invoices: el => invoices().tab(el, { readOnly: false }), documents: (el, kind) => documents().tab(el, kind),
    owes: el => tabMoney(el, k => tradingGo(k)), signing: makeSigning(billingCtx()) }));
  // open an invoice, quotation or contract from a notification or an email link; row rules decide who may
  const openRef = async ref => {
    const m = /^(?:doc:)?(invoice|quote|contract)-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(ref || '');
    if (!m) return false;
    const { data: row } = await sb.from(m[1] === 'invoice' ? 'invoices' : 'billing_docs').select('*').eq('id', m[2]).maybeSingle();
    if (!row) return false;
    if (m[1] !== 'invoice') { documents().openDocument(row); return true; }
    const [p, c] = await Promise.all([sb.from('payments').select('*').eq('invoice_id', row.id),
      sb.from('clients').select('*').eq('id', row.client_id).maybeSingle()]);
    invoices().openCertificate(row, (p && p.data) || [], c && c.data);
    return true;
  };
  const openDocLink = () => {
    try {
      const u = new URL(win.location.href);
      const ref = u.searchParams.get('doc');
      if (!ref) return;
      u.searchParams.delete('doc');
      win.history.replaceState(null, '', u.pathname + u.search + u.hash);
      openRef(ref).catch(() => {});
    } catch (e) { /* a broken link just opens the portal */ }
  };
  function invoiceRows(data, editable, reload) {
    return data.invoices.map(i => {
      const paid = data.payments.filter(p => p.invoice_id === i.id).reduce((a, p) => a + Number(p.amount), 0);
      const st = invoiceState(i, paid);
      const bal = i.cancelled ? 0 : Math.max(0, Number(i.amount) - paid);
      const row = h('tr', null,
        h('td', null, h('b', { dir: 'ltr', text: i.invoice_no }),
          i.file_path ? h('button', { class: 'linkbtn pinvfile', type: 'button', text: T.invFileOpen,
            onclick: e => download({ storage_path: i.file_path, file_name: invFileName(i) }, e.currentTarget) }) : null,
          h('button', { class: 'linkbtn pinvfile', type: 'button', text: invoices().viewLabel, onclick: async () => {
            const { data: c } = await sb.from('clients').select('*').eq('id', i.client_id).maybeSingle();
            invoices().openCertificate(i, data.payments, c);
          } })),
        h('td', null, i.description || '-', projTag(i.project_id)),
        h('td', { text: fmtDate(i.issue_date) }),
        h('td', { text: fmtDate(i.due_date) }),
        h('td', { class: 'num', dir: 'ltr', text: money(i.amount, i.currency) }),
        h('td', { class: 'num', dir: 'ltr', text: money(paid, i.currency) }),
        h('td', { class: 'num', dir: 'ltr', text: money(bal, i.currency) }),
        h('td', null, pill(st, T.inv[st]), payCell(i, bal, editable, reload, () => row)),
        editable ? h('td', { class: 'acts' }, (() => {
          const pick = h('input', { type: 'file', accept: Object.keys(INV_TYPES).join(','), hidden: true });
          pick.addEventListener('change', async () => {
            const f = pick.files[0];
            if (!f) return;
            const err = await saveInvoiceFile(i, f);
            if (err) return win.alert(err);
            reload();
          });
          return [editBtn(() => {
            const cancelBox = h('input', { type: 'checkbox', name: 'cancelled', checked: i.cancelled ? true : null });
            inlineEdit(row, 9, [...invoiceFields(i, data),
              h('label', { class: 'pcheck' }, cancelBox, T.invCancelled)], async (f, note) => {
              const rec = invoiceRecord(f);
              if (!rec.invoice_no || !(rec.amount > 0)) return msg(note, T.required);
              rec.cancelled = cancelBox.checked;
              await saveEdit('invoices', i.id, rec, note, reload);
            });
          }), pick, h('button', { class: 'linkbtn', type: 'button', text: i.file_path ? T.invFileReplace : T.invFileAttach, onclick: () => pick.click() })];
        })(), h('button', { class: 'linkbtn danger', type: 'button', text: T.remove, onclick: async () => {
          if (!win.confirm(T.invRemoveAsk)) return;
          const { error } = await sb.from('invoices').delete().eq('id', i.id);
          if (error) return win.alert(T.failed);
          reload();
        } })) : null);
      return row;
    });
  }

  // InstaPay: the company's link, address and QR, read once
  let instapayCfg = null;
  const instapay = async () => {
    if (instapayCfg) return instapayCfg;
    const { data, error } = await sb.from('portal_config').select('instapay_link, instapay_address, instapay_qr').maybeSingle();
    instapayCfg = (!error && data) || {};
    return instapayCfg;
  };
  // under an invoice's status: "Pay with InstaPay" for its client; for the team, the client's note that they paid
  function payCell(i, bal, editable, reload, rowOf) {
    if (i.cancelled || !(bal > 0)) return null;
    if (!isClientView) {
      if (!i.paid_notice_at) return null;
      return h('div', { class: 'ppaidnote' }, h('span', { class: 'pill wait', text: T.ipClientSays }),
        i.paid_proof_path ? h('button', { class: 'linkbtn', type: 'button', text: T.ipProof,
          onclick: e => download({ storage_path: i.paid_proof_path, file_name: `payment-${i.invoice_no}` }, e.currentTarget) }) : null);
    }
    if (i.paid_notice_at) return h('span', { class: 'note ppaidnote', text: T.ipSent });
    const box = h('div', { class: 'ppaycell' });
    instapay().then(c => {
      if (!c.instapay_link && !c.instapay_address && !c.instapay_qr) return;
      box.append(h('button', { class: 'btn small pinstapay', type: 'button', text: T.ipPay, onclick: () => openPay(i, bal, c, reload, rowOf()) }));
    }, () => {});
    return box;
  }
  function openPay(i, bal, c, reload, row) {
    const next = row.nextElementSibling;
    if (next && next.classList.contains('ppayrow')) { next.remove(); return; }
    const note = h('p', { class: 'pmsg' });
    const shot = h('input', { type: 'file', accept: 'image/*,application/pdf', name: 'proof' });
    const btn = h('button', { class: 'btn red small', type: 'submit', text: T.ipPaid });
    const copy = c.instapay_address ? h('button', { class: 'linkbtn', type: 'button', text: T.copy, onclick: async e => {
      try { await win.navigator.clipboard.writeText(c.instapay_address); e.currentTarget.textContent = T.copied; } catch (err) { /* ignore */ }
    } }) : null;
    const form = h('form', { class: 'pform pnodraft ppayform', novalidate: true, onsubmit: async e => {
      e.preventDefault(); msg(note, '');
      const f = shot.files && shot.files[0];
      if (!f) return msg(note, T.ipNeedShot);
      if (f.size > 50 * 1024 * 1024) return msg(note, T.tooBig || T.failed);
      btn.disabled = true; msg(note, T.ipSending, true);
      const file = await lighter(f);
      const path = `clients/${i.client_id}/payments/${Date.now()}-${safeName(file.name || 'payment.jpg')}`;
      const up = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
      if (up.error) { btn.disabled = false; return msg(note, T.failed); }
      const { error } = await sb.rpc('portal_paid_notice', { p_invoice: i.id, p_proof: path });
      btn.disabled = false;
      if (error) { await sb.storage.from(BUCKET).remove([path]); return msg(note, T.failed); }
      msg(note, T.ipThanks, true);
      if (reload) win.setTimeout(reload, 900);
    } },
      h('p', { class: 'lead', text: T.ipAmount.replace('{a}', money(bal, i.currency)).replace('{n}', i.invoice_no) }),
      h('div', { class: 'ppayways' },
        c.instapay_qr ? h('img', { class: 'pqr', src: c.instapay_qr, alt: T.ipQrAlt, width: '180', height: '180' }) : null,
        h('div', null,
          c.instapay_link ? h('a', { class: 'btn pinstapay', href: c.instapay_link, target: '_blank', rel: 'noopener', text: T.ipOpen }) : null,
          c.instapay_address ? h('p', null, h('span', { class: 'note', text: T.ipAddress + ' ' }), h('b', { dir: 'ltr', text: c.instapay_address }), ' ', copy) : null,
          h('p', { class: 'note', text: T.ipSteps }))),
      h('label', null, T.ipShot, shot), btn, note);
    const cols = row.children.length;
    row.after(h('tr', { class: 'ppayrow' }, h('td', { colspan: String(cols) }, form)));
  }

  // what a client still owes, per currency
  function balances(data) {
    const out = new Map();
    data.invoices.filter(i => !i.cancelled).forEach(i => {
      const paid = data.payments.filter(p => p.invoice_id === i.id).reduce((a, p) => a + Number(p.amount), 0);
      const bal = Math.max(0, Number(i.amount) - paid);
      if (bal > 0) out.set(i.currency || 'EGP', (out.get(i.currency || 'EGP') || 0) + bal);
    });
    return out;
  }
  // Pay tab (clients): the full balance or an amount they choose, through InstaPay, then the screenshot
  async function tabPay(panel, data, me, reload, openSupport) {
    clear(panel).append(loadingEl());
    const c = await instapay();
    const owed = balances(data);
    const curs = [...owed.keys()];
    const cur = curs[0] || 'EGP';
    const full = owed.get(cur) || 0;
    const note = h('p', { class: 'pmsg' });
    const unpaid = data.invoices.filter(i => !i.cancelled && Number(i.amount) > data.payments.filter(p => p.invoice_id === i.id).reduce((a, p) => a + Number(p.amount), 0));
    const choice = name => h('input', { type: 'radio', name: 'pay_kind', value: name });
    const rFull = choice('full'), rCustom = choice('custom');
    const amt = h('input', { type: 'number', name: 'amount', min: '1', step: '0.01', inputmode: 'decimal', dir: 'ltr', placeholder: '0' });
    const invSel = select('invoice', [['', T.payAnyInvoice], ...unpaid.map(i => [i.id, `${i.invoice_no}${i.description ? ' - ' + i.description : ''}`])], '');
    const amountNow = () => (rFull.checked ? full : Number(amt.value || 0));
    const sync = () => { amt.disabled = !rCustom.checked; if (rCustom.checked) amt.focus(); };
    rFull.addEventListener('change', sync); rCustom.addEventListener('change', sync);
    if (full > 0) rFull.checked = true; else rCustom.checked = true;
    const shot = h('input', { type: 'file', accept: 'image/*,application/pdf', name: 'proof' });
    const paidBtn = h('button', { class: 'btn red', type: 'submit', text: T.ipPaid });
    const copyAddr = c.instapay_address ? h('button', { class: 'linkbtn', type: 'button', text: T.copy, onclick: async e => {
      try { await win.navigator.clipboard.writeText(c.instapay_address); e.currentTarget.textContent = T.copied; } catch (err) { /* ignore */ }
    } }) : null;
    const step2 = h('div', { class: 'ppaystep', hidden: true });
    const payBtn = h('button', { class: 'btn pinstapay', type: 'button', text: T.ipPay, onclick: () => {
      msg(note, '');
      const a = amountNow();
      if (!(a > 0)) return msg(note, T.payNeedAmount);
      payShown.textContent = T.payToSend.replace('{a}', money(a, cur));
      step2.hidden = false;
      if (c.instapay_link) win.open(c.instapay_link, '_blank', 'noopener');
      step2.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } });
    const payShown = h('p', { class: 'lead' });
    const form = h('form', { class: 'pform pnodraft ppaytab', novalidate: true, onsubmit: async e => {
      e.preventDefault(); msg(note, '');
      const a = amountNow();
      if (!(a > 0)) return msg(note, T.payNeedAmount);
      const f = shot.files && shot.files[0];
      if (!f) return msg(note, T.ipNeedShot);
      if (f.size > 50 * 1024 * 1024) return msg(note, T.tooBig);
      paidBtn.disabled = true; msg(note, T.ipSending, true);
      const file = await lighter(f);
      const path = `clients/${me.client_id}/payments/${Date.now()}-${safeName(file.name || 'payment.jpg')}`;
      const up = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
      if (up.error) { paidBtn.disabled = false; return msg(note, T.failed); }
      const { error } = await sb.rpc('portal_pay_notice', { p_amount: a, p_currency: cur, p_invoice: invSel.value || null, p_project: PROJ.cur || null, p_proof: path });
      paidBtn.disabled = false;
      if (error) { await sb.storage.from(BUCKET).remove([path]); return msg(note, T.failed); }
      clear(form).append(h('p', { class: 'pmsg ok', text: T.ipThanks }));
      if (reload) win.setTimeout(reload, 1500);
    } },
      h('div', { class: 'ppaysum' }, h('span', { class: 'note', text: T.payOwed }), h('b', { dir: 'ltr', text: money(full, cur) }),
        curs.length > 1 ? h('span', { class: 'note', text: curs.slice(1).map(k => money(owed.get(k), k)).join(' · ') }) : null),
      h('fieldset', { class: 'ppaykind' }, h('legend', { text: T.payHowMuch }),
        h('label', { class: 'pcheck' }, rFull, T.payFull.replace('{a}', money(full, cur))),
        h('label', { class: 'pcheck' }, rCustom, T.payCustom), h('label', null, T.payAmount + ` (${curLabel(cur)})`, amt)),
      unpaid.length ? field(T.payForInvoice, invSel) : null,
      payBtn,
      step2, note);
    step2.append(payShown,
      h('div', { class: 'ppayways' },
        c.instapay_qr ? h('img', { class: 'pqr', src: c.instapay_qr, alt: T.ipQrAlt, width: '180', height: '180' }) : null,
        h('div', null,
          c.instapay_link ? h('a', { class: 'btn line small', href: c.instapay_link, target: '_blank', rel: 'noopener', text: T.ipOpen }) : null,
          c.instapay_address ? h('p', null, h('span', { class: 'note', text: T.ipAddress + ' ' }), h('b', { dir: 'ltr', text: c.instapay_address }), ' ', copyAddr) : null,
          h('p', { class: 'note', text: T.paySteps }))),
      h('label', null, T.ipShot, shot), paidBtn);
    sync();
    const sent = data.payNotices.slice(0, 10);
    clear(panel).append(section(T.tabPay,
      !c.instapay_link && !c.instapay_address && !c.instapay_qr ? [h('p', { class: 'note', text: T.payNotReady }),
        openSupport ? h('button', { class: 'btn line small', type: 'button', text: T.tabSupport, onclick: openSupport }) : null] : form,
      sent.length ? h('div', { class: 'ppaysent' }, h('h3', { text: T.paySentTitle }),
        table([T.colAdded, T.payAmount, T.colStatus], sent.map(n => h('tr', null, h('td', { text: fmtDate(n.created_at) }),
          h('td', { class: 'num', dir: 'ltr', text: money(n.amount, n.currency) }),
          h('td', null, pill(n.handled ? 'paid' : 'wait', n.handled ? T.payChecked : T.payWaiting)))), '-')) : null));
  }
  // team: payments clients say they sent, with their screenshots
  function payNoticesSection(data, reload) {
    const rows = data.payNotices.map(n => {
      const inv = data.invoices.find(i => i.id === n.invoice_id);
      return h('tr', null, h('td', { text: fmtDate(n.created_at) }),
        h('td', { class: 'num', dir: 'ltr', text: money(n.amount, n.currency) }),
        h('td', null, h('span', { dir: 'ltr', text: inv ? inv.invoice_no : '-' }), projTag(n.project_id)),
        h('td', { dir: 'ltr', text: n.sent_by }),
        h('td', null, pill(n.handled ? 'paid' : 'wait', n.handled ? T.payChecked : T.payWaiting)),
        h('td', { class: 'acts' },
          h('button', { class: 'linkbtn', type: 'button', text: T.ipProof,
            onclick: e => download({ storage_path: n.proof_path, file_name: `payment-${fmtDate(n.created_at)}` }, e.currentTarget) }),
          n.handled ? null : h('button', { class: 'btn small line', type: 'button', text: T.payMarkChecked, onclick: async e => {
            e.currentTarget.disabled = true;
            const { error } = await sb.from('payment_notices').update({ handled: true }).eq('id', n.id);
            if (error) { e.currentTarget.disabled = false; return win.alert(T.failed); }
            reload();
          } })));
    });
    return section(T.payNoticesTitle, h('p', { class: 'note', text: T.payNoticesLead }),
      table([T.colAdded, T.payAmount, T.payForInvoice, T.colFrom || T.colEmail, T.colStatus, ''], rows, '-'));
  }

  function paymentRows(data, editable, reload) {
    return data.payments.map(p => {
      const inv = data.invoices.find(i => i.id === p.invoice_id) || {};
      const row = h('tr', null,
        h('td', { text: fmtDate(p.paid_on) }),
        h('td', null, h('span', { dir: 'ltr', text: inv.invoice_no || '-' })),
        h('td', { class: 'num', dir: 'ltr', text: money(p.amount, inv.currency) }),
        h('td', { text: [p.method, p.reference].filter(Boolean).join(' · ') || '-' }),
        editable ? h('td', { class: 'acts' }, editBtn(() => inlineEdit(row, 5, paymentFields(p, data), async (f, note) => {
          const rec = paymentRecord(f);
          if (!rec.invoice_id || !(rec.amount > 0)) return msg(note, T.required);
          await saveEdit('payments', p.id, rec, note, reload);
        })), h('button', { class: 'linkbtn danger', type: 'button', text: T.remove, onclick: async () => {
          if (!win.confirm(T.confirmRemove)) return;
          const { error } = await sb.from('payments').delete().eq('id', p.id);
          if (error) return win.alert(T.failed);
          reload();
        } })) : null);
      return row;
    });
  }

  // A file's earlier versions: each new version points the one before it at itself.
  function olderVersions(d, docs) {
    const prevOf = new Map();
    docs.forEach(x => { if (x.replaced_by) prevOf.set(x.replaced_by, x); });
    const out = [];
    for (let x = prevOf.get(d.id); x && out.length < 50; x = prevOf.get(x.id)) out.push(x);
    return out;
  }
  async function uploadNewVersion(d, f, text) {
    const file = await lighter(f);
    const path = (d.area === 'client' ? `clients/${d.client_id}/` : 'internal/') + `${Date.now()}-${safeName(file.name)}`;
    const up = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
    if (up.error) return T.failed;
    const ins = await sb.from('documents').insert({ area: d.area, client_id: d.client_id, title: d.title, category: d.category,
      project_id: d.project_id || null, body: text || null, storage_path: path, file_name: file.name, size_bytes: file.size,
      mime_type: file.type || null }).select('id').single();
    if (ins.error || !ins.data) { await sb.storage.from(BUCKET).remove([path]); return T.failed; }
    const { error } = await sb.from('documents').update({ replaced_by: ins.data.id }).eq('id', d.id);
    if (error) { await sb.from('documents').delete().eq('id', ins.data.id); await sb.storage.from(BUCKET).remove([path]); return T.failed; }
    return null;
  }
  function docRows(docs, canDelete, reload, comments) {
    const ids = new Set(docs.map(x => x.id));
    return docs.filter(d => !d.replaced_by || !ids.has(d.replaced_by)).flatMap(d => {
      const older = olderVersions(d, docs);
      const dl = d.storage_path ? h('button', { class: 'btn red small', type: 'button', text: T.download }) : null;
      if (dl) dl.addEventListener('click', () => download(d, dl));
      const oldBox = older.length ? h('div', { class: 'pversions' }, h('b', { text: T.verOlderTitle }),
        h('ul', null, older.map((o, i) => {
          const b = o.storage_path ? h('button', { class: 'btn line small', type: 'button', text: T.download }) : null;
          if (b) b.addEventListener('click', () => download(o, b));
          return h('li', null, h('span', null, h('b', { text: `${T.verRev} ${older.length - 1 - i}` }), ` · ${fmtDate(o.created_at)}`,
            o.file_name ? h('small', { dir: 'ltr', text: o.file_name }) : null, o.body ? h('small', { text: o.body }) : null), b);
        }))) : null;
      const oldToggle = oldBox ? h('button', { class: 'linkbtn', type: 'button', 'aria-expanded': 'false',
        text: `${T.verOlder} (${older.length})`, onclick: () => {
          oldBox.hidden = !oldBox.hidden; oldToggle.setAttribute('aria-expanded', String(!oldBox.hidden));
        } }) : null;
      const newVer = canDelete && d.storage_path ? h('button', { class: 'btn line small', type: 'button', text: T.verNew, onclick: () => {
        const fileIn = h('input', { type: 'file', name: 'file', required: true });
        inlineEdit(row, 5, [h('p', { class: 'note', text: `${T.verNewLead} ${d.title}` }), field(T.verFile, fileIn, '50 MB'),
          field(T.verNote, h('textarea', { name: 'body', rows: '2', maxlength: '8000' }))], async (f, note) => {
          const file = fileIn.files[0];
          if (!file) return msg(note, T.required);
          if (file.size > MAX_FILE) return msg(note, T.fileTooBig);
          msg(note, T.uploading, true);
          const err = await uploadNewVersion(d, file, val(f, 'body'));
          if (err) return msg(note, err);
          reload();
        });
      } }) : null;
      const mine = comments ? comments.filter(c => c.document_id === d.id) : null;
      const box = mine ? commentBox(d, mine, reload) : null;
      const toggle = mine ? h('button', { class: 'linkbtn', type: 'button', 'aria-expanded': 'false',
        text: `${T.comments} (${mine.length})`, onclick: () => {
          box.hidden = !box.hidden; toggle.setAttribute('aria-expanded', String(!box.hidden));
        } }) : null;
      const row = h('tr', null,
        h('td', null, h('b', { text: d.title }), older.length ? h('span', { class: 'pill planned prev', text: `${T.verRev} ${older.length}` }) : null,
          d.file_name ? h('small', { dir: 'ltr', text: d.file_name }) : null,
          d.body ? h('p', { class: 'pmsgtext', text: d.body }) : null, projTag(d.project_id)),
        h('td', { text: d.storage_path ? (T.cat[d.category] || d.category) : `${T.cat[d.category] || d.category} · ${T.noteOnly}` }),
        h('td', { text: fmtDate(d.created_at) }),
        h('td', { dir: 'ltr', text: fmtSize(d.size_bytes) }),
        h('td', { class: 'acts' }, dl, toggle, oldToggle, newVer, canDelete ? editBtn(() => inlineEdit(row, 5, [
          field(T.colTitle, h('input', { name: 'title', required: true, maxlength: '200', value: d.title || '' })),
          field(T.colType, select('category', [...(d.category === 'client' ? ['client'] : []), ...CATS].map(c => [c, T.cat[c]]), d.category)),
          field(T.postMsg, (() => { const t = h('textarea', { name: 'body', rows: '3', maxlength: '8000' }); t.value = d.body || ''; return t; })()),
          d.area === 'client' ? projField(d.project_id || '') : null], async (f, note) => {
          if (!val(f, 'title') || (!d.storage_path && !val(f, 'body'))) return msg(note, T.required);
          await saveEdit('documents', d.id, Object.assign({ title: val(f, 'title'), category: val(f, 'category'), body: val(f, 'body') || null }, projRec(f)), note, reload);
        })) : null, canDelete ? h('button', { class: 'linkbtn danger', type: 'button', text: T.remove, onclick: async () => {
          if (!win.confirm(T.confirmRemove)) return;
          const { error } = await sb.from('documents').delete().eq('id', d.id);
          if (error) return win.alert(T.failed);
          if (d.storage_path) await sb.storage.from(BUCKET).remove([d.storage_path]);
          reload();
        } }) : null));
      const extra = [];
      if (oldBox) { oldBox.hidden = true; extra.push(h('tr', { class: 'pcomrow' }, h('td', { colspan: '5' }, oldBox))); }
      if (box) { box.hidden = true; extra.push(h('tr', { class: 'pcomrow' }, h('td', { colspan: '5' }, box))); }
      return [row, ...extra];
    });
  }

  function commentBox(d, list, reload) {
    const text = h('textarea', { name: 'body', placeholder: T.commentPh, maxlength: '4000', rows: '3' });
    const note = h('p', { class: 'pmsg' });
    const btn = h('button', { class: 'btn red small', type: 'submit', text: T.send });
    return h('div', { class: 'pcomments' },
      list.length ? h('ul', null, list.map(c => h('li', { class: c.from_client ? 'client' : 'team' },
        h('div', { class: 'meta' }, h('b', { text: c.author_name || c.author_email }),
          ` · ${c.from_client ? T.fromClient : T.fromTeam} · ${fmtDate(c.created_at)}`),
        h('p', { text: c.body })))) : null,
      h('form', { class: 'pform slim', novalidate: true, onsubmit: async e => {
        e.preventDefault();
        if (!text.value.trim()) return msg(note, T.required);
        btn.disabled = true;
        const { error } = await sb.from('document_comments').insert({ document_id: d.id, client_id: d.client_id, body: text.value.trim() });
        btn.disabled = false;
        if (error) return msg(note, T.failed);
        reload();
      } }, h('label', null, T.addComment, text), btn, note));
  }

  // client requests for new work
  function requestRows(data, canAnswer, reload) {
    return data.requests.map(r => {
      const cells = [
        h('td', null, h('b', { text: r.title }), r.details ? h('small', { text: r.details }) : null, projTag(r.project_id),
          r.needed_by ? h('small', { text: `${T.reqNeededBy.replace(/ \(.*\)$/, '')}: ${fmtDate(r.needed_by)}` }) : null),
        h('td', { text: fmtDate(r.created_at) }),
        h('td', null, pill(`r-${r.status}`, T.req[r.status] || r.status)),
        h('td', { text: r.reply || '-' })
      ];
      if (canAnswer) {
        const st = select('status', REQ.map(s => [s, T.req[s]]), r.status);
        const rep = h('textarea', { rows: '2', placeholder: T.replyPh, value: r.reply || '' });
        clear(cells[2]).append(st);
        clear(cells[3]).append(rep);
        cells.push(h('td', { class: 'acts' }, h('button', { class: 'btn line small', type: 'button', text: T.save, onclick: async () => {
          const { error } = await sb.from('client_requests').update({ status: st.value, reply: rep.value.trim() || null }).eq('id', r.id);
          if (error) return win.alert(T.failed);
          reload();
        } })));
      }
      return h('tr', null, cells);
    });
  }
  const reqHeads = canAnswer => [T.colRequest, T.colRequested, T.colStatus, T.colReply, canAnswer ? '' : null].filter(x => x !== null);

  function requestForm(cid, reload) {
    return simpleForm(T.reqNew, [
      field(T.reqName, h('input', { name: 'title', maxlength: '200', required: true })),
      field(T.reqDetails, h('textarea', { name: 'details', maxlength: '4000', rows: '4' })),
      field(T.reqNeededBy, h('input', { name: 'needed_by', type: 'date' })),
      projField()
    ], async (f, note) => {
      if (!val(f, 'title')) return msg(note, T.required);
      const { error } = await sb.from('client_requests').insert({ client_id: cid, title: val(f, 'title'),
        details: val(f, 'details') || null, needed_by: val(f, 'needed_by') || null, ...projRec(f) });
      if (error) return msg(note, T.failed);
      msg(note, T.reqSent, true);
      win.setTimeout(reload, 1200); return true;
    }, T.reqSend);
  }

  const workHeads = (editable, hideFee) => [T.colWork, T.colStatus, T.colProgress, hideFee ? null : T.colFee, T.colSubmitted, T.colApproved, editable ? '' : null].filter(x => x !== null);
  // a client's payments, each with its receipt
  const clientPaymentRows = data => paymentRows(data, false).map((row, i) => {
    const p = data.payments[i];
    const inv = data.invoices.find(x => x.id === p.invoice_id);
    row.append(h('td', { class: 'acts' }, inv && !inv.cancelled ? h('button', { class: 'linkbtn pnoprint', type: 'button', text: receipts().viewLabel,
      onclick: () => receipts().view(p, inv, data.payments.filter(x => x.invoice_id === inv.id)) }) : null));
    return row;
  });
  const invHeads = editable => [T.colInvNo, T.colDesc, T.colIssued, T.colDue, T.colAmount, T.colPaid, T.colBalance, T.colStatus, editable ? '' : null].filter(x => x !== null);
  const payHeads = editable => [T.colDate, T.colInvNo, T.colAmount, T.colMethod, editable ? '' : null].filter(x => x !== null);
  const docHeads = [T.colTitle, T.colType, T.colAdded, T.colSize, ''];

  // --- data the team asks a client for -------------------------------------
  const safeName = n => n.normalize('NFKD').replace(/[^\w.\-]+/g, '-').replace(/-+/g, '-').slice(-80) || 'file';

  function dataRequestCards(data, mode, reload) {
    // mode: 'client' (can upload while open) or 'team' (canEdit = may change and delete)
    return data.dataRequests.map(r => {
      const files = data.docs.filter(d => d.request_id === r.id);
      const note = h('p', { class: 'pmsg' });
      const fileList = files.length ? h('ul', { class: 'pdrfiles' }, files.map(d => {
        if (!d.storage_path) return h('li', null, h('p', { class: 'pmsgtext', text: d.body || d.title }), h('small', { text: fmtDate(d.created_at) }));
        const dl = h('button', { class: 'linkbtn', type: 'button', text: T.download });
        dl.addEventListener('click', () => download(d, dl));
        return h('li', null, h('span', { dir: 'ltr', text: d.file_name || d.title }),
          h('small', { text: `${fmtDate(d.created_at)} · ${fmtSize(d.size_bytes)}` }), dl);
      })) : h('p', { class: 'note', text: T.drNoFiles });
      let acts = null;
      if (mode === 'client' && r.status !== 'closed') {
        const pickF = h('input', { type: 'file', multiple: true });
        const answer = h('textarea', { rows: '3', maxlength: '8000' });
        const btn = h('button', { class: 'btn red small', type: 'button', text: T.drSend });
        btn.addEventListener('click', async () => {
          const list = [...(pickF.files || [])];
          const text = answer.value.trim();
          if (!list.length && !text) return msg(note, T.drPickAnswer);
          if (list.some(f => f.size > MAX_FILE)) return msg(note, T.fileTooBig);
          if (text) {
            btn.disabled = true;
            const { error } = await sb.from('documents').insert({ area: 'client', client_id: r.client_id, request_id: r.id, project_id: r.project_id || null,
              title: text.slice(0, 80), category: 'data', body: text });
            if (error) { btn.disabled = false; return msg(note, T.failed); }
          }
          btn.disabled = true; msg(note, T.uploading, true);
          for (const raw of list) {
            const f = await lighter(raw);
            const path = `clients/${r.client_id}/requests/${Date.now()}-${safeName(f.name)}`;
            const up = await sb.storage.from(BUCKET).upload(path, f, { contentType: f.type || 'application/octet-stream', upsert: false });
            if (up.error) { btn.disabled = false; return msg(note, T.failed); }
            const { error } = await sb.from('documents').insert({ area: 'client', client_id: r.client_id, request_id: r.id, project_id: r.project_id || null,
              title: f.name.replace(/\.[^.]+$/, '') || f.name, category: 'data', storage_path: path,
              file_name: f.name, size_bytes: f.size, mime_type: f.type || null });
            if (error) { await sb.storage.from(BUCKET).remove([path]); btn.disabled = false; return msg(note, T.failed); }
          }
          msg(note, T.drUploaded, true);
          win.setTimeout(reload, 900);
        });
        acts = h('div', { class: 'pdracts' }, h('label', null, T.drAddFiles, pickF, h('span', { class: 'hint' }, '50 MB')),
          h('label', { class: 'pdrwrite' }, T.drWrite, answer), btn);
      } else if (mode === 'team' && data.canEdit) {
        const setStatus = st => async () => {
          const { error } = await sb.from('data_requests').update({ status: st }).eq('id', r.id);
          if (error) return msg(note, T.failed);
          reload();
        };
        acts = h('div', { class: 'pdracts' },
          h('button', { class: 'btn line small pedit', type: 'button', text: T.edit, onclick: () => {
            const note2 = h('p', { class: 'pmsg' });
            const f = h('form', { class: 'pform pinline pdredit', novalidate: true },
              field(T.drName, h('input', { name: 'title', maxlength: '200', required: true, value: r.title || '' })),
              field(T.drDetails, (() => { const t = h('textarea', { name: 'details', maxlength: '4000', rows: '3' }); t.value = r.details || ''; return t; })()),
              field(T.drDue, h('input', { name: 'due_date', type: 'date', value: r.due_date || '' })),
              projField(r.project_id || ''),
              h('div', { class: 'pcrow acts' }, h('button', { class: 'btn small', type: 'submit', text: T.save }),
                h('button', { class: 'linkbtn', type: 'button', text: T.cancel, onclick: () => { f.replaceWith(card); } }), note2));
            f.addEventListener('submit', async e => {
              e.preventDefault();
              if (!val(f, 'title')) return msg(note2, T.required);
              await saveEdit('data_requests', r.id, Object.assign({ title: val(f, 'title'), details: val(f, 'details') || null, due_date: val(f, 'due_date') || null }, projRec(f)), note2, reload);
            });
            card.replaceWith(f);
          } }),
          r.status !== 'closed' ? h('button', { class: 'btn line small', type: 'button', text: T.drMarkReceived, onclick: setStatus('closed') })
            : h('button', { class: 'btn line small', type: 'button', text: T.drReopen, onclick: setStatus('open') }),
          h('button', { class: 'linkbtn danger', type: 'button', text: T.remove, onclick: async () => {
            if (!win.confirm(T.drConfirmDelete)) return;
            const { error } = await sb.from('data_requests').delete().eq('id', r.id);
            if (error) return msg(note, T.failed);
            reload();
          } }));
      }
      const card = h('article', { class: `pdr ${r.status}` },
        h('div', { class: 'pdrhead' }, h('h3', null, r.title, projTag(r.project_id)), pill(`dr-${r.status}`, (mode === 'client' ? T.drClient : T.dr)[r.status] || r.status)),
        r.details ? h('p', { class: 'pdrdetails', text: r.details }) : null,
        h('p', { class: 'note' }, `${T.drAsked}: ${fmtDate(r.created_at)}`, r.due_date ? ` · ${T.drDueLbl}: ${fmtDate(r.due_date)}` : ''),
        h('div', { class: 'pdrfilesbox' }, h('b', { text: T.drFiles }), fileList),
        acts, note);
      return card;
    });
  }

  function dataRequestForm(cid, reload) {
    return simpleForm(T.drNew, [
      field(T.drName, h('input', { name: 'title', maxlength: '200', required: true })),
      field(T.drDetails, h('textarea', { name: 'details', maxlength: '4000', rows: '4' })),
      field(T.drDue, h('input', { name: 'due_date', type: 'date' })),
      projField()
    ], async (f, note) => {
      if (!val(f, 'title')) return msg(note, T.required);
      const { error } = await sb.from('data_requests').insert({ client_id: cid, title: val(f, 'title'),
        details: val(f, 'details') || null, due_date: val(f, 'due_date') || null, ...projRec(f) });
      if (error) return msg(note, T.failed);
      msg(note, T.drSent, true);
      win.setTimeout(reload, 900); return true;
    }, T.drSend);
  }

  const contractDocs = data => data.docs.filter(d => d.category === 'contract');

  // --- company contacts (team only) -------------------------------------------
  const telHref = p => 'tel:' + String(p).replace(/[^\d+]/g, '');
  const cleanEmail = e => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e || '') ? e : null);

  const mainFirst = list => list.slice().sort((a, b) => (b.is_main ? 1 : 0) - (a.is_main ? 1 : 0));
  function contactRows(list, canEdit, reload) {
    return mainFirst(list).map(c => {
      const em = cleanEmail(c.email);
      const row = h('tr');
      const show = () => clear(row).append(
        h('td', null, h('b', { text: c.name }), c.is_main ? h('span', { class: 'pill approved pmain', text: T.mainContact }) : null,
          c.job_title ? h('small', { text: c.job_title }) : null,
          c.notes ? h('small', { class: 'pcnote', text: c.notes }) : null),
        h('td', null, c.phone ? h('a', { href: telHref(c.phone), dir: 'ltr', text: c.phone }) : '-'),
        h('td', null, em ? h('a', { href: 'mailto:' + em, dir: 'ltr', text: em }) : (c.email || '-')),
        canEdit ? h('td', { class: 'acts' },
          h('button', { class: 'btn line small', type: 'button', text: T.edit, onclick: edit }),
          h('button', { class: 'linkbtn danger', type: 'button', text: T.remove, onclick: async () => {
            if (!win.confirm(T.confirmRemoveContact)) return;
            const { error } = await sb.from('client_contacts').delete().eq('id', c.id);
            if (error) return win.alert(T.failed);
            reload();
          } })) : null);
      const edit = () => {
        const inp = (v, extra) => h('input', Object.assign({ type: 'text', maxlength: 200, value: v || '' }, extra || {}));
        const nm = inp(c.name, { required: true }), jt = inp(c.job_title),
          ph = inp(c.phone, { type: 'tel', dir: 'ltr', maxlength: 60 }), ml = inp(c.email, { type: 'email', dir: 'ltr' }),
          nt = h('textarea', { rows: '2', maxlength: '1000' }), mn = h('input', { type: 'checkbox', checked: c.is_main ? true : null });
        nt.value = c.notes || '';
        const note = h('small', { class: 'pmsg' });
        const f = h('form', { class: 'pcontact pcedit' },
          h('label', null, T.contactName, nm), h('label', null, T.contactRole, jt),
          h('label', null, T.contactPhone, ph), h('label', null, T.contactEmail, ml),
          h('label', null, T.contactNotes, nt),
          h('div', { class: 'pcrow' }, h('label', { class: 'pcheck' }, mn, T.mainContact)),
          h('div', { class: 'pcrow acts' },
            h('button', { class: 'btn small', type: 'submit', text: T.save }),
            h('button', { class: 'linkbtn', type: 'button', text: T.cancel, onclick: show }), note));
        f.addEventListener('submit', async e => {
          e.preventDefault();
          if (!nm.value.trim()) return nm.focus();
          if (mn.checked && !c.is_main) {
            const r0 = await sb.from('client_contacts').update({ is_main: false }).eq('client_id', c.client_id).neq('id', c.id);
            if (r0.error) return msg(note, T.failed);
          }
          const { error } = await sb.from('client_contacts').update({ name: nm.value.trim(), job_title: jt.value.trim() || null,
            phone: ph.value.trim() || null, email: ml.value.trim() || null, notes: nt.value.trim() || null, is_main: mn.checked }).eq('id', c.id);
          if (error) return msg(note, T.failed);
          reload();
        });
        clear(row).append(h('td', { colspan: canEdit ? '4' : '3' }, f));
        nm.focus();
      };
      show();
      return row;
    });
  }
  const contactHeads = canEdit => [T.colContact, T.colPhone, T.colEmail, canEdit ? '' : null].filter(x => x !== null);
  const contactFields = () => [
    field(T.contactName, h('input', { name: 'c_name', maxlength: '200' })),
    field(T.contactRole, h('input', { name: 'c_role', maxlength: '200' })),
    field(T.contactPhone, h('input', { name: 'c_phone', type: 'tel', dir: 'ltr', maxlength: '60' })),
    field(T.contactEmail, h('input', { name: 'c_email', type: 'email', dir: 'ltr', maxlength: '200' }))
  ];
  const contactRecord = (f, cid) => ({ client_id: cid, name: val(f, 'c_name'), job_title: val(f, 'c_role') || null,
    phone: val(f, 'c_phone') || null, email: val(f, 'c_email') || null });

  function contactForm(cid, reload) {
    return simpleForm(T.addContact, [...contactFields(),
      field(T.contactNotes, h('textarea', { name: 'c_notes', maxlength: '1000', rows: '2' }))], async (f, note) => {
      if (!val(f, 'c_name')) return msg(note, T.required);
      const { error } = await sb.from('client_contacts').insert(Object.assign(contactRecord(f, cid), { notes: val(f, 'c_notes') || null }));
      if (error) return msg(note, T.failed);
      reload(); return true;
    });
  }

  // --- client view -----------------------------------------------------------
  // --- site updates: dated notes with photos ----------------------------------
  // Photos are made smaller in the browser before upload, to keep within the free storage.
  const PHOTO_TYPES = /^image\/(jpeg|png|webp|heic|heif)$/;
  function shrinkPhoto(f, max = 1600, quality = 0.8) {
    return new Promise(resolve => {
      const url = win.URL.createObjectURL(f);
      const img = new win.Image();
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const c = doc.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * scale));
        c.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const g = c.getContext('2d');
        g.fillStyle = '#fff';
        g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        win.URL.revokeObjectURL(url);
        c.toBlob(b => resolve(b || f), 'image/jpeg', quality);
      };
      img.onerror = () => { win.URL.revokeObjectURL(url); resolve(f); };
      img.src = url;
    });
  }
  // Any picture uploaded as a file is made lighter too (large side 2400 px, so drawings stay readable).
  // PDFs and other files go up as they are. Small pictures are left alone.
  async function lighter(f) {
    if (!f || f.size < 300 * 1024) return f;
    const isPic = PHOTO_TYPES.test(f.type || '') || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name || '');
    if (!isPic) return f;
    const b = await shrinkPhoto(f, 2400, 0.85);
    if (!b || b === f || b.size >= f.size) return f;
    const name = (f.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg';
    try { return new win.File([b], name, { type: 'image/jpeg' }); } catch (e) { b.name = name; return b; }
  }
  function photoGrid(paths) {
    if (!paths || !paths.length) return null;
    const grid = h('div', { class: 'pphotos' });
    sb.storage.from(BUCKET).createSignedUrls(paths, 3600).then(({ data }) => {
      (data || []).forEach(r => {
        if (!r.signedUrl) return;
        grid.append(h('a', { href: r.signedUrl, target: '_blank', rel: 'noopener', title: T.updOpenPhoto },
          h('img', { src: r.signedUrl, alt: T.updOpenPhoto, loading: 'lazy' })));
      });
    }, () => {});
    return grid;
  }
  function updateCards(data, editable, reload) {
    return data.updates.map(u => {
      const w = data.work.find(x => x.id === u.work_item_id);
      return h('article', { class: 'pupd' },
        h('div', { class: 'pupdhead' },
          h('span', { class: 'pupddate', text: fmtDate(u.taken_on) }),
          h('h3', { text: u.title }),
          w ? pill('planned', w.title) : null, projTag(u.project_id),
          editable ? h('button', { class: 'linkbtn danger pnoprint', type: 'button', text: T.remove, onclick: async () => {
            if (!win.confirm(T.confirmRemove)) return;
            const { error } = await sb.from('site_updates').delete().eq('id', u.id);
            if (error) return win.alert(T.failed);
            if (u.photos && u.photos.length) await sb.storage.from(BUCKET).remove(u.photos);
            reload();
          } }) : null),
        u.note ? h('p', { class: 'pupdnote', text: u.note }) : null,
        photoGrid(u.photos),
        editable && u.posted_by ? h('small', { class: 'note', text: `${T.updBy}: ${u.posted_by}` }) : null);
    });
  }
  function updateForm(cid, data, reload) {
    const photos = h('input', { type: 'file', name: 'photos', accept: 'image/*', multiple: true });
    const workPick = select('work_item_id', [['', T.updNone], ...data.work.map(w => [w.id, w.title])], '');
    return simpleForm(T.updAdd, [
      field(T.updTitle, h('input', { name: 'title', required: true, maxlength: '200' })),
      field(T.updDate, h('input', { type: 'date', name: 'taken_on', value: today(), required: true })),
      data.work.length ? field(T.updWork, workPick) : null,
      field(T.updNote, h('textarea', { name: 'note', rows: '3', maxlength: '4000' })),
      field(T.updPhotos, photos, T.updPhotosHint),
      projField()
    ], async (f, note) => {
      const title = val(f, 'title');
      if (!title || !val(f, 'taken_on')) { msg(note, T.required); return false; }
      const files = [...photos.files];
      if (files.length > 12) { msg(note, T.updTooMany); return false; }
      if (files.some(x => !PHOTO_TYPES.test(x.type || '') && !/\.(jpe?g|png|webp|heic|heif)$/i.test(x.name))) { msg(note, T.updPhotoBad); return false; }
      msg(note, T.updPosting, true);
      const paths = [];
      for (let i = 0; i < files.length; i++) {
        const blob = await shrinkPhoto(files[i]);
        const ext = blob.type === 'image/jpeg' ? 'jpg' : (files[i].name.split('.').pop() || 'jpg').toLowerCase();
        const path = `clients/${cid}/updates/${Date.now()}-${i + 1}.${ext}`;
        const up = await sb.storage.from(BUCKET).upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
        if (up.error) {
          if (paths.length) await sb.storage.from(BUCKET).remove(paths);
          msg(note, T.failed); return false;
        }
        paths.push(path);
      }
      const { error } = await sb.from('site_updates').insert({ client_id: cid, title, taken_on: val(f, 'taken_on'),
        note: val(f, 'note') || null, work_item_id: val(f, 'work_item_id') || null, photos: paths, ...projRec(f) });
      if (error) { if (paths.length) await sb.storage.from(BUCKET).remove(paths); msg(note, T.failed); return false; }
      msg(note, '');
      reload();
      return true;
    }, T.updPost);
  }
  const updatesSection = (data, editable, reload, cid, emptyText) => h('section', { class: 'psec' },
    h('h2', { text: T.updatesTitle }), h('p', { class: 'note', text: T.updatesLead }),
    editable ? opener(`+ ${T.updAdd}`, updateForm(cid, data, reload)) : null,
    data.updates.length ? h('div', { class: 'pupdlist' }, updateCards(data, editable, reload)) : h('p', { class: 'pempty', text: emptyText }));

  // --- work submittals: sent to the client for approval ---------------------------
  const SB_KINDS = ['drawing', 'material', 'method', 'report', 'other'];
  const SB_ANSWERS = ['approved', 'approved_noted', 'revise', 'rejected'];
  async function uploadSubmittalFiles(cid, list, note) {
    const paths = [];
    for (let i = 0; i < list.length; i++) {
      const f = await lighter(list[i]);
      const path = `clients/${cid}/submittals/${Date.now()}-${i + 1}-${safeName(f.name)}`;
      const up = await sb.storage.from(BUCKET).upload(path, f, { contentType: f.type || 'application/octet-stream', upsert: false });
      if (up.error) { if (paths.length) await sb.storage.from(BUCKET).remove(paths); msg(note, T.failed); return null; }
      paths.push(path);
    }
    return paths;
  }
  function checkSubmittalFiles(list, note) {
    if (list.length > 10) { msg(note, T.sbTooMany); return false; }
    if (list.some(f => f.size > MAX_FILE)) { msg(note, T.fileTooBig); return false; }
    return true;
  }
  function submittalCards(data, mode, reload, canEdit, list) {
    // mode: 'client' (gives a review) or 'team' (canEdit = may change, resend and delete)
    return (list || data.submittals).map(sm => {
      const note = h('p', { class: 'pmsg' });
      const files = (sm.files || []).map((path, i) => {
        const d = { storage_path: path, file_name: (sm.file_names || [])[i] || path.split('/').pop() };
        const dl = h('button', { class: 'linkbtn', type: 'button', text: T.download });
        dl.addEventListener('click', () => download(d, dl));
        return h('li', null, h('span', { dir: 'ltr', text: d.file_name }), dl);
      });
      const review = sm.status !== 'submitted' || sm.client_comment ? h('div', { class: 'psbreview' },
        h('b', { text: mode === 'client' ? T.sbReview : T.sbReviewTeam }),
        h('p', null, pill(`sb-${sm.status}`, T.sbStatus[sm.status] || sm.status),
          sm.reviewed_at ? h('small', { text: ` ${T.sbReviewed}: ${fmtDate(sm.reviewed_at)}${mode === 'team' && sm.reviewed_by ? ` · ${sm.reviewed_by}` : ''}` }) : null),
        sm.client_comment ? h('p', { class: 'pmsgtext', text: sm.client_comment }) : null) : null;
      let acts = null;
      if (mode === 'client') {
        const pick = select('status', SB_ANSWERS.map(k => [k, T.sbStatus[k]]), SB_ANSWERS.includes(sm.status) ? sm.status : 'approved');
        const text = h('textarea', { rows: '3', maxlength: '4000' });
        text.value = sm.client_comment || '';
        const btn = h('button', { class: 'btn red small', type: 'button', text: T.sbSendReview });
        btn.addEventListener('click', async () => {
          if (pick.value !== 'approved' && !text.value.trim()) return msg(note, T.required);
          btn.disabled = true;
          const { error } = await sb.from('submittals').update({ status: pick.value, client_comment: text.value.trim() || null }).eq('id', sm.id);
          btn.disabled = false;
          if (error) return msg(note, T.failed);
          reload();
        });
        acts = h('div', { class: 'pdracts pnoprint' }, field(T.sbReview, pick), h('label', { class: 'pdrwrite' }, T.sbComment, text), btn);
      } else if (canEdit) {
        acts = h('div', { class: 'pdracts pnoprint' },
          h('button', { class: 'btn line small pedit', type: 'button', text: T.edit, onclick: () => {
            const note2 = h('p', { class: 'pmsg' });
            const more = h('input', { type: 'file', multiple: true });
            const desc = h('textarea', { name: 'note', rows: '3', maxlength: '4000' });
            desc.value = sm.note || '';
            const f = h('form', { class: 'pform pinline pdredit', novalidate: true },
              h('div', { class: 'row2' },
                field(T.sbRef, h('input', { name: 'ref', maxlength: '60', value: sm.ref || '' })),
                field(T.sbRev, h('input', { name: 'revision', type: 'number', min: '0', max: '99', value: String(sm.revision || 0) }))),
              field(T.sbName, h('input', { name: 'title', maxlength: '200', required: true, value: sm.title || '' })),
              field(T.sbKind, select('kind', SB_KINDS.map(k => [k, T.sbKinds[k]]), sm.kind)),
              field(T.sbNote, desc),
              field(T.sbReplace, more, T.sbReplaceHint),
              workField(data.work, sm.work_item_id),
              projField(sm.project_id || ''),
              h('div', { class: 'pcrow acts' }, h('button', { class: 'btn small', type: 'submit', text: T.save }),
                h('button', { class: 'linkbtn', type: 'button', text: T.cancel, onclick: () => { f.replaceWith(card); } }), note2));
            f.addEventListener('submit', async e => {
              e.preventDefault();
              const rev = Number(val(f, 'revision'));
              if (!val(f, 'title') || !Number.isInteger(rev) || rev < 0 || rev > 99) return msg(note2, T.required);
              const list = [...(more.files || [])];
              if (!checkSubmittalFiles(list, note2)) return;
              const rec = Object.assign({ ref: val(f, 'ref') || null, title: val(f, 'title'), kind: val(f, 'kind'), note: val(f, 'note') || null, revision: rev }, projRec(f), workRec(f));
              let paths = null;
              if (list.length) {
                msg(note2, T.uploading, true);
                paths = await uploadSubmittalFiles(sm.client_id, list, note2);
                if (!paths) return;
                rec.files = paths; rec.file_names = list.map(x => x.name);
              }
              const { error } = await sb.from('submittals').update(rec).eq('id', sm.id);
              if (error) { if (paths) await sb.storage.from(BUCKET).remove(paths); return msg(note2, T.failed); }
              if (paths && sm.files && sm.files.length) await sb.storage.from(BUCKET).remove(sm.files);
              reload();
            });
            card.replaceWith(f);
          } }),
          h('button', { class: 'linkbtn danger', type: 'button', text: T.remove, onclick: async () => {
            if (!win.confirm(T.confirmRemove)) return;
            const { error } = await sb.from('submittals').delete().eq('id', sm.id);
            if (error) return msg(note, T.failed);
            if (sm.files && sm.files.length) await sb.storage.from(BUCKET).remove(sm.files);
            reload();
          } }));
      }
      const card = h('article', { class: `pdr psb ${sm.status}` },
        h('div', { class: 'pdrhead' },
          h('h3', null, sm.ref ? h('span', { class: 'psbref', dir: 'ltr', text: `${sm.ref} ` }) : null, sm.title,
            h('small', { dir: 'ltr', text: ` Rev ${sm.revision}` }), projTag(sm.project_id)),
          pill(`sb-${sm.status}`, T.sbStatus[sm.status] || sm.status)),
        h('p', { class: 'note' }, `${T.sbKinds[sm.kind] || sm.kind} · ${T.sbSubmitted}: ${fmtDate(sm.created_at)}`,
          mode === 'team' && sm.submitted_by ? ` · ${T.sbBy}: ${sm.submitted_by}` : ''),
        sm.note ? h('p', { class: 'pdrdetails', text: sm.note }) : null,
        files.length ? h('div', { class: 'pdrfilesbox' }, h('b', { text: T.sbFiles }), h('ul', { class: 'pdrfiles' }, files)) : null,
        review, acts, note, threadBox('submittal', sm, data.messages, reload));
      return card;
    });
  }
  function submittalForm(cid, reload, work) {
    const pickF = h('input', { type: 'file', name: 'files', multiple: true });
    return simpleForm(T.sbAdd, [
      h('div', { class: 'row2' },
        field(T.sbRef, h('input', { name: 'ref', maxlength: '60' })),
        field(T.sbRev, h('input', { name: 'revision', type: 'number', min: '0', max: '99', value: '0' }))),
      field(T.sbName, h('input', { name: 'title', maxlength: '200', required: true })),
      field(T.sbKind, select('kind', SB_KINDS.map(k => [k, T.sbKinds[k]]), 'drawing')),
      field(T.sbNote, h('textarea', { name: 'note', rows: '3', maxlength: '4000' })),
      field(T.sbFiles, pickF, T.sbFilesHint),
      workField(work),
      projField()
    ], async (f, note) => {
      const list = [...(pickF.files || [])];
      const rev = Number(val(f, 'revision') || 0);
      if (!val(f, 'title') || !list.length) { msg(note, T.sbNeedFile); return false; }
      if (!Number.isInteger(rev) || rev < 0 || rev > 99) { msg(note, T.required); return false; }
      if (!checkSubmittalFiles(list, note)) return false;
      msg(note, T.sbSending, true);
      const paths = await uploadSubmittalFiles(cid, list, note);
      if (!paths) return false;
      const { error } = await sb.from('submittals').insert({ client_id: cid, ref: val(f, 'ref') || null, title: val(f, 'title'),
        kind: val(f, 'kind'), revision: rev, note: val(f, 'note') || null, files: paths, file_names: list.map(x => x.name), ...projRec(f), ...workRec(f) });
      if (error) { await sb.storage.from(BUCKET).remove(paths); msg(note, T.failed); return false; }
      msg(note, '');
      reload();
      return true;
    }, T.sbSend);
  }
  const submittalsSection = (data, mode, reload, cid, canEdit) => h('section', { class: 'psec' },
    h('h2', { text: T.sbTitle }), h('p', { class: 'note', text: mode === 'client' ? T.sbLeadClient : T.sbLead }),
    canEdit ? opener(`+ ${T.sbAdd}`, submittalForm(cid, reload, data.work)) : null,
    data.submittals.length ? byWork(data.submittals, data.work, l => submittalCards(data, mode, reload, canEdit, l))
      : h('p', { class: 'pempty', text: mode === 'client' ? T.sbEmptyClient : T.sbEmpty }));

  // --- Variation orders: a change to the scope with its cost and time, approved by the client
  const fileList = (paths, names) => (paths || []).map((path, i) => {
    const d = { storage_path: path, file_name: (names || [])[i] || path.split('/').pop() };
    const dl = h('button', { class: 'linkbtn', type: 'button', text: T.download });
    dl.addEventListener('click', () => download(d, dl));
    return h('li', null, h('span', { dir: 'ltr', text: d.file_name }), dl);
  });
  const signed = n => (Number(n) > 0 ? '+' : '') + fmtNum(n);
  function voForm(cid, reload) {
    const pickF = h('input', { type: 'file', name: 'files', multiple: true });
    return simpleForm(T.voAdd, [
      field(T.voTitleF, h('input', { name: 'title', maxlength: '200', required: true })),
      field(T.voDesc, h('textarea', { name: 'description', rows: '4', maxlength: '4000' })),
      h('div', { class: 'row3' },
        field(T.voAmount, h('input', { name: 'amount', inputmode: 'decimal' }), T.voAmountHint),
        field(T.currency, select('currency', CURRENCIES.map(c => [c, curLabel(c)]), 'EGP')),
        field(T.voDays, h('input', { name: 'days', type: 'number', step: '1' }), T.voDaysHint)),
      field(T.sbFiles, pickF, T.sbFilesHint),
      projField()
    ], async (f, note) => {
      const list = [...(pickF.files || [])];
      const amount = val(f, 'amount') ? num(val(f, 'amount')) : null;
      const days = val(f, 'days') ? Math.round(Number(val(f, 'days'))) : null;
      if (!val(f, 'title') || Number.isNaN(amount) || Number.isNaN(days)) { msg(note, T.required); return false; }
      if (!checkSubmittalFiles(list, note)) return false;
      let paths = [];
      if (list.length) { msg(note, T.sbSending, true); paths = await uploadTo(cid, 'variations', list, note); if (!paths) return false; }
      const { error } = await sb.from('variations').insert({ client_id: cid, title: val(f, 'title'), description: val(f, 'description') || null,
        amount, currency: val(f, 'currency'), days, files: paths, file_names: list.map(x => x.name), ...projRec(f) });
      if (error) { if (paths.length) await sb.storage.from(BUCKET).remove(paths); msg(note, T.failed); return false; }
      msg(note, '');
      reload();
      return true;
    }, T.voSend);
  }
  const voPill = v => pill(v.status === 'approved' ? 'sb-approved' : v.status === 'rejected' ? 'sb-rejected' : v.status === 'withdrawn' ? 'cancelled' : 'sb-submitted',
    T.voStatus[v.status] || v.status);
  function voTotals(list) {
    const ok = list.filter(v => v.status === 'approved');
    if (!ok.length) return null;
    const sums = new Map();
    ok.forEach(v => { if (v.amount != null) sums.set(v.currency, (sums.get(v.currency) || 0) + Number(v.amount)); });
    const days = ok.reduce((n, v) => n + (Number(v.days) || 0), 0);
    return h('div', { class: 'pstats' },
      h('div', null, h('span', { text: T.voApprovedCount }), h('b', { text: String(ok.length) })),
      ...[...sums].map(([c, n]) => h('div', null, h('span', { text: T.voApprovedCost }), h('b', { text: `${signed(n)} ${curLabel(c)}` }))),
      h('div', null, h('span', { text: T.voApprovedDays }), h('b', { text: `${signed(days)} ${T.voDaysUnit}` })));
  }
  function voCards(data, mode, reload, canAct) {
    return data.variations.map(v => {
      const note = h('p', { class: 'pmsg' });
      const files = fileList(v.files, v.file_names);
      const impact = [v.amount != null ? `${T.voCost}: ${signed(v.amount)} ${curLabel(v.currency)}` : null,
        v.days != null ? `${T.voTime}: ${signed(v.days)} ${T.voDaysUnit}` : null].filter(Boolean).join(' · ');
      let decide = null;
      if (mode === 'client' && v.status === 'pending') {
        const text = h('textarea', { rows: '2', maxlength: '4000', placeholder: T.voCommentPh });
        const go = async status => {
          if (status === 'rejected' && !text.value.trim()) return msg(note, T.voRejectWhy);
          if (!win.confirm(status === 'approved' ? T.voConfirmApprove : T.voConfirmReject)) return;
          const { error } = await sb.from('variations').update({ status, client_comment: text.value.trim() || null }).eq('id', v.id);
          if (error) return msg(note, T.failed);
          reload();
        };
        decide = h('div', { class: 'pdracts pnoprint' }, h('label', { class: 'pdrwrite' }, T.voYourComment, text),
          h('button', { class: 'btn red small', type: 'button', text: T.voApprove, onclick: () => go('approved') }),
          h('button', { class: 'btn line small', type: 'button', text: T.voReject, onclick: () => go('rejected') }));
      }
      const decision = (v.status === 'approved' || v.status === 'rejected') ? h('div', { class: 'psbreview' },
        h('b', { text: v.status === 'approved' ? T.voApprovedOn : T.voRejectedOn }),
        h('small', { text: ` ${v.decided_at ? fmtWhen(v.decided_at) : ''}${mode === 'team' && v.decided_by ? ` · ${v.decided_by}` : ''}` }),
        v.client_comment ? h('p', { class: 'pmsgtext', text: v.client_comment }) : null) : null;
      const acts = canAct ? h('div', { class: 'pdracts pnoprint' },
        v.status === 'pending' ? h('button', { class: 'btn line small', type: 'button', text: T.voWithdraw, onclick: async () => {
          const { error } = await sb.from('variations').update({ status: 'withdrawn' }).eq('id', v.id);
          if (error) return msg(note, T.failed);
          reload();
        } }) : null,
        v.status === 'withdrawn' ? h('button', { class: 'btn line small', type: 'button', text: T.voResend, onclick: async () => {
          const { error } = await sb.from('variations').update({ status: 'pending' }).eq('id', v.id);
          if (error) return msg(note, T.failed);
          reload();
        } }) : null,
        h('button', { class: 'linkbtn danger', type: 'button', text: T.remove, onclick: async () => {
          if (!win.confirm(T.confirmRemove)) return;
          const { error } = await sb.from('variations').delete().eq('id', v.id);
          if (error) return msg(note, T.failed);
          if ((v.files || []).length) await sb.storage.from(BUCKET).remove(v.files);
          reload();
        } })) : null;
      return h('article', { class: `pdr pvo ${v.status}` + (mode === 'client' && v.status === 'pending' ? ' waiting' : '') },
        h('div', { class: 'pdrhead' },
          h('h3', null, h('span', { class: 'psbref', dir: 'ltr', text: `${v.ref || 'VO'} ` }), v.title, projTag(v.project_id)), voPill(v)),
        h('p', { class: 'note', text: `${T.voRaised} ${fmtDate(v.created_at)}` }),
        impact ? h('p', { class: 'pvoimpact', text: impact }) : null,
        v.description ? h('p', { class: 'pdrdetails', text: v.description }) : null,
        files.length ? h('div', { class: 'pdrfilesbox' }, h('b', { text: T.sbFiles }), h('ul', { class: 'pdrfiles' }, files)) : null,
        decision, decide, acts, note);
    });
  }
  const voSection = (data, mode, reload, cid, canAct) => h('section', { class: 'psec' },
    h('h2', { text: T.voTitle }), h('p', { class: 'note', text: mode === 'client' ? T.voLeadClient : T.voLead }),
    voTotals(data.variations),
    canAct ? opener(`+ ${T.voAdd}`, voForm(cid, reload)) : null,
    data.variations.length ? h('div', { class: 'pdrlist' }, voCards(data, mode, reload, canAct))
      : h('p', { class: 'pempty', text: mode === 'client' ? T.voEmptyClient : T.voEmpty }));

  // --- Snag list: defects to fix, with photos, until both sides close them ------------
  function snagForm(cid, reload, mode, s0, work) {
    const pickF = h('input', { type: 'file', name: 'photos', multiple: true, accept: 'image/*' });
    const e = s0 || {};
    const fields = [
      field(T.snTitleF, h('input', { name: 'title', maxlength: '200', required: true, value: e.title || '' })),
      h('div', { class: 'row3' },
        field(T.snLocation, h('input', { name: 'location', maxlength: '200', value: e.location || '' }), T.snLocationHint),
        field(T.snPriority, select('priority', ['high', 'medium', 'low'].map(k => [k, T.snPriorities[k]]), e.priority || 'medium')),
        mode === 'team' ? field(T.snDue, h('input', { name: 'due_date', type: 'date', value: e.due_date || '' })) : null),
      mode === 'team' ? field(T.snAssigned, h('input', { name: 'assigned_to', maxlength: '200', value: e.assigned_to || '' }), T.snAssignedHint) : null,
      field(T.snDetails, h('textarea', { name: 'details', rows: '3', maxlength: '4000' }, e.details || '')),
      s0 ? null : field(T.snPhotos, pickF, T.snPhotosHint),
      mode === 'team' || !s0 ? workField(work, e.work_item_id) : null,
      s0 ? null : projField()
    ];
    return simpleForm(s0 ? T.snEdit : T.snAdd, fields, async (f, note) => {
      if (!val(f, 'title')) { msg(note, T.required); return false; }
      const rec = { title: val(f, 'title'), location: val(f, 'location') || null, details: val(f, 'details') || null, priority: val(f, 'priority') };
      if (mode === 'team') Object.assign(rec, { assigned_to: val(f, 'assigned_to') || null, due_date: val(f, 'due_date') || null });
      Object.assign(rec, workRec(f));
      if (s0) {
        const { error } = await sb.from('snags').update(rec).eq('id', s0.id);
        if (error) { msg(note, T.failed); return false; }
        reload(); return true;
      }
      const list = [...(pickF.files || [])];
      if (list.length > 10) { msg(note, T.sbTooMany); return false; }
      if (list.some(x => !/^image\//.test(x.type || ''))) { msg(note, T.snOnlyPhotos); return false; }
      let paths = [];
      if (list.length) { msg(note, T.sbSending, true); paths = await uploadTo(cid, 'snags', list, note); if (!paths) return false; }
      const { error } = await sb.from('snags').insert({ client_id: cid, ...rec, photos: paths, ...projRec(f) });
      if (error) { if (paths.length) await sb.storage.from(BUCKET).remove(paths); msg(note, T.failed); return false; }
      msg(note, '');
      reload();
      return true;
    }, s0 ? T.save : T.snSend);
  }
  const snPill = x => pill(x.status === 'closed' ? 'approved' : x.status === 'fixed' ? 'sb-submitted' : 'r-new', T.snStatus[x.status] || x.status);
  // what waits on whom: the team fixes open snags, the client checks fixed ones
  const snWaitsOn = (x, mode) => (mode === 'client' ? x.status === 'fixed' : x.status === 'open');
  function snagCards(list, mode, reload, canAct, work) {
    return list.map(x => {
      const note = h('p', { class: 'pmsg' });
      const set = status => async () => {
        const { error } = await sb.from('snags').update({ status }).eq('id', x.id);
        if (error) return msg(note, T.failed);
        reload();
      };
      const mayEdit = mode === 'team' ? canAct : x.from_client && x.status === 'open';
      const editBox = h('div', { class: 'pedit', hidden: true });
      const acts = h('div', { class: 'pdracts pnoprint' },
        mode === 'team' && canAct && x.status === 'open' ? h('button', { class: 'btn red small', type: 'button', text: T.snMarkFixed, onclick: set('fixed') }) : null,
        x.status === 'fixed' && (mode === 'client' || canAct) ? h('button', { class: 'btn red small', type: 'button', text: T.snClose, onclick: set('closed') }) : null,
        x.status === 'fixed' && (mode === 'client' || canAct) ? h('button', { class: 'btn line small', type: 'button', text: T.snNotFixed, onclick: set('open') }) : null,
        mode === 'team' && canAct && x.status === 'closed' ? h('button', { class: 'btn line small', type: 'button', text: T.snReopen, onclick: set('open') }) : null,
        mayEdit ? h('button', { class: 'linkbtn', type: 'button', text: T.edit, onclick: () => {
          if (editBox.hidden) clear(editBox).append(snagForm(x.client_id, reload, mode, x, work));
          editBox.hidden = !editBox.hidden;
        } }) : null,
        (mode === 'team' ? canAct : x.from_client && x.status === 'open') ? h('button', { class: 'linkbtn danger', type: 'button', text: T.remove, onclick: async () => {
          if (!win.confirm(T.confirmRemove)) return;
          const { error } = await sb.from('snags').delete().eq('id', x.id);
          if (error) return msg(note, T.failed);
          if ((x.photos || []).length) await sb.storage.from(BUCKET).remove(x.photos);
          reload();
        } }) : null);
      const late = x.status === 'open' && x.due_date && x.due_date < today();
      const who = x.from_client ? `${T.snFromClient}${x.raised_name ? ` (${x.raised_name})` : ''}` : `${T.snFromTeam} (${teamName(x.raised_name, mode === 'client')})`;
      return h('article', { class: `pdr psnag ${x.status}` + (snWaitsOn(x, mode) ? ' waiting' : '') },
        h('div', { class: 'pdrhead' },
          h('h3', null, h('span', { class: 'psbref', dir: 'ltr', text: `${x.ref || 'SN'} ` }), x.title, projTag(x.project_id)),
          h('span', null, h('span', { class: `ppri ${x.priority}`, text: T.snPriorities[x.priority] || '' }), ' ', snPill(x))),
        h('p', { class: 'note' }, `${who} · ${fmtDate(x.created_at)}`,
          x.location ? ` · ${x.location}` : '',
          x.due_date ? h('span', { class: late ? 'pdue' : null, text: ` · ${T.snDueShort}: ${fmtDate(x.due_date)}` }) : null),
        x.assigned_to ? h('p', { class: 'note', text: `${T.snAssignedShort}: ${x.assigned_to}` }) : null,
        x.details ? h('p', { class: 'pdrdetails', text: x.details }) : null,
        (x.photos || []).length ? photoGrid(x.photos) : null,
        x.status === 'fixed' && x.fixed_at ? h('p', { class: 'note', text: `${T.snFixedOn} ${fmtWhen(x.fixed_at)}` }) : null,
        x.status === 'closed' && x.closed_at ? h('p', { class: 'note', text: `${T.snClosedOn} ${fmtWhen(x.closed_at)}` }) : null,
        acts, editBox, note);
    });
  }
  function snagSection(data, mode, reload, cid, canAct) {
    const counts = { open: 0, fixed: 0, closed: 0 };
    data.snags.forEach(x => { counts[x.status] = (counts[x.status] || 0) + 1; });
    let show = sessionStorageGet('snf') || 'active';
    const listBox = h('div');
    const bar = h('div', { class: 'pfilters pnoprint' });
    const draw = () => {
      clear(bar).append(...[['active', `${T.snActive} (${counts.open + counts.fixed})`], ['open', `${T.snStatus.open} (${counts.open})`],
        ['fixed', `${T.snStatus.fixed} (${counts.fixed})`], ['closed', `${T.snStatus.closed} (${counts.closed})`], ['all', `${T.snAll} (${data.snags.length})`]]
        .map(([k, t]) => h('button', { type: 'button', class: 'btn small ' + (k === show ? 'red' : 'line'), text: t,
          onclick: () => { show = k; sessionStorageSet('snf', k); draw(); } })));
      const list = data.snags.filter(x => show === 'all' || (show === 'active' ? x.status !== 'closed' : x.status === show));
      clear(listBox).append(list.length ? byWork(list, data.work, l => snagCards(l, mode, reload, canAct, data.work))
        : h('p', { class: 'pempty', text: data.snags.length ? T.snNoneHere : (mode === 'client' ? T.snEmptyClient : T.snEmpty) }));
    };
    draw();
    return h('section', { class: 'psec' }, h('h2', { text: T.snTitle }), h('p', { class: 'note', text: mode === 'client' ? T.snLeadClient : T.snLead }),
      canAct || mode === 'client' ? opener(`+ ${T.snAdd}`, snagForm(cid, reload, mode, null, data.work)) : null,
      data.snags.length ? bar : null, listBox);
  }

  // --- Search: one box over everything the signed-in person can see ------------------
  const searchKinds = () => ({ file: T.srFile, contract: T.tabContract, team_file: T.tabInternal, rfi: T.tabRfis, submittal: T.tabSubmittals,
    invoice: T.srInvoice, variation: T.voTitle, snag: T.snTitle, update: T.tabUpdates, work: T.srWork, data: T.drTab, job: T.reqTitle,
    message: T.tabChat, teamchat: T.tabTeamChat });
  // where an item lives in the portal: the tab of the company page it opens
  const searchSection = k => ({ file: 'files', contract: 'contract', rfi: 'rfis', submittal: 'submittals', invoice: 'work', variation: 'variations',
    snag: 'snags', update: 'updates', work: 'work', data: 'data', job: 'jobs', message: 'chat', teamchat: 'teamchat' })[k];
  function tabSearch(panel, openItem, coName) {
    const box = h('input', { type: 'search', name: 'q', maxlength: '100', placeholder: T.srPh, autocomplete: 'off' });
    const out = h('div', { class: 'psearchout' });
    let n = 0, t = 0;
    const run = async () => {
      const q = box.value.trim();
      sessionStorageSet('sq', q);
      const me = ++n;
      if (q.length < 2) return clear(out).append(h('p', { class: 'note', text: T.srHint }));
      clear(out).append(loadingEl());
      const { data, error } = await sb.rpc('portal_search', { q });
      if (me !== n) return;
      if (error) return clear(out).append(h('p', { class: 'pmsg err', text: T.loadFail }));
      const kinds = searchKinds();
      clear(out).append(!(data || []).length ? h('p', { class: 'pempty', text: T.srNone })
        : h('ul', { class: 'psearch' }, data.map(r => h('li', null,
          h('div', null, h('span', { class: 'psrkind', text: kinds[r.kind] || r.kind }),
            h('b', { text: r.title || '' }),
            h('small', { text: [coName && r.client_id ? coName(r.client_id) : '', projName(projById(r.project_id)), fmtDate(r.at)].filter(Boolean).join(' · ') }),
            r.snippet ? h('p', { class: 'note', text: r.snippet }) : null),
          h('button', { class: 'btn line small', type: 'button', text: T.srOpen, onclick: () => openItem(r) })))));
    };
    box.addEventListener('input', () => { win.clearTimeout(t); t = win.setTimeout(run, 350); });
    box.value = sessionStorageGet('sq') || '';
    clear(panel).append(h('section', { class: 'psec' }, h('h2', { text: T.tabSearch }), h('p', { class: 'note', text: T.srLead }),
      h('label', { class: 'psearchbox', 'aria-label': T.tabSearch }, box), out));
    run();
    win.setTimeout(() => box.focus(), 0);
  }

  // --- questions under a submittal or an RFI, open to both sides ----------------------
  // the team writes as "Team member"; the IM team also sees which member it was
  const posLabel = p => (p === 'manager' ? T.posManager : p === 'senior' ? T.posSenior : T.posMember);
  // clients see a team member's position only; the IM team sees the name and the position
  const teamName = (name, clientView, pos) => name === 'Admin' ? 'Admin'
    : clientView || !name ? (pos && pos !== 'member' ? `${T.imTeamMember} · ${posLabel(pos)}` : T.imTeamMember)
    : `${name} · ${posLabel(pos)}`;
  // chat bubbles, like a messaging app: mine on one side, others on the other, a day line
  // when the day changes, and the sender's name once above a run of their messages
  const fmtTime = d => { const dt = new Date(d); return isNaN(dt) ? '' : dt.toLocaleTimeString(AR ? 'ar-EG' : 'en-GB', { hour: 'numeric', minute: '2-digit' }); };
  const dayLabel = d => {
    const dt = new Date(d); if (isNaN(dt)) return '';
    const k = x => x.toDateString(); const now = new Date(); const y = new Date(now); y.setDate(now.getDate() - 1);
    if (k(dt) === k(now)) return T.today;
    if (k(dt) === k(y)) return T.yesterday;
    return dt.toLocaleDateString(AR ? 'ar-EG' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: dt.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  };
  // --- files and photos in a chat: a paperclip by the write box, files shown in the message
  const IMG_RE = /\.(jpe?g|png|gif|webp|heic|heif)$/i;
  // the paperclip shows once the database can keep files on messages
  let chatFilesReady = null;
  const chatFilesOk = () => (chatFilesReady = chatFilesReady || sb.from('team_messages').select('files').limit(1).then(r => !r.error, () => false));
  function chatAttach() {
    const input = h('input', { type: 'file', multiple: true, hidden: true });
    const chips = h('div', { class: 'pattchips', hidden: true });
    let files = [];
    const draw = () => {
      chips.hidden = !files.length;
      clear(chips).append(...files.map((f, i) => h('span', { class: 'pattchip' }, h('span', { dir: 'ltr', text: f.name }),
        h('button', { type: 'button', 'aria-label': T.remove, text: '×', onclick: () => { files.splice(i, 1); draw(); } }))));
    };
    input.addEventListener('change', () => { files = files.concat([...(input.files || [])]).slice(0, 10); input.value = ''; draw(); });
    const btn = h('button', { type: 'button', class: 'pattbtn', title: T.chatAttach, 'aria-label': T.chatAttach, onclick: () => input.click() });
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l9.2-9.2a3.7 3.7 0 0 1 5.2 5.2l-9.2 9.2a1.8 1.8 0 0 1-2.6-2.6l8.5-8.5"/></svg>';
    btn.hidden = true;
    chatFilesOk().then(ok => { btn.hidden = !ok; });
    return { btn, input, chips, list: () => files, reset: () => { files = []; draw(); } };
  }
  // uploads a chat's files; folder is clients/<id>/chat for a company chat, team for team and private chats
  async function chatUpload(cid, list, note) {
    if (!list.length) return [];
    if (list.some(f => f.size > MAX_FILE)) { msg(note, T.fileTooBig); return null; }
    msg(note, T.uploading, true);
    if (cid) return uploadTo(cid, 'chat', list, note);
    const paths = [];
    for (let i = 0; i < list.length; i++) {
      const f = await lighter(list[i]);
      const path = `team/${Date.now()}-${i + 1}-${safeName(f.name)}`;
      const up = await sb.storage.from(BUCKET).upload(path, f, { contentType: f.type || 'application/octet-stream', upsert: false });
      if (up.error) { if (paths.length) await sb.storage.from(BUCKET).remove(paths); msg(note, T.failed); return null; }
      paths.push(path);
    }
    return paths;
  }
  // what a message says when it only carries files
  const filesBody = list => list.map(f => f.name).join(', ').slice(0, 4000);
  function bubbleFiles(m) {
    const paths = m.files || [];
    if (!paths.length) return null;
    const names = m.file_names || [];
    const pics = paths.filter((p, i) => IMG_RE.test(names[i] || p));
    const docs = paths.map((p, i) => [p, names[i] || p.split('/').pop()]).filter(([p, n]) => !IMG_RE.test(n || p));
    return h('div', { class: 'pbubfiles' }, pics.length ? photoGrid(pics) : null,
      docs.length ? h('ul', { class: 'pbubdocs' }, docs.map(([p, n]) => {
        const dl = h('button', { class: 'linkbtn', type: 'button', text: T.download });
        dl.addEventListener('click', () => download({ storage_path: p, file_name: n }, dl));
        return h('li', null, h('span', { dir: 'ltr', text: n }), dl);
      })) : null);
  }
  function bubbles(list, isMine, who, extra, fmt) {
    const out = []; let lastDay = ''; let lastWho = null;
    for (const m of list) {
      const day = new Date(m.created_at).toDateString();
      if (day !== lastDay) { out.push(h('li', { class: 'pday', text: dayLabel(m.created_at) })); lastDay = day; lastWho = null; }
      const mine = isMine(m);
      const w = mine ? '' : who(m);
      const key = (mine ? 'me' : 'them') + '|' + (m.author_email || w);
      out.push(h('li', { class: 'pbub' + (mine ? ' mine' : '') + (key === lastWho ? ' cont' : '') },
        !mine && key !== lastWho ? h('span', { class: 'pbubwho', text: w }) : null,
        h('div', { class: 'pbubbody' }, bubbleFiles(m),
          (m.files || []).length && m.body === (m.file_names || []).join(', ') ? null : fmt ? h('p', null, fmt(m.body || '')) : h('p', { text: m.body }),
          h('span', { class: 'pbubtime' }, extra ? extra(m) : null, fmtTime(m.created_at)))));
      lastWho = key;
    }
    return h('ul', { class: 'pthread pbubbles' }, out);
  }
  function msgList(list, mineSide) {
    return bubbles(list, m => m.from_client === mineSide,
      m => m.from_client ? `${m.author_name || m.author_email || ''} · ${T.fromClient}` : teamName(m.author_name, mineSide, m.author_position));
  }
  function threadBox(kind, item, all, reload) {
    const list = (all || []).filter(m => m.kind === kind && m.item_id === item.id);
    const text = h('textarea', { name: 'body', rows: '2', maxlength: '4000', placeholder: T.thPh });
    const note = h('p', { class: 'pmsg' });
    const btn = h('button', { class: 'btn red small', type: 'submit', text: T.send });
    const body = h('div', { class: 'pcomments pthreadbox' },
      list.length ? msgList(list, isClientView) : h('p', { class: 'note', text: T.thEmpty }),
      h('form', { class: 'pform slim pnodraft', novalidate: true, onsubmit: async e => {
        e.preventDefault();
        if (!text.value.trim()) return msg(note, T.required);
        btn.disabled = true;
        const { error } = await sb.from('messages').insert({ client_id: item.client_id, kind, item_id: item.id, body: text.value.trim() });
        btn.disabled = false;
        if (error) return msg(note, T.failed);
        sessionStorageSet(`th:${item.id}`, '1');
        reload();
      } }, h('label', null, T.thAsk, text), btn, note));
    const open = sessionStorageGet(`th:${item.id}`) === '1';
    body.hidden = !open;
    const toggle = h('button', { class: 'linkbtn pnoprint', type: 'button', text: `${T.thTitle} (${list.length})`, onclick: () => {
      body.hidden = !body.hidden; sessionStorageSet(`th:${item.id}`, body.hidden ? '' : '1');
    } });
    return h('div', { class: 'pthreadwrap' }, toggle, body);
  }
  let isClientView = false;

  // --- RFIs: a question either side raises on a project and the other side answers ---
  const uploadRfiFiles = (cid, list, note) => uploadTo(cid, 'rfis', list, note);
  async function uploadTo(cid, folder, list, note) {
    const paths = [];
    for (let i = 0; i < list.length; i++) {
      const f = await lighter(list[i]);
      const path = `clients/${cid}/${folder}/${Date.now()}-${i + 1}-${safeName(f.name)}`;
      const up = await sb.storage.from(BUCKET).upload(path, f, { contentType: f.type || 'application/octet-stream', upsert: false });
      if (up.error) { if (paths.length) await sb.storage.from(BUCKET).remove(paths); msg(note, T.failed); return null; }
      paths.push(path);
    }
    return paths;
  }
  function rfiForm(cid, reload, work) {
    const pickF = h('input', { type: 'file', name: 'files', multiple: true });
    return simpleForm(T.rfiAdd, [
      field(T.rfiSubject, h('input', { name: 'subject', maxlength: '200', required: true })),
      field(T.rfiQuestion, h('textarea', { name: 'question', rows: '4', maxlength: '4000', required: true })),
      field(T.rfiDue, h('input', { name: 'due_date', type: 'date' })),
      field(T.rfiFiles, pickF, T.sbFilesHint),
      workField(work),
      projField()
    ], async (f, note) => {
      const list = [...(pickF.files || [])];
      if (!val(f, 'subject') || !val(f, 'question')) { msg(note, T.required); return false; }
      if (!checkSubmittalFiles(list, note)) return false;
      let paths = [];
      if (list.length) { msg(note, T.sbSending, true); paths = await uploadRfiFiles(cid, list, note); if (!paths) return false; }
      const { error } = await sb.from('rfis').insert({ client_id: cid, subject: val(f, 'subject'), question: val(f, 'question'),
        due_date: val(f, 'due_date') || null, files: paths, file_names: list.map(x => x.name), ...projRec(f), ...workRec(f) });
      if (error) { if (paths.length) await sb.storage.from(BUCKET).remove(paths); msg(note, T.failed); return false; }
      msg(note, '');
      reload();
      return true;
    }, T.rfiSend);
  }
  const rfiStatePill = r => pill(r.status === 'closed' ? 'approved' : r.status === 'answered' ? 'in_progress' : 'r-new', T.rfiStatus[r.status] || r.status);
  // does this RFI wait on the person looking at it?
  const rfiWaitsOn = (r, mode) => r.status === 'open' && (mode === 'client' ? !r.from_client : r.from_client);
  function rfiCards(data, mode, reload, canAct, list) {
    return (list || data.rfis).map(r => {
      const note = h('p', { class: 'pmsg' });
      const files = (r.files || []).map((path, i) => {
        const d = { storage_path: path, file_name: (r.file_names || [])[i] || path.split('/').pop() };
        const dl = h('button', { class: 'linkbtn', type: 'button', text: T.download });
        dl.addEventListener('click', () => download(d, dl));
        return h('li', null, h('span', { dir: 'ltr', text: d.file_name }), dl);
      });
      // who answers: the side that did not ask
      const mayAnswer = r.status !== 'closed' && (mode === 'client' ? !r.from_client : canAct && r.from_client);
      const mayClose = r.status !== 'closed' && (mode === 'client' ? r.from_client : canAct);
      const answerBox = r.answer ? h('div', { class: 'psbreview' }, h('b', { text: T.rfiAnswer }),
        h('p', { class: 'pmsgtext', text: r.answer }),
        h('small', { text: `${r.answered_at ? fmtWhen(r.answered_at) : ''}${mode === 'team' && r.answered_by ? ` · ${r.answered_by}` : ''}` })) : null;
      let answerForm = null;
      if (mayAnswer) {
        const text = h('textarea', { rows: '3', maxlength: '4000' });
        text.value = r.answer || '';
        const btn = h('button', { class: 'btn red small', type: 'button', text: r.answer ? T.rfiUpdateAnswer : T.rfiSendAnswer });
        btn.addEventListener('click', async () => {
          if (!text.value.trim()) return msg(note, T.required);
          btn.disabled = true;
          const { error } = await sb.from('rfis').update({ answer: text.value.trim() }).eq('id', r.id);
          btn.disabled = false;
          if (error) return msg(note, T.failed);
          reload();
        });
        answerForm = h('div', { class: 'pdracts pnoprint' }, h('label', { class: 'pdrwrite' }, r.answer ? T.rfiChangeAnswer : T.rfiYourAnswer, text), btn);
      }
      const acts = h('div', { class: 'pdracts pnoprint' },
        mayClose ? h('button', { class: 'btn line small', type: 'button', text: T.rfiClose, onclick: async () => {
          const { error } = await sb.from('rfis').update({ status: 'closed' }).eq('id', r.id);
          if (error) return msg(note, T.failed);
          reload();
        } }) : null,
        r.status === 'closed' && canAct ? h('button', { class: 'btn line small', type: 'button', text: T.rfiReopen, onclick: async () => {
          const { error } = await sb.from('rfis').update({ status: r.answer ? 'answered' : 'open' }).eq('id', r.id);
          if (error) return msg(note, T.failed);
          reload();
        } }) : null,
        canAct ? h('button', { class: 'linkbtn danger', type: 'button', text: T.remove, onclick: async () => {
          if (!win.confirm(T.confirmRemove)) return;
          const { error } = await sb.from('rfis').delete().eq('id', r.id);
          if (error) return msg(note, T.failed);
          if ((r.files || []).length) await sb.storage.from(BUCKET).remove(r.files);
          reload();
        } }) : null);
      const late = r.status === 'open' && r.due_date && r.due_date < today();
      return h('article', { class: `pdr prfi ${r.status}` + (rfiWaitsOn(r, mode) ? ' waiting' : '') },
        h('div', { class: 'pdrhead' },
          h('h3', null, h('span', { class: 'psbref', dir: 'ltr', text: `${r.ref || 'RFI'} ` }), r.subject, projTag(r.project_id)),
          rfiStatePill(r)),
        h('p', { class: 'note' }, `${r.from_client ? T.rfiFromClient : T.rfiFromTeam}${r.from_client ? (r.asked_name ? ` (${r.asked_name})` : '') : ` (${teamName(r.asked_name, mode === 'client')})`} · ${fmtDate(r.created_at)}`,
          r.due_date ? h('span', { class: late ? 'pdue' : null, text: ` · ${T.rfiDueShort}: ${fmtDate(r.due_date)}` }) : null),
        h('p', { class: 'pdrdetails', text: r.question }),
        files.length ? h('div', { class: 'pdrfilesbox' }, h('b', { text: T.sbFiles }), h('ul', { class: 'pdrfiles' }, files)) : null,
        answerBox, answerForm, acts, note, threadBox('rfi', r, data.messages, reload));
    });
  }
  const rfiSection = (data, mode, reload, cid, canAct) => h('section', { class: 'psec' },
    h('h2', { text: T.rfiTitle }), h('p', { class: 'note', text: mode === 'client' ? T.rfiLeadClient : T.rfiLead }),
    canAct || mode === 'client' ? opener(`+ ${T.rfiAdd}`, rfiForm(cid, reload, data.work)) : null,
    data.rfis.length ? byWork(data.rfis, data.work, l => rfiCards(data, mode, reload, canAct, l))
      : h('p', { class: 'pempty', text: T.rfiEmpty }));

  // --- Messages: a chat between a company and the team members on it -----------------
  function chatSection(data, mode, cid, reload) {
    const listBox = h('div', { class: 'pchat' });
    // one conversation per project, plus a general one, so each project's talk stays together
    const limited = projLimited();
    const convs = PROJ.list.length ? [...(limited ? [] : [['', T.chatGeneral]]), ...PROJ.list.map(p => [p.id, projName(p)])] : [];
    const convKey = `chatp:${cid || 'me'}`;
    let conv = (() => {
      const saved = sessionStorageGet(convKey);
      if (PROJ.cur && convs.some(c => c[0] === PROJ.cur)) return PROJ.cur;
      if (saved !== null && convs.some(c => c[0] === saved)) return saved;
      return convs.length ? convs[0][0] : '';
    })();
    const inConv = m => !convs.length || (m.project_id || '') === conv;
    const convBar = convs.length ? h('div', { class: 'pconvs', role: 'tablist', 'aria-label': T.chatConvs }) : null;
    const drawConvs = () => {
      if (!convBar) return;
      clear(convBar).append(...convs.map(([id, name]) => h('button', { type: 'button', role: 'tab', class: 'pconv' + (id === conv ? ' on' : ''),
        'aria-selected': id === conv ? 'true' : 'false', text: name, onclick: () => {
          conv = id; sessionStorageSet(convKey, id); drawConvs(); shown = everything.filter(inConv); listBox.dataset.done = ''; paint();
        } })));
    };
    const text = h('textarea', { name: 'body', rows: '1', enterkeyhint: 'send', maxlength: '4000', placeholder: T.chatPh });
    const note = h('p', { class: 'pmsg' });
    const btn = h('button', { class: 'btn red', type: 'submit', text: T.send });
    const att = chatAttach();
    let everything = data.messages.filter(m => m.kind === 'chat');
    let shown = everything.filter(inConv);
    const paint = () => {
      const atEnd = listBox.scrollHeight - listBox.scrollTop - listBox.clientHeight < 40;
      clear(listBox).append(shown.length ? msgList(shown, mode === 'client') : h('p', { class: 'pempty', text: T.chatEmpty }));
      if (atEnd || !listBox.dataset.done) { listBox.scrollTop = listBox.scrollHeight; listBox.dataset.done = '1'; }
    };
    // new messages show up while the tab is open
    let timer = 0;
    const later = ms => { win.clearTimeout(timer); timer = win.setTimeout(refresh, ms); };
    const refresh = async () => {
      if (!listBox.isConnected) return;
      let q = sb.from('messages').select('*').eq('kind', 'chat').order('created_at', { ascending: false }).limit(300);
      if (cid) q = q.eq('client_id', cid);
      const { data: rows, error } = await q;
      if (!error && rows) {
        everything = rows.reverse();
        const list = everything.filter(inConv);
        if (list.length !== shown.length || (list.length && list[list.length - 1].id !== shown[shown.length - 1].id)) { shown = list; paint(); }
      }
      later(doc.hidden ? 60000 : 15000);
    };
    const form = h('form', { class: 'pform pchatform pnodraft', novalidate: true, onsubmit: async e => {
      e.preventDefault();
      const list = att.list();
      if (!text.value.trim() && !list.length) return msg(note, T.required);
      btn.disabled = true;
      const paths = await chatUpload(cid, list, note);
      if (!paths) { btn.disabled = false; return; }
      const { error } = await sb.from('messages').insert({ client_id: cid, kind: 'chat', body: text.value.trim() || filesBody(list),
        project_id: convs.length ? (conv || null) : null, ...(paths.length ? { files: paths, file_names: list.map(f => f.name) } : {}) });
      btn.disabled = false;
      if (error) { if (paths.length) await sb.storage.from(BUCKET).remove(paths); return msg(note, T.failed); }
      text.value = ''; text.style.height = ''; msg(note, ''); att.reset();
      listBox.dataset.done = '';
      win.clearTimeout(timer); refresh();
    } }, att.chips, att.input, att.btn, h('label', null, T.chatWrite, text), btn, note);
    drawConvs();
    win.setTimeout(paint, 0);
    later(15000);
    return h('section', { class: 'psec pchatpage' }, h('h2', { text: T.chatTitle }),
      h('p', { class: 'note', text: mode === 'client' ? T.chatLeadClient : T.chatLead }), convBar, listBox, form);
  }

  // --- Team chat: only the admin, moderators and team members, to everyone or to one person
  const teamRole = r => (r === 'admin' ? T.roles.admin : r === 'moderator' ? T.roles.moderator : r === 'client' ? T.roles.client : T.teamMember);
  async function tabTeamChat(panel, me) {
    clear(panel).append(loadingEl());
    const myEmail = (me.email || '').toLowerCase();
    const isAdmin = me.role === 'admin';
    let people = [];
    try {
      // the admin can write to every account, clients included; the team to the team
      const { data, error } = await sb.rpc(isAdmin ? 'portal_access_list' : 'team_directory');
      if (error) throw error;
      people = (data || []).filter(p => p.email !== myEmail && p.active !== false);
    } catch (e) { return clear(panel).append(h('p', { class: 'pmsg err', text: T.loadFail })); }
    const toSel = h('select', { name: 'to_email' },
      h('option', { value: '', text: T.tcEveryone }),
      isAdmin ? h('option', { value: '*', text: T.tcAllPrivate }) : null,
      people.map(p => h('option', { value: p.email,
        text: `${p.full_name || p.email} · ${p.role === 'staff' ? posLabel(p.job_position) : teamRole(p.role)}${p.role === 'client' && p.client_name ? ` · ${p.client_name}` : ''}` })));
    const nameOf = em => { const p = people.find(x => x.email === em); return p ? (p.full_name || p.email) : em; };
    // @mentions in the whole-team chat
    const mentionable = people.filter(p => p.role !== 'client').map(p => ({ email: p.email, label: p.full_name || p.email.split('@')[0] }));
    const everyName = [...mentionable.map(x => x.label), me.full_name || ''].filter(Boolean).sort((a, b) => b.length - a.length);
    const highlight = body => {
      const parts = []; let i = 0;
      while (i < body.length) {
        const at = body.indexOf('@', i);
        if (at < 0) { parts.push(body.slice(i)); break; }
        const hit = everyName.find(n => body.startsWith(n, at + 1));
        if (!hit) { parts.push(body.slice(i, at + 1)); i = at + 1; continue; }
        parts.push(body.slice(i, at), h('b', { class: 'pmention', text: `@${hit}` })); i = at + 1 + hit.length;
      }
      return parts;
    };
    const saved = sessionStorageGet('tc');
    if (saved && (people.some(p => p.email === saved) || (isAdmin && saved === '*'))) toSel.value = saved;
    const listBox = h('div', { class: 'pchat' });
    const text = h('textarea', { name: 'body', rows: '1', enterkeyhint: 'send', maxlength: '4000', placeholder: T.tcPh });
    const note = h('p', { class: 'pmsg' });
    const btn = h('button', { class: 'btn red', type: 'submit', text: T.send });
    const att = chatAttach();
    let all = [];
    const view = () => {
      const to = toSel.value;
      if (to === '*') return all.filter(m => m.to_email);
      return to ? all.filter(m => (m.to_email === to && m.author_email === myEmail) || (m.to_email === myEmail && m.author_email === to))
        : all.filter(m => !m.to_email);
    };
    let lastKey = '';
    const paint = force => {
      const list = view();
      const key = toSel.value + '|' + list.length + '|' + (list.length ? list[list.length - 1].id : '');
      if (!force && key === lastKey) return;
      lastKey = key;
      const atEnd = listBox.scrollHeight - listBox.scrollTop - listBox.clientHeight < 40;
      const all3 = toSel.value === '*';
      clear(listBox).append(list.length ? bubbles(list, m => !all3 && m.author_email === myEmail,
        m => `${m.author_name || m.author_email || ''} · ${m.author_role === 'staff' ? posLabel(m.author_position) : teamRole(m.author_role)}${all3 && m.to_email ? ` → ${nameOf(m.to_email)}` : ''}`,
        m => (m.to_email && !toSel.value) || all3 ? h('span', { class: 'ppriv', text: `${T.tcPrivate} · ` }) : null, highlight)
        : h('p', { class: 'pempty', text: toSel.value === '*' ? T.tcEmptyAll : toSel.value ? T.tcEmptyOne : `${T.tcEmpty} ${T.tcMentionHint}` }));
      form.hidden = toSel.value === '*';
      if (force || atEnd) listBox.scrollTop = listBox.scrollHeight;
    };
    let timer = 0;
    const later = ms => { win.clearTimeout(timer); timer = win.setTimeout(refresh, ms); };
    const refresh = async () => {
      if (!listBox.isConnected) return;
      const { data, error } = await sb.from('team_messages').select('*').order('created_at', { ascending: false }).limit(500);
      if (!error && data) { all = data.reverse(); paint(false); }
      later(doc.hidden ? 60000 : 15000);
    };
    // a phone's box only fits the short hint; the @ tip is also shown in the empty chat
    const setPh = () => { text.placeholder = !toSel.value && win.matchMedia('(min-width:641px)').matches ? `${T.tcPh} · ${T.tcMentionHint}` : T.tcPh; };
    toSel.addEventListener('change', () => { sessionStorageSet('tc', toSel.value); setPh(); paint(true); });
    setPh();
    const sugg = h('div', { class: 'pmentions', hidden: true });
    const showSugg = () => {
      if (toSel.value) { sugg.hidden = true; return; }
      const upto = text.value.slice(0, text.selectionStart || text.value.length);
      const at = upto.lastIndexOf('@');
      const q = at >= 0 ? upto.slice(at + 1) : null;
      if (q === null || /\n/.test(q) || q.length > 30 || (at > 0 && !/\s/.test(upto[at - 1]))) { sugg.hidden = true; return; }
      const hits = mentionable.filter(x => x.label.toLowerCase().includes(q.toLowerCase())).slice(0, 6);
      if (!hits.length) { sugg.hidden = true; return; }
      clear(sugg).append(...hits.map(x => h('button', { type: 'button', class: 'pmentionbtn', text: `@${x.label}`, onmousedown: e => e.preventDefault(), onclick: () => {
        const rest = text.value.slice(upto.length);
        text.value = `${upto.slice(0, at)}@${x.label} ${rest}`;
        const pos = at + x.label.length + 2; text.focus(); text.setSelectionRange(pos, pos);
        sugg.hidden = true;
      } })));
      sugg.hidden = false;
    };
    const form = h('form', { class: 'pform pchatform pnodraft', novalidate: true, onsubmit: async e => {
      e.preventDefault();
      const list = att.list();
      if (!text.value.trim() && !list.length) return msg(note, T.required);
      btn.disabled = true;
      const paths = await chatUpload(null, list, note);
      if (!paths) { btn.disabled = false; return; }
      const body = text.value.trim() || filesBody(list);
      const mentions = toSel.value ? [] : mentionable.filter(x => body.includes(`@${x.label}`)).map(x => x.email);
      const { error } = await sb.from('team_messages').insert(Object.assign({ body, to_email: toSel.value || null }, mentions.length ? { mentions } : {},
        paths.length ? { files: paths, file_names: list.map(f => f.name) } : {}));
      btn.disabled = false;
      if (error) { if (paths.length) await sb.storage.from(BUCKET).remove(paths); return msg(note, T.failed); }
      text.value = ''; text.style.height = ''; msg(note, ''); att.reset();
      win.clearTimeout(timer); await refresh(); paint(true);
    } }, sugg, att.chips, att.input, att.btn, h('label', null, T.tcWrite, text), btn, note);
    text.addEventListener('input', showSugg);
    text.addEventListener('blur', () => win.setTimeout(() => { sugg.hidden = true; }, 200));
    clear(panel).append(h('section', { class: 'psec pchatpage' }, h('h2', { text: T.tabTeamChat }),
      h('p', { class: 'note', text: T.tcLead }), field(T.tcTo, toSel), listBox, form));
    await refresh();
    if (sessionStorageGet('tc') === '@latest') {
      const last = [...all].reverse().find(m => m.to_email === myEmail && m.author_email !== myEmail);
      const pick = last && people.some(p => p.email === last.author_email) ? last.author_email : '';
      toSel.value = pick; sessionStorageSet('tc', pick);
    }
    paint(true);
    // opened from a notification: go straight to the reply box
    if (sessionStorageGet('tcreply') === '1') {
      sessionStorageSet('tcreply', '');
      win.setTimeout(() => { try { form.scrollIntoView({ block: 'center', behavior: 'smooth' }); text.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }, 350);
    }
  }

  // --- a client's private messages with the admin -------------------------------------
  async function tabClientPrivate(panel, me) {
    const myEmail = (me.email || '').toLowerCase();
    const listBox = h('div', { class: 'pchat' });
    const text = h('textarea', { name: 'body', rows: '1', enterkeyhint: 'send', maxlength: '4000', placeholder: T.tcPh });
    const note = h('p', { class: 'pmsg' });
    const btn = h('button', { class: 'btn red', type: 'submit', text: T.send });
    const att = chatAttach();
    let all = [];
    const admin = () => { const m = [...all].reverse().find(x => x.author_email !== myEmail); return m ? m.author_email : null; };
    const paint = () => {
      clear(listBox).append(all.length ? bubbles(all, m => m.author_email === myEmail, () => 'Admin') : h('p', { class: 'pempty', text: T.tcEmptyOne }));
      listBox.scrollTop = listBox.scrollHeight;
      form.hidden = !admin();
    };
    let timer = 0;
    const refresh = async () => {
      if (!listBox.isConnected) return;
      const { data, error } = await sb.from('team_messages').select('*').order('created_at', { ascending: false }).limit(300);
      if (!error && data) { const n = data.reverse(); if (n.length !== all.length) { all = n; paint(); } }
      win.clearTimeout(timer); timer = win.setTimeout(refresh, doc.hidden ? 60000 : 15000);
    };
    const form = h('form', { class: 'pform pchatform pnodraft', novalidate: true, onsubmit: async e => {
      e.preventDefault();
      const list = att.list();
      if (!text.value.trim() && !list.length) return msg(note, T.required);
      btn.disabled = true;
      const paths = await chatUpload(null, list, note);
      if (!paths) { btn.disabled = false; return; }
      const { error } = await sb.from('team_messages').insert({ body: text.value.trim() || filesBody(list), to_email: admin(),
        ...(paths.length ? { files: paths, file_names: list.map(f => f.name) } : {}) });
      btn.disabled = false;
      if (error) { if (paths.length) await sb.storage.from(BUCKET).remove(paths); return msg(note, T.failed); }
      text.value = ''; text.style.height = ''; msg(note, ''); att.reset();
      all = []; refresh();
    } }, att.chips, att.input, att.btn, h('label', null, T.tcWrite, text), btn, note);
    clear(panel).append(h('section', { class: 'psec pchatpage' }, h('h2', { text: T.tabPrivate }),
      h('p', { class: 'note', text: T.tcLeadClient }), listBox, form));
    await refresh();
  }

  // --- admin: every uploaded file, to clear space before the free 1 GB fills ----------
  const sizeOr0 = n => (n ? fmtSize(n) : '0 KB');
  async function tabStorage(panel) {
    clear(panel).append(loadingEl());
    const { data, error } = await sb.rpc('portal_files');
    if (error) return clear(panel).append(h('p', { class: 'pmsg err', text: T.loadFail }));
    let files = data || [];
    const coPick = select('client', [['', T.actAllCompanies]], sessionStorageGet('stc') || '');
    const cos = [...new Map(files.filter(f => f.client_id).map(f => [f.client_id, f.client_name || '-'])).entries()];
    cos.forEach(([id, name]) => coPick.append(h('option', { value: id, text: name })));
    coPick.value = sessionStorageGet('stc') || '';
    const places = Object.keys(T.fsPlaces);
    const placePick = select('place', [['', T.actAllTypes], ...places.map(k => [k, T.fsPlaces[k]])], sessionStorageGet('stp') || '');
    const sortPick = select('sort', [['size', T.fsSortSize], ['old', T.fsSortOld], ['new', T.fsSortNew]], sessionStorageGet('sts') || 'size');
    const listBox = h('div');
    const sumBox = h('div', { class: 'pstats' });
    const note = h('p', { class: 'pmsg' });
    const picked = new Set();
    const delBtn = h('button', { class: 'btn red small', type: 'button', disabled: true });
    const nameOf = f => f.path.split('/').pop().replace(/^\d{10,}-(\d+-)?/, '');
    const shown = () => {
      let list = files.filter(f => (!coPick.value || f.client_id === coPick.value) && (!placePick.value || f.place === placePick.value));
      const by = sortPick.value;
      list = list.slice().sort((a, b) => by === 'size' ? b.size_bytes - a.size_bytes
        : by === 'old' ? String(a.uploaded_at).localeCompare(String(b.uploaded_at)) : String(b.uploaded_at).localeCompare(String(a.uploaded_at)));
      return list;
    };
    const setDel = () => { delBtn.disabled = !picked.size; delBtn.textContent = `${T.fsDeletePicked} (${picked.size})`; };
    const forget = async f => {
      const r1 = await sb.rpc('portal_file_forget', { p_path: f.path });
      if (r1.error) return false;
      const r2 = await sb.storage.from(BUCKET).remove([f.path]);
      return !r2.error;
    };
    const draw = () => {
      const list = shown();
      const total = list.reduce((a, f) => a + Number(f.size_bytes || 0), 0);
      const all = files.reduce((a, f) => a + Number(f.size_bytes || 0), 0);
      const unused = files.filter(f => f.place === 'unused');
      clear(sumBox).append(...[[T.fsAll, sizeOr0(all)], [T.fsShown, `${list.length} · ${sizeOr0(total)}`],
        [T.fsUnused, `${unused.length} · ${sizeOr0(unused.reduce((a, f) => a + Number(f.size_bytes || 0), 0))}`, unused.length > 0]]
        .map(([k, v, red]) => h('div', { class: red ? 'due' : null }, h('span', { text: k }), h('b', { dir: 'ltr', text: v }))));
      const rows = list.map(f => {
        const box = h('input', { type: 'checkbox', 'aria-label': nameOf(f) });
        box.checked = picked.has(f.path);
        box.addEventListener('change', () => { if (box.checked) picked.add(f.path); else picked.delete(f.path); setDel(); });
        const dl = h('button', { class: 'linkbtn', type: 'button', text: T.download });
        dl.addEventListener('click', () => download({ storage_path: f.path, file_name: nameOf(f) }, dl));
        return h('tr', null,
          h('td', null, box),
          h('td', null, h('b', { dir: 'ltr', text: nameOf(f) })),
          h('td', { class: 'num', dir: 'ltr', text: fmtSize(Number(f.size_bytes) || 1) }),
          h('td', { text: fmtDate(f.uploaded_at) }),
          h('td', { text: f.client_name || (f.place === 'team_files' ? T.fsTeam : '-') }),
          h('td', null, pill(f.place === 'unused' ? 'overdue' : 'in_progress', T.fsPlaces[f.place] || f.place),
            f.item_title ? h('small', { text: f.item_title }) : null, f.project_name ? h('small', { text: f.project_name }) : null,
            f.uploaded_by ? h('small', { dir: 'ltr', text: f.uploaded_by }) : null),
          h('td', { class: 'acts' }, dl, h('button', { class: 'linkbtn danger', type: 'button', text: T.remove, onclick: async e => {
            if (!win.confirm(T.fsConfirmOne.replace('{name}', nameOf(f)).replace('{where}', T.fsPlaces[f.place] || f.place))) return;
            e.currentTarget.disabled = true;
            if (!(await forget(f))) { e.currentTarget.disabled = false; return msg(note, T.failed); }
            files = files.filter(x => x.path !== f.path); picked.delete(f.path); setDel(); draw();
            msg(note, T.fsDeleted.replace('{n}', '1'), true);
          } })));
      });
      clear(listBox).append(table(['', T.fsFile, T.fsSize, T.fsDate, T.colCompany, T.fsWhere, ''], rows, T.fsEmpty));
    };
    delBtn.addEventListener('click', async () => {
      const list = files.filter(f => picked.has(f.path));
      if (!list.length || !win.confirm(T.fsConfirmMany.replace('{n}', String(list.length)))) return;
      delBtn.disabled = true; msg(note, T.fsDeleting, true);
      let done = 0;
      for (const f of list) { if (await forget(f)) { done++; files = files.filter(x => x.path !== f.path); picked.delete(f.path); } }
      setDel(); draw();
      msg(note, done === list.length ? T.fsDeleted.replace('{n}', String(done)) : T.failed, done === list.length);
    });
    const pickAll = h('button', { class: 'btn line small', type: 'button', text: T.fsPickShown, onclick: () => { shown().forEach(f => picked.add(f.path)); setDel(); draw(); } });
    const pickNone = h('button', { class: 'btn line small', type: 'button', text: T.fsPickNone, onclick: () => { picked.clear(); setDel(); draw(); } });
    [[coPick, 'stc'], [placePick, 'stp'], [sortPick, 'sts']].forEach(([el, k]) => el.addEventListener('change', () => { sessionStorageSet(k, el.value); draw(); }));
    setDel();
    clear(panel).append(storageBlock(true), section(T.fsTitle, h('p', { class: 'note', text: T.fsLead }), sumBox,
      h('div', { class: 'row3 pnoprint' }, field(T.colCompany, coPick), field(T.fsWhere, placePick), field(T.fsSort, sortPick)),
      h('div', { class: 'pdracts pnoprint' }, pickAll, pickNone, delBtn), note, listBox));
    draw();
  }

  // --- admin: who added, changed or removed what, and when ----------------------------
  async function tabActivity(panel) {
    clear(panel).append(loadingEl());
    let clients = [];
    try { clients = await getClients(); } catch (e) { /* names are optional */ }
    const coName = id => { const c = clients.find(x => x.id === id); return c ? (AR && c.name_ar) || c.name : ''; };
    const coPick = select('client', [['', T.actAllCompanies], ...clients.map(c => [c.id, (AR && c.name_ar) || c.name])], sessionStorageGet('actc') || '');
    const types = Object.keys(T.actTypes);
    const typePick = select('type', [['', T.actAllTypes], ...types.map(k => [k, T.actTypes[k]])], sessionStorageGet('actt') || '');
    const listBox = h('div');
    const load = async () => {
      clear(listBox).append(loadingEl());
      let q = sb.from('activity_log').select('*').order('at', { ascending: false }).limit(300);
      if (coPick.value) q = q.eq('client_id', coPick.value);
      if (typePick.value) q = q.eq('item_type', typePick.value);
      const { data, error } = await q;
      if (error) return clear(listBox).append(h('p', { class: 'pmsg err', text: T.loadFail }));
      const rows = (data || []).map(a => h('tr', null,
        h('td', { text: fmtWhen(a.at) }),
        h('td', null, h('span', { dir: 'ltr', text: a.actor || T.actSystem })),
        h('td', null, pill(a.action === 'insert' ? 'approved' : a.action === 'delete' ? 'declined' : 'in_progress', T.actActions[a.action] || a.action)),
        h('td', null, h('b', { text: T.actTypes[a.item_type] || a.item_type }), a.title ? h('small', { text: a.title }) : null),
        h('td', { text: a.client_id ? coName(a.client_id) || '-' : '-' })));
      clear(listBox).append(table([T.actWhen, T.actWho, T.actWhat, T.actItem, T.colCompany], rows, T.actEmpty));
    };
    coPick.addEventListener('change', () => { sessionStorageSet('actc', coPick.value); load(); });
    typePick.addEventListener('change', () => { sessionStorageSet('actt', typePick.value); load(); });
    clear(panel).append(section(T.actTitle, h('p', { class: 'note', text: T.actLead }),
      h('div', { class: 'row2 pnoprint' }, field(T.colCompany, coPick), field(T.actType, typePick)), listBox));
    load();
  }

  // --- admin: money across every company ----------------------------------------
  async function tabMoney(panel, goTab) {
    clear(panel).append(loadingEl());
    let clients, invs, pays;
    try {
      const [c, i, p] = await Promise.all([getClients(),
        sb.from('invoices').select('*').order('due_date', { ascending: true }),
        sb.from('payments').select('*')]);
      if (i.error || p.error) throw i.error || p.error;
      clients = c; invs = (i.data || []).filter(x => !x.cancelled); pays = p.data || [];
    } catch (e) { return clear(panel).append(h('p', { class: 'pmsg err', text: T.loadFail })); }
    const paidOn = inv => pays.filter(p => p.invoice_id === inv.id).reduce((a, p) => a + Number(p.amount || 0), 0);
    const bal = inv => Math.max(0, Number(inv.amount) - paidOn(inv));
    const curOf = id => (invs.find(x => x.id === id) || {}).currency || 'EGP';
    const month = today().slice(0, 7);
    const overdue = invs.filter(x => invoiceState(x, paidOn(x)) === 'overdue');
    const owed = sums(invs, bal), late = sums(overdue, bal);
    const paidMonth = sums(pays.filter(p => String(p.paid_on || '').slice(0, 7) === month), p => p.amount, p => curOf(p.invoice_id));
    const invMonth = sums(invs.filter(x => String(x.issue_date || '').slice(0, 7) === month), x => x.amount);
    const nameOf = id => { const c = clients.find(x => x.id === id) || {}; return (AR && c.name_ar) || c.name || '-'; };
    const whoOf = x => (x.client_id === ONE_OFF ? x.bill_to || '-' : nameOf(x.client_id));
    const openBtn = id => h('button', { class: 'linkbtn pnoprint', type: 'button', text: T.openCompany,
      onclick: () => { if (id === ONE_OFF) return goTab('invoices'); sessionStorageSet('pc', id); goTab('clients'); } });
    const outside = [...new Set(invs.filter(x => x.client_id === ONE_OFF).map(x => x.bill_to || '-'))].map(n => ({ id: ONE_OFF, name: n }));
    const rows = [...clients, ...outside].map(c => {
      const theirs = x => x.client_id === c.id && (c.id !== ONE_OFF || (x.bill_to || '-') === c.name);
      const ci = invs.filter(theirs);
      if (!ci.length) return null;
      const co = overdue.filter(theirs);
      const due = sums(ci, bal);
      const hasLate = co.length > 0;
      return h('tr', null,
        h('td', null, h('b', { text: (AR && c.name_ar) || c.name })),
        h('td', { class: 'num', dir: 'ltr', text: showSums(sums(ci, x => x.amount)) }),
        h('td', { class: 'num', dir: 'ltr', text: showSums(sums(ci, paidOn)) }),
        h('td', { class: 'num' + ([...due.values()].some(v => v > 0.004) ? ' due' : ''), dir: 'ltr', text: showSums(due) }),
        h('td', { class: 'num', dir: 'ltr' }, hasLate ? pill('overdue', showSums(sums(co, bal))) : '-'),
        h('td', { class: 'acts' }, openBtn(c.id)));
    }).filter(Boolean);
    const lateRows = overdue.map(x => h('tr', null,
      h('td', { text: whoOf(x) }),
      h('td', null, h('span', { dir: 'ltr', text: x.invoice_no })),
      h('td', { text: fmtDate(x.due_date) }),
      h('td', { class: 'num', dir: 'ltr', text: String(Math.max(0, Math.round((new Date(today()) - new Date(x.due_date)) / 864e5))) }),
      h('td', { class: 'num', dir: 'ltr', text: money(bal(x), x.currency) }),
      h('td', { class: 'acts' }, openBtn(x.client_id))));
    clear(panel).append(
      printHead(T.moneyTitle, null),
      h('div', { class: 'ptitlebar' }, h('h2', { text: T.moneyTitle }), printBtn()),
      h('div', { class: 'pstats' },
        [[T.moneyOwed, showSums(owed), [...owed.values()].some(v => v > 0.004)], [T.moneyOverdue, showSums(late), overdue.length > 0],
          [T.moneyPaidMonth, showSums(paidMonth)], [T.moneyInvMonth, showSums(invMonth)]]
          .map(([k, v, red]) => h('div', { class: red ? 'due' : null }, h('span', { text: k }), h('b', { dir: 'ltr', text: v })))),
      section(T.moneyOverdueList, table([T.colCompany, T.colInvNo, T.colDue, T.colDaysLate, T.colBalance, ''], lateRows, T.moneyNoOverdue)),
      section(T.moneyByCompany, table([T.colCompany, T.colInvoiced, T.colPaid, T.colBalance, T.colOverdue, ''], rows, T.moneyEmpty)));
  }

  // --- admin: enquiries sent from the website's Contact page ---------------------
  const ENQ = ['new', 'contacted', 'quoted', 'won', 'lost'];
  const enqPill = st => pill(st === 'new' ? 'r-new' : st === 'won' ? 'approved' : st === 'lost' ? 'declined' : 'in_progress', T.enqStatus[st] || st);
  async function tabEnquiries(panel, onCount) {
    const load = async () => {
      clear(panel).append(loadingEl());
      const { data, error } = await sb.from('quote_requests').select('*').order('created_at', { ascending: false }).limit(500);
      if (error) return clear(panel).append(h('p', { class: 'pmsg err', text: T.loadFail }));
      const list = data || [];
      if (onCount) onCount(list.filter(q => q.status === 'new').length);
      const rows = list.map(q => {
        const mail = cleanEmail(q.email);
        const row = h('tr', null,
          h('td', { text: fmtDate(q.created_at) }),
          h('td', null, h('b', { text: q.name }), q.company ? h('div', { text: q.company }) : null,
            mail ? h('div', null, h('a', { href: 'mailto:' + mail, dir: 'ltr', text: mail })) : null,
            q.phone ? h('div', null, h('a', { href: telHref(q.phone), dir: 'ltr', text: q.phone })) : null),
          h('td', null, q.service ? h('b', { text: q.service }) : null, h('div', { class: 'pmsgtext', text: q.message })),
          h('td', null, enqPill(q.status), q.admin_note ? h('div', { class: 'note', text: q.admin_note }) : null),
          h('td', { class: 'acts' },
            editBtn(() => inlineEdit(row, 5, [
              field(T.colStatus, select('status', ENQ.map(x => [x, T.enqStatus[x]]), q.status)),
              field(T.colNote, h('textarea', { name: 'admin_note', rows: '2', maxlength: '2000', value: q.admin_note || '' }))
            ], async (f, note) => {
              await saveEdit('quote_requests', q.id, { status: val(f, 'status'), admin_note: val(f, 'admin_note') || null }, note, load);
            })),
            h('button', { class: 'linkbtn danger', type: 'button', text: T.remove, onclick: async () => {
              if (!win.confirm(T.confirmRemove)) return;
              const { error: e2 } = await sb.from('quote_requests').delete().eq('id', q.id);
              if (e2) return win.alert(T.failed);
              load();
            } })));
        return row;
      });
      clear(panel).append(section(T.enqTitle, h('p', { class: 'note', text: T.enqLead }),
        table([T.colReceived, T.colFrom, T.colMessage, T.colStatus, ''], rows, T.enqEmpty)));
    };
    load();
  }

  // Support (clients): WhatsApp and email for help with the portal or a project
  const WA_PATH = 'M16 3C9 3 3.3 8.6 3.3 15.6c0 2.3.6 4.4 1.7 6.3L3 29l7.3-1.9c1.8 1 3.8 1.5 5.8 1.5 7 0 12.7-5.7 12.7-12.6C28.8 8.6 23.1 3 16 3zm0 23.3c-1.9 0-3.7-.5-5.3-1.4l-.4-.2-4.3 1.1 1.2-4.2-.3-.4a10.4 10.4 0 0 1-1.6-5.6C5.3 9.8 10.1 5.1 16 5.1s10.7 4.7 10.7 10.5S21.9 26.3 16 26.3zm5.9-7.9c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7.1a8.7 8.7 0 0 1-4.3-3.7c-.3-.6.3-.5.9-1.7.1-.2 0-.4 0-.5l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.2.2 2.1 3.2 5.1 4.5 1.9.8 2.6.9 3.6.7.6-.1 1.9-.8 2.1-1.5.3-.7.3-1.4.2-1.5-.1-.1-.3-.2-.6-.3z';
  function tabSupport(panel) {
    const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 32 32'); svg.setAttribute('aria-hidden', 'true');
    const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', WA_PATH); path.setAttribute('fill', 'currentColor'); svg.append(path);
    const wa = h('a', { class: 'btn wa', href: `https://wa.me/201001292564?text=${encodeURIComponent(T.supWaText)}`, target: '_blank', rel: 'noopener' }, svg, T.supWa);
    const mail = h('a', { class: 'btn line', href: 'mailto:info@imengineering.net' }, T.supMail);
    clear(panel).append(h('section', { class: 'psec' }, h('h2', { text: T.tabSupport }),
      h('div', { class: 'pcard psupport' }, h('p', { class: 'lead', text: T.supLead }), h('div', { class: 'btns' }, wa, mail),
        h('p', { class: 'note', text: T.supNote }))));
  }

  let clientDraw = 0;
  async function viewClient(me, again) {
    // if the person signs out or a newer redraw starts while this one is loading, this one is dropped
    const at = routeId, mineDraw = ++clientDraw;
    const stale = () => at !== routeId || mineDraw !== clientDraw;
    isClientView = true;
    doc.documentElement.classList.add('psigned');
    doc.documentElement.classList.remove('pteamview');
    const reloadClient = () => viewClient(me, true);
    refreshView = reloadClient;
    const company = (AR && me.client_name_ar) || me.client_name || '';
    const body = h('div');
    const logo = sb.from('clients').select('logo_path').eq('id', me.client_id).maybeSingle();
    const loading = Promise.all([loadClientData(null), sb.from('team_messages').select('id', { count: 'exact', head: true }).then(r => r, () => null), myPayments()]);
    loading.catch(() => {});
    const co = await logo;
    if (stale()) return;
    const logoPath = co && co.data ? co.data.logo_path : null;
    const frame = h('section', { class: 'band' }, h('div', { class: 'wrap' },
      bar(me), printHead(company, logoPath),
      h('div', { class: 'phead pnoprint' }, greeting(me),
        h('div', { class: 'pco' }, logoImg(logoPath, company), h('div', null, h('span', { class: 'kicker', text: T.yourCompany }), h('b', { text: company })))),
      body));
    // the first time, the page frame and a loading outline show at once; after that the old page stays until the new one is ready
    if (!again) { body.append(loadingEl()); clear(root).append(frame); }
    let all, dm, mine;
    try { [all, dm, mine] = await loading; } catch (e) { if (stale()) return; clear(root).append(frame); return clear(body).append(h('p', { class: 'pmsg err', text: T.loadFail })); }
    if (stale()) return;
    const keep = win.scrollY;
    if (again) clear(root).append(frame);
    setProjects(all.projects, 'cp');
    let data = scopeData(all, PROJ.cur);
    let waiting = 0;
    let toReview = 0;
    const hasDm = !!(dm && !dm.error && dm.count > 0);
    const tabs = [['dash', T.tabDash], ['invoices', T.invTitle], ['work', T.tabWork], ['pay', T.tabPay], ['updates', T.tabUpdates],
      ['submittals', T.tabSubmittals], ['rfis', T.tabRfis], ['variations', T.voTitle], ['snags', T.snTitle], ['data', T.drTab],
      ['contract', T.tabContract], ['files', T.docsTitle], ['jobs', T.reqTitle], ['chat', T.tabChat], ...(hasDm ? [['teamchat', T.tabPrivate]] : []), ['search', T.tabSearch], ['notes', T.tabNotes], ['support', T.tabSupport], ['settings', T.tabSettings]];
    const addMyPay = () => { if (!tabs.some(t => t[0] === 'mypay')) tabs.splice(tabs.findIndex(t => t[0] === 'notes'), 0, ['mypay', T.tabMyPay]); };
    if (mine.length) addMyPay();
    let rfiWait = 0, voWait = 0, snWait = 0;
    const counted = (k, t) => (k === 'submittals' && toReview ? `${t} (${toReview})` : k === 'data' && waiting ? `${t} (${waiting})`
      : k === 'rfis' && rfiWait ? `${t} (${rfiWait})` : k === 'variations' && voWait ? `${t} (${voWait})`
      : k === 'snags' && snWait ? `${t} (${snWait})` : t);
    let current = wantNotes() ? 'notes' : sessionStorageGet('ct') || 'dash';
    if (!tabs.some(t => t[0] === current)) current = 'dash';
    let unread = 0;
    const tabBar = h('div', { class: 'ptabs', role: 'tablist' });
    const panel = h('div', { class: 'ppanel' });
    const coverSlot = h('div');
    const go = k => { current = k; sessionStorageSet('ct', k); draw(); };
    const setUnread = n => { setBell(n); if (n !== unread) { unread = n; drawBar(); } };
    bellGo = () => go('notes'); bellCount = setUnread; searchGo = () => go('search');
    const mnav = h('div', { class: 'pmnavwrap' });
    const clientLabel = (k, t) => (k === 'notes' && unread ? `${t} (${unread})` : counted(k, t));
    const drawBar = () => {
      drawMenu(tabBar, tabs, CLIENT_MENU, ([k, t]) => tabBtn(k, clientLabel(k, t), k === current, () => go(k)));
      drawMobileNav(mnav, tabs, current, clientLabel, go, ['dash', 'invoices', 'chat', 'files'], CLIENT_MENU);
    };
    const openClientNote = n => {
      if (String(n.ref || '').startsWith('doc:')) return openRef(n.ref);
      if (n.section === 'mypay') addMyPay();
      return go(tabs.some(t => t[0] === n.section) ? n.section : 'dash');
    };
    const draw = () => {
      waiting = data.dataRequests.filter(r => r.status === 'open').length;
      toReview = data.submittals.filter(x => x.status === 'submitted').length;
      rfiWait = data.rfis.filter(r => rfiWaitsOn(r, 'client')).length;
      voWait = data.variations.filter(v => v.status === 'pending').length;
      snWait = data.snags.filter(x => snWaitsOn(x, 'client')).length;
      drawBar();
      clear(coverSlot).append(...[coverBanner(company, logoPath)].filter(Boolean));
      if (current === 'notes') return tabNotes(panel, openClientNote, setUnread, null, () => { sessionStorageSet('st', 'alerts'); go('settings'); });
      if (current === 'settings') return tabSettings(panel, me);
      if (current === 'support') return tabSupport(panel);
      if (current === 'mypay') return tabMyPay(panel);
      if (current === 'pay') return tabPay(panel, data, me, reloadClient, () => go('support')).then(() => { panel.append(documents().clientList()); });
      if (current === 'teamchat') return tabClientPrivate(panel, me);
      if (current === 'search') return tabSearch(panel, r => {
        sessionStorageSet('cp', '');
        const k = r.kind === 'invoice' ? 'invoices' : searchSection(r.kind);
        if (r.project_id !== undefined && PROJ.cur && r.project_id !== PROJ.cur) { PROJ.cur = ''; data = scopeData(all, ''); }
        go(tabs.some(t => t[0] === k) ? k : 'dash');
      });
      const others = data.docs.filter(d => d.category !== 'contract' && !d.request_id);
      const contracts = contractDocs(data);
      clear(panel).append(...(
        current === 'dash' ? [
          todoCard(T.todoYou, [
            [waiting, T.drWaitingYou, () => go('data')],
            [toReview, T.sbWaiting, () => go('submittals')],
            [voWait, T.todoVo, () => go('variations')],
            [rfiWait, T.todoRfi, () => go('rfis')],
            [snWait, T.todoSnCheck, () => go('snags')],
            [data.invoices.filter(i => ['due', 'part', 'overdue'].includes(invoiceState(i, data.payments.filter(p => p.invoice_id === i.id).reduce((a, p) => a + Number(p.amount), 0)))).length, T.todoInvoices, () => go('invoices')]]),
          h('section', { class: 'psec' }, h('div', { class: 'ptitlebar' }, h('h2', { text: T.dashTitle }), printBtn()),
            workDashboard(data.work), summary(data)),
          timelineSection(data, false, me.client_id, reloadClient)]
        : current === 'invoices' ? [
          h('div', { class: 'ptitlebar pnoprint' }, h('span'), statementBtn(() => statementView(panel, data, company, logoPath, draw))),
          section(T.invTitle, table(invHeads(false), invoiceRows(data, false, reloadClient), T.invEmpty)),
          section(T.payTitle, table([...payHeads(false), ''], clientPaymentRows(data), T.payEmpty)),
          documents().clientList()]
        : current === 'work' ? [section(T.workTitle, table(workHeads(false), workRows(data, false), T.workEmpty))]
        : current === 'updates' ? [updatesSection(data, false, reloadClient, null, T.updatesEmptyClient)]
        : current === 'submittals' ? [submittalsSection(data, 'client', reloadClient, null, false)]
        : current === 'rfis' ? [rfiSection(data, 'client', reloadClient, me.client_id, false)]
        : current === 'variations' ? [voSection(data, 'client', reloadClient, me.client_id, false)]
        : current === 'snags' ? [snagSection(data, 'client', reloadClient, me.client_id, false)]
        : current === 'chat' ? [chatSection(data, 'client', me.client_id, reloadClient)]
        : current === 'data' ? [
          section(T.drClientTitle, h('p', { class: 'note', text: T.drClientLead }),
            data.dataRequests.length ? h('div', { class: 'pdrlist' }, dataRequestCards(data, 'client', reloadClient))
              : h('p', { class: 'pempty', text: T.drClientEmpty }))]
        : current === 'contract' ? [
          documents().clientList(),
          section(T.tabContract, table(docHeads, docRows(contracts, false, reloadClient, data.comments), T.contractEmpty))]
        : current === 'files' ? [
          section(T.docsTitle, opener(`+ ${T.cfTitle}`, clientUploadForm(me.client_id, reloadClient)),
            table(docHeads, docRows(others, false, reloadClient, data.comments), T.docsEmpty))]
        : [section(T.reqTitle, opener(`+ ${T.reqNew}`, requestForm(me.client_id, reloadClient)),
            table(reqHeads(false), requestRows(data, false), T.reqEmpty))]
      ).filter(Boolean));
    };
    const picker = projPicker('cp', () => { data = scopeData(all, PROJ.cur); draw(); });
    const nudgeSlot = h('div');
    clear(body).append(h('div', { class: 'playout' }, tabBar, h('div', { class: 'pmain' }, ...[nudgeSlot, picker, coverSlot, panel].filter(Boolean))), mnav);
    pushNudge(nudgeSlot, true);
    draw();
    if (again) win.scrollTo(0, keep);
    openPending(openClientNote);
    openDocLink();
    maybeTour(me, pushAsk); pushResume();
    if (current !== 'notes') unreadCount().then(setUnread, () => {});
  }

  // --- payments made to me ----------------------------------------------------
  async function myPayments() {
    try { const r = await sb.rpc('my_payments_received'); return r && !r.error ? r.data || [] : []; } catch (e) { return []; }
  }
  async function tabMyPay(panel) {
    clear(panel).append(loadingEl());
    const list = await myPayments();
    const sums = new Map();
    list.forEach(p => sums.set(p.currency, Math.round(((sums.get(p.currency) || 0) + Number(p.amount)) * 100) / 100));
    const rows = list.map(p => h('tr', null, h('td', { text: fmtDate(p.spent_on) }), h('td', { text: categoryName(p.category, AR) }),
      h('td', { class: 'num', dir: 'ltr', text: money(p.amount, p.currency) }), h('td', { text: methodLabel(p.method, AR) }), h('td', { text: p.note || '-' })));
    clear(panel).append(section(T.mpTitle, h('p', { class: 'note', text: T.mpLead }),
      list.length ? h('p', { class: 'ptotal' }, h('span', { text: `${T.mpTotal}: ` }), h('b', { dir: 'ltr', text: [...sums].map(([c, v]) => money(v, c)).join(' + ') })) : null,
      table(T.mpHeads, rows, T.mpEmpty)));
  }

  // --- team view -------------------------------------------------------------
  async function viewStaff(me) {
    isClientView = false;
    doc.documentElement.classList.add('psigned', 'pteamview');
    const isAdmin = me.role === 'admin';
    const isMgr = isManager(me);
    const tabs = [['dash', T.tabDash], ['clients', T.tabClients]];
    tabs.push(['teamchat', T.tabTeamChat], ['search', T.tabSearch]);
    if (me.can_internal) tabs.push(['internal', T.tabInternal]);
    // a moderator sees what the admin sees, except the accounts
    if (isAdmin) tabs.push(['business', business().label]);
    if (isMgr) {
      if (!isAdmin) tabs.push(['money', T.tabMoney]); // the admin finds this under Business, Who owes
      tabs.push(['enquiries', T.tabEnquiries]);
    }
    if (isAdmin) tabs.push(['accounts', T.tabAccounts]);
    if (isMgr) tabs.push(['storage', T.tabStorage], ['activity', T.tabActivity]);
    tabs.push(['notes', T.tabNotes], ['settings', T.tabSettings]);
    const addMyPay = () => { if (!tabs.some(t => t[0] === 'mypay')) tabs.splice(tabs.findIndex(t => t[0] === 'notes'), 0, ['mypay', T.tabMyPay]); };
    if (!isAdmin && (await myPayments()).length) addMyPay();
    let newEnq = 0;
    let unread = 0;
    const enqLabel = () => (newEnq ? `${T.tabEnquiries} (${newEnq})` : T.tabEnquiries);
    const panel = h('div', { class: 'ppanel' });
    let current = wantNotes() ? 'notes' : sessionStorageGet('pt') || 'dash';
    // links and saved tabs that point at what now lives under Business
    const inBusiness = k => isAdmin && ['invoices', 'quotes', 'contracts', 'money'].includes(k);
    let part = null;
    if (inBusiness(current)) { part = current === 'money' ? 'owes' : current; current = 'business'; }
    if (!tabs.some(t => t[0] === current)) current = 'dash';
    const tabBar = h('div', { class: 'ptabs', role: 'tablist' });
    const mnav = h('div', { class: 'pmnavwrap' });
    const staffLabel = (k, t) => (k === 'enquiries' ? enqLabel() : k === 'notes' && unread ? `${t} (${unread})` : t);
    const drawTabs = () => {
      drawMenu(tabBar, tabs, TEAM_MENU, ([k, t]) => tabBtn(k, staffLabel(k, t),
        k === current, () => { current = k; sessionStorageSet('pt', k); drawTabs(); show(); }));
      const main = isAdmin ? ['dash', 'clients', 'business', 'teamchat'] : me.role === 'moderator' ? ['dash', 'clients', 'teamchat', 'enquiries']
        : ['dash', 'clients', 'teamchat', 'internal', 'invoices', 'mypay', 'settings'];
      drawMobileNav(mnav, tabs, current, staffLabel, k => { current = k; sessionStorageSet('pt', k); drawTabs(); show(); }, main, TEAM_MENU);
    };
    const goTab = k => {
      if (inBusiness(k)) { part = k === 'money' ? 'owes' : k; k = 'business'; }
      current = k; sessionStorageSet('pt', k); drawTabs(); show();
    };
    tradingGo = goTab;
    const setEnq = n => { if (n !== newEnq) { newEnq = n; drawTabs(); } };
    const setUnread = n => { setBell(n); if (n !== unread) { unread = n; drawTabs(); } };
    bellGo = () => goTab('notes'); bellCount = setUnread; searchGo = () => goTab('search');
    let coNames = new Map();
    const nudgeSlot = h('div');
    const openNote = n => {
      if (String(n.ref || '').startsWith('doc:')) return openRef(n.ref);
      if (n.section === 'enquiries') return goTab(tabs.some(t => t[0] === 'enquiries') ? 'enquiries' : 'dash');
      if (n.section === 'teamchat') {
        // a private message opens the chat with whoever wrote; older notifications carry no sender,
        // so for those the chat opens on the newest private message sent to me
        sessionStorageSet('tc', n.ref || (/^Private message/i.test(n.title || '') ? '@latest' : ''));
        sessionStorageSet('tcreply', '1');
        return goTab('teamchat');
      }
      if (n.section === 'mypay' && !isAdmin) { addMyPay(); return goTab('mypay'); }
      if (n.section === 'accounts' || n.section === 'settings') return goTab(tabs.some(t => t[0] === n.section) ? n.section : 'dash');
      if (n.client_id === ONE_OFF) return goTab('invoices');
      if (n.client_id) { sessionStorageSet('pc', n.client_id); sessionStorageSet('pcs', n.section || 'overview'); return goTab('clients'); }
      goTab('dash');
    };
    const searchStaff = async () => {
      try { coNames = new Map((await getClients()).map(c => [c.id, (AR && c.name_ar) || c.name])); } catch (e) { /* names are optional */ }
      return tabSearch(panel, r => {
        if (r.kind === 'teamchat') return goTab('teamchat');
        if (r.kind === 'team_file') return goTab(tabs.some(t => t[0] === 'internal') ? 'internal' : 'dash');
        if (!r.client_id) return goTab('dash');
        if (r.client_id === ONE_OFF) return goTab('invoices');
        const k = searchSection(r.kind);
        sessionStorageSet('pc', r.client_id); sessionStorageSet(`pp:${r.client_id}`, '');
        sessionStorageSet('pcs', k === 'contract' ? 'files' : k || 'overview');
        goTab('clients');
      }, id => coNames.get(id) || '');
    };
    const notes = async () => {
      try { coNames = new Map((await getClients()).map(c => [c.id, (AR && c.name_ar) || c.name])); } catch (e) { /* names are optional */ }
      return tabNotes(panel, openNote, setUnread, id => coNames.get(id) || '', () => { sessionStorageSet('st', 'alerts'); goTab('settings'); });
    };
    const show = () => (current === 'notes' ? notes() : current === 'mypay' ? tabMyPay(panel) : current === 'settings' ? tabSettings(panel, me) : current === 'dash' ? tabDash(panel, me, goTab) : current === 'clients' ? tabClients(panel, me)
      : current === 'business' ? business().tab(panel, part && [part, part = null][0]) : current === 'internal' ? tabInternal(panel) : current === 'invoices' ? invoices().tab(panel, { readOnly: !isAdmin }) : current === 'quotes' ? documents().tab(panel, 'quote') : current === 'contracts' ? documents().tab(panel, 'contract') : current === 'money' ? tabMoney(panel, goTab)
      : current === 'enquiries' ? tabEnquiries(panel, setEnq) : current === 'activity' ? tabActivity(panel) : current === 'teamchat' ? tabTeamChat(panel, me) : current === 'search' ? searchStaff() : current === 'storage' ? tabStorage(panel) : tabAccounts(panel, goTab, (me.email || '').toLowerCase()));
    clear(root).append(h('section', { class: 'band' }, h('div', { class: 'wrap' }, bar(me),
      h('div', { class: 'phead pnoprint' }, greeting(me)), h('div', { class: 'playout' }, tabBar, h('div', { class: 'pmain' }, nudgeSlot, panel)), mnav)));
    pushNudge(nudgeSlot);
    const wanted = sessionStorageGet('pt');
    drawTabs(); show();
    if (!isAdmin) {
      sb.rpc('portal_can_invoices').then(r => {
        if (!r || r.error || r.data !== true || tabs.some(t => t[0] === 'invoices')) return;
        const at = tabs.findIndex(t => t[0] === 'money' || t[0] === 'notes');
        tabs.splice(at < 0 ? tabs.length : at, 0, ['invoices', invoices().label]);
        if (wanted === 'invoices' && current === 'dash') goTab('invoices'); else drawTabs();
      }, () => {});
    }
    refreshView = () => show();
    openPending(openNote);
    openDocLink();
    maybeTour(me); pushResume();
    if (current !== 'notes') unreadCount().then(setUnread, () => {});
    if (isMgr && current !== 'enquiries') {
      sb.from('quote_requests').select('id', { count: 'exact', head: true }).eq('status', 'new')
        .then(r => { if (r && !r.error && r.count) setEnq(r.count); }, () => {});
    }
  }

  // what waits on the person looking, each line opening the place to do it; nothing shows when nothing waits
  function todoCard(title, rows) {
    const list = rows.filter(r => r[0] > 0);
    if (!list.length) return null;
    return h('section', { class: 'psec ptodo pnoprint' }, h('h2', { text: title }),
      h('ul', null, list.map(([n, label, go]) => h('li', null, h('button', { type: 'button', onclick: go },
        h('b', { class: 'ptodon', text: String(n) }), h('span', { text: label }), h('i', { class: 'ptodogo', 'aria-hidden': 'true' }))))));
  }

  // the team's dashboard: every company this person works on, with the progress of its work
  async function tabDash(panel, me, goTab) {
    clear(panel).append(loadingEl());
    let clients, work, reqs, drs, sbs, rfis, snags;
    try {
      const soft = q => q.then(r => (r && !r.error && r.data) || [], () => []);
      const [c, w, r, d, su, rf, sn] = await Promise.all([getClients(),
        sb.from('work_items').select('*').order('created_at', { ascending: true }),
        sb.from('client_requests').select('id, client_id, status'),
        sb.from('data_requests').select('id, client_id, status'),
        soft(sb.from('submittals').select('client_id, status')),
        soft(sb.from('rfis').select('client_id, status, from_client')),
        soft(sb.from('snags').select('client_id, status'))]);
      if (w.error || r.error) throw w.error || r.error;
      clients = c; work = w.data || []; reqs = r.data || []; drs = (d && !d.error && d.data) || [];
      sbs = su; rfis = rf; snags = sn;
    } catch (e) { return clear(panel).append(h('p', { class: 'pmsg err', text: T.loadFail })); }
    if (!clients.length) return clear(panel).append(h('p', { class: 'pempty', text: T.noCompanies }));
    const all = progressOf(work);
    const newReqs = reqs.filter(r => r.status === 'new').length;
    const cards = clients.map(c => {
      const name = (AR && c.name_ar) || c.name;
      const cw = work.filter(w => w.client_id === c.id);
      const cr = reqs.filter(r => r.client_id === c.id && r.status === 'new').length;
      const cd = drs.filter(r => r.client_id === c.id && r.status === 'submitted').length;
      return h('section', { class: 'pdcard' },
        h('div', { class: 'pdhead' }, logoImg(c.logo_path, name), h('h3', { text: name }),
          cr ? pill('r-new', `${T.newRequests}: ${cr}`) : null,
          cd ? pill('dr-submitted', `${T.drNewData}: ${cd}`) : null,
          h('button', { class: 'linkbtn pnoprint', type: 'button', text: T.openCompany, onclick: () => { sessionStorageSet('pc', c.id); goTab('clients'); } })),
        workDashboard(cw, { limit: 6 }));
    });
    // one line per company and kind of thing, opening that company's page on that section
    const todo = [];
    clients.forEach(c => {
      const name = (AR && c.name_ar) || c.name;
      const open = sec => () => { sessionStorageSet('pc', c.id); sessionStorageSet(`pp:${c.id}`, ''); sessionStorageSet('pcs', sec); goTab('clients'); };
      const count = (list, test) => list.filter(x => x.client_id === c.id && test(x)).length;
      [[count(reqs, x => x.status === 'new'), T.newRequests, 'jobs'],
        [count(drs, x => x.status === 'submitted'), T.drNewData, 'data'],
        [count(sbs, x => x.status === 'revise' || x.status === 'rejected'), T.todoSbBack, 'submittals'],
        [count(rfis, x => rfiWaitsOn(x, 'team')), T.todoRfi, 'rfis'],
        [count(snags, x => snWaitsOn(x, 'team')), T.todoSnFix, 'snags']]
        .forEach(([n, label, sec]) => todo.push([n, `${name}: ${label}`, open(sec)]));
    });
    clear(panel).append(
      todoCard(T.todoTeam, todo),
      printHead(isManager(me) || me.all_clients ? T.allClients : T.yourCompanies, null),
      h('div', { class: 'ptitlebar' }, h('h2', { text: T.dashTitle }), printBtn()),
      h('div', { class: 'pstats' },
        [[T.companiesCount, String(clients.length)], [T.activeWork, String(all.active)], [T.overallProgress, `${all.avg}%`],
          [T.newRequests, String(newReqs), newReqs > 0]]
          .map(([k, v, red]) => h('div', { class: red ? 'due' : null }, h('span', { text: k }), h('b', { dir: 'ltr', text: v })))),
      me.role === 'admin' ? visitsBlock() : null,
      ...cards,
      isManager(me) ? storageBlock(true) : null);
  }

  // Where the person was (tab, company, project) is kept on the device, so reopening the app returns them there
  function sessionStorageGet(k) {
    try { const v = win.localStorage.getItem(`im-portal-where:${k}`); return v != null ? v : win.sessionStorage.getItem(k); } catch (e) { return null; }
  }
  function sessionStorageSet(k, v) {
    try { win.sessionStorage.setItem(k, v); } catch (e) { /* ignore */ }
    try { win.localStorage.setItem(`im-portal-where:${k}`, v); } catch (e) { /* ignore */ }
  }

  async function getClients() {
    const { data, error } = await sb.from('clients').select('*').order('name');
    if (error) throw error;
    return (data || []).filter(c => c.id !== ONE_OFF);
  }

  function uploadForm(area, clientId, reload) {
    const note = h('p', { class: 'pmsg' });
    const title = h('input', { name: 'title', required: true, maxlength: '200' });
    const cat = select('category', CATS.map(c => [c, T.cat[c]]), area === 'internal' ? 'other' : 'report');
    const body = h('textarea', { name: 'body', rows: '3', maxlength: '8000' });
    const file = h('input', { type: 'file', name: 'file' });
    const btn = h('button', { class: 'btn red', type: 'submit', text: T.post });
    file.addEventListener('change', () => { if (!title.value && file.files[0]) title.value = file.files[0].name.replace(/\.[^.]+$/, ''); });
    const form = h('form', { class: 'pform', novalidate: true, onsubmit: async e => {
      e.preventDefault();
      const f = await lighter(file.files[0]);
      const text = body.value.trim();
      if (!title.value.trim() || (!f && !text)) return msg(note, T.pickPost);
      if (f && f.size > MAX_FILE) return msg(note, T.fileTooBig);
      btn.disabled = true; msg(note, f ? T.uploading : T.posting, true);
      let path = null;
      if (f) {
        path = (area === 'client' ? `clients/${clientId}/` : 'internal/') + `${Date.now()}-${safeName(f.name)}`;
        const up = await sb.storage.from(BUCKET).upload(path, f, { contentType: f.type || 'application/octet-stream', upsert: false });
        if (up.error) { btn.disabled = false; return msg(note, T.failed); }
      }
      const { error } = await sb.from('documents').insert({
        area, client_id: area === 'client' ? clientId : null, title: title.value.trim(), category: cat.value, body: text || null, ...projRec(form),
        storage_path: path, file_name: f ? f.name : null, size_bytes: f ? f.size : null, mime_type: f ? (f.type || null) : null
      });
      btn.disabled = false;
      if (error) { if (path) await sb.storage.from(BUCKET).remove([path]); return msg(note, T.failed); }
      form.reset(); msg(note, '');
      reload();
    } }, h('h3', { text: T.postTitle }), field(T.fileTitle, title), field(T.fileType, cat),
      field(T.postMsg, body, T.postMsgHint), field(T.fileOpt, file, '50 MB'), area === 'client' ? projField() : null, btn, note);
    return form;
  }

  // a client adds its own file, under one project or under General (all projects)
  function clientUploadForm(clientId, reload) {
    const note = h('p', { class: 'pmsg' });
    const title = h('input', { name: 'title', required: true, maxlength: '200' });
    const body = h('textarea', { name: 'body', rows: '3', maxlength: '8000' });
    const file = h('input', { type: 'file', name: 'file' });
    const btn = h('button', { class: 'btn red', type: 'submit', text: T.cfSend });
    const limited = projLimited();
    const proj = PROJ.list.length ? select('project_id', [['', T.cfPickProj], ...(limited ? [] : [['all', T.cfGeneral]]),
      ...PROJ.list.map(p => [p.id, projName(p)])], PROJ.cur || '') : null;
    if (proj) proj.required = true;
    file.addEventListener('change', () => { if (!title.value && file.files[0]) title.value = file.files[0].name.replace(/\.[^.]+$/, ''); });
    const form = h('form', { class: 'pform pnodraft', novalidate: true, onsubmit: async e => {
      e.preventDefault();
      const f = await lighter(file.files[0]);
      if (!f) return msg(note, T.cfNeedFile);
      if (!title.value.trim()) return msg(note, T.cfNeedTitle);
      if (proj && !proj.value) return msg(note, T.cfNeedProj);
      if (f.size > MAX_FILE) return msg(note, T.fileTooBig);
      btn.disabled = true; msg(note, T.uploading, true);
      const path = `clients/${clientId}/shared/${Date.now()}-${safeName(f.name)}`;
      const up = await sb.storage.from(BUCKET).upload(path, f, { contentType: f.type || 'application/octet-stream', upsert: false });
      if (up.error) { btn.disabled = false; return msg(note, T.failed); }
      const pid = proj && proj.value !== 'all' ? proj.value : null;
      const { error } = await sb.from('documents').insert({
        area: 'client', client_id: clientId, title: title.value.trim(), category: 'client', body: body.value.trim() || null, project_id: pid,
        storage_path: path, file_name: f.name, size_bytes: f.size, mime_type: f.type || null
      });
      btn.disabled = false;
      if (error) { await sb.storage.from(BUCKET).remove([path]); return msg(note, T.failed); }
      form.reset(); msg(note, T.cfSent, true);
      setTimeout(reload, 900);
    } }, h('h3', { text: T.cfTitle }), h('p', { class: 'note', text: T.cfLead }),
      proj ? field(T.projField, proj) : null, field(T.fileTitle, title), field(T.cfFile, file, '50 MB'), field(T.cfNote, body), btn, note);
    return form;
  }

  async function tabClients(panel, me) {
    const can = { work: me.can_work, files: me.can_files, finance: me.can_finance, requests: me.can_requests, money: me.can_money !== false,
      contacts: !!me.can_contacts };
    // invoices and payments are the admin's alone
    const isAdm = me.role === 'admin';
    clear(panel).append(loadingEl());
    let clients;
    try { clients = await getClients(); } catch (e) { return clear(panel).append(h('p', { class: 'pmsg err', text: T.loadFail })); }
    if (!clients.length) return clear(panel).append(h('p', { class: 'pempty', text: T.noCompanies }));
    let cid = sessionStorageGet('pc');
    if (!clients.some(c => c.id === cid)) cid = clients[0].id;
    const pick = select('client', clients.map(c => [c.id, (AR && c.name_ar) || c.name]), cid);
    const body = h('div');
    pick.addEventListener('change', () => { cid = pick.value; sessionStorageSet('pc', cid); load(); });
    clear(panel).append(h('div', { class: 'ppick' }, field(T.pickCompany, pick)), body);

    let shown = null;
    async function load() {
      const asked = cid;
      if (shown !== asked) clear(body).append(loadingEl());
      let all, cr;
      try {
        [all, cr] = await Promise.all([loadClientData(asked),
          can.contacts ? sb.from('client_contacts').select('*').eq('client_id', asked).order('created_at', { ascending: true }) : null]);
      } catch (e) { shown = null; return clear(body).append(h('p', { class: 'pmsg err', text: T.loadFail })); }
      if (asked !== cid) return; // another company was picked meanwhile
      shown = asked;
      const contacts = (cr && !cr.error && cr.data) || [];
      const c = clients.find(x => x.id === cid) || {};
      const name = (AR && c.name_ar) || c.name || '';
      setProjects(all.projects, `pp:${cid}`);
      let data = scopeData(all, PROJ.cur);
      const sub = h('div', { class: 'ppanel' });
      const subs = [['overview', T.subOverview], ['chat', T.tabChat], ['work', T.tabWorkPay], ['projects', T.projTitle], ['updates', T.tabUpdates],
        ['submittals', T.tabSubmittals], ['rfis', T.tabRfis], ...(can.money ? [['variations', T.voTitle]] : []), ['snags', T.snTitle],
        ['data', T.drTab], ['files', T.subFiles], ['jobs', T.reqTitle]];
      let cur = sessionStorageGet('pcs') || 'overview';
      if (!subs.some(x => x[0] === cur)) cur = 'overview';
      const subBar = h('div', { class: 'ptabs psubtabs pnoprint', role: 'tablist' });
      const label = (k, t) => {
        const n = k === 'data' ? data.dataRequests.filter(r => r.status === 'submitted').length
          : k === 'jobs' ? data.requests.filter(r => r.status === 'new').length
          : k === 'submittals' ? data.submittals.filter(x => x.status === 'revise' || x.status === 'rejected').length
          : k === 'rfis' ? data.rfis.filter(r => rfiWaitsOn(r, 'team')).length
          : k === 'snags' ? data.snags.filter(x => snWaitsOn(x, 'team')).length : 0;
        return n ? `${t} (${n})` : t;
      };
      const head = h('div');
      const drawHead = () => {
        const pname = projName(projById(PROJ.cur));
        const cover = coverBanner(name, c.logo_path);
        clear(head).append(...[printHead(pname ? `${name} · ${pname}` : name, c.logo_path),
          h('div', { class: 'ptitlebar' }, cover ? h('span') : h('div', { class: 'pco' }, logoImg(c.logo_path, name),
            h('h2', null, name, pname ? h('small', { class: 'pprojname', text: pname }) : null)), printBtn()), cover].filter(Boolean));
      };
      const picker = projPicker(`pp:${cid}`, () => { data = scopeData(all, PROJ.cur); drawHead(); drawSub(); });
      const drawSub = () => {
        clear(subBar).append(...subs.map(([k, t]) => h('button', { type: 'button', role: 'tab',
          'aria-selected': k === cur ? 'true' : 'false', text: label(k, t),
          onclick: () => smooth(() => { cur = k; sessionStorageSet('pcs', k); drawSub(); }) })));
        clear(sub).append(...(
          cur === 'overview' ? [
            workDashboard(data.work),
            can.money ? summary(data) : null,
            timelineSection(data, can.work, cid, load),
            can.contacts ? h('section', { class: 'psec pnoprint' }, h('h2', { text: T.contactsTitle }),
              opener(`+ ${T.addContact}`, contactForm(cid, load)),
              table(contactHeads(true), contactRows(contacts, true, load), T.contactsEmpty)) : null]
          : cur === 'projects' ? [projectsSection(cid, can.work, load)]
          : cur === 'work' ? [
            can.money ? h('div', { class: 'ptitlebar pnoprint' }, h('span'), statementBtn(() => statementView(sub, data, name, c.logo_path, drawSub))) : null,
            section(T.workTitle, can.work ? opener(`+ ${T.addWork}`, workForm(cid, load, !can.money)) : null,
              table(workHeads(can.work, !can.money), workRows(data, can.work, load, !can.money), T.workEmpty)),
            can.money ? section(T.invTitle, isAdm ? opener(`+ ${T.addInvoice}`, invoiceForm(cid, data, load)) : h('p', { class: 'note', text: T.financeAdminOnly }),
              table(invHeads(isAdm), invoiceRows(data, isAdm, load), T.invEmpty)) : null,
            can.money ? section(T.payTitle, isAdm && data.invoices.length ? opener(`+ ${T.addPayment}`, paymentForm(cid, data, load)) : null,
              table(payHeads(isAdm), paymentRows(data, isAdm, load), T.payEmpty)) : null,
            can.money && data.payNotices.length ? payNoticesSection(data, load) : null]
          : cur === 'updates' ? [updatesSection(data, can.work, load, cid, T.updatesEmpty)]
          : cur === 'submittals' ? [submittalsSection(data, 'team', load, cid, can.work)]
          : cur === 'rfis' ? [rfiSection(data, 'team', load, cid, can.work)]
          : cur === 'variations' ? [voSection(data, 'team', load, cid, can.finance)]
          : cur === 'snags' ? [snagSection(data, 'team', load, cid, can.work)]
          : cur === 'chat' ? [chatSection(data, 'team', cid, load)]
          : cur === 'data' ? [
            section(T.drTitle, can.requests ? opener(`+ ${T.drNew}`, dataRequestForm(cid, load)) : null,
              data.dataRequests.length ? h('div', { class: 'pdrlist' }, dataRequestCards(Object.assign({}, data, { canEdit: can.requests }), 'team', load))
                : h('p', { class: 'pempty', text: T.drEmpty }))]
          : cur === 'files' ? [
            can.files ? opener(`+ ${T.postTitle}`, uploadForm('client', cid, load)) : null,
            section(T.docsTitle, table(docHeads, docRows(data.docs, can.files, load, data.comments), T.docsEmpty)),
            section(T.tabContract, h('p', { class: 'note', text: T.contractHint }),
              table(docHeads, docRows(contractDocs(data), can.files, load, data.comments), T.contractEmptyTeam))]
          : [section(T.reqTitle, can.requests ? opener(`+ ${T.reqNew}`, requestForm(cid, load)) : null,
              table(reqHeads(can.requests), requestRows(data, can.requests, load), T.reqEmpty))]
        ).filter(Boolean));
      };
      clear(body).append(...[head, picker, subBar, sub].filter(Boolean));
      drawHead(); drawSub();
    }
    load();
  }

  function simpleForm(title, fields, onsave, btnText) {
    const note = h('p', { class: 'pmsg' });
    const btn = h('button', { class: 'btn red', type: 'submit', text: btnText || T.add });
    const form = h('form', { class: 'pform', novalidate: true, onsubmit: async e => {
      e.preventDefault();
      btn.disabled = true;
      const res = await onsave(form, note);
      btn.disabled = false;
      if (res === true) form.reset();
    } }, h('h3', { text: title }), fields, btn, note);
    return form;
  }
  const val = (form, name) => (form.elements[name] ? String(form.elements[name].value).trim() : '');
  const num = s => { const n = Number(String(s).replace(/,/g, '')); return isFinite(n) ? n : NaN; };

  function workForm(cid, reload, hideFee) {
    return simpleForm(T.addWork, workFields({}, hideFee), async (f, note) => {
      const fee = val(f, 'fee') ? num(val(f, 'fee')) : null;
      if (!val(f, 'title') || Number.isNaN(fee)) return msg(note, T.required);
      const { error } = await sb.from('work_items').insert({ client_id: cid, title: val(f, 'title'), details: val(f, 'details') || null,
        fee, currency: val(f, 'currency'), start_date: val(f, 'start_date') || null, ...projRec(f) });
      if (error) return msg(note, T.failed);
      reload(); return true;
    });
  }

  function invoiceForm(cid, data, reload) {
    return simpleForm(T.addInvoice, [
      h('div', { class: 'row2' },
        field(T.invNo, h('input', { name: 'invoice_no', required: true, dir: 'ltr' })),
        field(T.forWork, select('work_item_id', [['', T.none], ...data.work.map(w => [w.id, w.title])], ''))),
      field(T.colDesc, h('input', { name: 'description' })),
      h('div', { class: 'row2' },
        field(T.issueDate, h('input', { name: 'issue_date', type: 'date', value: today() })),
        field(T.dueDate, h('input', { name: 'due_date', type: 'date' }))),
      projField(),
      h('div', { class: 'row2' },
        field(T.amount, h('input', { name: 'amount', inputmode: 'decimal', required: true, dir: 'ltr' })),
        field(T.currency, select('currency', CURRENCIES.map(c => [c, curLabel(c)]), 'EGP'))),
      field(T.invFile, h('input', { name: 'inv_file', type: 'file', accept: Object.keys(INV_TYPES).join(',') }), T.invFileHint)
    ], async (f, note) => {
      const amount = num(val(f, 'amount'));
      if (!val(f, 'invoice_no') || !(amount > 0)) return msg(note, T.required);
      const file = f.elements.inv_file && f.elements.inv_file.files[0];
      if (file && !invFileOk(file)) return msg(note, T.invFileBad);
      const { data: inv, error } = await sb.from('invoices').insert({ client_id: cid, invoice_no: val(f, 'invoice_no'),
        work_item_id: val(f, 'work_item_id') || null, description: val(f, 'description') || null,
        issue_date: val(f, 'issue_date') || today(), due_date: val(f, 'due_date') || null, amount, currency: val(f, 'currency'), ...projRec(f) })
        .select('id, client_id, file_path').single();
      if (error || !inv) return msg(note, T.failed);
      if (file) {
        msg(note, T.uploading, true);
        const err = await saveInvoiceFile(inv, file);
        if (err) { reload(); win.alert(T.invFileLater); return true; }
      }
      reload(); return true;
    });
  }

  function paymentForm(cid, data, reload) {
    const receipt = receipts().control();
    const which = select('invoice_id', data.invoices.filter(i => !i.cancelled).map(i => [i.id, `${i.invoice_no} · ${money(i.amount, i.currency)}`]), '');
    const day = h('input', { name: 'paid_on', type: 'date', value: today() });
    const pick = () => receipt.setInvoice(data.invoices.find(i => i.id === which.value));
    which.addEventListener('change', pick);
    day.addEventListener('change', () => receipt.setDate(day.value));
    pick();
    const form = simpleForm(T.addPayment, [
      field(T.forInvoice, which),
      h('div', { class: 'row2' },
        field(T.amount, h('input', { name: 'amount', inputmode: 'decimal', required: true, dir: 'ltr' })),
        field(T.paidOn, day)),
      h('div', { class: 'row2' },
        field(T.method, h('input', { name: 'method', placeholder: AR ? 'تحويل بنكي' : 'Bank transfer' })),
        field(T.reference, h('input', { name: 'reference', dir: 'ltr' }))),
      receipt.node
    ], async (f, note) => {
      const amount = num(val(f, 'amount'));
      if (!val(f, 'invoice_id') || !(amount > 0)) return msg(note, T.required);
      const bad = receipt.problem();
      if (bad) return msg(note, bad);
      const { data: saved, error } = await sb.from('payments').insert({ client_id: cid, invoice_id: val(f, 'invoice_id'), amount,
        paid_on: val(f, 'paid_on') || today(), method: val(f, 'method') || null, reference: val(f, 'reference') || null }).select('*').single();
      if (error) return msg(note, T.failed);
      await receipt.after(saved, note);
      reload(); return true;
    });
    // a saved draft must not bring back another company's receipt address
    form.classList.add('pnodraft');
    return form;
  }

  async function tabInternal(panel) {
    let drawn = null;
    const load = async () => {
      if (!drawn || !panel.contains(drawn)) clear(panel).append(loadingEl());
      const { data, error } = await sb.from('documents').select('*').eq('area', 'internal').order('created_at', { ascending: false });
      if (error) return clear(panel).append(h('p', { class: 'pmsg err', text: T.loadFail }));
      drawn = h('p', { class: 'lead', text: T.internalLead });
      clear(panel).append(drawn,
        opener(`+ ${T.postTitle}`, uploadForm('internal', null, load)),
        section(T.docsTitle, table(docHeads, docRows(data || [], true, load, null), T.docsEmpty)));
    };
    load();
  }

  // Deleting a company: its files go first, because once the company is gone the storage
  // rules no longer let anyone remove them. The database removes the rest with it.
  async function deleteCompany(id) {
    // remove every file under clients/<id>/, including the requests/ and invoices/ folders
    const dirs = [`clients/${id}`];
    for (let round = 0; round < 200 && dirs.length; round++) {
      const dir = dirs[dirs.length - 1];
      const { data, error } = await sb.storage.from(BUCKET).list(dir, { limit: 100 });
      if (error) return T.failed;
      const list = data || [];
      const sub = list.filter(f => f.name && !f.id).map(f => `${dir}/${f.name}`).filter(d => !dirs.includes(d));
      const paths = list.filter(f => f.name && f.id).map(f => `${dir}/${f.name}`);
      if (sub.length) { dirs.push(...sub); continue; }
      if (!paths.length) { dirs.pop(); continue; }
      const { data: gone, error: e2 } = await sb.storage.from(BUCKET).remove(paths);
      if (e2 || !gone || !gone.length) return T.failed;
    }
    const { error } = await sb.from('clients').delete().eq('id', id);
    return error ? T.failed : null;
  }

  async function tabAccounts(panel, goTab, myAdminEmail) {
    let loginFlash = '';
    let drawn = null;
    const load = async () => {
      const flash = loginFlash; loginFlash = '';
      if (!drawn || !panel.contains(drawn)) clear(panel).append(loadingEl());
      let clients, people, allProjects = [], nameReqs = [], accReqs = [];
      try {
        let r, ci, pr, nq, aq;
        [clients, r, ci, pr, nq, aq] = await Promise.all([getClients(), sb.rpc('portal_access_list'), sb.from('portal_access').select('email, can_invoices'),
          sb.from('projects').select('id, client_id, name, name_ar').order('created_at', { ascending: true }),
          sb.from('name_requests').select('*').eq('status', 'pending').order('created_at', { ascending: true }),
          sb.from('access_requests').select('*').order('created_at', { ascending: true })]);
        if (r.error) throw r.error;
        people = r.data || [];
        const invOnly = new Set(((!ci.error && ci.data) || []).filter(x => x.can_invoices).map(x => x.email));
        people.forEach(p => { p.can_invoices = invOnly.has(p.email); });
        allProjects = (!pr.error && pr.data) || [];
        nameReqs = (!nq.error && nq.data) || [];
        accReqs = (!aq.error && aq.data) || [];
      } catch (e) { return clear(panel).append(h('p', { class: 'pmsg err', text: T.loadFail })); }
      const coName = id => { const c = clients.find(x => x.id === id); return c ? (AR && c.name_ar) || c.name : ''; };

      // one form to add someone or change their access
      const email = h('input', { name: 'email', type: 'email', required: true, dir: 'ltr' });
      const fullName = h('input', { name: 'full_name' });
      const roleSel = select('role', [['client', T.roles.client], ['staff', T.roles.staff], ['moderator', T.roles.moderator], ['admin', T.roles.admin]], 'client');
      const coSel = select('client_id', clients.map(c => [c.id, (AR && c.name_ar) || c.name]), clients[0] && clients[0].id);
      const coField = field(T.company, coSel);
      const posSel = select('job_position', [['member', T.posMember], ['senior', T.posSenior], ['manager', T.posManager]], 'member');
      const posField = field(T.jobPosition, posSel, T.jobPositionNote);
      const box = (name, label, checked) => h('label', { class: 'pcheck' }, h('input', { type: 'checkbox', name, checked: checked ? true : null }), label);
      const perms = { work: box('can_work', T.pWork, true), files: box('can_files', T.pFiles, true), money: box('can_money', T.pMoney, false), invoices: box('can_invoices', T.pInvoices, false), finance: box('can_finance', T.pFinance, false),
        requests: box('can_requests', T.pRequests, true), internal: box('can_internal', T.pInternal, true),
        contacts: box('can_contacts', T.pContacts, false) };
      const allBox = box('all_clients', T.allClients, false);
      const outsideBox = box('outside_email', T.pOutside, false);
      const coBoxes = clients.map(c => h('label', { class: 'pcheck' }, h('input', { type: 'checkbox', name: 'staff_client', value: c.id }), (AR && c.name_ar) || c.name));
      // projects: tick some to limit this person to them; tick none for the whole company
      const projBox = p => h('label', { class: 'pcheck psubcheck' }, h('input', { type: 'checkbox', name: 'access_project', value: p.id, 'data-cid': p.client_id }), projName(p));
      const projBoxes = allProjects.map(projBox);
      const projGroups = clients.map(c => {
        const mine = projBoxes.filter(b => b.querySelector('input').dataset.cid === c.id);
        return mine.length ? h('div', { class: 'pprojgroup', 'data-cid': c.id }, h('span', { class: 'psubhead', text: (AR && c.name_ar) || c.name }), mine) : null;
      }).filter(Boolean);
      const projPart = h('div', { class: 'pprojaccess' }, h('b', { class: 'psub', text: T.accProjTitle }),
        h('span', { class: 'hint', text: T.accProjNote }), projGroups, h('p', { class: 'note pprojnone', text: T.accProjNone }));
      const modNote = h('p', { class: 'note', text: T.roleModNote, hidden: true });
      const outsidePart = h('div', { class: 'pfield' }, outsideBox, h('span', { class: 'hint', text: T.pOutsideNote }));
      const staffPart = h('fieldset', { class: 'pfield' },
        h('legend', { text: T.perms }), Object.values(perms),
        h('b', { class: 'psub', text: T.assigned }), allBox, coBoxes,
        h('span', { class: 'hint', text: T.permsNote }));
      const sync = () => {
        modNote.hidden = roleSel.value !== 'moderator';
        coField.hidden = roleSel.value !== 'client';
        staffPart.hidden = roleSel.value !== 'staff';
        posField.hidden = roleSel.value !== 'staff';
        outsidePart.hidden = roleSel.value !== 'staff' && roleSel.value !== 'moderator';
        const all = allBox.querySelector('input').checked;
        coBoxes.forEach(b => { b.querySelector('input').disabled = all; });
        // show the projects of the companies this person can see
        const cos = roleSel.value === 'client' ? [coSel.value]
          : roleSel.value === 'staff' ? (all ? clients.map(c => c.id) : coBoxes.map(b => b.querySelector('input')).filter(i => i.checked).map(i => i.value)) : [];
        let shown = 0;
        projGroups.forEach(g => { const on = cos.includes(g.dataset.cid); g.hidden = !on; if (on) shown++; });
        projPart.hidden = roleSel.value === 'admin' || roleSel.value === 'moderator';
        projPart.querySelector('.pprojnone').hidden = shown > 0;
        projPart.querySelectorAll('.pprojgroup .psubhead').forEach(x => { x.hidden = roleSel.value === 'client'; });
        const mon = perms.money.querySelector('input'), fin = perms.finance.querySelector('input');
        fin.disabled = !mon.checked;
        if (!mon.checked) fin.checked = false;
        // whoever sees fees already sees invoices
        const inv = perms.invoices.querySelector('input');
        if (mon.checked) { inv.checked = true; inv.disabled = true; } else inv.disabled = false;
      };
      perms.money.querySelector('input').addEventListener('change', sync);
      roleSel.addEventListener('change', sync);
      allBox.querySelector('input').addEventListener('change', sync);
      coSel.addEventListener('change', sync);
      coBoxes.forEach(b => b.querySelector('input').addEventListener('change', sync));

      const personForm = simpleForm(T.addPerson, [
        field(T.email, email), field(T.personName, fullName),
        field(T.role, roleSel, T.staffDomain), posField, modNote, coField, outsidePart, staffPart, projPart
      ], async (f, note) => {
        const em = email.value.trim().toLowerCase();
        const role = roleSel.value;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return msg(note, T.required);
        const flag = k => f.elements[k] && f.elements[k].checked;
        const outside = (role === 'staff' || role === 'moderator') && flag('outside_email') && !em.endsWith('@imengineering.net');
        if (role !== 'client' && !em.endsWith('@imengineering.net') && !outside) return msg(note, role === 'admin' ? T.adminDomain : T.staffDomain);
        if (role === 'client' && !coSel.value) return msg(note, T.noCompanies);
        const row = { email: em, full_name: fullName.value.trim() || null, role, active: true,
          client_id: role === 'client' ? coSel.value : null,
          all_clients: role === 'staff' && flag('all_clients'),
          can_work: role !== 'staff' || flag('can_work'), can_files: role !== 'staff' || flag('can_files'),
          can_money: role !== 'staff' || flag('can_money'),
          can_invoices: role === 'staff' && !flag('can_money') && flag('can_invoices'),
          can_finance: role === 'staff' && flag('can_money') && flag('can_finance'), can_requests: role !== 'staff' || flag('can_requests'),
          can_internal: role !== 'staff' || flag('can_internal'), outside_email: outside,
          can_contacts: role === 'staff' && flag('can_contacts'),
          job_position: role === 'staff' ? (posSel.value || 'member') : null };
        const up = await sb.from('portal_access').upsert(row);
        if (up.error) return msg(note, T.failed);
        // replace the companies this team member works on
        const del = await sb.from('staff_clients').delete().eq('email', em);
        if (del.error) return msg(note, T.failed);
        const picked = role === 'staff' && !row.all_clients
          ? coBoxes.map(b => b.querySelector('input')).filter(i => i.checked).map(i => ({ email: em, client_id: i.value })) : [];
        if (picked.length) {
          const ins = await sb.from('staff_clients').insert(picked);
          if (ins.error) return msg(note, T.failed);
        }
        // replace the projects this person is limited to
        const delP = await sb.from('access_projects').delete().eq('email', em);
        if (delP.error) return msg(note, T.failed);
        const okCos = role === 'client' ? [coSel.value] : role === 'staff'
          ? (row.all_clients ? clients.map(c => c.id) : picked.map(x => x.client_id)) : [];
        const projPicked = projBoxes.map(b => b.querySelector('input'))
          .filter(i => i.checked && okCos.includes(i.dataset.cid))
          .map(i => ({ email: em, client_id: i.dataset.cid, project_id: i.value }));
        if (projPicked.length) {
          const insP = await sb.from('access_projects').insert(projPicked);
          if (insP.error) return msg(note, T.failed);
        }
        load(); return true;
      }, T.savePerson);
      sync();

      const fillForm = p => {
        email.value = p.email; fullName.value = p.full_name || '';
        roleSel.value = p.role; if (p.client_id) coSel.value = p.client_id;
        posSel.value = p.job_position || 'member';
        const set = (k, v) => { const i = personForm.elements[k]; if (i) i.checked = !!v; };
        set('can_work', p.can_work); set('can_files', p.can_files); set('can_finance', p.can_finance);
        set('can_requests', p.can_requests); set('can_internal', p.can_internal); set('all_clients', p.all_clients);
        set('can_money', p.can_money !== false); set('can_invoices', p.can_invoices); set('outside_email', p.outside_email); set('can_contacts', p.can_contacts);
        coBoxes.forEach(b => { const i = b.querySelector('input'); i.checked = (p.staff_client_ids || []).includes(i.value); });
        projBoxes.forEach(b => { const i = b.querySelector('input'); i.checked = (p.project_ids || []).includes(i.value); });
        sync();
        const box = personForm.closest('details');
        if (box) box.open = true;
        personForm.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      };

      const companyForm = simpleForm(T.addCompany, [
        field(T.companyName, h('input', { name: 'name', required: true })),
        field(T.companyNameAr, h('input', { name: 'name_ar', dir: 'rtl', lang: 'ar' })),
        field(T.logoOptional, h('input', { name: 'logo', type: 'file', accept: Object.keys(LOGO_TYPES).join(',') }), T.logoSize),
        h('p', { class: 'pformsub', text: T.contactFirst }),
        ...contactFields()
      ], async (f, note) => {
        if (!val(f, 'name')) return msg(note, T.required);
        const logo = f.elements.logo && f.elements.logo.files[0];
        if (logo && (!LOGO_TYPES[logo.type] || logo.size > 2 * 1024 * 1024)) return msg(note, T.logoBad);
        const { data, error } = await sb.from('clients').insert({ name: val(f, 'name'), name_ar: val(f, 'name_ar') || null }).select('id').single();
        if (error || !data) return msg(note, T.failed);
        if (val(f, 'c_name')) {
          const cr = await sb.from('client_contacts').insert(Object.assign(contactRecord(f, data.id), { is_main: true }));
          if (cr.error) win.alert(T.contactLater);
        }
        if (logo) {
          msg(note, T.uploading, true);
          const err = await saveLogo(data.id, logo, null);
          if (err) { load(); win.alert(T.logoLater); return true; }
        }
        load(); return true;
      });

      const projNames = p => (p.project_ids || []).map(id => projName(allProjects.find(x => x.id === id))).filter(Boolean);
      const permText = p => {
        if (p.role === 'moderator' && p.outside_email) return [h('b', { text: T.roles.moderator }), h('small', { text: T.pOutsideShort })];
        if (p.role === 'admin' || p.role === 'moderator') return T.roles[p.role];
        if (p.role === 'client') {
          const pn = projNames(p);
          return pn.length ? [h('b', { text: p.client_name || coName(p.client_id) || '-' }), h('small', { text: `${T.accOnly}: ${pn.join(', ')}` })]
            : (p.client_name || coName(p.client_id) || '-');
        }
        const where = p.all_clients ? T.allClients : (p.staff_client_ids || []).map(coName).filter(Boolean).join(', ') || '-';
        const what = [p.outside_email && T.pOutsideShort, p.can_work && T.pWork, p.can_files && T.pFiles, p.can_money !== false ? T.pMoneyShort : T.pNoMoney, p.can_money === false && p.can_invoices && T.pInvoicesShort,
          p.can_finance && T.pFinance, p.can_requests && T.pRequests, p.can_internal && T.pInternal, p.can_contacts && T.pContactsShort].filter(Boolean).join(' · ');
        const pn = projNames(p);
        return [h('b', { text: where }), pn.length ? h('small', { text: `${T.accOnly}: ${pn.join(', ')}` }) : null, h('small', { text: what || '-' })];
      };

      // phone check: the number, where it stands, and the admin's confirm and bypass buttons
      const phoneLine = p => {
        if (!('phone_verified' in p)) return null;
        if (p.phone_skip && !p.phone) return h('small', { class: 'pphoneline' }, pill('on_hold', T.phStatusSkip));
        if (!p.phone) return p.role === 'admin' ? null : h('small', { class: 'pphoneline' }, pill('on_hold', T.phStatusNone));
        const ok = p.phone_verified || p.role === 'admin';
        return h('small', { class: 'pphoneline' }, h('span', { dir: 'ltr', text: p.phone }), ' ',
          pill(ok ? 'paid' : (p.phone_skip ? 'on_hold' : 'due'), ok ? T.phStatusOk : (p.phone_skip ? T.phStatusSkip : T.phStatusWait)),
          !ok && p.phone_code ? h('span', null, ` ${T.phCodeLbl} `, h('b', { dir: 'ltr', text: p.phone_code })) : null);
      };
      const phoneSave = async (p, change) => {
        const { error } = await sb.from('portal_access').update(change).eq('email', p.email);
        if (error) return win.alert(T.failed);
        load();
      };
      const phoneActs = p => {
        if (!('phone_verified' in p) || p.role === 'admin') return [];
        const out = [];
        if (p.phone && !p.phone_verified) out.push(h('button', { class: 'btn small', type: 'button', text: T.phConfirm, onclick: () => {
          if (!win.confirm(T.phConfirmAsk.replace('{p}', p.phone).replace('{e}', p.email).replace('{c}', p.phone_code || '-'))) return;
          phoneSave(p, { phone_verified: true });
        } }));
        // no number saved yet: the admin types it and confirms it in one step
        if (!p.phone) out.push(h('button', { class: 'btn line small', type: 'button', text: T.phAddConfirm, onclick: () => {
          const typed = win.prompt(T.phAddAsk.replace('{e}', p.email), '+20');
          if (typed === null) return;
          const phone = typed.replace(/[^0-9+]/g, '').replace(/^00/, '+');
          if (!/^\+[1-9][0-9]{7,14}$/.test(phone)) return win.alert(T.phBad);
          phoneSave(p, { phone, phone_verified: true });
        } }));
        if (p.phone && p.phone_verified) out.push(h('button', { class: 'linkbtn', type: 'button', text: T.phUnconfirm, onclick: () => phoneSave(p, { phone_verified: false }) }));
        out.push(h('button', { class: 'linkbtn', type: 'button', text: p.phone_skip ? T.phSkipOff : T.phSkipOn, onclick: () => phoneSave(p, { phone_skip: !p.phone_skip }) }));
        return out;
      };
      // People and Sign-in accounts are shown in groups: the IM Engineering team first, then each company
      const byCompany = (_unused, heads, rowList) => {
        const groups = new Map();
        people.forEach((p, n) => {
          const key = p.role === 'client' ? (p.client_id || '-') : '__team';
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(rowList[n]);
        });
        const keys = [...groups.keys()].sort((a, b) => a === '__team' ? -1 : b === '__team' ? 1
          : (coName(a) || '').localeCompare(coName(b) || '', AR ? 'ar' : 'en'));
        if (!keys.length) return [table(heads, [], '-')];
        return keys.map(k => h('div', { class: 'paccgroup' },
          h('h3', { class: 'paccgrouphead' }, k === '__team' ? T.accTeamGroup : (coName(k) || T.company),
            h('span', { class: 'pcount', text: String(groups.get(k).length) })),
          table(heads, groups.get(k), '-')));
      };
      const rows = people.map(p => h('tr', null,
        h('td', null, h('b', { dir: 'ltr', text: p.email }), p.full_name ? h('small', { text: p.full_name }) : null, phoneLine(p)),
        h('td', null, h('span', { text: T.roles[p.role] || p.role }), p.role === 'staff' ? (() => {
          // the position can be changed right here, and it saves at once
          const ps = select('row_position', [['member', T.posMember], ['senior', T.posSenior], ['manager', T.posManager]], p.job_position || 'member');
          ps.classList.add('prowpos'); ps.setAttribute('aria-label', T.jobPosition);
          ps.addEventListener('change', async () => {
            ps.disabled = true;
            const { error } = await sb.from('portal_access').update({ job_position: ps.value }).eq('email', p.email);
            ps.disabled = false;
            if (error) { ps.value = p.job_position || 'member'; win.alert(T.failed); } else { p.job_position = ps.value; }
          });
          return ps;
        })() : null),
        h('td', null, permText(p)),
        h('td', null, pill(p.has_login ? 'paid' : 'due', p.has_login ? T.loginYes : T.loginNo),
          p.last_sign_in ? h('small', { text: `${T.colLast}: ${fmtDate(p.last_sign_in)}` }) : null),
        h('td', null, pill(p.active ? 'approved' : 'on_hold', p.active ? T.active : T.paused)),
        h('td', { class: 'acts' },
          p.active && p.email !== myAdminEmail ? h('button', { class: 'btn red small', type: 'button', text: T.tcMessage, onclick: () => {
            sessionStorageSet('tc', p.email); goTab('teamchat');
          } }) : null,
          // a number waiting to be confirmed stays in sight; the rarer actions sit under More
          ...(phone => [phone.wait, h('button', { class: 'btn line small', type: 'button', text: T.edit, onclick: () => fillForm(p) }),
            h('details', { class: 'pmore' }, h('summary', { class: 'linkbtn', text: T.navMore }), h('div', { class: 'pmorebox' }, ...phone.rest,
          h('button', { class: 'linkbtn', type: 'button', text: p.active ? T.pause : T.resume, onclick: async () => {
            const { error } = await sb.from('portal_access').update({ active: !p.active }).eq('email', p.email);
            if (error) return win.alert(T.failed);
            load();
          } }),
          h('button', { class: 'linkbtn danger', type: 'button', text: T.remove, onclick: async () => {
            if (!win.confirm(T.confirmRemove)) return;
            const { error } = await sb.from('portal_access').delete().eq('email', p.email);
            if (error) return win.alert(T.failed);
            load();
          } })))])((acts => {
            const wait = p.phone && !p.phone_verified ? acts.find(b => b.textContent === T.phConfirm) : null;
            return { wait: wait || null, rest: acts.filter(b => b !== wait) };
          })(phoneActs(p))))));

      const logoRows = clients.map(c => {
        const name = (AR && c.name_ar) || c.name;
        const note = h('small', { class: 'pmsg' });
        const pickFile = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/svg+xml', hidden: true });
        pickFile.addEventListener('change', async () => {
          const f = pickFile.files[0];
          if (!f) return;
          msg(note, T.uploading, true);
          const err = await saveLogo(c.id, f, c.logo_path);
          if (err) return msg(note, err);
          load();
        });
        const nameCell = h('td');
        const showName = () => clear(nameCell).append(h('b', { text: c.name }), c.name_ar ? h('small', { dir: 'rtl', lang: 'ar', text: c.name_ar }) : null);
        const editName = async () => {
          const cr = await sb.from('client_contacts').select('*').eq('client_id', c.id).order('created_at', { ascending: true });
          if (cr.error) return msg(note, T.failed);
          const en = h('input', { type: 'text', required: true, maxlength: 200, value: c.name, 'aria-label': T.companyName });
          const ar = h('input', { type: 'text', dir: 'rtl', lang: 'ar', maxlength: 200, value: c.name_ar || '', 'aria-label': T.companyNameAr });
          const groups = [];
          const list = h('div', { class: 'pcolist' });
          const mainName = 'main_' + c.id;
          const addGroup = ct => {
            const inp = (k, v, extra) => h('input', Object.assign({ type: 'text', maxlength: 200, value: v || '' }, extra || {}));
            const g = { id: ct && ct.id,
              name: inp('name', ct && ct.name), role: inp('role', ct && ct.job_title),
              phone: inp('phone', ct && ct.phone, { type: 'tel', dir: 'ltr', maxlength: 60 }),
              email: inp('email', ct && ct.email, { type: 'email', dir: 'ltr' }),
              notes: h('textarea', { rows: '2', maxlength: '1000' }),
              main: h('input', { type: 'radio', name: mainName, checked: ct && ct.is_main ? true : null }),
              remove: h('input', { type: 'checkbox' }) };
            g.notes.value = (ct && ct.notes) || '';
            g.box = h('fieldset', { class: 'pcontact' },
              h('label', null, T.contactName, g.name), h('label', null, T.contactRole, g.role),
              h('label', null, T.contactPhone, g.phone), h('label', null, T.contactEmail, g.email),
              h('label', null, T.contactNotes, g.notes),
              h('div', { class: 'pcrow' },
                h('label', { class: 'pcheck' }, g.main, T.mainContact),
                ct ? h('label', { class: 'pcheck' }, g.remove, T.removeThis) : null));
            groups.push(g); list.append(g.box);
            return g;
          };
          cr.data.forEach(addGroup);
          if (!cr.data.length) addGroup(null).main.checked = true;
          const f = h('form', { class: 'pcoedit' },
            h('label', null, T.companyName, en), h('label', null, T.companyNameAr, ar),
            h('b', { class: 'psub', text: T.contactsEdit }), h('span', { class: 'hint', text: T.editContactsNote }),
            list,
            h('button', { class: 'linkbtn', type: 'button', text: T.addAnother, onclick: () => addGroup(null).name.focus() }),
            h('div', { class: 'acts' },
              h('button', { class: 'btn small', type: 'submit', text: T.save }),
              h('button', { class: 'linkbtn', type: 'button', text: T.cancel, onclick: showName })));
          f.addEventListener('submit', async e => {
            e.preventDefault();
            const nm = en.value.trim();
            if (!nm) return en.focus();
            const missing = groups.find(g => !g.remove.checked && !g.name.value.trim() &&
              (g.id || g.role.value.trim() || g.phone.value.trim() || g.email.value.trim() || g.notes.value.trim()));
            if (missing) { msg(note, T.required); return missing.name.focus(); }
            const { error } = await sb.from('clients').update({ name: nm, name_ar: ar.value.trim() || null }).eq('id', c.id);
            if (error) return msg(note, T.failed);
            const rec = g => ({ name: g.name.value.trim(), job_title: g.role.value.trim() || null, phone: g.phone.value.trim() || null,
              email: g.email.value.trim() || null, notes: g.notes.value.trim() || null, is_main: g.main.checked });
            for (const g of groups) {
              let r = null;
              if (g.id && g.remove.checked) r = await sb.from('client_contacts').delete().eq('id', g.id);
              else if (g.id) r = await sb.from('client_contacts').update(rec(g)).eq('id', g.id);
              else if (g.name.value.trim()) r = await sb.from('client_contacts').insert(Object.assign({ client_id: c.id }, rec(g)));
              if (r && r.error) return msg(note, T.failed);
            }
            load();
          });
          clear(nameCell).append(f);
          en.focus();
        };
        showName();
        return h('tr', null,
          h('td', null, logoImg(c.logo_path, name) || h('span', { class: 'pnologo', text: '-' })),
          nameCell,
          h('td', { class: 'acts' }, pickFile,
            h('button', { class: 'btn line small', type: 'button', text: T.editCompany, onclick: editName }),
            h('button', { class: 'btn line small', type: 'button', text: c.logo_path ? T.changeLogo : T.uploadLogo, onclick: () => pickFile.click() }),
            c.logo_path ? h('button', { class: 'linkbtn danger', type: 'button', text: T.removeLogo, onclick: async () => {
              if (!win.confirm(T.confirmRemove)) return;
              const { error } = await sb.from('clients').update({ logo_path: null }).eq('id', c.id);
              if (error) return win.alert(T.failed);
              await sb.storage.from(BUCKET).remove([c.logo_path]);
              load();
            } }) : null,
            h('button', { class: 'linkbtn danger', type: 'button', text: T.deleteCompany, onclick: async e => {
              if (!win.confirm(T.confirmDeleteCo.replace('{name}', c.name))) return;
              const b = e.currentTarget;
              b.disabled = true; msg(note, T.deletingCompany, true);
              const err = await deleteCompany(c.id);
              if (err) { b.disabled = false; return msg(note, err); }
              load();
            } }), note));
      });

      // Sign-in accounts: the admin creates, resets and removes logins here, not on the Supabase website
      const myEmail = ((curSession && curSession.user && curSession.user.email) || '').toLowerCase();
      const loginRows = people.map(p => {
        const note = h('small', { class: 'pmsg' });
        const acts = h('td', { class: 'acts' });
        const showButtons = () => clear(acts).append(
          p.has_login ? h('button', { class: 'btn line small', type: 'button', text: T.luNewPass, onclick: () => askPass(false) })
            : h('button', { class: 'btn red small', type: 'button', text: T.luCreate, onclick: () => askPass(true) }),
          p.has_login && p.email !== myEmail ? h('button', { class: 'linkbtn danger', type: 'button', text: T.luRemove, onclick: async e => {
            if (!win.confirm(T.luConfirmRemove)) return;
            e.currentTarget.disabled = true;
            const err = await usersCall({ action: 'remove', email: p.email });
            if (err) { e.currentTarget.disabled = false; return msg(note, usersErr(err)); }
            loginFlash = T.luRemoved.replace('{e}', p.email); load();
          } }) : null, note);
        // after a login is made: send the details yourself by WhatsApp, your email app, or copy them
        const shareDetails = (isNew, pass) => {
          const portal = AR ? 'https://imengineering.net/ar/portal/' : 'https://imengineering.net/portal/';
          const text = T.luShareText.replace('{n}', p.full_name ? ` ${p.full_name}` : '').replace('{e}', p.email).replace('{p}', pass).replace('{l}', portal);
          const done = () => { loginFlash = (isNew ? T.luCreated : T.luSaved).replace('{e}', p.email); load(); };
          const copied = h('small', { class: 'pmsg' });
          clear(acts).append(h('div', { class: 'pshare' },
            h('b', { text: (isNew ? T.luCreatedShort : T.luSavedShort) }),
            h('small', { text: T.luShareHint }),
            h('div', { class: 'pshareBtns' },
              h('a', { class: 'btn small pwa', href: `https://wa.me/?text=${encodeURIComponent(text)}`, target: '_blank', rel: 'noopener', text: T.luShareWa }),
              h('a', { class: 'btn line small', href: `mailto:${encodeURIComponent(p.email)}?subject=${encodeURIComponent(T.luShareSubject)}&body=${encodeURIComponent(text)}`, text: T.luShareMail }),
              h('button', { class: 'btn line small', type: 'button', text: T.luShareCopy, onclick: async () => {
                try { await win.navigator.clipboard.writeText(text); msg(copied, T.luCopied, true); } catch (e) { msg(copied, T.failed); }
              } })),
            copied,
            h('button', { class: 'linkbtn', type: 'button', text: T.luShareDone, onclick: done })));
        };
        const askPass = isNew => {
          const pw = h('input', { type: 'text', name: 'lu_pass', autocomplete: 'off', spellcheck: 'false', dir: 'ltr', minlength: '8', maxlength: '72', 'aria-label': T.luPassLabel });
          const save = h('button', { class: 'btn red small', type: 'submit', text: isNew ? T.luCreate : T.savePass });
          clear(acts).append(h('form', { class: 'pinline pnodraft', novalidate: true, onsubmit: async e => {
            e.preventDefault();
            if (!strongPw(pw.value)) return msg(note, T.passWeak);
            save.disabled = true; msg(note, T.luWorking, true);
            const err = await usersCall({ action: isNew ? 'create' : 'password', email: p.email, password: pw.value });
            save.disabled = false;
            if (err) return msg(note, usersErr(err));
            shareDetails(isNew, pw.value);
          } }, h('label', null, T.luPassLabel, pw),
            h('button', { class: 'linkbtn', type: 'button', text: T.luMake, onclick: () => { pw.value = makePassword(); pw.focus(); } }),
            save, h('button', { class: 'linkbtn', type: 'button', text: T.cancel, onclick: () => { msg(note, ''); showButtons(); } }), note));
          pw.focus();
        };
        showButtons();
        return h('tr', null,
          h('td', null, h('b', { dir: 'ltr', text: p.email }), p.full_name ? h('small', { text: p.full_name }) : null),
          h('td', null, h('b', { text: T.roles[p.role] || p.role }), p.role === 'client' ? h('small', { text: p.client_name || coName(p.client_id) || '' }) : null,
            p.active ? null : h('small', { text: T.paused })),
          h('td', null, pill(p.has_login ? 'paid' : 'due', p.has_login ? T.loginYes : T.loginNo),
            p.last_sign_in ? h('small', { text: `${T.colLast}: ${fmtDate(p.last_sign_in)}` }) : null),
          acts);
      });

      // People and Companies each get their own tab, so neither list makes the page long
      const subBar = h('div', { class: 'ptabs psubtabs', role: 'tablist' });
      const sub = h('div', { class: 'ppanel' });
      let cur = ['companies', 'logins'].includes(sessionStorageGet('pas')) ? sessionStorageGet('pas') : 'people';
      const drawSub = () => {
        clear(subBar).append(...[['people', T.subPeople], ['logins', T.subLogins], ['companies', T.companiesTitle]].map(([k, t]) => h('button', {
          type: 'button', role: 'tab', 'aria-selected': k === cur ? 'true' : 'false', text: k === 'people' && (nameReqs.length + accReqs.length) ? `${t} (${nameReqs.length + accReqs.length})` : t,
          onclick: () => smooth(() => { cur = k; sessionStorageSet('pas', k); drawSub(); }) })));
        clear(sub).append(...(cur === 'people' ? [
          accReqs.length ? section(T.raAdminTitle, h('p', { class: 'note', text: T.raAdminLead }),
            table([T.raColPerson, T.raColPhone, T.raAddTo, T.colAdded, ''], accReqs.map(r => {
              const same = clients.find(c => [c.name, c.name_ar].some(n => n && n.trim().toLowerCase() === r.company.trim().toLowerCase()));
              const pickCo = select('add_to', [['__new', T.raNewCo.replace('{c}', r.company)], ...clients.map(c => [c.id, (AR && c.name_ar) || c.name])],
                same ? same.id : '__new');
              const rowNote = h('p', { class: 'pmsg' });
              return h('tr', { class: 'prareq' },
                h('td', null, h('b', { text: r.full_name }), h('br'), h('span', { dir: 'ltr', text: r.email }), h('br'), h('span', { class: 'note', text: r.company })),
                h('td', null, h('a', { dir: 'ltr', href: `https://wa.me/${r.phone.replace(/[^0-9]/g, '')}`, target: '_blank', rel: 'noopener', text: r.phone })),
                h('td', null, pickCo), h('td', { text: fmtDate(r.created_at) }),
                h('td', { class: 'acts' },
                  h('button', { class: 'btn red small', type: 'button', text: T.raApprove, onclick: async e => {
                    const b = e.currentTarget; b.disabled = true;
                    const isNew = pickCo.value === '__new';
                    const { error } = await sb.rpc('portal_approve_request', { p_id: r.id, p_client: isNew ? null : pickCo.value, p_new_company: isNew ? r.company : null });
                    b.disabled = false;
                    if (error) return msg(rowNote, T.failed);
                    loginFlash = T.raApproved.replace('{n}', r.full_name);
                    load();
                  } }),
                  h('button', { class: 'btn line small', type: 'button', text: T.raDecline, onclick: async e => {
                    if (!win.confirm(T.raDeclineAsk)) return;
                    const b = e.currentTarget; b.disabled = true;
                    const err = await usersCall({ action: 'decline', email: r.email });
                    b.disabled = false;
                    if (err) return msg(rowNote, usersErr(err));
                    load();
                  } }), rowNote));
            }), '-')) : null,
          flash && cur === 'people' ? h('p', { class: 'pmsg ok', text: flash }) : null,
          nameReqs.length ? section(T.nrAdminTitle, table([T.colEmail, T.nrFrom, T.nrTo, T.colAdded, ''], nameReqs.map(r => h('tr', null,
            h('td', null, h('b', { dir: 'ltr', text: r.email })), h('td', { text: r.old_name || '-' }), h('td', null, h('b', { text: r.new_name })),
            h('td', { text: fmtDate(r.created_at) }),
            h('td', { class: 'acts' },
              h('button', { class: 'btn red small', type: 'button', text: T.nrApprove, onclick: async () => {
                const { error } = await sb.from('name_requests').update({ status: 'approved' }).eq('id', r.id);
                if (error) return win.alert(T.failed);
                load();
              } }),
              h('button', { class: 'btn line small', type: 'button', text: T.nrReject, onclick: async () => {
                const { error } = await sb.from('name_requests').update({ status: 'rejected' }).eq('id', r.id);
                if (error) return win.alert(T.failed);
                load();
              } })))), '-')) : null,
          h('p', { class: 'note pnote', text: T.accountsNote }),
          section(T.tabAccounts, opener(`+ ${T.addPerson}`, personForm),
            ...byCompany(heads => table(heads, [], '-'), [T.colEmail, T.colRole, T.perms, T.colLogin, T.colStatus, ''], rows))]
          : cur === 'logins' ? [
            flash ? h('p', { class: 'pmsg ok', text: flash }) : null,
            section(T.subLogins, h('p', { class: 'note', text: T.luLead }),
              ...byCompany(null, [T.colEmail, T.colRole, T.colLogin, ''], loginRows))].filter(Boolean)
          : [section(T.companiesTitle, h('p', { class: 'note', text: T.logoHint }), opener(`+ ${T.addCompany}`, companyForm),
              table([T.colLogo, T.company, ''], logoRows, T.noCompanies))]));
      };
      clear(panel).append(subBar, sub);
      drawn = sub;
      drawSub();
    };
    load();
  }

  return sb;
}
