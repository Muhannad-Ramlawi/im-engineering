(() => {
  const AR = document.documentElement.lang === 'ar';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // red dot on the IM Portal link when the portal saved new notifications on this device
  try {
    if (+localStorage.getItem('im-portal-unread') > 0) {
      document.querySelectorAll('header nav a[href]:not(.lang)').forEach(a => {
        if (/\/portal\/$/.test(new URL(a.href, location.href).pathname)) a.classList.add('hasnote');
      });
    }
  } catch (e) { /* storage off */ }

  // page transition fallback where the browser has no cross-page view transitions
  if (document.documentElement.classList.contains('no-vt') && !reduce) {
    document.addEventListener('click', e => {
      const a = e.target.closest('a[href]');
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || a.target) return;
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin || u.pathname === location.pathname) return;
      e.preventDefault();
      document.body.classList.add('leaving');
      setTimeout(() => { location.href = u.href; }, 200);
    });
    addEventListener('pageshow', () => document.body.classList.remove('leaving'));
  }

  // reveal on scroll
  const els = document.querySelectorAll('.reveal, .stagger');
  if ('IntersectionObserver' in window && !reduce) {
    const io = new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }), {threshold: .12, rootMargin: '0px 0px -40px 0px'});
    els.forEach(el => io.observe(el));
  } else els.forEach(el => el.classList.add('in'));

  // count up the figures
  document.querySelectorAll('[data-count]').forEach(el => {
    const end = +el.dataset.count;
    if (reduce || !('IntersectionObserver' in window)) { el.textContent = end; return; }
    el.textContent = '0';
    const io = new IntersectionObserver(es => { if (!es[0].isIntersecting) return; io.disconnect();
      const t0 = performance.now(), d = 1100;
      const tick = t => { const p = Math.min(1, (t - t0) / d); el.textContent = Math.round(end * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(tick); };
      requestAnimationFrame(tick); }, {threshold: .5});
    io.observe(el);
  });

  const yr = document.getElementById('yr'); if (yr) yr.textContent = new Date().getFullYear();

  // contact form: sends straight to info@ through FormSubmit, falls back to the email app
  const f = document.getElementById('f');
  if (f) f.addEventListener('submit', e => {
    e.preventDefault();
    const v = id => document.getElementById(id).value.trim();
    const note = document.getElementById('fnote');
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('fe'));
    const phoneOk = v('fp').replace(/[^0-9]/g,'').length >= 8;
    if (!v('fn') || !v('fm') || !emailOk || !phoneOk) {
      note.textContent = AR ? 'من فضلك اكتب اسمك وبريدًا إلكترونيًا صحيحًا ورقم هاتف ورسالة قصيرة، حتى نتمكن من التواصل معك.' : 'Please add your name, a valid email, a phone number and a short message, so we can get back to you.';
      return;
    }
    if (v('fh')) return;
    const subject = `${AR ? 'Project enquiry (Arabic site)' : 'Project enquiry'}: ${v('fs')}`;
    const body = `Name: ${v('fn')}\nCompany: ${v('fc') || '-'}\nEmail: ${v('fe')}\nPhone: ${v('fp')}\nService: ${v('fs')}\n\n${v('fm')}`;
    const viaMailApp = () => {
      window.location.href = `mailto:info@imengineering.net?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      note.textContent = AR ? 'تعذر الإرسال من هنا، لذلك سيفتح تطبيق البريد لديك ورسالتك جاهزة. إن لم يفتح، راسلنا على info@imengineering.net.' : 'We could not send it from here, so your email app should open with your message ready. If it does not, write to info@imengineering.net.';
    };
    const btn = f.querySelector('button[type="submit"]');
    btn.disabled = true;
    note.textContent = AR ? 'جارٍ إرسال رسالتك...' : 'Sending your message...';
    // also keep the enquiry in the portal's Enquiries tab, where only the admin can read it
    try {
      fetch('https://jazfkxzepvhjmrovdzub.supabase.co/rest/v1/quote_requests', {
        method: 'POST', keepalive: true,
        headers: {'Content-Type': 'application/json', 'apikey': 'sb_publishable_2865cAw9zo5EJ4PVx6g7tQ_3pcEWQnA', 'Prefer': 'return=minimal'},
        body: JSON.stringify({ name: v('fn').slice(0, 200), company: v('fc').slice(0, 200) || null, email: v('fe').slice(0, 200),
          phone: v('fp').slice(0, 60), service: v('fs').slice(0, 120) || null, message: v('fm').slice(0, 5000), lang: AR ? 'ar' : 'en' })
      }).catch(() => {});
    } catch (err) { /* the email below still goes out */ }
    fetch('https://formsubmit.co/ajax/info@imengineering.net', {
      method: 'POST',
      headers: {'Content-Type': 'application/json', 'Accept': 'application/json'},
      body: JSON.stringify({
        name: v('fn'), company: v('fc') || '-', email: v('fe'), phone: v('fp'),
        service: v('fs'), message: v('fm'),
        _subject: subject, _replyto: v('fe'), _template: 'table', _captcha: 'false'
      })
    }).then(r => r.json()).then(d => {
      if (d && String(d.success) === 'true') {
        f.reset();
        note.textContent = AR ? 'شكرًا لك. تم إرسال رسالتك إلى IM Engineering، وسنتواصل معك قريبًا.' : 'Thank you. Your message has been sent to IM Engineering, and we will get back to you soon.';
      } else { viaMailApp(); }
    }).catch(viaMailApp).finally(() => { btn.disabled = false; });
  });

  // careers form: normal post with the CV attached, through FormSubmit to info@
  const c = document.getElementById('cf');
  if (c) {
    const base = location.href.split('?')[0].split('#')[0];
    document.getElementById('cnext').value = base + '?sent=1#apply';
    if (/[?&]sent=1/.test(location.search)) {
      const ok = document.getElementById('csent'); if (ok) ok.hidden = false;
    }
    c.addEventListener('submit', e => {
      const v = id => document.getElementById(id).value.trim();
      const note = document.getElementById('cnote');
      const file = document.getElementById('ccv').files[0];
      const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('ce'));
      const phoneOk = v('cp').replace(/[^0-9]/g,'').length >= 8;
      const typeOk = file && /\.(pdf|docx?)$/i.test(file.name);
      if (!v('cn') || !emailOk || !phoneOk || !v('cpos') || !typeOk) {
        e.preventDefault();
        note.textContent = AR ? 'من فضلك اكتب اسمك وبريدًا إلكترونيًا صحيحًا ورقم هاتف والوظيفة المتقدم لها، وأرفق سيرتك الذاتية بصيغة PDF أو Word.' : 'Please add your name, a valid email, a phone number and the position you are applying for, and attach your CV as a PDF or Word file.';
        return;
      }
      if (file.size > 8 * 1024 * 1024) {
        e.preventDefault();
        note.textContent = AR ? 'حجم الملف أكبر من 8 ميجابايت. من فضلك أرفق نسخة أصغر.' : 'Your CV is larger than 8 MB. Please attach a smaller copy.';
        return;
      }
      if (v('ch')) { e.preventDefault(); return; }
      document.getElementById('csubj').value = 'Careers - ' + v('cpos');
      c.querySelector('button[type="submit"]').disabled = true;
      note.textContent = AR ? 'جارٍ إرسال طلبك...' : 'Sending your application...';
    });
  }
})();

// Projects page: the project type tags filter the project tables
(function () {
  var group = document.querySelector('.pfilter');
  if (!group) return;
  var rows = Array.prototype.slice.call(document.querySelectorAll('.ptab tr[data-type]'));
  var empty = null;
  group.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-type]');
    if (!b) return;
    var t = b.getAttribute('data-type');
    group.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
    rows.forEach(function (r) { r.hidden = t !== 'all' && r.getAttribute('data-type') !== t; });
    document.querySelectorAll('.country').forEach(function (c) {
      var shown = c.querySelectorAll('.ptab tr[data-type]:not([hidden])').length;
      c.hidden = shown === 0;
    });
    // on phones the tables sit below the tags, so bring the first match into view
    if (t !== 'all' && window.innerWidth < 821) {
      var first = rows.find(function (r) { return !r.hidden; });
      if (first) first.closest('.country').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
})();

// Visit count for the portal's admin dashboard: one daily total per page. Nothing about the visitor is sent,
// only the page's address and whether this browser was already counted today.
(function () {
  if (!/^(www\.)?imengineering\.net$/.test(location.hostname) || navigator.webdriver) return;
  var path = location.pathname.replace(/\/index\.html$/, '/');
  if (/\/portal(\/|$)/.test(path)) return;
  var first = true;
  try {
    var day = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
    first = localStorage.getItem('im-visit-day') !== day;
    localStorage.setItem('im-visit-day', day);
  } catch (e) { /* storage off */ }
  try {
    fetch('https://jazfkxzepvhjmrovdzub.supabase.co/rest/v1/rpc/count_visit', {
      method: 'POST', keepalive: true,
      headers: { 'Content-Type': 'application/json', 'apikey': 'sb_publishable_2865cAw9zo5EJ4PVx6g7tQ_3pcEWQnA' },
      body: JSON.stringify({ p_path: path, p_new: first })
    }).catch(function () {});
  } catch (e) { /* never gets in the page's way */ }
})();
